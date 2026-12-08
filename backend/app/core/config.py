from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    APP_NAME: str = "ARTHIQ"
    APP_VERSION: str = "1.0.0"
    DEBUG: bool = True

    MONGODB_URL: str
    DATABASE_NAME: str = "arthiq_db"
    API_PREFIX: str = "/api"

    JWT_SECRET_KEY: str
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 30
    AUTH_REFRESH_TOKEN_EXPIRE_DAYS: int = 30
    AUTH_UNREMEMBERED_SESSION_HOURS: int = 12
    AUTH_SESSION_COOKIE_NAME: str = "arthiq_refresh"
    AUTH_SESSION_COOKIE_SECURE: bool = False
    AUTH_SESSION_COOKIE_SAMESITE: str = "lax"
    CORS_ALLOWED_ORIGINS: str = ""

    TWILIO_ACCOUNT_SID: str | None = None
    TWILIO_AUTH_TOKEN: str | None = None
    TWILIO_VERIFY_SERVICE_SID: str | None = None
    TWILIO_FROM_NUMBER: str | None = None
    TWILIO_MESSAGING_SERVICE_SID: str | None = None
    AUTH_OTP_SMS_APP_HASH: str | None = None
    AUTH_OTP_EXPIRY_MINUTES: int = 5
    AUTH_OTP_RESEND_SECONDS: int = 60
    AUTH_OTP_MAX_ATTEMPTS: int = 5
    AUTH_OTP_MAX_PER_DESTINATION_DAY: int = 5
    AUTH_OTP_MAX_PER_IP_DAY: int = 20

    SMTP_HOST: str | None = None
    SMTP_PORT: int = 587
    SMTP_USERNAME: str | None = None
    SMTP_PASSWORD: str | None = None
    SMTP_FROM_EMAIL: str | None = None
    SMTP_FROM_NAME: str = "ARTHIQ"
    SMTP_USE_SSL: bool = False

    WHATSAPP_ACCESS_TOKEN: str | None = None
    WHATSAPP_PHONE_NUMBER_ID: str | None = None
    WHATSAPP_TEMPLATE_NAME: str | None = None
    WHATSAPP_TEMPLATE_LANGUAGE: str = "en"
    WHATSAPP_GRAPH_API_VERSION: str | None = None
    WHATSAPP_APP_SECRET: str | None = None

    model_config = SettingsConfigDict(
        env_file=str(Path(__file__).resolve().parents[2] / ".env"),
        env_file_encoding="utf-8",
        extra="ignore"
    )


settings = Settings()


if len(settings.JWT_SECRET_KEY) < 32:
    raise ValueError("JWT_SECRET_KEY must contain at least 32 characters.")


def sms_provider_configured() -> bool:
    return bool(
        settings.TWILIO_ACCOUNT_SID
        and settings.TWILIO_AUTH_TOKEN
        and settings.TWILIO_VERIFY_SERVICE_SID
    )


def email_provider_configured() -> bool:
    return bool(settings.SMTP_HOST and settings.SMTP_FROM_EMAIL)
