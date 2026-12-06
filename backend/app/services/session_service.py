import hashlib
import secrets
from datetime import datetime, timedelta, timezone

from bson import ObjectId

from app.core.config import settings
from app.core.security import create_access_token


def hash_refresh_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def create_auth_session(database, user_id: ObjectId, remember_me: bool = False) -> dict:
    if not isinstance(user_id, ObjectId):
        raise ValueError("Invalid user ID.")

    now = datetime.now(timezone.utc)
    session_id = secrets.token_urlsafe(24)
    refresh_token = secrets.token_urlsafe(48)
    if remember_me:
        lifetime = timedelta(days=max(1, settings.AUTH_REFRESH_TOKEN_EXPIRE_DAYS))
    else:
        lifetime = timedelta(hours=max(1, settings.AUTH_UNREMEMBERED_SESSION_HOURS))
    expires_at = now + lifetime

    database.auth_sessions.insert_one({
        "_id": session_id,
        "user_id": user_id,
        "refresh_token_hash": hash_refresh_token(refresh_token),
        "remember_me": bool(remember_me),
        "created_at": now,
        "expires_at": expires_at,
        "revoked_at": None,
    })
    access_token, access_expires_in = create_access_token(str(user_id), session_id=session_id)
    return {
        "access_token": access_token,
        "refresh_token": refresh_token,
        "token_type": "bearer",
        "expires_in": access_expires_in,
        "refresh_expires_in": int(lifetime.total_seconds()),
        "remember_me": bool(remember_me),
    }


def renew_auth_session(database, refresh_token: str) -> dict:
    if not refresh_token:
        raise ValueError("Refresh session is unavailable.")

    now = datetime.now(timezone.utc)
    old = database.auth_sessions.find_one({
        "refresh_token_hash": hash_refresh_token(refresh_token),
        "revoked_at": None,
        "expires_at": {"$gt": now},
    })
    if not old:
        raise ValueError("Session expired or revoked. Please sign in again.")

    updated = database.auth_sessions.update_one(
        {
            "_id": old["_id"],
            "refresh_token_hash": hash_refresh_token(refresh_token),
            "revoked_at": None,
            "expires_at": {"$gt": now},
        },
        {"$set": {"revoked_at": now, "rotated_at": now}},
    )
    if updated.modified_count != 1:
        raise ValueError("Session was already renewed or revoked. Please sign in again.")

    return create_auth_session(database, old["user_id"], bool(old.get("remember_me")))


def revoke_auth_session(database, *, refresh_token: str | None = None, session_id: str | None = None, user_id: ObjectId | None = None) -> bool:
    now = datetime.now(timezone.utc)
    query = {"revoked_at": None}
    if refresh_token:
        query["refresh_token_hash"] = hash_refresh_token(refresh_token)
    elif session_id:
        query["_id"] = session_id
    else:
        return False
    if user_id is not None:
        query["user_id"] = user_id
    result = database.auth_sessions.update_one(query, {"$set": {"revoked_at": now}})
    return result.modified_count == 1


def revoke_user_sessions(database, user_id: ObjectId) -> int:
    result = database.auth_sessions.update_many(
        {"user_id": user_id, "revoked_at": None},
        {"$set": {"revoked_at": datetime.now(timezone.utc)}},
    )
    return result.modified_count


def auth_session_is_active(database, session_id: str, user_id: ObjectId) -> bool:
    now = datetime.now(timezone.utc)
    return database.auth_sessions.find_one({
        "_id": session_id,
        "user_id": user_id,
        "revoked_at": None,
        "expires_at": {"$gt": now},
    }, {"_id": 1}) is not None
