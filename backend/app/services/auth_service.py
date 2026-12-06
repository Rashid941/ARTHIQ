
from datetime import datetime, timezone
from uuid import uuid4

from bson import ObjectId
from pymongo.errors import DuplicateKeyError

from app.core.database import get_database
from app.core.config import email_provider_configured
from app.core.security import (
    hash_password,
    verify_password,
)
from app.services.otp_service import consume_phone_verification_token


def utc_now():
    return datetime.now(timezone.utc)


def register_business_owner(data, database=None):
    db = database or get_database()

    email = str(data.email).strip().lower()

    # Check for an existing account.
    if db.users.find_one({"email_normalized": email}):
        raise ValueError("An account with this email already exists.")
    if db.users.find_one({"phone": data.phone, "phone_verified": True}):
        raise ValueError("An account with this verified phone number already exists. Sign in by mobile instead.")
    if not data.account_consent:
        raise ValueError("Required account consent was not accepted.")
    if not consume_phone_verification_token(db, data.phone_verification_token, data.phone):
        raise ValueError("Mobile verification expired. Request and verify a new code.")

    user_id = ObjectId()
    business_id = ObjectId()
    now = utc_now()

    user_document = {
        "_id": user_id,
        "owner_name": data.owner_name.strip(),
        "email": email,
        "email_normalized": email,
        "password_hash": hash_password(data.password),
        "phone": data.phone,
        "phone_verified": True,
        "phone_verified_at": now,
        "email_verified": False,
        "account_consent_at": now,
        "account_consent_scope": "account_creation_and_verification_messages",
        "is_active": True,
        "created_at": now,
        "updated_at": now,
    }

    business_document = {
        "_id": business_id,
        "business_name": data.business_name.strip(),
        "business_type": data.business_type.strip(),
        "owner_user_id": user_id,
        "is_active": True,
        "created_at": now,
        "updated_at": now,
    }

    membership_document = {
        "_id": ObjectId(),
        "business_id": business_id,
        "user_id": user_id,
        "role": "owner",
        "is_active": True,
        "status": "active",
        "created_at": now,
    }

    user_created = False
    business_created = False

    try:
        db.users.insert_one(user_document)
        user_created = True

        db.businesses.insert_one(business_document)
        business_created = True

        db.business_memberships.insert_one(membership_document)

    except DuplicateKeyError:
        # Compensating cleanup if a later insert fails.
        if business_created:
            db.businesses.delete_one({"_id": business_id})

        if user_created:
            db.users.delete_one({"_id": user_id})

        raise ValueError("An account with this email or verified phone number already exists.")

    except Exception:
        if business_created:
            db.businesses.delete_one({"_id": business_id})

        if user_created:
            db.users.delete_one({"_id": user_id})

        raise

    return {
        "message": "ARTHIQ account and business created successfully.",
        "user": {
            "user_id": str(user_id),
            "owner_name": user_document["owner_name"],
            "email": email,
        },
        "business": {
            "business_id": str(business_id),
            "business_name": business_document["business_name"],
            "business_type": business_document["business_type"],
            "gstin": business_document.get("gstin"),
            "role": "owner",
        },
        "user_id": str(user_id),
        "business_id": str(business_id),
        "email_verification_available": email_provider_configured(),
    }


def authenticate_user(email: str, password: str):
    db = get_database()

    normalized_email = email.strip().lower()

    user = db.users.find_one({
        "email_normalized": normalized_email
    })

    if not user or not verify_password(
        password,
        user.get("password_hash", "")
    ):
        raise ValueError("Invalid email or password.")

    if not user.get("is_active", False):
        raise ValueError("This account is inactive.")

    if user.get("email_verified") is False and email_provider_configured():
        raise ValueError("Verify your email address before signing in by email, or use mobile sign-in.")

    return {
        "user_id": str(user["_id"]),
    }


def get_user_profile(user_id: ObjectId):
    db = get_database()

    user = db.users.find_one({
        "_id": user_id,
        "is_active": True,
    }, {
        "owner_name": 1,
        "full_name": 1,
        "email": 1,
        "phone": 1,
        "email_verified": 1,
        "phone_verified": 1,
    })

    if not user:
        return None

    memberships = list(
        db.business_memberships.find({
            "user_id": user_id,
            "is_active": True,
        })
    )

    businesses = []

    for membership in memberships:
        business = db.businesses.find_one({
            "_id": membership["business_id"],
            "is_active": True,
        })

        if business:
            businesses.append({
                "business_id": str(business["_id"]),
                "business_name": business["business_name"],
                "business_type": business["business_type"],
                "gstin": business.get("gstin"),
                "gst_supplier_state_code": business.get("gst_supplier_state_code"),
                "gst_supplier_state_confirmed": bool(
                    business.get("gst_supplier_state_confirmed", False)
                ),
                "sales_targets": business.get("sales_targets") or {},
                "is_active": True,
                "role": membership["role"],
            })

    phone = user.get("phone")
    return {
        "user_id": str(user["_id"]),
        "owner_name": user.get("owner_name") or user.get("full_name", ""),
        "email": user["email"],
        "email_verified": user.get("email_verified") if isinstance(user.get("email_verified"), bool) else None,
        "phone_verified": user.get("phone_verified") if isinstance(user.get("phone_verified"), bool) else None,
        "phone_masked": f"***{phone[-4:]}" if isinstance(phone, str) and len(phone) >= 4 else None,
        "businesses": businesses,
    }
