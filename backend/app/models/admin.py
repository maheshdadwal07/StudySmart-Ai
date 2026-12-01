from datetime import datetime
from typing import List, Optional
from pydantic import BaseModel, EmailStr


class AdminUserItem(BaseModel):
    id: str
    name: str
    email: EmailStr
    role: str = "user"
    is_banned: bool = False
    email_verified: bool = False
    created_at: Optional[datetime] = None


class AdminUsersResponse(BaseModel):
    items: List[AdminUserItem]
    total: int


class AdminStatsResponse(BaseModel):
    total_users: int
    active_users: int
    banned_users: int
    pending_unban_requests: int


class UnbanRequestItem(BaseModel):
    id: str
    user_id: str
    user_name: str
    user_email: EmailStr
    request_date: datetime
    status: str
    decision_date: Optional[datetime] = None


class UnbanRequestsResponse(BaseModel):
    items: List[UnbanRequestItem]
    total: int
