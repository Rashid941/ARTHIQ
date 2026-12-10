# ARTHIQ authentication provider setup

Authentication uses FastAPI and MongoDB sessions. Passwords are hashed by the backend. Native refresh tokens are stored in Android SecureStore only when Remember Me is selected; Web refresh tokens use an HttpOnly cookie. Access tokens stay in memory.

## Mobile sign-in and account verification

The phone sign-in and signup flows use Twilio Verify for SMS code generation, delivery, and verification. Set these server environment variables:

- `TWILIO_ACCOUNT_SID`
- `TWILIO_AUTH_TOKEN`
- `TWILIO_VERIFY_SERVICE_SID`
- `AUTH_OTP_EXPIRY_MINUTES`, `AUTH_OTP_RESEND_SECONDS`, and the `AUTH_OTP_MAX_*` rate limits as needed

The app starts Android SMS Retriever before requesting the code when it can read the signing-specific app hash. If the hash is unavailable or Retriever reports `unavailable`, it falls back to Android SMS User Consent. Consent can show the user one matching SMS to approve; the app does not read the inbox or request broad SMS permissions. Web uses WebOTP when supported; iOS uses the system one-time-code suggestion. Manual entry remains available on every platform. Codes are verified by FastAPI; the client never marks a code as verified on its own.

The app includes its current Android SMS Retriever hash in the OTP request when available, and FastAPI forwards it to Twilio Verify as `AppHash`. Do not hard-code a debug-build hash for production. Android SMS auto-detection requires Google Play Services and a Gradle development/release build; Expo Go is not a verification target for this native listener.

Twilio Verify owns SMS code generation and code validity. FastAPI keeps a separate, expiring challenge identifier to bind the request to its destination and purpose, enforce local attempt/resend limits, and prevent challenge reuse. SMS codes are not stored by ARTHIQ. Twilio Verify service validity and account-level rate limits also apply.

### Linking a mobile number to an existing account

Authenticated account linking uses:

- `POST /api/auth/phone/link/request` — accepts an E.164 phone number and optional Android SMS Retriever app hash.
- `POST /api/auth/phone/link/verify` — accepts the challenge ID, same phone number, and six-digit code.

Both routes derive the account from the validated access-token session; clients cannot provide an account ID or set verification fields. The backend normalizes and validates the phone number, rejects a number already assigned to another account, and binds the OTP challenge to the authenticated account, destination digest, and `phone_link` purpose. The account's phone fields are changed only after Twilio Verify approves the OTP. A previously verified number remains saved until the replacement number is verified. MongoDB's unique phone index remains the final guard against concurrent duplicate linking.

The existing Android listener starts SMS Retriever before the request when it can obtain the signing-specific app hash; otherwise it falls back to SMS User Consent. A runtime Retriever `unavailable` result also triggers the fallback. `frontend/app/(tabs)/settings.tsx` provides six-cell input, auto-submit on a detected six-digit code, manual entry, resend cooldown, expiry handling, and listener cleanup. No broad SMS inbox permission or native configuration change is required.

The mobile-number input uses `libphonenumber-js` metadata for country/region detection, possible/valid checks, E.164 normalization, and national-format preview. The searchable country list is generated from that metadata and ISO country names rather than a fixed country subset. A local number is interpreted using the selected country; device locale only supplies the initial default and is not proof of the SIM country. The same normalized E.164 destination is sent for request and verification.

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

The local `backend/.env` is machine-only and ignored by Git. A safe runtime check confirmed that the required Twilio Verify settings were populated; their values are intentionally not recorded. One authorized phone-link SMS request was accepted by Twilio Verify, and an SMS notification was observed on the Samsung. No further SMS request, resend, or verification is authorized by that one-time approval. Verification returned HTTP 422 before OTP verification because the client sent the local number instead of the challenge's E.164 destination. The client now retains and submits that E.164 destination; automated regression tests pass, but the live flow has not been retried. No account phone was saved as verified.

### Existing-account linking continuation

The later read-only Twilio API inspection found an active Trial account and a reachable Verify service configured for six-digit codes. The single approved phone-link request was subsequently accepted, and an SMS notification was observed on-device. Verification did not reach the OTP service because the submitted number did not match the E.164-bound challenge. The one-time authorization is consumed; do not resend, retry, or verify with that expired challenge.

The installed Samsung APK matched the local debug APK and included OTPKit; Google Play Services was installed. The native runtime availability result and actual SMS message/app-hash match were not captured. The listener currently starts User Consent when app-hash retrieval fails, but does not switch to Consent if Retriever startup later reports `unavailable`. The Settings UI uses one manual-entry message for listener states other than `listening` and `received`, so the exact automatic-detection failure remains unknown.

The phone-link service records only numeric Twilio HTTP/error codes for provider failures; provider response bodies and phone numbers are not persisted in challenge metadata. Mocked tests did not change account data.

### Latest safe Samsung and international-input check

- On the connected Galaxy F15, Google Play Services was available, the app generated a valid 11-character Retriever hash (the hash itself was not displayed or recorded), and a Retriever-only diagnostic reached `listening`. The diagnostic did not send SMS, start User Consent, or inspect the SMS inbox.
- SMS-message compatibility remains **not checked**: checking the body/hash pairing requires an SMS, and the consumed one-time authorization was not reused. Automatic OTP capture is not verified, and the earlier listener-unavailable screen state cannot be attributed to an actual message mismatch from this diagnostic.
- The runtime check only demonstrates listener availability and start-up on the installed app. No OTP, account verification, or account data was changed.
- International phone entry now uses the full supported `libphonenumber-js` country metadata with searchable names/dial codes, international parsing (including +1 region disambiguation), selected-region parsing for local numbers, and a separate national-format preview to avoid rewriting the typed draft.
- Request cooldown and destination/source daily OTP quotas now reserve atomic slots in MongoDB so concurrent requests cannot exceed configured limits. Legacy challenge records continue to count toward admission limits.
