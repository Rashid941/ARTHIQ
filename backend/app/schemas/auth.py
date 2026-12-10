
import re
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, TypeAdapter, field_validator, model_validator

from app.core.phone_numbers import normalize_e164_phone


EMAIL_ADAPTER = TypeAdapter(EmailStr)


class RegisterRequest(BaseModel):
    owner_name: str = Field(min_length=2, max_length=100)
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    phone: str = Field(pattern=r"^\+[1-9][0-9]{7,14}$")
    phone_verification_token: str = Field(min_length=32, max_length=256)
    account_consent: bool
    remember_me: bool = False
    session_transport: Literal["native", "cookie"] = "native"

    business_name: str = Field(min_length=2, max_length=150)
    business_type: str = Field(min_length=2, max_length=80)

    @model_validator(mode="after")
    def validate_consent(self):
        if not self.account_consent:
            raise ValueError("You must consent to account creation and verification messages.")
        return self


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)
    remember_me: bool = False
    session_transport: Literal["native", "cookie"] = "native"


class OtpRequest(BaseModel):
    destination: str = Field(min_length=3, max_length=254)
    channel: Literal["sms", "email"]
    purpose: Literal["login", "signup", "email_verification", "password_reset"]
    app_hash: str | None = Field(default=None, pattern=r"^[A-Za-z0-9+/]{11}$")

    @model_validator(mode="after")
    def validate_destination(self):
        if self.channel == "sms" and not re.fullmatch(r"\+[1-9][0-9]{7,14}", self.destination):
            raise ValueError("Enter a valid phone number in international format.")
        if self.channel == "email":
            self.destination = str(EMAIL_ADAPTER.validate_python(self.destination)).strip().lower()
        if self.purpose in ("login", "signup") and self.channel != "sms":
            raise ValueError("This verification flow requires SMS.")
        if self.purpose in ("email_verification", "password_reset") and self.channel != "email":
            raise ValueError("This verification flow requires email.")
        return self


class OtpVerifyRequest(BaseModel):
    verification_id: str = Field(min_length=20, max_length=100)
    destination: str = Field(min_length=3, max_length=254)
    channel: Literal["sms", "email"]
    purpose: Literal["login", "signup", "email_verification", "password_reset"]
    code: str = Field(min_length=6, max_length=6, pattern=r"^[0-9]{6}$")
    remember_me: bool = False
    session_transport: Literal["native", "cookie"] = "native"
    new_password: str | None = Field(default=None, min_length=8, max_length=128)

    @model_validator(mode="after")
    def validate_destination(self):
        if self.channel == "sms" and not re.fullmatch(r"\+[1-9][0-9]{7,14}", self.destination):
            raise ValueError("Enter a valid phone number in international format.")
        if self.channel == "email":
            self.destination = str(EMAIL_ADAPTER.validate_python(self.destination)).strip().lower()
        if self.purpose == "password_reset" and not self.new_password:
            raise ValueError("Choose a new password to reset your account.")
        return self


class PhoneLinkRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    phone: str = Field(min_length=7, max_length=64)
    app_hash: str | None = Field(default=None, pattern=r"^[A-Za-z0-9+/]{11}$")

    @field_validator("phone")
    @classmethod
    def normalize_phone(cls, value: str) -> str:
        return normalize_e164_phone(value)


class PhoneLinkVerifyRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    verification_id: str = Field(min_length=20, max_length=100)
    phone: str = Field(min_length=7, max_length=64)
    code: str = Field(min_length=6, max_length=6, pattern=r"^[0-9]{6}$")

    @field_validator("phone")
    @classmethod
    def normalize_phone(cls, value: str) -> str:
        return normalize_e164_phone(value)


class RefreshTokenRequest(BaseModel):
    refresh_token: str | None = Field(default=None, min_length=32, max_length=256)


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_in: int
    refresh_token: str | None = None
    refresh_expires_in: int | None = None
    remember_me: bool | None = None


class UserResponse(BaseModel):
    user_id: str
    owner_name: str
    email: str


class BusinessResponse(BaseModel):
    business_id: str
    business_name: str
    business_type: str
    gstin: str | None = None
    role: str


class RegisterResponse(BaseModel):
    message: str
    user: UserResponse
    business: BusinessResponse
    token: TokenResponse | None = None
    email_verification_required: bool = False
    email_verification_id: str | None = None
    email_verification_resend_after: int = 0
    email_verified: bool = False
