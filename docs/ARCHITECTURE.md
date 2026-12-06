# ARTHIQ Architecture

This document describes the active source observed in the repository. It does not treat the product vision as implemented functionality.

## Repository layout

- `backend/app/api/`: FastAPI route modules for authentication, businesses, staff, products, inventory, and sales.
- `backend/app/services/`: business logic, including auth, business, staff, product, inventory, invoice, and sales services.
- `backend/app/schemas/`: Pydantic request/response models and validation.
- `backend/app/core/`: settings, JWT/password security, permissions, tenant helper, MongoDB connection, and index definitions.
- `frontend/app/`: Expo Router screens and layouts.
- `frontend/services/`: API, auth, and session/token helpers.
- `frontend/src/utils/`: GST calculations and their Jest tests.
- `backend/scripts/`: explicitly named demo data scripts.

`frontend-expo-seed/` is a separate Expo seed tree and `frontend-backup-20261107/` is a backup tree; neither is the active frontend configured in `frontend/package.json`.

## Backend request flow

`backend/app/main.py` constructs the FastAPI app, connects to MongoDB during lifespan startup, and mounts auth, business, staff, product, inventory, and sales routers under the configured `/api` prefix. The database connection is made through PyMongo in `backend/app/core/database.py`; startup pings MongoDB and creates the indexes listed in `backend/app/core/indexes.py`.

Routes validate requests through schemas, check identity/membership/permissions as applicable, call service functions, and return serialized data. FastAPI handlers are synchronous `def` functions and the PyMongo client is synchronous.

## Authentication and authorization

`backend/app/core/security.py` hashes passwords with `pwdlib`'s recommended hasher and issues JWT access tokens with subject, issued-at, expiry, and token type claims. `backend/app/api/auth.py` validates bearer tokens and resolves the user ID. `backend/app/core/permissions.py` defines owner, manager, staff, and viewer defaults plus owner-granted permissions. Business-scoped routes validate active memberships and required permissions.

Tenant isolation is implemented through explicit membership checks and `business_id`-scoped database queries. `backend/app/core/tenant.py` provides validation/filter helpers, but there is no automatic database-level tenant enforcement; every affected query path must be reviewed when changed.

## MongoDB data and transaction behavior

`backend/app/core/indexes.py` defines indexes for users, memberships, businesses, products, sales, invoice counters, inventory, transactions, audit logs, staff invitations, and other collections. Indexes are created during startup. Business-owned indexes generally include `business_id`.

Sales and inventory mutations use MongoDB sessions/transactions in relevant service paths. This requires a MongoDB deployment that supports transactions. Registration instead inserts user, business, and membership records sequentially and uses compensating deletion if a later insert fails.

## Sales and refund flow

The sales service calculates invoice totals and tax fields, allocates invoice numbers, updates inventory, and supports cancellation and returns. Return records live in `sale_returns`; return processing updates stock and refund accounting. Refund processing records a manual confirmation, method/reference/notes, processor, and time. It does not initiate a transfer through a payment provider. No dedicated `payment_transactions` collection was found.

## Frontend

The active app is a React Native/Expo TypeScript application using Expo Router. Screens include auth flows and tabs for dashboard, products, inventory, GST calculator, and settings. API calls are in `frontend/services/api.ts`; auth and session handling are in `frontend/services/auth.ts` and `frontend/services/session.ts`. Session tokens use AsyncStorage on web and SecureStore on native platforms.

## Configuration and operational limits

`backend/app/core/config.py` loads settings from environment and `.env`, requires MongoDB URL and JWT secret, and enforces a minimum JWT secret length. CORS in `backend/app/main.py` currently permits localhost/127.0.0.1 origins. Deployment-specific origins and production runtime configuration are not established by the checked-in source.

MongoDB calls are synchronous. Transaction-dependent flows require transaction-capable MongoDB. The health endpoint reports a database name and a connected status; the status is not a per-request fresh connectivity probe.
