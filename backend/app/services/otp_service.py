import base64
import hashlib
import hmac
import json
import re
import secrets
import smtplib
import ssl
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from email.message import EmailMessage

from pymongo import ASCENDING, ReturnDocument
from pymongo.errors import DuplicateKeyError

from app.core.config import (
    email_provider_configured,
    settings,
    sms_provider_configured,
)


class OtpProviderNotConfigured(RuntimeError):
    pass


class OtpDeliveryFailed(RuntimeError):
    def __init__(
        self,
        message: str,
        *,
        provider_http_status: int | None = None,
        provider_error_code: int | None = None,
    ):
        super().__init__(message)
        self.provider_http_status = provider_http_status
        self.provider_error_code = provider_error_code


class OtpRateLimited(RuntimeError):
    def __init__(
        self,
        message: str,
        *,
        provider_http_status: int | None = None,
        provider_error_code: int | None = None,
    ):
        super().__init__(message)
        self.provider_http_status = provider_http_status
        self.provider_error_code = provider_error_code


class _TwilioVerifyRejected(RuntimeError):
    def __init__(self, http_status: int, error_code: int | None = None):
        super().__init__("The SMS verification provider rejected the request.")
        self.http_status = http_status
        self.error_code = error_code


def _twilio_error_code(error: urllib.error.HTTPError) -> int | None:
    try:
        response = json.loads(error.read().decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError, OSError):
        return None
    if not isinstance(response, dict):
        return None
    value = response.get("code")
    if type(value) is int and 0 <= value <= 999999:
        return value
    if isinstance(value, str) and re.fullmatch(r"[0-9]{1,6}", value):
        return int(value)
    return None


def _provider_error_fields(error: Exception) -> dict[str, int]:
    fields: dict[str, int] = {}
    http_status = getattr(error, "provider_http_status", None)
    error_code = getattr(error, "provider_error_code", None)
    if isinstance(http_status, int):
        fields["provider_http_status"] = http_status
    if isinstance(error_code, int):
        fields["provider_error_code"] = error_code
    return fields


def _destination_digest(destination: str) -> str:
    return hmac.new(
        settings.JWT_SECRET_KEY.encode("utf-8"),
        ("auth-destination:" + destination.strip().lower()).encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()


def _rate_limit_namespace(scope: str, key: str) -> str:
    return _destination_digest(f"auth-otp-rate-limit:{scope}:{key}")


def _reserve_rate_limit_slot(
    database,
    *,
    namespace: str,
    limit: int,
    now: datetime,
    expires_at: datetime,
    request_id: str,
) -> str | None:
    if limit <= 0:
        return None

    collection = database.auth_otp_rate_limit_slots
    overflow_slots = collection.count_documents({
        "namespace": namespace,
        "slot_index": {"$gte": limit},
        "expires_at": {"$gt": now},
    })
    available_slots = limit - overflow_slots
    if available_slots <= 0:
        return None

    slot_ids = [f"{namespace}:{index}" for index in range(available_slots)]
    query = {"_id": {"$in": slot_ids}, "expires_at": {"$lte": now}}
    update = {"$set": {"expires_at": expires_at, "reservation_id": request_id}}
    reservation = collection.find_one_and_update(
        query,
        update,
        sort=[("expires_at", ASCENDING), ("slot_index", ASCENDING)],
        return_document=ReturnDocument.AFTER,
    )
    if reservation:
        return reservation["_id"]

    existing_slots = collection.count_documents({"_id": {"$in": slot_ids}})
    if existing_slots < limit:
        for slot_id in slot_ids:
            try:
                collection.update_one(
                    {"_id": slot_id},
                    {
                        "$setOnInsert": {
                            "expires_at": now,
                            "namespace": namespace,
                            "slot_index": int(slot_id.rsplit(":", 1)[1]),
                        },
                    },
                    upsert=True,
                )
            except DuplicateKeyError:
                pass
        reservation = collection.find_one_and_update(
            query,
            update,
            sort=[("expires_at", ASCENDING), ("slot_index", ASCENDING)],
            return_document=ReturnDocument.AFTER,
        )
        if reservation:
            return reservation["_id"]
    return None


def _release_rate_limit_slots(
    database,
    slot_ids: list[str],
    *,
    request_id: str,
    now: datetime,
) -> None:
    for slot_id in slot_ids:
        database.auth_otp_rate_limit_slots.update_one(
            {"_id": slot_id, "reservation_id": request_id},
            {
                "$set": {"expires_at": now},
                "$unset": {"reservation_id": ""},
            },
        )


def _code_digest(challenge_id: str, code: str) -> str:
    return hmac.new(
        settings.JWT_SECRET_KEY.encode("utf-8"),
        f"{challenge_id}:{code}".encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()


def _twilio_verify_request(resource: str, payload: dict[str, str]) -> dict:
    if not sms_provider_configured():
        raise OtpProviderNotConfigured(
            "SMS verification is unavailable because the Twilio Verify provider is not configured."
        )

    account_sid = settings.TWILIO_ACCOUNT_SID
    service_sid = settings.TWILIO_VERIFY_SERVICE_SID
    endpoint = (
        f"https://verify.twilio.com/v2/Services/{service_sid}/{resource}"
    )
    body = urllib.parse.urlencode(payload).encode("utf-8")
    credentials = base64.b64encode(
        f"{account_sid}:{settings.TWILIO_AUTH_TOKEN}".encode("utf-8")
    ).decode("ascii")
    request = urllib.request.Request(
        endpoint,
        data=body,
        headers={
            "Authorization": f"Basic {credentials}",
            "Content-Type": "application/x-www-form-urlencoded",
            "Accept": "application/json",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(request, timeout=15) as response:
            if response.status < 200 or response.status >= 300:
                raise OtpDeliveryFailed("The SMS verification provider did not accept the request.")
            result = json.loads(response.read().decode("utf-8"))
            if not isinstance(result, dict):
                raise OtpDeliveryFailed("The SMS verification provider returned an invalid response.")
            return result
    except urllib.error.HTTPError as error:
        provider_error_code = _twilio_error_code(error)
        if error.code == 429:
            raise OtpRateLimited(
                "Too many verification attempts. Try again later.",
                provider_http_status=error.code,
                provider_error_code=provider_error_code,
            ) from error
        if error.code in (400, 404, 410):
            raise _TwilioVerifyRejected(error.code, provider_error_code) from error
        raise OtpDeliveryFailed(
            "The SMS verification provider could not process the request.",
            provider_http_status=error.code,
            provider_error_code=provider_error_code,
        ) from error
    except (urllib.error.URLError, TimeoutError, OSError, json.JSONDecodeError) as error:
        raise OtpDeliveryFailed("The SMS verification provider could not be reached.") from error


def _start_twilio_verification(destination: str, app_hash: str | None) -> str | None:
    payload = {"To": destination, "Channel": "sms"}
    if app_hash:
        payload["AppHash"] = app_hash
    try:
        result = _twilio_verify_request("Verifications", payload)
    except _TwilioVerifyRejected as error:
        raise OtpDeliveryFailed(
            "The SMS verification provider rejected the request.",
            provider_http_status=error.http_status,
            provider_error_code=error.error_code,
        ) from error
    if result.get("status") != "pending":
        raise OtpDeliveryFailed("The SMS verification provider did not accept the request.")
    sid = result.get("sid")
    return sid if isinstance(sid, str) and re.fullmatch(r"VE[0-9a-fA-F]{32}", sid) else None


def _check_twilio_verification(destination: str, code: str) -> bool:
    try:
        result = _twilio_verify_request(
            "VerificationCheck",
            {"To": destination, "Code": code},
        )
    except _TwilioVerifyRejected:
        return False
    return result.get("status") == "approved"


def _send_email(to_address: str, subject: str, body: str) -> None:
    if not email_provider_configured():
        raise OtpProviderNotConfigured(
            "Email verification is unavailable because SMTP email delivery is not configured."
        )

    message = EmailMessage()
    message["Subject"] = subject
    message["From"] = f"{settings.SMTP_FROM_NAME} <{settings.SMTP_FROM_EMAIL}>"
    message["To"] = to_address
    message.set_content(body)
    try:
        if settings.SMTP_USE_SSL:
            with smtplib.SMTP_SSL(
                settings.SMTP_HOST,
                settings.SMTP_PORT,
                timeout=15,
                context=ssl.create_default_context(),
            ) as server:
                if settings.SMTP_USERNAME:
                    server.login(settings.SMTP_USERNAME, settings.SMTP_PASSWORD or "")
                server.send_message(message)
        else:
            with smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT, timeout=15) as server:
                server.ehlo()
                server.starttls(context=ssl.create_default_context())
                server.ehlo()
                if settings.SMTP_USERNAME:
                    server.login(settings.SMTP_USERNAME, settings.SMTP_PASSWORD or "")
                server.send_message(message)
    except (smtplib.SMTPException, OSError, TimeoutError) as error:
        raise OtpDeliveryFailed("The email provider could not deliver the verification message.") from error


def request_otp(
    database,
    *,
    destination: str,
    channel: str,
    purpose: str,
    source_ip: str | None = None,
    app_hash: str | None = None,
    account_id: str | None = None,
    deliver: bool = True,
) -> dict:
    now = datetime.now(timezone.utc)
    destination = destination.strip().lower() if channel == "email" else destination.strip()
    if purpose == "phone_link" and (channel != "sms" or not account_id):
        raise ValueError("Phone linking requires an SMS challenge bound to an account.")
    if channel == "sms" and not sms_provider_configured():
        raise OtpProviderNotConfigured(
            "SMS verification is unavailable because the Twilio SMS provider is not configured."
        )
    if channel == "email" and not email_provider_configured():
        raise OtpProviderNotConfigured(
            "Email verification is unavailable because SMTP email delivery is not configured."
        )

    destination_key = _destination_digest(destination)
    source_key = _destination_digest(source_ip) if source_ip else None
    day_ago = now - timedelta(hours=24)
    legacy_destination_count = database.auth_otp_challenges.count_documents({
        "destination_key": destination_key,
        "created_at": {"$gte": day_ago},
        "rate_limit_version": {"$exists": False},
    })
    legacy_source_count = 0
    if source_key:
        legacy_source_count = database.auth_otp_challenges.count_documents({
            "source_key": source_key,
            "created_at": {"$gte": day_ago},
            "rate_limit_version": {"$exists": False},
        })
    if settings.AUTH_OTP_RESEND_SECONDS > 0 and database.auth_otp_challenges.find_one({
        "destination_key": destination_key,
        "purpose": purpose,
        "created_at": {"$gte": now - timedelta(seconds=settings.AUTH_OTP_RESEND_SECONDS)},
        "rate_limit_version": {"$exists": False},
    }):
        raise OtpRateLimited("Please wait before requesting another code.")

    code = f"{secrets.randbelow(1_000_000):06d}" if channel == "email" else None
    challenge_id = secrets.token_urlsafe(24)
    request_id = secrets.token_urlsafe(16)
    expires_at = now + timedelta(minutes=settings.AUTH_OTP_EXPIRY_MINUTES)
    challenge = {
        "_id": challenge_id,
        "destination_key": destination_key,
        "channel": channel,
        "purpose": purpose,
        "provider": "twilio_verify" if channel == "sms" else "local",
        "code_hash": _code_digest(challenge_id, code) if code else None,
        "created_at": now,
        "expires_at": expires_at,
        "attempts": 0,
        "consumed_at": None,
        "source_key": source_key,
        "delivery_status": "pending" if deliver else "not_sent",
        "rate_limit_version": 2,
    }
    if account_id is not None:
        challenge["account_id"] = str(account_id)

    reservations: list[str] = []
    try:
        if settings.AUTH_OTP_RESEND_SECONDS > 0:
            cooldown_slot = _reserve_rate_limit_slot(
                database,
                namespace=_rate_limit_namespace("cooldown", f"{purpose}:{destination_key}"),
                limit=1,
                now=now,
                expires_at=now + timedelta(seconds=settings.AUTH_OTP_RESEND_SECONDS),
                request_id=request_id,
            )
            if cooldown_slot is None:
                raise OtpRateLimited("Please wait before requesting another code.")
            reservations.append(cooldown_slot)

        destination_slots = max(
            0,
            settings.AUTH_OTP_MAX_PER_DESTINATION_DAY - legacy_destination_count,
        )
        destination_slot = _reserve_rate_limit_slot(
            database,
            namespace=_rate_limit_namespace("destination-day", destination_key),
            limit=destination_slots,
            now=now,
            expires_at=now + timedelta(hours=24),
            request_id=request_id,
        )
        if destination_slot is None:
            raise OtpRateLimited("Too many verification attempts. Try again later.")
        reservations.append(destination_slot)

        if source_key:
            source_slots = max(0, settings.AUTH_OTP_MAX_PER_IP_DAY - legacy_source_count)
            source_slot = _reserve_rate_limit_slot(
                database,
                namespace=_rate_limit_namespace("source-day", source_key),
                limit=source_slots,
                now=now,
                expires_at=now + timedelta(hours=24),
                request_id=request_id,
            )
            if source_slot is None:
                raise OtpRateLimited("Too many verification attempts from this network. Try again later.")
            reservations.append(source_slot)
    except Exception:
        _release_rate_limit_slots(
            database,
            reservations,
            request_id=request_id,
            now=now,
        )
        raise

    database.auth_otp_challenges.insert_one(challenge)

    if deliver:
        try:
            if channel == "sms":
                provider_verification_sid = _start_twilio_verification(destination, app_hash)
                delivery_fields = {"delivery_status": "provider_accepted"}
                if provider_verification_sid:
                    delivery_fields["provider_verification_sid"] = provider_verification_sid
            else:
                _send_email(
                    destination,
                    "Your ARTHIQ verification code",
                    f"Your ARTHIQ verification code is {code}. It expires in {settings.AUTH_OTP_EXPIRY_MINUTES} minutes. If you did not request it, ignore this email.",
                )
        except OtpProviderNotConfigured:
            database.auth_otp_challenges.update_one({"_id": challenge_id}, {"$set": {"consumed_at": now, "delivery_status": "unavailable"}})
            raise
        except OtpRateLimited as error:
            database.auth_otp_challenges.update_one(
                {"_id": challenge_id},
                {"$set": {"consumed_at": now, "delivery_status": "rate_limited", **_provider_error_fields(error)}},
            )
            raise
        except OtpDeliveryFailed as error:
            database.auth_otp_challenges.update_one(
                {"_id": challenge_id},
                {"$set": {"consumed_at": now, "delivery_status": "failed", **_provider_error_fields(error)}},
            )
            raise
        if channel != "sms":
            delivery_fields = {"delivery_status": "provider_accepted"}
        database.auth_otp_challenges.update_one(
            {"_id": challenge_id},
            {"$set": delivery_fields},
        )

    return {
        "verification_id": challenge_id,
        "expires_in": int((expires_at - now).total_seconds()),
        "resend_after": settings.AUTH_OTP_RESEND_SECONDS,
        "delivery_status": "provider_accepted" if deliver else "not_sent",
    }


def verify_otp(
    database,
    *,
    verification_id: str,
    destination: str,
    purpose: str,
    code: str,
    account_id: str | None = None,
) -> dict:
    now = datetime.now(timezone.utc)
    if purpose == "phone_link" and not account_id:
        raise ValueError("Phone linking verification requires an account.")
    challenge_query = {
        "_id": verification_id,
        "destination_key": _destination_digest(destination),
        "purpose": purpose,
        "expires_at": {"$gt": now},
        "consumed_at": None,
        "delivery_status": "provider_accepted",
        "attempts": {"$lt": settings.AUTH_OTP_MAX_ATTEMPTS},
    }
    if account_id is not None:
        challenge_query["account_id"] = str(account_id)
    challenge = database.auth_otp_challenges.find_one_and_update(
        challenge_query,
        {"$inc": {"attempts": 1}},
        return_document=ReturnDocument.BEFORE,
    )
    if not challenge:
        raise ValueError("Verification code is invalid or expired. Request a new code.")

    if challenge.get("provider") == "twilio_verify" and challenge.get("channel") == "sms":
        valid_code = _check_twilio_verification(destination, code)
    else:
        stored_hash = challenge.get("code_hash")
        valid_code = bool(
            stored_hash
            and hmac.compare_digest(stored_hash, _code_digest(verification_id, code))
        )

    if not valid_code:
        raise ValueError("Verification code is invalid or expired. Request a new code.")

    consumed_at = datetime.now(timezone.utc)
    consume_query = {
        "_id": verification_id,
        "destination_key": _destination_digest(destination),
        "purpose": purpose,
        "expires_at": {"$gt": consumed_at},
        "consumed_at": None,
        "delivery_status": "provider_accepted",
    }
    if account_id is not None:
        consume_query["account_id"] = str(account_id)
    consumed = database.auth_otp_challenges.update_one(
        consume_query,
        {"$set": {"consumed_at": consumed_at}},
    )
    if consumed.modified_count != 1:
        raise ValueError("Verification code is invalid or expired. Request a new code.")
    return challenge


def issue_phone_verification_token(database, phone: str) -> str:
    token = secrets.token_urlsafe(48)
    now = datetime.now(timezone.utc)
    database.phone_verification_proofs.insert_one({
        "token_hash": hashlib.sha256(token.encode("utf-8")).hexdigest(),
        "phone_key": _destination_digest(phone),
        "created_at": now,
        "expires_at": now + timedelta(minutes=10),
        "consumed_at": None,
    })
    return token


def consume_phone_verification_token(database, token: str, phone: str) -> bool:
    now = datetime.now(timezone.utc)
    result = database.phone_verification_proofs.update_one(
        {
            "token_hash": hashlib.sha256(token.encode("utf-8")).hexdigest(),
            "phone_key": _destination_digest(phone),
            "expires_at": {"$gt": now},
            "consumed_at": None,
        },
        {"$set": {"consumed_at": now}},
    )
    return result.modified_count == 1
