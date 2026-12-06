
from enum import Enum

from fastapi import HTTPException, status


class BusinessRole(str, Enum):
    OWNER = "owner"
    MANAGER = "manager"
    STAFF = "staff"
    VIEWER = "viewer"


# Permissions available in ARTHIQ.
ALL_PERMISSIONS = {
    "business:view",
    "business:update",

    "staff:view",
    "staff:invite",
    "staff:update_role",
    "staff:remove",

    "products:view",
    "products:create",
    "products:update",
    "products:delete",

    "inventory:view",
    "inventory:manage",

    "sales:view",
    "sales:create",
    "sales:update",
    "sales:delete",
    "sales:cancel",
    "sales:return",

    "reports:view",

    "pricing:view",
    "pricing:manage",
    "sales:record_payment",
}


# Owner-only permissions.
# These cannot be delegated to Manager, Staff or Viewer.
OWNER_ONLY_PERMISSIONS = {
    "business:update",
    "staff:update_role",
    "staff:remove",
}


# Default permissions for each business role.
ROLE_PERMISSIONS = {
    BusinessRole.OWNER: ALL_PERMISSIONS,

    BusinessRole.MANAGER: {
        "business:view",
        "staff:view",

        "products:view",

        "inventory:view",

        "sales:view",
        "sales:create",
        "sales:cancel",
        "sales:return",

        "reports:view",

        "pricing:view",
        "sales:record_payment",
    },

    BusinessRole.STAFF: {
        "business:view",
        "products:view",
        "inventory:view",
        "sales:view",
    },

    BusinessRole.VIEWER: {
        "business:view",
        "products:view",
        "inventory:view",
        "sales:view",
        "reports:view",
    },
}


# Permissions that an owner can delegate.
GRANTABLE_PERMISSIONS = (
    ALL_PERMISSIONS - OWNER_ONLY_PERMISSIONS
)


def get_effective_permissions(
    role: str,
    granted_permissions=None,
) -> set:
    """
    Combines role defaults with owner-granted permissions.

    Owner always receives full access.
    Invalid roles receive no permissions.
    """

    try:
        business_role = BusinessRole(role)
    except ValueError:
        return set()

    if business_role == BusinessRole.OWNER:
        return set(ALL_PERMISSIONS)

    effective_permissions = set(
        ROLE_PERMISSIONS.get(business_role, set())
    )

    if granted_permissions:
        valid_grants = (
            set(granted_permissions)
            & GRANTABLE_PERMISSIONS
        )

        effective_permissions.update(valid_grants)

    return effective_permissions


def has_permission(
    role: str,
    permission: str,
    granted_permissions=None,
) -> bool:

    effective_permissions = get_effective_permissions(
        role,
        granted_permissions,
    )

    return permission in effective_permissions


def require_permission(
    role: str,
    permission: str,
    granted_permissions=None,
):
    """
    Raises HTTP 403 when the user lacks permission.
    """

    if not has_permission(
        role,
        permission,
        granted_permissions,
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=(
                "You do not have permission to perform this action. "
                "Please contact your business owner."
            ),
        )
