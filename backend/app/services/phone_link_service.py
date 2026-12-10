from datetime import datetime, timezone

from pymongo.errors import DuplicateKeyError

from app.core.phone_numbers import normalize_e164_phone
from app.services.otp_service import request_otp, verify_otp


class PhoneLinkAccountUnavailable(ValueError):
    pass


class PhoneLinkConflict(ValueError):
    pass


def _active_user(database, user_id):
    user = database.users.find_one(
        {"_id": user_id, "is_active": True},
        {"phone": 1, "phone_verified": 1},
    )
    if not user:
        raise PhoneLinkAccountUnavailable("The authenticated account is unavailable.")
    return user


def _reject_phone_owned_by_another_account(database, phone: str, user_id) -> None:
    owner = database.users.find_one({"phone": phone}, {"_id": 1})
    if owner and owner.get("_id") != user_id:
        raise PhoneLinkConflict("This mobile number cannot be linked to this account.")


def request_phone_link_code(
    database,
    *,
    user_id,
    phone: str,
    source_ip: str | None,
    app_hash: str | None,
) -> dict:
    normalized_phone = normalize_e164_phone(phone)
    user = _active_user(database, user_id)
    _reject_phone_owned_by_another_account(database, normalized_phone, user_id)
    if user.get("phone") == normalized_phone and user.get("phone_verified") is True:
        raise PhoneLinkConflict("This mobile number is already verified on this account.")

    return request_otp(
        database,
        destination=normalized_phone,
        channel="sms",
        purpose="phone_link",
        source_ip=source_ip,
        app_hash=app_hash,
        account_id=str(user_id),
    )


def verify_phone_link_code(
    database,
    *,
    user_id,
    verification_id: str,
    phone: str,
    code: str,
) -> dict:
    normalized_phone = normalize_e164_phone(phone)
    _active_user(database, user_id)
    _reject_phone_owned_by_another_account(database, normalized_phone, user_id)

    verify_otp(
        database,
        verification_id=verification_id,
        destination=normalized_phone,
        purpose="phone_link",
        code=code,
        account_id=str(user_id),
    )

    try:
        updated = database.users.update_one(
            {"_id": user_id, "is_active": True},
            {
                "$set": {
                    "phone": normalized_phone,
                    "phone_verified": True,
                    "phone_verified_at": datetime.now(timezone.utc),
                    "updated_at": datetime.now(timezone.utc),
                }
            },
        )
    except DuplicateKeyError as error:
        raise PhoneLinkConflict("This mobile number cannot be linked to this account.") from error

    if updated.modified_count != 1:
        raise PhoneLinkAccountUnavailable("The authenticated account is unavailable.")

    return {
        "verified": True,
        "phone_verified": True,
        "phone_masked": f"***{normalized_phone[-4:]}",
    }
