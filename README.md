# ARTHIQ

**Business, Made Intelligent.** ARTHIQ is a business operations product for shopkeepers, with a native Android app, responsive Web experience, FastAPI service, and MongoDB persistence.

## Project areas

- `frontend/` — active Expo Router app for Android and Web.
- `backend/` — FastAPI API, business services, authentication, and MongoDB access.
- `design-reference/` — approved product and interface references.
- `development-watch/` — loopback-only local project activity dashboard.
- `docs/` — setup notes, development status, provider configuration, and developer machine specs.

The causal elasticity estimator and promotion optimizer are deferred. The repository does not claim causal results, validated AI predictions, or a production-ready research engine.

## Requirements

- Python 3.12 or newer, Node.js 22 or newer, and npm.
- MongoDB reachable by the backend.
- Android Studio / Android SDK for native builds. The current native project resolves its Android SDK and NDK versions through Gradle.
- Twilio credentials for mobile OTP. SMTP credentials are needed for email verification and password recovery.

## Local setup

1. Create `backend/.env` from `backend/.env.example`. Set a private MongoDB URL and replace `JWT_SECRET_KEY` with a unique random value of at least 32 characters.
2. From `backend/`, create and activate a Python virtual environment, install `requirements.txt`, then run `uvicorn app.main:app --reload --host 0.0.0.0 --port 8000`.
3. Create `frontend/.env` from `frontend/.env.example`. Use the API URL appropriate for the Web browser or Android device.
4. From `frontend/`, run `npm ci`. Use `npm run web` for Web development or `npm run android` for a local Android development build.

For USB-connected Android development, the device can reach the host backend through ADB reverse:

```powershell
cd C:\Android\platform-tools
.\adb.exe reverse --remove-all
.\adb.exe reverse tcp:8000 tcp:8000
.\adb.exe reverse --list
```

The Android app probes `/api/health` before authentication. It tries the reverse-mapped loopback URL first and may use the configured native fallback for safe connectivity checks. Authentication requests are not replayed to another host after failure.

## Authentication providers

Email/password sign-in uses the existing FastAPI authentication path. Mobile OTP and phone-verified signup require Twilio; email verification and password recovery require SMTP. The app fails closed if a required provider is unavailable. Setup and the exact environment variable names are in [docs/AUTH_PROVIDER_SETUP.md](docs/AUTH_PROVIDER_SETUP.md).

## Development checks

```powershell
cd C:\ARTHIQ\backend
.\venv\Scripts\python.exe -m unittest discover -s tests -v
```

```powershell
cd C:\ARTHIQ\frontend
npm run test -- --runInBand
node_modules\.bin\tsc.cmd --noEmit
```

Android Release build:

```powershell
cd C:\ARTHIQ\frontend\android
.\gradlew.bat assembleRelease -PreactNativeArchitectures=arm64-v8a
```

## Data safety

Development examples are tagged and isolated from operational records. Review `backend/scripts/seed_december_2026_demo_period.py` before running it; preview is the default, and `--apply` writes only to its preflighted development/demo business. Do not use demo or test transactions as genuine business activity or causal evidence.

Never commit `.env` files, MongoDB URLs, JWT secrets, signing keys, Android `local.properties`, databases, build outputs, or test screenshots. The root and frontend `.gitignore` files exclude these machine-local files while keeping `.env.example` files available.

## Status and limits

See [docs/DEVELOPMENT_STATUS.md](docs/DEVELOPMENT_STATUS.md) for implemented, partial, planned, and unverified workflows. See [docs/DEVELOPER_MACHINE.md](docs/DEVELOPER_MACHINE.md) for the development PC specification. The local DevWatch dashboard is described in [development-watch/README.md](development-watch/README.md); it displays only activity observed in this local checkout and does not report GitHub-hosted runs unless a GitHub integration is configured.
