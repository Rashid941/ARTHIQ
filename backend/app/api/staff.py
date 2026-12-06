
from datetime import datetime, timezone

from bson import ObjectId
from fastapi import APIRouter, Depends, HTTPException, status

from app.core.database import get_database
from app.core.permissions import (
    require_permission,
    GRANTABLE_PERMISSIONS,
    get_effective_permissions,
)
from app.api.auth import get_current_user_id

from app.schemas.staff import (
    StaffInviteRequest,
    StaffInviteResponse,
    AcceptNewStaffInvitationRequest,
    AcceptExistingStaffInvitationRequest,
    StaffRoleUpdateRequest,
    StaffPermissionsUpdateRequest,
)

from app.services.staff_service import (
    create_staff_invitation,
    accept_invitation_with_new_account,
    accept_invitation_with_existing_account,
)


router = APIRouter(prefix="/staff", tags=["Staff Management"])


def utc_now():
    return datetime.now(timezone.utc)


# ==================================================
# BUSINESS MEMBERSHIP VALIDATION
# ==================================================

def get_active_business_membership(
    database,
    business_id,
    user_id,
):
    """Verify business access and return active membership."""

    if not ObjectId.is_valid(str(business_id)):
        raise HTTPException(
            status_code=400,
            detail="Invalid business ID.",
        )

    business_object_id = ObjectId(str(business_id))

    business = database.businesses.find_one({
        "_id": business_object_id,
        "is_active": True,
    })

    if not business:
        raise HTTPException(
            status_code=404,
            detail="Business not found or inactive.",
        )

    user = database.users.find_one({
        "_id": user_id,
        "is_active": True,
    })

    if not user:
        raise HTTPException(
            status_code=401,
            detail="Active user account required.",
        )

    membership = database.business_memberships.find_one({
        "business_id": business_object_id,
        "user_id": user_id,
        "$or": [
            {"status": "active"},
            {
                "status": {"$exists": False},
                "is_active": True,
            },
        ],
    })

    if not membership:
        raise HTTPException(
            status_code=403,
            detail="You do not have access to this business.",
        )

    return membership, user


# ==================================================
# BUSINESS PERMISSION CHECK
# ==================================================

def require_business_permission(
    database,
    business_id,
    user_id,
    permission,
):
    """
    Check active membership, role and owner-granted permissions.
    """

    membership, user = get_active_business_membership(
        database,
        business_id,
        user_id,
    )

    require_permission(
        membership.get("role", ""),
        permission,
        membership.get("permissions", []),
    )

    return membership, user


# ==================================================
# SERVICE ERROR HANDLER
# ==================================================

def handle_service_error(error):
    message = str(error)

    if "already" in message.lower():
        code = status.HTTP_409_CONFLICT
    elif (
        "expired" in message.lower()
        or "invalid" in message.lower()
    ):
        code = status.HTTP_400_BAD_REQUEST
    else:
        code = status.HTTP_400_BAD_REQUEST

    raise HTTPException(
        status_code=code,
        detail=message,
    )


# ==================================================
# HELPER: GET ACTIVE TARGET MEMBERSHIP
# ==================================================

def get_active_target_membership(
    database,
    business_object_id,
    target_object_id,
):
    return database.business_memberships.find_one({
        "business_id": business_object_id,
        "user_id": target_object_id,
        "$or": [
            {"status": "active"},
            {
                "status": {"$exists": False},
                "is_active": True,
            },
        ],
    })


# ==================================================
# 1. CREATE STAFF INVITATION
# ==================================================

@router.post(
    "/businesses/{business_id}/invitations",
    response_model=StaffInviteResponse,
    status_code=status.HTTP_201_CREATED,
)
def invite_staff(
    business_id: str,
    payload: StaffInviteRequest,
    database=Depends(get_database),
    current_user_id=Depends(get_current_user_id),
):
    membership, _ = require_business_permission(
        database,
        business_id,
        current_user_id,
        "staff:invite",
    )

    # Managers cannot invite another Manager.
    if (
        membership.get("role") == "manager"
        and payload.role == "manager"
    ):
        raise HTTPException(
            status_code=403,
            detail="Managers cannot invite another Manager.",
        )

    try:
        result = create_staff_invitation(
            database=database,
            business_id=ObjectId(business_id),
            inviter_id=current_user_id,
            email=str(payload.email),
            role=payload.role,
        )

        return {
            "message": "Staff invitation created successfully.",
            **result,
        }

    except ValueError as error:
        handle_service_error(error)


# ==================================================
# 2. ACCEPT INVITATION - NEW ACCOUNT
# ==================================================

@router.post("/invitations/accept/new")
def accept_new_staff_account(
    payload: AcceptNewStaffInvitationRequest,
    database=Depends(get_database),
):
    """Create a new account using a valid staff invitation."""

    try:
        return accept_invitation_with_new_account(
            database=database,
            token=payload.token,
            full_name=payload.full_name,
            password=payload.password,
        )

    except ValueError as error:
        handle_service_error(error)


# ==================================================
# 3. ACCEPT INVITATION - EXISTING ACCOUNT
# ==================================================

@router.post("/invitations/accept")
def accept_existing_staff_account(
    payload: AcceptExistingStaffInvitationRequest,
    database=Depends(get_database),
    current_user_id=Depends(get_current_user_id),
):
    """Allow an existing authenticated user to join a business."""

    user = database.users.find_one({
        "_id": current_user_id,
        "is_active": True,
    })

    if not user:
        raise HTTPException(
            status_code=401,
            detail="Active user account required.",
        )

    try:
        return accept_invitation_with_existing_account(
            database=database,
            token=payload.token,
            user_id=current_user_id,
            user_email=user["email_normalized"],
        )

    except ValueError as error:
        handle_service_error(error)


# ==================================================
# 4. LIST BUSINESS MEMBERS
# ==================================================

@router.get("/businesses/{business_id}/members")
def list_staff_members(
    business_id: str,
    database=Depends(get_database),
    current_user_id=Depends(get_current_user_id),
):
    require_business_permission(
        database,
        business_id,
        current_user_id,
        "staff:view",
    )

    business_object_id = ObjectId(business_id)

    memberships = list(
        database.business_memberships.find({
            "business_id": business_object_id,
            "$or": [
                {"status": "active"},
                {
                    "status": {"$exists": False},
                    "is_active": True,
                },
            ],
        })
    )

    members = []

    for membership in memberships:
        user = database.users.find_one({
            "_id": membership["user_id"],
            "is_active": True,
        })

        if not user:
            continue

        members.append({
            "user_id": str(user["_id"]),
            "full_name": user.get(
                "full_name",
                user.get("owner_name", ""),
            ),
            "email": user.get("email", ""),
            "role": membership.get("role", "staff"),
            "membership_status": membership.get(
                "status",
                "active",
            ),
            "joined_at": membership.get("created_at"),
        })

    return {
        "total": len(members),
        "members": members,
    }


# ==================================================
# 5. UPDATE STAFF ROLE
# ==================================================

@router.patch(
    "/businesses/{business_id}/members/{target_user_id}/role"
)
def update_staff_role(
    business_id: str,
    target_user_id: str,
    payload: StaffRoleUpdateRequest,
    database=Depends(get_database),
    current_user_id=Depends(get_current_user_id),
):
    require_business_permission(
        database,
        business_id,
        current_user_id,
        "staff:update_role",
    )

    if not ObjectId.is_valid(target_user_id):
        raise HTTPException(
            status_code=400,
            detail="Invalid staff user ID.",
        )

    business_object_id = ObjectId(business_id)
    target_object_id = ObjectId(target_user_id)

    target_membership = get_active_target_membership(
        database,
        business_object_id,
        target_object_id,
    )

    if not target_membership:
        raise HTTPException(
            status_code=404,
            detail="Active staff membership not found.",
        )

    if target_membership.get("role") == "owner":
        raise HTTPException(
            status_code=403,
            detail="Owner role cannot be changed here.",
        )

    result = database.business_memberships.update_one(
        {"_id": target_membership["_id"]},
        {
            "$set": {
                "role": payload.role,
                "status": "active",
                "is_active": True,
                "updated_at": utc_now(),
            }
        },
    )

    if result.matched_count != 1:
        raise HTTPException(
            status_code=400,
            detail="Staff role was not changed.",
        )

    return {
        "message": "Staff role updated successfully.",
        "user_id": target_user_id,
        "new_role": payload.role,
    }


# ==================================================
# 6. GET STAFF MEMBER PERMISSIONS
# ==================================================

@router.get(
    "/businesses/{business_id}/members/{target_user_id}/permissions"
)
def get_staff_permissions(
    business_id: str,
    target_user_id: str,
    database=Depends(get_database),
    current_user_id=Depends(get_current_user_id),
):
    # Owner-only permission.
    require_business_permission(
        database,
        business_id,
        current_user_id,
        "staff:update_role",
    )

    if not ObjectId.is_valid(target_user_id):
        raise HTTPException(
            status_code=400,
            detail="Invalid staff user ID.",
        )

    business_object_id = ObjectId(business_id)
    target_object_id = ObjectId(target_user_id)

    target_membership = get_active_target_membership(
        database,
        business_object_id,
        target_object_id,
    )

    if not target_membership:
        raise HTTPException(
            status_code=404,
            detail="Active staff membership not found.",
        )

    role = target_membership.get("role", "staff")

    if role == "owner":
        raise HTTPException(
            status_code=400,
            detail="Owner permissions cannot be managed here.",
        )

    granted_permissions = sorted(
        set(target_membership.get("permissions", []))
        & GRANTABLE_PERMISSIONS
    )

    default_permissions = get_effective_permissions(
        role,
        [],
    )

    effective_permissions = get_effective_permissions(
        role,
        granted_permissions,
    )

    return {
        "user_id": target_user_id,
        "role": role,
        "default_permissions": sorted(default_permissions),
        "granted_permissions": granted_permissions,
        "effective_permissions": sorted(effective_permissions),
    }


# ==================================================
# 7. UPDATE STAFF MEMBER PERMISSIONS
# ==================================================

@router.put(
    "/businesses/{business_id}/members/{target_user_id}/permissions"
)
def update_staff_permissions(
    business_id: str,
    target_user_id: str,
    payload: StaffPermissionsUpdateRequest,
    database=Depends(get_database),
    current_user_id=Depends(get_current_user_id),
):
    # Only the owner can grant or revoke permissions.
    require_business_permission(
        database,
        business_id,
        current_user_id,
        "staff:update_role",
    )

    if not ObjectId.is_valid(target_user_id):
        raise HTTPException(
            status_code=400,
            detail="Invalid staff user ID.",
        )

    business_object_id = ObjectId(business_id)
    target_object_id = ObjectId(target_user_id)

    target_membership = get_active_target_membership(
        database,
        business_object_id,
        target_object_id,
    )

    if not target_membership:
        raise HTTPException(
            status_code=404,
            detail="Active staff membership not found.",
        )

    role = target_membership.get("role", "staff")

    if role == "owner":
        raise HTTPException(
            status_code=400,
            detail="Owner permissions cannot be modified.",
        )

    requested_permissions = set(payload.permissions)

    invalid_permissions = (
        requested_permissions - GRANTABLE_PERMISSIONS
    )

    if invalid_permissions:
        raise HTTPException(
            status_code=422,
            detail={
                "message": "One or more permissions are invalid or cannot be granted.",
                "invalid_permissions": sorted(invalid_permissions),
            },
        )

    old_permissions = sorted(
        set(target_membership.get("permissions", []))
        & GRANTABLE_PERMISSIONS
    )

    new_permissions = sorted(requested_permissions)

    now = utc_now()

    result = database.business_memberships.update_one(
        {
            "_id": target_membership["_id"],
            "business_id": business_object_id,
            "user_id": target_object_id,
        },
        {
            "$set": {
                "permissions": new_permissions,
                "updated_at": now,
            }
        },
    )

    if result.matched_count != 1:
        raise HTTPException(
            status_code=400,
            detail="Staff permissions could not be updated.",
        )

    # Record the permission change in the audit log.
    audit_logged = True

    try:
        database.audit_logs.insert_one({
            "business_id": business_object_id,
            "actor_user_id": current_user_id,
            "target_user_id": target_object_id,
            "entity_type": "business_membership",
            "entity_id": target_membership["_id"],
            "action": "staff.permissions.updated",
            "before": {
                "permissions": old_permissions,
            },
            "after": {
                "permissions": new_permissions,
            },
            "created_at": now,
        })

    except Exception:
        # Permission update has already succeeded.
        # Report audit status rather than falsely claiming it was logged.
        audit_logged = False

    updated_effective_permissions = get_effective_permissions(
        role,
        new_permissions,
    )

    return {
        "message": "Staff permissions updated successfully.",
        "user_id": target_user_id,
        "role": role,
        "granted_permissions": new_permissions,
        "effective_permissions": sorted(
            updated_effective_permissions
        ),
        "audit_logged": audit_logged,
    }


# ==================================================
# 8. REMOVE STAFF MEMBER
# ==================================================

@router.delete(
    "/businesses/{business_id}/members/{target_user_id}"
)
def remove_staff_member(
    business_id: str,
    target_user_id: str,
    database=Depends(get_database),
    current_user_id=Depends(get_current_user_id),
):
    require_business_permission(
        database,
        business_id,
        current_user_id,
        "staff:remove",
    )

    if not ObjectId.is_valid(target_user_id):
        raise HTTPException(
            status_code=400,
            detail="Invalid staff user ID.",
        )

    business_object_id = ObjectId(business_id)
    target_object_id = ObjectId(target_user_id)

    target_membership = get_active_target_membership(
        database,
        business_object_id,
        target_object_id,
    )

    if not target_membership:
        raise HTTPException(
            status_code=404,
            detail="Active staff membership not found.",
        )

    if target_membership.get("role") == "owner":
        raise HTTPException(
            status_code=403,
            detail="Business owner cannot be removed.",
        )

    result = database.business_memberships.update_one(
        {"_id": target_membership["_id"]},
        {
            "$set": {
                "status": "inactive",
                "is_active": False,
                "updated_at": utc_now(),
            }
        },
    )

    if result.matched_count != 1:
        raise HTTPException(
            status_code=400,
            detail="Staff member could not be removed.",
        )

    return {
        "message": "Staff member removed successfully.",
        "user_id": target_user_id,
    }
