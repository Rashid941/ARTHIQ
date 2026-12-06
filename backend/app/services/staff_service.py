
import hashlib
import secrets

from datetime import datetime, timedelta, timezone

from bson import ObjectId
from pymongo.errors import DuplicateKeyError
from pwdlib import PasswordHash

from app.core.permissions import BusinessRole


password_hash = PasswordHash.recommended()

INVITATION_EXPIRY_DAYS = 7


# ============================================================
# DATETIME HELPERS
# ============================================================

def utc_now() -> datetime:
    """Return current timezone-aware UTC datetime."""
    return datetime.now(timezone.utc)


def ensure_utc_aware(value: datetime) -> datetime:
    """
    MongoDB/PyMongo may return naive UTC datetimes.
    Convert them into timezone-aware UTC datetimes
    before performing Python datetime comparisons.
    """
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)

    return value.astimezone(timezone.utc)


# ============================================================
# INVITATION TOKEN HELPERS
# ============================================================

def hash_invitation_token(token: str) -> str:
    """Hash invitation token before storing it in MongoDB."""
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


# ============================================================
# CREATE STAFF INVITATION
# ============================================================

def create_staff_invitation(
    database,
    business_id: ObjectId,
    inviter_id: ObjectId,
    email: str,
    role: str,
):
    """Create a secure staff invitation."""

    if role not in {
        BusinessRole.MANAGER.value,
        BusinessRole.STAFF.value,
        BusinessRole.VIEWER.value,
    }:
        raise ValueError("Invalid staff role.")

    normalized_email = email.strip().lower()
    now = utc_now()

    # Check whether the invited user already exists.
    existing_user = database.users.find_one({
        "email_normalized": normalized_email
    })

    if existing_user:
        existing_membership = database.business_memberships.find_one({
            "business_id": business_id,
            "user_id": existing_user["_id"],
            "$or": [
                {"status": "active"},
                {"is_active": True},
            ],
        })

        if existing_membership:
            raise ValueError(
                "This user is already a member of the business."
            )

    # Prevent duplicate pending invitations.
    pending_invitation = database.staff_invitations.find_one({
        "business_id": business_id,
        "email_normalized": normalized_email,
        "status": "pending",
        "expires_at": {"$gt": now},
    })

    if pending_invitation:
        raise ValueError(
            "A pending invitation already exists for this email."
        )

    # Generate a secure random invitation token.
    raw_token = secrets.token_urlsafe(32)

    token_hash = hash_invitation_token(raw_token)

    expires_at = now + timedelta(
        days=INVITATION_EXPIRY_DAYS
    )

    invitation = {
        "business_id": business_id,
        "invited_by": inviter_id,
        "email": normalized_email,
        "email_normalized": normalized_email,
        "role": role,
        "token_hash": token_hash,
        "status": "pending",
        "created_at": now,
        "expires_at": expires_at,
        "accepted_at": None,
        "accepted_by": None,
    }

    result = database.staff_invitations.insert_one(invitation)

    return {
        "invitation_id": str(result.inserted_id),
        "email": normalized_email,
        "role": role,
        "expires_at": expires_at,
        "invitation_token": raw_token,
    }


# ============================================================
# VALIDATE INVITATION
# ============================================================

def _get_valid_invitation(database, token: str):
    """Find a pending, non-expired invitation."""

    token_hash = hash_invitation_token(token)

    invitation = database.staff_invitations.find_one({
        "token_hash": token_hash,
        "status": "pending",
    })

    if not invitation:
        raise ValueError(
            "Invalid or already-used invitation."
        )

    # IMPORTANT:
    # MongoDB may return a timezone-naive datetime.
    # Normalize it before comparing with utc_now().
    expires_at = ensure_utc_aware(
        invitation["expires_at"]
    )

    current_time = utc_now()

    if expires_at <= current_time:

        database.staff_invitations.update_one(
            {
                "_id": invitation["_id"],
                "status": "pending",
            },
            {
                "$set": {
                    "status": "expired",
                }
            },
        )

        raise ValueError(
            "This invitation has expired."
        )

    return invitation


# ============================================================
# MEMBERSHIP HELPERS
# ============================================================

def _create_membership(
    database,
    invitation,
    user_id: ObjectId,
):
    """Create an active membership from an invitation."""

    membership = {
        "business_id": invitation["business_id"],
        "user_id": user_id,
        "role": invitation["role"],
        "status": "active",
        "is_active": True,
        "created_at": utc_now(),
        "invited_by": invitation["invited_by"],
    }

    result = database.business_memberships.insert_one(
        membership
    )

    return result.inserted_id


def _mark_invitation_accepted(
    database,
    invitation,
    user_id: ObjectId,
):
    """
    Atomically mark a pending, non-expired invitation
    as accepted.

    Only one request can successfully change its status.
    """

    result = database.staff_invitations.update_one(
        {
            "_id": invitation["_id"],
            "status": "pending",
            "expires_at": {"$gt": utc_now()},
        },
        {
            "$set": {
                "status": "accepted",
                "accepted_at": utc_now(),
                "accepted_by": user_id,
            }
        },
    )

    return result.modified_count == 1


# ============================================================
# ACCEPT INVITATION - NEW ACCOUNT
# ============================================================

def accept_invitation_with_new_account(
    database,
    token: str,
    full_name: str,
    password: str,
):
    """
    Create a new ARTHIQ user and join the invited business.

    This does NOT create a new business.
    """

    invitation = _get_valid_invitation(
        database,
        token,
    )

    email = invitation["email_normalized"]

    # Prevent duplicate user accounts.
    if database.users.find_one({
        "email_normalized": email
    }):
        raise ValueError(
            "An account with this email already exists. "
            "Please log in and accept the invitation "
            "using your existing account."
        )

    user_id = None
    membership_id = None

    user_document = {
        "full_name": full_name.strip(),
        "email": email,
        "email_normalized": email,
        "password_hash": password_hash.hash(password),
        "is_active": True,
        "created_at": utc_now(),
    }

    try:

        # 1. Create user account.
        user_result = database.users.insert_one(
            user_document
        )

        user_id = user_result.inserted_id

        # 2. Create business membership.
        membership_id = _create_membership(
            database,
            invitation,
            user_id,
        )

        # 3. Mark invitation as accepted.
        accepted = _mark_invitation_accepted(
            database,
            invitation,
            user_id,
        )

        if not accepted:
            raise ValueError(
                "Invitation could not be accepted. "
                "It may have expired or already been used."
            )

    except Exception:

        # Compensating cleanup if any step fails.
        if membership_id is not None:
            database.business_memberships.delete_one({
                "_id": membership_id
            })

        if user_id is not None:
            database.users.delete_one({
                "_id": user_id
            })

        raise

    return {
        "message": "Invitation accepted successfully.",
        "user_id": str(user_id),
        "business_id": str(invitation["business_id"]),
        "role": invitation["role"],
    }


# ============================================================
# ACCEPT INVITATION - EXISTING ACCOUNT
# ============================================================

def accept_invitation_with_existing_account(
    database,
    token: str,
    user_id: ObjectId,
    user_email: str,
):
    """Allow an existing authenticated user to join a business."""

    invitation = _get_valid_invitation(
        database,
        token,
    )

    normalized_email = user_email.strip().lower()

    # Invitation must belong to the authenticated user's email.
    if normalized_email != invitation["email_normalized"]:
        raise ValueError(
            "This invitation was sent to a different email address."
        )

    # Verify active user account.
    user = database.users.find_one({
        "_id": user_id,
        "is_active": True,
    })

    if not user:
        raise ValueError(
            "Active user account not found."
        )

    existing_membership = database.business_memberships.find_one({
        "business_id": invitation["business_id"],
        "user_id": user_id,
    })

    membership_id = None
    membership_was_created = False
    previous_membership = None

    try:

        if existing_membership:

            is_active = (
                existing_membership.get("status") == "active"
                or existing_membership.get("is_active") is True
            )

            if is_active:
                raise ValueError(
                    "You are already a member of this business."
                )

            # Save existing state for rollback.
            previous_membership = {
                "role": existing_membership.get("role"),
                "status": existing_membership.get("status"),
                "is_active": existing_membership.get("is_active"),
            }

            # Reactivate previously inactive membership.
            database.business_memberships.update_one(
                {
                    "_id": existing_membership["_id"],
                    "$or": [
                        {"status": {"$ne": "active"}},
                        {"is_active": {"$ne": True}},
                    ],
                },
                {
                    "$set": {
                        "role": invitation["role"],
                        "status": "active",
                        "is_active": True,
                        "updated_at": utc_now(),
                    }
                },
            )

            membership_id = existing_membership["_id"]

        else:

            # Create a new membership.
            membership_id = _create_membership(
                database,
                invitation,
                user_id,
            )

            membership_was_created = True

        # Mark invitation accepted.
        accepted = _mark_invitation_accepted(
            database,
            invitation,
            user_id,
        )

        if not accepted:
            raise ValueError(
                "Invitation could not be accepted. "
                "It may have expired or already been used."
            )

    except Exception:

        # Roll back newly created membership.
        if membership_was_created and membership_id is not None:

            database.business_memberships.delete_one({
                "_id": membership_id
            })

        # Restore previous membership state.
        elif previous_membership is not None and membership_id is not None:

            database.business_memberships.update_one(
                {"_id": membership_id},
                {
                    "$set": {
                        **previous_membership,
                        "updated_at": utc_now(),
                    }
                },
            )

        raise

    return {
        "message": "Invitation accepted successfully.",
        "user_id": str(user_id),
        "business_id": str(invitation["business_id"]),
        "role": invitation["role"],
    }
