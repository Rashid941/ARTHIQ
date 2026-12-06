# Technical Decisions and Open Questions

This record separates implementation choices visible in source from proposed future decisions. It does not imply that undocumented choices have been formally approved.

## Verified implementation choices

| Area | Current implementation | Evidence |
|---|---|---|
| API framework | FastAPI, routers mounted under configured `/api` prefix | `backend/app/main.py` |
| Database | MongoDB through synchronous PyMongo client | `backend/app/core/database.py` |
| Data ownership | Business-owned records carry `business_id`; indexes are commonly business-scoped | `backend/app/core/indexes.py` |
| Authentication | JWT access tokens, configured algorithm, expiry claims | `backend/app/core/security.py`, `backend/app/api/auth.py` |
| Password storage | `pwdlib` recommended password hasher | `backend/app/core/security.py` |
| Authorization | Role defaults plus owner-granted permissions and route checks | `backend/app/core/permissions.py`, route modules |
| Sales consistency | MongoDB sessions/transactions in relevant sale, inventory, return, and refund mutations | `backend/app/services/sales_service.py` |
| Frontend | React Native, Expo, TypeScript, Expo Router | `frontend/package.json`, `frontend/app/` |
| GST calculations | Frontend utility with Jest tests | `frontend/src/utils/gstCalculator.ts`, `frontend/src/utils/__tests__/gstCalculator.test.ts` |

## Current limitations and consequences

- Tenant isolation is explicit application logic. MongoDB does not automatically enforce business boundaries, so each query and mutation must include the correct business scope and membership validation.
- Transaction-based operations need a MongoDB topology that supports transactions.
- Registration uses compensating cleanup across sequential inserts, not a MongoDB transaction.
- CORS currently allows local development origins only.
- Refund processing records a manual confirmation. There is no verified provider integration or dedicated payment transaction ledger.
- No active research engine or reproducible causal methodology was found; pricing permissions alone do not implement pricing features.
- The checked-in test coverage does not establish backend regression coverage; no backend suite configuration was found.

## Planned / open decisions

- Design of payment collection and a dedicated `payment_transactions` collection, including idempotency, transaction boundaries, reconciliation, and provider integration.
- Production CORS and deployment configuration.
- Backend automated test framework and integration-test strategy for transaction-dependent flows.
- Research data provenance, causal identification strategy, estimators, validation, uncertainty reporting, and optimization constraints before building pricing recommendations.

Do not treat these open items as decisions already made or features already implemented.
