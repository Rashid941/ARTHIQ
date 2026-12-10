import logging
import secrets
from bson import ObjectId
from bson.errors import InvalidId
from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
import jwt

from app.core.config import email_provider_configured, settings
from app.core.database import get_database
from app.core.security import decode_access_token, hash_password
from app.services.auth_service import register_business_owner, authenticate_user, get_user_profile
from app.services.otp_service import (
    OtpDeliveryFailed,
    OtpProviderNotConfigured,
    OtpRateLimited,
    issue_phone_verification_token,
    request_otp,
    verify_otp,
)
from app.services.phone_link_service import (
    PhoneLinkAccountUnavailable,
    PhoneLinkConflict,
    request_phone_link_code,
    verify_phone_link_code,
)
from app.services.session_service import (
    auth_session_is_active,
    create_auth_session,
    renew_auth_session,
    revoke_auth_session,
    revoke_user_sessions,
)
from app.schemas.auth import (
    LoginRequest,
    OtpRequest,
    OtpVerifyRequest,
    PhoneLinkRequest,
    PhoneLinkVerifyRequest,
    RefreshTokenRequest,
    RegisterRequest,
    RegisterResponse,
    TokenResponse,
)


router = APIRouter(prefix="/auth", tags=["Authentication"])
bearer_scheme = HTTPBearer(auto_error=False)
logger = logging.getLogger(__name__)


def _password_reset_acknowledgement(result: dict | None = None) -> dict:
    result = result or {}
    return {
        "verification_id": result.get("verification_id") or secrets.token_urlsafe(24),
        "expires_in": result.get("expires_in", settings.AUTH_OTP_EXPIRY_MINUTES * 60),
        "resend_after": result.get("resend_after", settings.AUTH_OTP_RESEND_SECONDS),
        "message": "If this email belongs to an active ARTHIQ account, a password reset code has been requested.",
    }


def get_current_user_id(
    credentials: HTTPAuthorizationCredentials = Depends(bearer_scheme),
    database=Depends(get_database),
):
    if credentials is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    try:
        payload = decode_access_token(credentials.credentials)
        if payload.get("type") != "access":
            raise ValueError("Invalid token type.")
        user_id = ObjectId(payload["sub"])
        session_id = payload.get("sid")
        if session_id and not auth_session_is_active(database, session_id, user_id):
            raise ValueError("Session expired or revoked.")
        return user_id
    except (jwt.InvalidTokenError, ValueError, InvalidId, KeyError):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid, expired or revoked session.",
            headers={"WWW-Authenticate": "Bearer"},
        )


def _cookie_secure() -> bool:
    return bool(settings.AUTH_SESSION_COOKIE_SECURE or not settings.DEBUG)


def _set_refresh_cookie(response: Response, session: dict) -> None:
    response.set_cookie(
        key=settings.AUTH_SESSION_COOKIE_NAME,
        value=session["refresh_token"],
        max_age=session["refresh_expires_in"] if session.get("remember_me") else None,
        httponly=True,
        secure=_cookie_secure(),
        samesite=settings.AUTH_SESSION_COOKIE_SAMESITE.lower(),
        path=f"{settings.API_PREFIX}/auth",
    )


def _serialize_session(session: dict, transport: str, response: Response) -> dict:
    result = dict(session)
    if transport == "cookie":
        _set_refresh_cookie(response, session)
        result["refresh_token"] = None
    return result


def _provider_http_error(error: Exception) -> HTTPException:
    if isinstance(error, OtpRateLimited):
        return HTTPException(status_code=429, detail=str(error))
    if isinstance(error, OtpProviderNotConfigured):
        return HTTPException(status_code=503, detail=str(error))
    if isinstance(error, OtpDeliveryFailed):
        return HTTPException(status_code=502, detail=str(error))
    return HTTPException(status_code=400, detail=str(error))


@router.post("/register", response_model=RegisterResponse, status_code=status.HTTP_201_CREATED)
def register(
    data: RegisterRequest,
    response: Response,
    database=Depends(get_database),
):
    try:
        created = register_business_owner(data, database=database)
    except ValueError as error:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(error))

    token = None
    verification_id = None
    verification_resend_after = settings.AUTH_OTP_RESEND_SECONDS
    email_verification_required = email_provider_configured()
    message = "Your mobile number is verified. Email verification delivery is not configured; you can sign in by email and password."

    if email_verification_required:
        message = "Account created. Verify the email code before signing in with email."
        try:
            requested = request_otp(
                database,
                destination=str(data.email).strip().lower(),
                channel="email",
                purpose="email_verification",
                deliver=True,
            )
            verification_id = requested["verification_id"]
            verification_resend_after = requested["resend_after"]
        except (OtpRateLimited, OtpDeliveryFailed, OtpProviderNotConfigured):
            message = "Account created, but the email provider did not accept a verification message. Request a new code to continue."
    else:
        session = create_auth_session(database, ObjectId(created["user_id"]), data.remember_me)
        token = _serialize_session(session, data.session_transport, response)

    return {
        "message": message,
        "user": created["user"],
        "business": created["business"],
        "token": token,
        "email_verification_required": email_verification_required,
        "email_verification_id": verification_id,
        "email_verification_resend_after": verification_resend_after,
        "email_verified": False,
    }


@router.post("/login", response_model=TokenResponse)
def login(
    data: LoginRequest,
    response: Response,
    database=Depends(get_database),
):
    try:
        user = authenticate_user(str(data.email), data.password)
        session = create_auth_session(database, ObjectId(user["user_id"]), data.remember_me)
        return _serialize_session(session, data.session_transport, response)
    except ValueError as error:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=str(error))


@router.post("/otp/request")
def request_auth_otp(data: OtpRequest, request: Request, database=Depends(get_database)):
    deliver = True
    if data.purpose == "login":
        account = database.users.find_one({"phone": data.destination, "phone_verified": True, "is_active": True}, {"_id": 1})
        deliver = account is not None
    elif data.purpose == "signup":
        existing = database.users.find_one({"phone": data.destination, "phone_verified": True}, {"_id": 1})
        deliver = existing is None
    elif data.purpose == "email_verification":
        account = database.users.find_one({"email_normalized": data.destination, "is_active": True, "email_verified": {"$ne": True}}, {"_id": 1})
        deliver = account is not None
    elif data.purpose == "password_reset":
        account = database.users.find_one({"email_normalized": data.destination, "is_active": True}, {"_id": 1})
        deliver = account is not None

    try:
        result = request_otp(
            database,
            destination=data.destination,
            channel=data.channel,
            purpose=data.purpose,
            source_ip=request.client.host if request.client else None,
            app_hash=data.app_hash or settings.AUTH_OTP_SMS_APP_HASH,
            deliver=deliver,
        )
    except (OtpRateLimited, OtpProviderNotConfigured, OtpDeliveryFailed) as error:
        if data.purpose != "password_reset":
            raise _provider_http_error(error)
        logger.warning("Password reset request could not be completed (%s).", type(error).__name__)
        return _password_reset_acknowledgement()

    if data.purpose == "password_reset":
        return _password_reset_acknowledgement(result)
    if data.purpose == "login":
        message = "If this is a verified ARTHIQ mobile number, a sign-in code has been requested."
    elif result["delivery_status"] == "provider_accepted":
        message = "The verification provider accepted the code request. Check your messages."
    else:
        message = "No verification message was sent. Check the account details and try again."
    return {**result, "message": message}


@router.post("/phone/link/request")
def request_phone_link(
    data: PhoneLinkRequest,
    request: Request,
    current_user_id: ObjectId = Depends(get_current_user_id),
    database=Depends(get_database),
):
    try:
        result = request_phone_link_code(
            database,
            user_id=current_user_id,
            phone=data.phone,
            source_ip=request.client.host if request.client else None,
            app_hash=data.app_hash or settings.AUTH_OTP_SMS_APP_HASH,
        )
    except PhoneLinkConflict as error:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(error))
    except PhoneLinkAccountUnavailable as error:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(error))
    except (OtpRateLimited, OtpProviderNotConfigured, OtpDeliveryFailed) as error:
        raise _provider_http_error(error)

    return {
        "verification_id": result["verification_id"],
        "expires_in": result["expires_in"],
        "resend_after": result["resend_after"],
        "delivery_status": result["delivery_status"],
        "message": "The verification request was accepted. Check your SMS messages.",
    }


@router.post("/phone/link/verify")
def verify_phone_link(
    data: PhoneLinkVerifyRequest,
    current_user_id: ObjectId = Depends(get_current_user_id),
    database=Depends(get_database),
):
    try:
        return verify_phone_link_code(
            database,
            user_id=current_user_id,
            verification_id=data.verification_id,
            phone=data.phone,
            code=data.code,
        )
    except PhoneLinkConflict as error:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(error))
    except PhoneLinkAccountUnavailable as error:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(error))
    except (OtpRateLimited, OtpProviderNotConfigured, OtpDeliveryFailed) as error:
        raise _provider_http_error(error)
    except ValueError as error:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(error))


@router.post("/otp/verify")
def verify_auth_otp(
    data: OtpVerifyRequest,
    response: Response,
    database=Depends(get_database),
):
    try:
        verify_otp(
            database,
            verification_id=data.verification_id,
            destination=data.destination,
            purpose=data.purpose,
            code=data.code,
        )

        if data.purpose == "signup":
            token = issue_phone_verification_token(database, data.destination)
            return {"verified": True, "phone_verification_token": token}

        if data.purpose == "password_reset":
            user = database.users.find_one({"email_normalized": data.destination, "is_active": True}, {"_id": 1})
            if not user:
                raise ValueError("Verification code is invalid or expired. Request a new code.")
            database.users.update_one(
                {"_id": user["_id"], "is_active": True},
                {"$set": {"password_hash": hash_password(data.new_password), "updated_at": datetime.now(timezone.utc)}},
            )
            revoke_user_sessions(database, user["_id"])
            return {"verified": True, "password_reset": True}

        if data.purpose == "email_verification":
            user = database.users.find_one({"email_normalized": data.destination, "is_active": True}, {"_id": 1})
            if not user:
                raise ValueError("Verification code is invalid or expired. Request a new code.")
            database.users.update_one(
                {"_id": user["_id"], "is_active": True},
                {"$set": {"email_verified": True, "email_verified_at": datetime.now(timezone.utc)}},
            )
            user_id = user["_id"]
        else:
            user = database.users.find_one({"phone": data.destination, "phone_verified": True, "is_active": True}, {"_id": 1})
            if not user:
                raise ValueError("Verification code is invalid or expired. Request a new code.")
            user_id = user["_id"]

        session = create_auth_session(database, user_id, data.remember_me)
        return _serialize_session(session, data.session_transport, response)
    except (OtpRateLimited, OtpProviderNotConfigured, OtpDeliveryFailed) as error:
        raise _provider_http_error(error)
    except ValueError as error:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(error))


@router.post("/refresh", response_model=TokenResponse)
def refresh_auth_session(
    data: RefreshTokenRequest,
    request: Request,
    response: Response,
    database=Depends(get_database),
):
    refresh_token = data.refresh_token or request.cookies.get(settings.AUTH_SESSION_COOKIE_NAME)
    if not refresh_token:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Session expired. Please sign in again.")
    try:
        session = renew_auth_session(database, refresh_token)
    except ValueError as error:
        response.delete_cookie(settings.AUTH_SESSION_COOKIE_NAME, path=f"{settings.API_PREFIX}/auth")
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=str(error))
    transport = "cookie" if request.cookies.get(settings.AUTH_SESSION_COOKIE_NAME) else "native"
    return _serialize_session(session, transport, response)


@router.post("/logout")
def logout(
    data: RefreshTokenRequest,
    request: Request,
    response: Response,
    database=Depends(get_database),
):
    refresh_token = data.refresh_token or request.cookies.get(settings.AUTH_SESSION_COOKIE_NAME)
    if refresh_token:
        revoke_auth_session(database, refresh_token=refresh_token)
    response.delete_cookie(settings.AUTH_SESSION_COOKIE_NAME, path=f"{settings.API_PREFIX}/auth")
    return {"logged_out": True}


@router.get("/me")
def my_profile(user_id: ObjectId = Depends(get_current_user_id)):
    profile = get_user_profile(user_id)
    if not profile:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User account not found.")
    return profile
