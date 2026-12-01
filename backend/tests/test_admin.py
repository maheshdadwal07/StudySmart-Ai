import copy
from datetime import datetime, timedelta, timezone
from unittest.mock import patch
import uuid

import pytest
from bson import ObjectId
from httpx import ASGITransport, AsyncClient

from app.config import settings
from app.main import app
from app.security import (
    create_access_token,
    create_refresh_token,
    create_unban_token,
    get_password_hash,
    hash_refresh_token,
    verify_password,
)
from app.utils.admin_init import ensure_initial_admin

# In-memory mock collections
mock_users_db = {}
mock_documents_db = {}
mock_study_db = {}
mock_question_db = {}
mock_unban_db = {}


def _match_query(doc_id, doc, query):
    for qk, qv in query.items():
        val = doc_id if qk == "_id" else doc.get(qk)
        if qk == "_id":
            if isinstance(qv, dict) and "$in" in qv:
                if str(doc_id) not in [str(x) for x in qv["$in"]]:
                    return False
            elif str(doc_id) != str(qv):
                return False
            continue

        if isinstance(qv, dict):
            if "$ne" in qv:
                if val == qv["$ne"]:
                    return False
            elif "$in" in qv:
                allowed = [str(x) if isinstance(x, ObjectId) else x for x in qv["$in"]]
                norm_val = str(val) if isinstance(val, ObjectId) else val
                if norm_val not in allowed:
                    return False
            else:
                if val != qv:
                    return False
        else:
            if "." in qk:
                parts = qk.split(".")
                if doc.get(parts[0], {}).get(parts[1]) != qv:
                    return False
            elif val != qv:
                return False
    return True


class MockCursor:
    def __init__(self, docs):
        self.docs = docs

    def sort(self, field, direction=-1):
        def sort_key(d):
            val = d.get(field)
            if val is None:
                return datetime.min.replace(tzinfo=timezone.utc)
            if isinstance(val, datetime) and val.tzinfo is None:
                return val.replace(tzinfo=timezone.utc)
            return val

        self.docs.sort(key=sort_key, reverse=(direction == -1))
        return self

    def limit(self, n):
        self.docs = self.docs[:n]
        return self

    async def to_list(self, length=None):
        if length is None:
            return copy.deepcopy(self.docs)
        return copy.deepcopy(self.docs[:length])


class MockCollection:
    def __init__(self, store):
        self.store = store

    async def find_one(self, query):
        for k, v in self.store.items():
            if _match_query(k, v, query):
                res = copy.deepcopy(v)
                res["_id"] = k
                return res
        return None

    def find(self, query=None, projection=None):
        query = query or {}
        matched = []
        for k, v in self.store.items():
            if _match_query(k, v, query):
                item = copy.deepcopy(v)
                item["_id"] = k
                if projection:
                    include_keys = {pk for pk, pv in projection.items() if pv}
                    if include_keys:
                        filtered = {"_id": k}
                        for pk in include_keys:
                            if pk in item:
                                filtered[pk] = item[pk]
                        item = filtered
                matched.append(item)
        return MockCursor(matched)

    async def count_documents(self, query=None):
        query = query or {}
        return sum(1 for k, v in self.store.items() if _match_query(k, v, query))

    async def insert_one(self, doc):
        new_id = ObjectId()
        self.store[new_id] = copy.deepcopy(doc)

        class Result:
            inserted_id = new_id

        return Result()

    async def update_one(self, query, update_op):
        doc = await self.find_one(query)
        if not doc:
            return
        doc_id = doc["_id"]
        self._apply_update(doc_id, update_op)

    async def update_many(self, query, update_op):
        for k in list(self.store.keys()):
            if _match_query(k, self.store[k], query):
                self._apply_update(k, update_op)

    def _apply_update(self, doc_id, update_op):
        if "$set" in update_op:
            for k, v in update_op["$set"].items():
                self.store[doc_id][k] = copy.deepcopy(v)
        if "$push" in update_op:
            for k, v in update_op["$push"].items():
                if k not in self.store[doc_id]:
                    self.store[doc_id][k] = []
                self.store[doc_id][k].append(copy.deepcopy(v))
        if "$pull" in update_op:
            for k, v in update_op["$pull"].items():
                if k in self.store[doc_id]:
                    self.store[doc_id][k] = [
                        item
                        for item in self.store[doc_id][k]
                        if not all(item.get(pk) == pv for pk, pv in v.items())
                    ]

    async def delete_one(self, query):
        for k in list(self.store.keys()):
            if _match_query(k, self.store[k], query):
                del self.store[k]
                break

    async def delete_many(self, query):
        for k in list(self.store.keys()):
            if _match_query(k, self.store[k], query):
                del self.store[k]


def get_mock_db():
    class MockDB:
        def __init__(self):
            self.users = MockCollection(mock_users_db)
            self.documents = MockCollection(mock_documents_db)
            self.study_sessions = MockCollection(mock_study_db)
            self.question_sessions = MockCollection(mock_question_db)
            self.unban_requests = MockCollection(mock_unban_db)

    return MockDB()


@pytest.fixture(autouse=True)
def setup_teardown():
    mock_users_db.clear()
    mock_documents_db.clear()
    mock_study_db.clear()
    mock_question_db.clear()
    mock_unban_db.clear()
    saved_overrides = dict(app.dependency_overrides)
    app.dependency_overrides.clear()
    with (
        patch("app.routes.auth.get_database", side_effect=get_mock_db),
        patch("app.routes.admin.get_database", side_effect=get_mock_db),
        patch("app.utils.admin_init.get_database", side_effect=get_mock_db),
    ):
        yield
    app.dependency_overrides.clear()
    app.dependency_overrides.update(saved_overrides)


def _seed_admin():
    admin_id = ObjectId()
    now = datetime.now(timezone.utc)
    mock_users_db[admin_id] = {
        "name": "Administrator",
        "email": "admin@gmail.com",
        "password_hash": get_password_hash("admin@1234"),
        "role": "admin",
        "is_banned": False,
        "email_verified": True,
        "preferences": {"theme": "light", "fontSize": "Medium"},
        "sessions": [],
        "created_at": now,
        "updated_at": now,
    }
    return admin_id


def _seed_user(name="Student One", email="student@example.com", password="Password123", is_banned=False):
    uid = ObjectId()
    now = datetime.now(timezone.utc)
    mock_users_db[uid] = {
        "name": name,
        "email": email,
        "password_hash": get_password_hash(password),
        "role": "user",
        "is_banned": is_banned,
        "email_verified": True,
        "preferences": {"theme": "light", "fontSize": "Medium"},
        "sessions": [],
        "created_at": now,
        "updated_at": now,
    }
    return uid


@pytest.mark.asyncio
async def test_initial_admin_seeding_and_idempotency():
    with (
        patch.object(settings, "admin_email", "admin@gmail.com"),
        patch.object(settings, "admin_password", "admin@1234"),
        patch.object(settings, "admin_name", "Administrator"),
    ):
        await ensure_initial_admin()
        assert len(mock_users_db) == 1
        admin = next(iter(mock_users_db.values()))
        assert admin["email"] == "admin@gmail.com"
        assert admin["role"] == "admin"
        assert admin["is_banned"] is False
        assert admin["password_hash"] != "admin@1234"
        assert verify_password("admin@1234", admin["password_hash"])

        # Second call must not create duplicate
        await ensure_initial_admin()
        assert len(mock_users_db) == 1


@pytest.mark.asyncio
async def test_admin_login_and_rbac_protection():
    _seed_admin()
    user_id = _seed_user()
    user_token = create_access_token(str(user_id))

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        # Admin logs in
        res = await ac.post(
            "/api/admin/login",
            json={"email": "admin@gmail.com", "password": "admin@1234"},
        )
        assert res.status_code == 200
        admin_token = res.json()["access_token"]

        # Normal user cannot log in at /api/admin/login
        res_user_admin_login = await ac.post(
            "/api/admin/login",
            json={"email": "student@example.com", "password": "Password123"},
        )
        assert res_user_admin_login.status_code == 403

        # Unauthenticated cannot access admin APIs
        assert (await ac.get("/api/admin/users")).status_code == 401
        assert (await ac.get("/api/admin/stats")).status_code == 401
        assert (await ac.get("/api/admin/unban-requests")).status_code == 401

        # Normal user cannot access admin APIs
        headers_user = {"Authorization": f"Bearer {user_token}"}
        assert (await ac.get("/api/admin/users", headers=headers_user)).status_code == 403
        assert (await ac.get("/api/admin/stats", headers=headers_user)).status_code == 403
        assert (await ac.post(f"/api/admin/users/{user_id}/ban", headers=headers_user)).status_code == 403
        assert (await ac.delete(f"/api/admin/users/{user_id}", headers=headers_user)).status_code == 403

        # Admin can list users without sensitive fields
        headers_admin = {"Authorization": f"Bearer {admin_token}"}
        users_res = await ac.get("/api/admin/users", headers=headers_admin)
        assert users_res.status_code == 200
        items = users_res.json()["items"]
        assert len(items) == 1
        assert items[0]["email"] == "student@example.com"
        assert "password_hash" not in items[0]
        assert "sessions" not in items[0]

        # Admin stats reflect counts accurately
        stats_res = await ac.get("/api/admin/stats", headers=headers_admin)
        assert stats_res.status_code == 200
        assert stats_res.json() == {
            "total_users": 1,
            "active_users": 1,
            "banned_users": 0,
            "pending_unban_requests": 0,
        }

        # Public registration cannot register as admin or inject role
        with patch("app.routes.auth.send_verification_email"):
            reg_admin_email = await ac.post(
                "/api/auth/register",
                json={"name": "Fake", "email": "admin@gmail.com", "password": "Password123"},
            )
            assert reg_admin_email.status_code == 400

            reg_extra = await ac.post(
                "/api/auth/register",
                json={
                    "name": "Regular",
                    "email": "regular@example.com",
                    "password": "Password123",
                    "role": "admin",
                    "is_banned": False,
                },
            )
            assert reg_extra.status_code == 202
            created = next(u for u in mock_users_db.values() if u["email"] == "regular@example.com")
            assert created["role"] == "user"


@pytest.mark.asyncio
async def test_ban_blocks_login_and_existing_sessions_and_preserves_data():
    admin_id = _seed_admin()
    user_id = _seed_user()
    # Give user existing session, document, and study session
    session_id = str(uuid.uuid4())
    refresh_tok, exp = create_refresh_token(str(user_id), session_id)
    mock_users_db[user_id]["sessions"] = [
        {
            "session_id": session_id,
            "refresh_token_hash": hash_refresh_token(refresh_tok),
            "created_at": datetime.now(timezone.utc),
            "expires_at": exp,
            "revoked": False,
        }
    ]
    mock_documents_db[ObjectId()] = {"user_id": user_id, "filename": "notes.pdf"}
    mock_study_db["study_1"] = {"user_id": str(user_id), "status": "Completed"}

    admin_token = create_access_token(str(admin_id))
    user_access_token = create_access_token(str(user_id))

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        # Admin cannot ban self
        self_ban = await ac.post(
            f"/api/admin/users/{admin_id}/ban",
            headers={"Authorization": f"Bearer {admin_token}"},
        )
        assert self_ban.status_code == 400

        # Active user can access /api/auth/me before ban
        me_before = await ac.get(
            "/api/auth/me", headers={"Authorization": f"Bearer {user_access_token}"}
        )
        assert me_before.status_code == 200

        # Admin bans user
        ban_res = await ac.post(
            f"/api/admin/users/{user_id}/ban",
            headers={"Authorization": f"Bearer {admin_token}"},
        )
        assert ban_res.status_code == 200
        assert mock_users_db[user_id]["is_banned"] is True
        assert mock_users_db[user_id]["sessions"] == []
        assert len(mock_documents_db) == 1
        assert len(mock_study_db) == 1

        # Existing access token is immediately rejected
        me_after = await ac.get(
            "/api/auth/me", headers={"Authorization": f"Bearer {user_access_token}"}
        )
        assert me_after.status_code == 403
        assert me_after.json()["detail"]["error_type"] == "account_banned"

        # Existing refresh token is rejected
        ref_after = await ac.post("/api/auth/refresh", cookies={"refresh_token": refresh_tok})
        assert ref_after.status_code == 403

        # Banned user login fails with suspension message and unban_token
        login_res = await ac.post(
            "/api/auth/login",
            json={"email": "student@example.com", "password": "Password123"},
        )
        assert login_res.status_code == 403
        detail = login_res.json()["detail"]
        assert detail["error_type"] == "account_banned"
        assert (
            detail["message"]
            == "Your account has been temporarily suspended due to security reasons. Please contact the administrator to request access restoration."
        )
        assert "unban_token" in detail
        assert "access_token" not in login_res.json()


@pytest.mark.asyncio
async def test_unban_request_workflow_approve_reject_and_manual_unban():
    admin_id = _seed_admin()
    user_id = _seed_user(is_banned=True)
    active_user_id = _seed_user(name="Active User", email="active@example.com", is_banned=False)

    admin_token = create_access_token(str(admin_id))
    active_user_token = create_access_token(str(active_user_id))
    headers_admin = {"Authorization": f"Bearer {admin_token}"}

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        # Normal access token cannot be used on /api/unban-requests
        res_access_on_unban = await ac.post(
            "/api/unban-requests",
            headers={"Authorization": f"Bearer {active_user_token}"},
        )
        assert res_access_on_unban.status_code == 401

        # Active user even with unban_token cannot submit unban request
        active_unban_token = create_unban_token(str(active_user_id))
        res_active = await ac.post(
            "/api/unban-requests",
            headers={"Authorization": f"Bearer {active_unban_token}"},
        )
        assert res_active.status_code == 403

        # Banned user gets unban_token from login attempt
        login_res = await ac.post(
            "/api/auth/login",
            json={"email": "student@example.com", "password": "Password123"},
        )
        unban_token = login_res.json()["detail"]["unban_token"]

        # unban_token cannot access normal protected routes
        unban_headers = {"Authorization": f"Bearer {unban_token}"}
        assert (await ac.get("/api/auth/me", headers=unban_headers)).status_code == 401
        assert (await ac.get("/api/documents", headers=unban_headers)).status_code == 401
        assert (await ac.get("/api/dashboard/stats", headers=unban_headers)).status_code == 401
        assert (await ac.get("/api/account/stats", headers=unban_headers)).status_code == 401
        assert (await ac.get("/api/history", headers=unban_headers)).status_code == 401

        # Submit unban request
        req_res = await ac.post(
            "/api/unban-requests",
            headers={"Authorization": f"Bearer {unban_token}"},
        )
        assert req_res.status_code == 201
        assert (
            req_res.json()["detail"]
            == "Your unban request has been successfully submitted. Please wait for administrator approval."
        )
        req_id = req_res.json()["request"]["id"]

        # User remains banned after submitting request
        assert mock_users_db[user_id]["is_banned"] is True

        # Duplicate pending request prevented
        dup_res = await ac.post(
            "/api/unban-requests",
            headers={"Authorization": f"Bearer {unban_token}"},
        )
        assert dup_res.status_code == 409

        # Admin sees pending unban request and updated pending count in stats
        list_res = await ac.get("/api/admin/unban-requests", headers=headers_admin)
        assert list_res.status_code == 200
        assert len(list_res.json()["items"]) == 1
        assert list_res.json()["items"][0]["status"] == "Pending"

        stats_res = await ac.get("/api/admin/stats", headers=headers_admin)
        assert stats_res.status_code == 200
        assert stats_res.json()["pending_unban_requests"] == 1

        # Admin rejects request -> user remains banned
        rej_res = await ac.post(
            f"/api/admin/unban-requests/{req_id}/reject", headers=headers_admin
        )
        assert rej_res.status_code == 200
        assert mock_users_db[user_id]["is_banned"] is True
        stored_req = next(iter(mock_unban_db.values()))
        assert stored_req["status"] == "Rejected"
        assert stored_req["decision_date"] is not None

        # Rate limit blocks immediate re-submission
        spam_res = await ac.post(
            "/api/unban-requests",
            headers={"Authorization": f"Bearer {unban_token}"},
        )
        assert spam_res.status_code == 429

        # After cooldown expires, user can submit another request and admin approves it
        with patch.object(settings, "unban_request_cooldown_seconds", 0):
            req2_res = await ac.post(
                "/api/unban-requests",
                headers={"Authorization": f"Bearer {unban_token}"},
            )
            assert req2_res.status_code == 201
            req2_id = req2_res.json()["request"]["id"]

        app_res = await ac.post(
            f"/api/admin/unban-requests/{req2_id}/approve", headers=headers_admin
        )
        assert app_res.status_code == 200
        assert mock_users_db[user_id]["is_banned"] is False

        # User can now log in again
        login_ok = await ac.post(
            "/api/auth/login",
            json={"email": "student@example.com", "password": "Password123"},
        )
        assert login_ok.status_code == 200
        assert "access_token" in login_ok.json()

        # Manual unban resolves stale pending requests consistently
        await ac.post(f"/api/admin/users/{user_id}/ban", headers=headers_admin)
        login_banned = await ac.post(
            "/api/auth/login",
            json={"email": "student@example.com", "password": "Password123"},
        )
        unban_token_2 = login_banned.json()["detail"]["unban_token"]
        with patch.object(settings, "unban_request_cooldown_seconds", 0):
            req3_res = await ac.post(
                "/api/unban-requests",
                headers={"Authorization": f"Bearer {unban_token_2}"},
            )
            assert req3_res.status_code == 201
            req3_id = req3_res.json()["request"]["id"]

        manual_unban = await ac.post(
            f"/api/admin/users/{user_id}/unban", headers=headers_admin
        )
        assert manual_unban.status_code == 200
        assert mock_users_db[user_id]["is_banned"] is False
        assert mock_unban_db[ObjectId(req3_id)]["status"] == "Approved"


@pytest.mark.asyncio
async def test_permanent_delete_user_and_self_delete_protection():
    admin_id = _seed_admin()
    user_id = _seed_user()
    mock_documents_db[ObjectId()] = {"user_id": user_id, "filename": "doc.pdf"}
    mock_study_db["s1"] = {"user_id": str(user_id), "status": "Completed"}
    mock_question_db["q1"] = {"user_id": str(user_id), "status": "Completed"}
    mock_unban_db[ObjectId()] = {
        "user_id": str(user_id),
        "user_name": "Student One",
        "user_email": "student@example.com",
        "request_date": datetime.now(timezone.utc),
        "status": "Pending",
    }

    admin_token = create_access_token(str(admin_id))
    headers_admin = {"Authorization": f"Bearer {admin_token}"}

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        # Admin cannot delete self
        self_del = await ac.delete(
            f"/api/admin/users/{admin_id}", headers=headers_admin
        )
        assert self_del.status_code == 400

        # Admin permanently deletes user
        del_res = await ac.delete(
            f"/api/admin/users/{user_id}", headers=headers_admin
        )
        assert del_res.status_code == 200
        assert user_id not in mock_users_db
        assert len(mock_documents_db) == 0
        assert len(mock_study_db) == 0
        assert len(mock_question_db) == 0
        assert len(mock_unban_db) == 0

        # Deleted user cannot log in
        login_res = await ac.post(
            "/api/auth/login",
            json={"email": "student@example.com", "password": "Password123"},
        )
        assert login_res.status_code == 401


@pytest.mark.asyncio
async def test_admin_blocked_from_normal_user_login_and_user_apis():
    admin_id = _seed_admin()
    # Also seed a second admin with a non-default email to verify role-based (not email-only) check
    other_admin_id = ObjectId()
    now = datetime.now(timezone.utc)
    mock_users_db[other_admin_id] = {
        "name": "Second Admin",
        "email": "ops@example.com",
        "password_hash": get_password_hash("AdminPass123"),
        "role": "admin",
        "is_banned": False,
        "email_verified": True,
        "preferences": {"theme": "light", "fontSize": "Medium"},
        "sessions": [],
        "created_at": now,
        "updated_at": now,
    }
    user_id = _seed_user()

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        # 1. Admin + correct password on normal user login -> blocked with exact message, no session/token
        res_admin_user_login = await ac.post(
            "/api/auth/login",
            json={"email": "admin@gmail.com", "password": "admin@1234"},
        )
        assert res_admin_user_login.status_code == 403
        detail = res_admin_user_login.json()["detail"]
        assert detail["error_type"] == "admin_login_restricted"
        assert (
            detail["message"]
            == "This account is reserved for administrator access. Please use the Admin Portal to sign in."
        )
        assert "access_token" not in res_admin_user_login.json()
        assert "refresh_token" not in res_admin_user_login.cookies
        assert mock_users_db[admin_id]["sessions"] == []

        # Role-based check also blocks non-admin@gmail.com admin accounts on /api/auth/login
        res_other_admin = await ac.post(
            "/api/auth/login",
            json={"email": "ops@example.com", "password": "AdminPass123"},
        )
        assert res_other_admin.status_code == 403
        assert mock_users_db[other_admin_id]["sessions"] == []

        # 2. Admin + correct password on /api/admin/login -> succeeds & /api/auth/me + refresh + logout work
        res_admin_portal = await ac.post(
            "/api/admin/login",
            json={"email": "admin@gmail.com", "password": "admin@1234"},
        )
        assert res_admin_portal.status_code == 200
        admin_token = res_admin_portal.json()["access_token"]
        admin_refresh = res_admin_portal.cookies.get("refresh_token")
        assert admin_refresh is not None

        me_res = await ac.get(
            "/api/auth/me", headers={"Authorization": f"Bearer {admin_token}"}
        )
        assert me_res.status_code == 200
        assert me_res.json()["role"] == "admin"

        # 5. Admin accessing normal user APIs with admin credentials -> rejected (403)
        headers_admin = {"Authorization": f"Bearer {admin_token}"}
        assert (await ac.get("/api/documents", headers=headers_admin)).status_code == 403
        assert (await ac.get("/api/dashboard/stats", headers=headers_admin)).status_code == 403
        assert (await ac.get("/api/account/stats", headers=headers_admin)).status_code == 403
        assert (await ac.get("/api/history", headers=headers_admin)).status_code == 403

        # Admin session persistence via /api/auth/refresh and /api/auth/logout still work
        refresh_res = await ac.post(
            "/api/auth/refresh", cookies={"refresh_token": admin_refresh}
        )
        assert refresh_res.status_code == 200
        new_refresh = refresh_res.cookies.get("refresh_token")
        logout_res = await ac.post(
            "/api/auth/logout", cookies={"refresh_token": new_refresh}
        )
        assert logout_res.status_code == 200

        # 3. Normal registered user + correct password on normal login -> succeeds
        res_user_login = await ac.post(
            "/api/auth/login",
            json={"email": "student@example.com", "password": "Password123"},
        )
        assert res_user_login.status_code == 200
        assert "access_token" in res_user_login.json()

        # 4. Normal user attempting admin login -> rejected
        res_user_on_admin = await ac.post(
            "/api/admin/login",
            json={"email": "student@example.com", "password": "Password123"},
        )
        assert res_user_on_admin.status_code == 403

