from datetime import datetime
from typing import Literal

from pydantic import BaseModel, EmailStr, Field


StaffRole = Literal["manager", "staff", "viewer"]


class StaffInviteRequest(BaseModel):
    email: EmailStr
    role: StaffRole = "staff"


class StaffInviteResponse(BaseModel):
    message: str
    invitation_id: str
    email: EmailStr
    role: StaffRole
    expires_at: datetime

    # Development only: returned until email delivery is implemented.
    invitation_token: str


class AcceptNewStaffInvitationRequest(BaseModel):
    token: str = Field(min_length=32)
    full_name: str = Field(min_length=2, max_length=100)
    password: str = Field(min_length=8, max_length=128)


class AcceptExistingStaffInvitationRequest(BaseModel):
    token: str = Field(min_length=32)


class StaffRoleUpdateRequest(BaseModel):
    role: StaffRole


class StaffMemberResponse(BaseModel):
    user_id: str
    full_name: str
    email: EmailStr
    role: StaffRole
    membership_status: str
    joined_at: datetime | None = None


class StaffInvitationResponse(BaseModel):
    invitation_id: str
    email: EmailStr
    role: StaffRole
    status: str
    expires_at: datetime
    created_at: datetime

class StaffPermissionsUpdateRequest(BaseModel):
    permissions: list[str] = Field(default_factory=list)