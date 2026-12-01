import logging
import uuid
from datetime import datetime, timedelta, timezone
from bson import ObjectId
from fastapi import APIRouter, Depends, HTTPException, Response, status
from pymongo.errors import DuplicateKeyError

from app.config import settings
from app.database import get_database
from app.models.admin import (
    AdminStatsResponse,
    AdminUserItem,
    AdminUsersResponse,
    UnbanRequestItem,
    UnbanRequestsResponse,
)
from app.models.user import SessionModel, Token, UserLogin
from app.routes.auth import get_authenticated_account, set_refresh_cookie
from app.security import (
    create_access_token,
    create_refresh_token,
    hash_refresh_token,
    oauth2_scheme,
    verify_password,
    verify_unban_token,
)
from app.utils.cloudinary_helper import delete_document

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/admin", tags=["admin"])
unban_router = APIRouter(prefix="/api/unban-requests", tags=["unban-requests"])


def _parse_object_id(id_str: str, label: str = "Resource") -> ObjectId:
    try:
        return ObjectId(id_str)
    except Exception:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"{label} not found")


def _ensure_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt


async def get_current_admin(current_user: dict = Depends(get_authenticated_account)) -> dict:
    if current_user.get("role") != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Administrator privileges required.",
        )
    return current_user


async def get_banned_user_for_unban(token: str = Depends(oauth2_scheme)) -> dict:
    user_id = verify_unban_token(token)
    try:
        obj_id = ObjectId(user_id)
    except Exception:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid credentials")

    db = get_database()
    user = await db.users.find_one({"_id": obj_id})
    if not user:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="User not found")

    if not user.get("is_banned", False):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only banned users can submit unban requests.",
        )
    return user


@router.post("/login", response_model=Token)
async def admin_login(user_data: UserLogin, response: Response):
    db = get_database()
    email_normalized = user_data.email.lower().strip()

    user = await db.users.find_one({"email": email_normalized})
    if not user or not verify_password(user_data.password, user.get("password_hash", "")):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
        )

    if user.get("role") != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied. Administrator privileges required.",
        )

    if user.get("is_banned", False):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Administrator account is suspended.",
        )

    user_id_str = str(user["_id"])
    access_token = create_access_token(user_id_str)
    session_id = str(uuid.uuid4())
    refresh_token, refresh_exp = create_refresh_token(user_id_str, session_id)

    session = SessionModel(
        session_id=session_id,
        refresh_token_hash=hash_refresh_token(refresh_token),
        created_at=datetime.now(timezone.utc),
        expires_at=refresh_exp,
        revoked=False,
    )

    await db.users.update_one(
        {"_id": user["_id"]},
        {"$push": {"sessions": session.model_dump()}},
    )

    set_refresh_cookie(response, refresh_token)
    return {"access_token": access_token, "token_type": "bearer"}


@router.get("/stats", response_model=AdminStatsResponse)
async def get_admin_stats(current_admin: dict = Depends(get_current_admin)):
    db = get_database()
    user_filter = {"role": {"$ne": "admin"}}
    total_users = await db.users.count_documents(user_filter)
    banned_users = await db.users.count_documents({"role": {"$ne": "admin"}, "is_banned": True})
    active_users = max(0, total_users - banned_users)
    pending_unban_requests = await db.unban_requests.count_documents({"status": "Pending"})

    return AdminStatsResponse(
        total_users=total_users,
        active_users=active_users,
        banned_users=banned_users,
        pending_unban_requests=pending_unban_requests,
    )


@router.get("/users", response_model=AdminUsersResponse)
async def list_users(current_admin: dict = Depends(get_current_admin)):
    db = get_database()
    projection = {
        "name": 1,
        "email": 1,
        "role": 1,
        "is_banned": 1,
        "email_verified": 1,
        "created_at": 1,
    }
    cursor = db.users.find({"role": {"$ne": "admin"}}, projection).sort("created_at", -1)
    users = await cursor.to_list(length=None)

    items = [
        AdminUserItem(
            id=str(u["_id"]),
            name=u.get("name", ""),
            email=u["email"],
            role=u.get("role", "user"),
            is_banned=bool(u.get("is_banned", False)),
            email_verified=bool(u.get("email_verified", False)),
            created_at=u.get("created_at"),
        )
        for u in users
    ]
    return AdminUsersResponse(items=items, total=len(items))


@router.post("/users/{user_id}/ban")
async def ban_user(user_id: str, current_admin: dict = Depends(get_current_admin)):
    obj_id = _parse_object_id(user_id, "User")
    if str(obj_id) == str(current_admin["_id"]):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="You cannot ban your own account.",
        )

    db = get_database()
    user = await db.users.find_one({"_id": obj_id})
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")

    if user.get("role") == "admin":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot ban an administrator account.",
        )

    now = datetime.now(timezone.utc)
    await db.users.update_one(
        {"_id": obj_id},
        {"$set": {"is_banned": True, "sessions": [], "updated_at": now}},
    )
    return {"detail": "User has been banned successfully.", "user_id": user_id, "is_banned": True}


@router.post("/users/{user_id}/unban")
async def unban_user(user_id: str, current_admin: dict = Depends(get_current_admin)):
    obj_id = _parse_object_id(user_id, "User")
    db = get_database()
    user = await db.users.find_one({"_id": obj_id})
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")

    if user.get("role") == "admin":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot modify an administrator account.",
        )

    now = datetime.now(timezone.utc)
    await db.users.update_one(
        {"_id": obj_id},
        {"$set": {"is_banned": False, "updated_at": now}},
    )

    # Resolve any pending unban requests consistently so none remain stale
    await db.unban_requests.update_many(
        {"user_id": str(obj_id), "status": "Pending"},
        {
            "$set": {
                "status": "Approved",
                "decision_date": now,
                "reviewed_by": str(current_admin["_id"]),
                "updated_at": now,
            }
        },
    )

    return {"detail": "User has been unbanned successfully.", "user_id": user_id, "is_banned": False}


@router.delete("/users/{user_id}")
async def delete_user_permanently(user_id: str, current_admin: dict = Depends(get_current_admin)):
    obj_id = _parse_object_id(user_id, "User")
    if str(obj_id) == str(current_admin["_id"]):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="You cannot delete your own account.",
        )

    db = get_database()
    user = await db.users.find_one({"_id": obj_id})
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")

    if user.get("role") == "admin":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot delete an administrator account.",
        )

    user_id_str = str(obj_id)
    documents = await db.documents.find({"user_id": {"$in": [obj_id, user_id_str]}}).to_list(length=None)

    cloudinary_ready = bool(
        settings.cloudinary_cloud_name
        and settings.cloudinary_api_key
        and settings.cloudinary_api_secret
    )
    if cloudinary_ready:
        for doc in documents:
            storage = doc.get("storage") or {}
            public_id = storage.get("public_id") or doc.get("cloudinary_public_id")
            if not public_id:
                continue
            resource_type = storage.get("resource_type", "raw")
            secure_url = storage.get("secure_url", "")
            delivery_type = "upload" if "raw/upload/" in secure_url else "authenticated"
            try:
                res = delete_document(public_id, resource_type=resource_type, delivery_type=delivery_type)
                if res.get("result") not in ("ok", "not found"):
                    logger.warning("Cloudinary deletion returned %s for %s", res, public_id)
            except Exception as exc:
                logger.warning("Failed to delete Cloudinary asset %s: %s", public_id, exc)

    await db.documents.delete_many({"user_id": {"$in": [obj_id, user_id_str]}})
    await db.study_sessions.delete_many({"user_id": {"$in": [obj_id, user_id_str]}})
    await db.question_sessions.delete_many({"user_id": {"$in": [obj_id, user_id_str]}})
    await db.unban_requests.delete_many({"user_id": user_id_str})
    await db.users.delete_one({"_id": obj_id})

    return {"detail": "User and all associated data permanently deleted.", "user_id": user_id}


@router.get("/unban-requests", response_model=UnbanRequestsResponse)
async def list_unban_requests(current_admin: dict = Depends(get_current_admin)):
    db = get_database()
    cursor = db.unban_requests.find({}).sort("request_date", -1)
    requests = await cursor.to_list(length=None)

    items = [
        UnbanRequestItem(
            id=str(req["_id"]),
            user_id=str(req["user_id"]),
            user_name=req.get("user_name", ""),
            user_email=req["user_email"],
            request_date=req["request_date"],
            status=req.get("status", "Pending"),
            decision_date=req.get("decision_date"),
        )
        for req in requests
    ]
    return UnbanRequestsResponse(items=items, total=len(items))


@router.post("/unban-requests/{request_id}/approve")
async def approve_unban_request(request_id: str, current_admin: dict = Depends(get_current_admin)):
    req_obj_id = _parse_object_id(request_id, "Unban request")
    db = get_database()

    unban_req = await db.unban_requests.find_one({"_id": req_obj_id})
    if not unban_req:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Unban request not found")

    if unban_req.get("status") != "Pending":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This unban request has already been processed.",
        )

    user_obj_id = _parse_object_id(unban_req["user_id"], "User")
    user = await db.users.find_one({"_id": user_obj_id})
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Associated user not found")

    if not user.get("is_banned", False):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This user is not currently banned.",
        )

    now = datetime.now(timezone.utc)
    await db.users.update_one(
        {"_id": user_obj_id},
        {"$set": {"is_banned": False, "updated_at": now}},
    )
    await db.unban_requests.update_one(
        {"_id": req_obj_id},
        {
            "$set": {
                "status": "Approved",
                "decision_date": now,
                "reviewed_by": str(current_admin["_id"]),
                "updated_at": now,
            }
        },
    )
    return {
        "detail": "Unban request approved and user access restored.",
        "request_id": request_id,
        "status": "Approved",
    }


@router.post("/unban-requests/{request_id}/reject")
async def reject_unban_request(request_id: str, current_admin: dict = Depends(get_current_admin)):
    req_obj_id = _parse_object_id(request_id, "Unban request")
    db = get_database()

    unban_req = await db.unban_requests.find_one({"_id": req_obj_id})
    if not unban_req:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Unban request not found")

    if unban_req.get("status") != "Pending":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This unban request has already been processed.",
        )

    now = datetime.now(timezone.utc)
    await db.unban_requests.update_one(
        {"_id": req_obj_id},
        {
            "$set": {
                "status": "Rejected",
                "decision_date": now,
                "reviewed_by": str(current_admin["_id"]),
                "updated_at": now,
            }
        },
    )
    return {
        "detail": "Unban request rejected. User remains banned.",
        "request_id": request_id,
        "status": "Rejected",
    }


@unban_router.post("", status_code=status.HTTP_201_CREATED)
async def submit_unban_request(banned_user: dict = Depends(get_banned_user_for_unban)):
    db = get_database()
    user_id_str = str(banned_user["_id"])

    existing_pending = await db.unban_requests.find_one(
        {"user_id": user_id_str, "status": "Pending"}
    )
    if existing_pending:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="You already have a pending unban request. Please wait for administrator approval.",
        )

    now = datetime.now(timezone.utc)
    recent_requests = (
        await db.unban_requests.find({"user_id": user_id_str})
        .sort("request_date", -1)
        .limit(max(1, settings.unban_request_max_per_day))
        .to_list(length=max(1, settings.unban_request_max_per_day))
    )

    if recent_requests:
        latest_date = _ensure_utc(recent_requests[0]["request_date"])
        if settings.unban_request_cooldown_seconds > 0 and (
            (now - latest_date).total_seconds() < settings.unban_request_cooldown_seconds
        ):
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Please wait before submitting another unban request.",
            )

        day_cutoff = now - timedelta(hours=24)
        recent_24h = [r for r in recent_requests if _ensure_utc(r["request_date"]) >= day_cutoff]
        if len(recent_24h) >= settings.unban_request_max_per_day:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Daily unban request limit reached. Please try again later.",
            )

    request_doc = {
        "user_id": user_id_str,
        "user_name": banned_user.get("name", ""),
        "user_email": banned_user["email"],
        "request_date": now,
        "status": "Pending",
        "decision_date": None,
        "reviewed_by": None,
        "created_at": now,
        "updated_at": now,
    }

    try:
        result = await db.unban_requests.insert_one(request_doc)
    except DuplicateKeyError:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="You already have a pending unban request. Please wait for administrator approval.",
        )

    return {
        "detail": "Your unban request has been successfully submitted. Please wait for administrator approval.",
        "request": UnbanRequestItem(
            id=str(result.inserted_id),
            user_id=user_id_str,
            user_name=request_doc["user_name"],
            user_email=request_doc["user_email"],
            request_date=now,
            status="Pending",
            decision_date=None,
        ),
    }
