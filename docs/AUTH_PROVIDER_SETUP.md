# ARTHIQ authentication provider setup

Authentication uses FastAPI and MongoDB sessions. Passwords are hashed by the backend. Native refresh tokens are stored in Android SecureStore only when Remember Me is selected; Web refresh tokens use an HttpOnly cookie. Access tokens stay in memory.

## Mobile sign-in and account verification

The phone sign-in and signup flows send six-digit codes through Twilio. Set these server environment variables:

- `TWILIO_ACCOUNT_SID`
- `TWILIO_AUTH_TOKEN`
- Either `TWILIO_FROM_NUMBER` or `TWILIO_MESSAGING_SERVICE_SID`
- `AUTH_OTP_EXPIRY_MINUTES`, `AUTH_OTP_RESEND_SECONDS`, and the `AUTH_OTP_MAX_*` rate limits as needed

The app starts Android SMS Retriever before requesting the code when it can read the signing-specific app hash. It falls back to Android SMS User Consent when the hash is unavailable. Web uses WebOTP when the browser supports it; iOS uses the system one-time-code suggestion. Manual entry remains available on every platform. Codes are verified by FastAPI; the client never marks a code as verified on its own.

Each Android signing certificate produces a different SMS Retriever hash. The app includes its current hash in the OTP request; the backend appends it to the Twilio message. Do not hard-code a debug-build hash for production. Android SMS auto-detection requires Google Play Services and a Gradle development/release build; Expo Go is not a verification target for this native listener.

## Email verification and password recovery

Set:

- `SMTP_HOST`
- `SMTP_PORT`
- `SMTP_FROM_EMAIL`
- `SMTP_USERNAME` and `SMTP_PASSWORD` if the relay requires authentication
- `SMTP_USE_SSL=true` only for an SSL SMTP endpoint; otherwise the app uses STARTTLS
- `SMTP_FROM_NAME` for the sender display name

Email verification and password-reset requests fail closed if SMTP is not configured or the provider rejects delivery. The UI shows the backend error and never displays a success state for an undelivered code. Existing email/password sign-in remains available.

## Session and Web configuration

- Set a unique `JWT_SECRET_KEY` with at least 32 random characters. Never commit it.
- Set `AUTH_SESSION_COOKIE_SECURE=true` when the Web app is served over HTTPS. Keep `AUTH_SESSION_COOKIE_SAMESITE=lax` unless the deployment topology requires and has reviewed another setting.
- Set `CORS_ALLOWED_ORIGINS` to the exact Web origins, comma-separated. Do not use `*` with credentialed cookies.
- `AUTH_REFRESH_TOKEN_EXPIRE_DAYS` controls Remember Me sessions. `AUTH_UNREMEMBERED_SESSION_HOURS` controls temporary sessions.
- Use a MongoDB deployment that supports transactions before relying on transactional business workflows.

## Local status

The local `backend/.env` is machine-only and ignored by Git. At the last configuration audit, Twilio and SMTP values were not set. Mobile OTP, email verification, and password reset therefore remain unavailable until the owner configures provider credentials. No test code or placeholder path bypasses verification.
