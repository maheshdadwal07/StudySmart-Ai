from datetime import datetime, timezone
from app.config import settings
from app.database import get_database
from app.security import get_password_hash


async def ensure_initial_admin() -> None:
    """Create the initial administrator account from env vars if it does not exist."""
    admin_email = (settings.admin_email or "").lower().strip()
    admin_password = settings.admin_password or ""

    if not admin_email or not admin_password:
        return

    db = get_database()
    existing = await db.users.find_one({"email": admin_email})
    if existing:
        return

    now = datetime.now(timezone.utc)
    admin_doc = {
        "name": (settings.admin_name or "Administrator").strip(),
        "email": admin_email,
        "password_hash": get_password_hash(admin_password),
        "role": "admin",
        "is_banned": False,
        "email_verified": True,
        "profile": {
            "phone": "",
            "location": "",
            "university": "",
            "field": "",
            "level": "",
            "goal": "",
            "bio": "",
        },
        "preferences": {"theme": "light", "fontSize": "Medium"},
        "sessions": [],
        "created_at": now,
        "updated_at": now,
    }
    await db.users.insert_one(admin_doc)
    print(f"Initialized admin account for {admin_email}.")
