import base64
import hashlib
import hmac
import json
import secrets
import smtplib
import ssl
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from email.message import EmailMessage

from app.core.config import (
    email_provider_configured,
    settings,
    sms_provider_configured,
)


class OtpProviderNotConfigured(RuntimeError):
    pass


class OtpDeliveryFailed(RuntimeError):
    pass


class OtpRateLimited(RuntimeError):
    pass


class _TwilioVerifyRejected(RuntimeError):
    pass


def _destination_digest(destination: str) -> str:
    return hmac.new(
        settings.JWT_SECRET_KEY.encode("utf-8"),
        ("auth-destination:" + destination.strip().lower()).encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()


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
        if error.code == 429:
            raise OtpRateLimited("Too many verification attempts. Try again later.") from error
        if error.code in (400, 404, 410):
            raise _TwilioVerifyRejected() from error
        raise OtpDeliveryFailed("The SMS verification provider could not process the request.") from error
    except (urllib.error.URLError, TimeoutError, OSError, json.JSONDecodeError) as error:
        raise OtpDeliveryFailed("The SMS verification provider could not be reached.") from error


def _start_twilio_verification(destination: str, app_hash: str | None) -> None:
    payload = {"To": destination, "Channel": "sms"}
    if app_hash:
        payload["AppHash"] = app_hash
    try:
        result = _twilio_verify_request("Verifications", payload)
    except _TwilioVerifyRejected as error:
        raise OtpDeliveryFailed("The SMS verification provider rejected the request.") from error
    if result.get("status") != "pending":
        raise OtpDeliveryFailed("The SMS verification provider did not accept the request.")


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
    deliver: bool = True,
) -> dict:
    now = datetime.now(timezone.utc)
    destination = destination.strip().lower() if channel == "email" else destination.strip()
    destination_key = _destination_digest(destination)
    source_key = _destination_digest(source_ip) if source_ip else None
    day_ago = now - timedelta(hours=24)
    if database.auth_otp_challenges.count_documents({
        "destination_key": destination_key,
        "created_at": {"$gte": day_ago},
    }) >= settings.AUTH_OTP_MAX_PER_DESTINATION_DAY:
        raise OtpRateLimited("Too many verification attempts. Try again later.")
    if source_key and database.auth_otp_challenges.count_documents({
        "source_key": source_key,
        "created_at": {"$gte": day_ago},
    }) >= settings.AUTH_OTP_MAX_PER_IP_DAY:
        raise OtpRateLimited("Too many verification attempts from this network. Try again later.")
    recent = database.auth_otp_challenges.find_one({
        "destination_key": destination_key,
        "purpose": purpose,
        "created_at": {"$gte": now - timedelta(seconds=settings.AUTH_OTP_RESEND_SECONDS)},
    })
    if recent:
        raise OtpRateLimited("Please wait before requesting another code.")

    if channel == "sms" and not sms_provider_configured():
        raise OtpProviderNotConfigured(
            "SMS verification is unavailable because the Twilio SMS provider is not configured."
        )
    if channel == "email" and not email_provider_configured():
        raise OtpProviderNotConfigured(
            "Email verification is unavailable because SMTP email delivery is not configured."
        )

    code = f"{secrets.randbelow(1_000_000):06d}" if channel == "email" else None
    challenge_id = secrets.token_urlsafe(24)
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
    }
    database.auth_otp_challenges.insert_one(challenge)

    if deliver:
        try:
            if channel == "sms":
                _start_twilio_verification(destination, app_hash)
            else:
                _send_email(
                    destination,
                    "Your ARTHIQ verification code",
                    f"Your ARTHIQ verification code is {code}. It expires in {settings.AUTH_OTP_EXPIRY_MINUTES} minutes. If you did not request it, ignore this email.",
                )
        except OtpProviderNotConfigured:
            database.auth_otp_challenges.update_one({"_id": challenge_id}, {"$set": {"consumed_at": now, "delivery_status": "unavailable"}})
            raise
        except OtpRateLimited:
            database.auth_otp_challenges.update_one({"_id": challenge_id}, {"$set": {"consumed_at": now, "delivery_status": "rate_limited"}})
            raise
        except OtpDeliveryFailed:
            database.auth_otp_challenges.update_one({"_id": challenge_id}, {"$set": {"consumed_at": now, "delivery_status": "failed"}})
            raise
        database.auth_otp_challenges.update_one({"_id": challenge_id}, {"$set": {"delivery_status": "provider_accepted"}})

    return {
        "verification_id": challenge_id,
        "expires_in": int((expires_at - now).total_seconds()),
        "resend_after": settings.AUTH_OTP_RESEND_SECONDS,
        "delivery_status": "provider_accepted" if deliver else "not_sent",
    }


def verify_otp(database, *, verification_id: str, destination: str, purpose: str, code: str) -> dict:
    now = datetime.now(timezone.utc)
    challenge = database.auth_otp_challenges.find_one({
        "_id": verification_id,
        "destination_key": _destination_digest(destination),
        "purpose": purpose,
        "expires_at": {"$gt": now},
        "consumed_at": None,
        "delivery_status": "provider_accepted",
        "attempts": {"$lt": settings.AUTH_OTP_MAX_ATTEMPTS},
    })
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
        database.auth_otp_challenges.update_one(
            {
                "_id": verification_id,
                "consumed_at": None,
                "attempts": {"$lt": settings.AUTH_OTP_MAX_ATTEMPTS},
            },
            {"$inc": {"attempts": 1}},
        )
        raise ValueError("Verification code is invalid or expired. Request a new code.")

    consumed = database.auth_otp_challenges.update_one(
        {"_id": verification_id, "consumed_at": None, "attempts": {"$lt": settings.AUTH_OTP_MAX_ATTEMPTS}},
        {"$set": {"consumed_at": now}},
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
