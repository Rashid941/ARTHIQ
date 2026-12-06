# ARTHIQ Project Overview

## Product vision

ARTHIQ — Business, Made Intelligent — is envisioned as an AI-powered pricing intelligence platform focused on causal price elasticity estimation, dynamic promotion optimization, and business intelligence. This is the product direction, not a description of currently implemented research capabilities.

## Verified current capabilities

The active repository implements business account access and operations workflows:

- User registration/login, access tokens, business profiles, memberships, and staff roles.
- Product creation and management.
- Inventory balances and movements.
- Sales/invoice creation, listing, summaries, and cancellation.
- Item returns, return history, and refund accounting.
- A frontend GST calculator.

Backend functionality is organized under `backend/app/api/`, `backend/app/services/`, `backend/app/schemas/`, and `backend/app/core/`. The active mobile/web client is an Expo Router React Native app in `frontend/`.

## Feature status

| Capability | Status | Evidence / qualification |
|---|---|---|
| Authentication and business memberships | Implemented | `backend/app/api/auth.py`, `backend/app/services/auth_service.py` |
| Staff roles and permissions | Implemented | `backend/app/api/staff.py`, `backend/app/core/permissions.py` |
| Products and inventory | Implemented | `backend/app/api/products.py`, `backend/app/api/inventory.py` |
| Sales, invoices, cancellation, returns | Implemented | `backend/app/api/sales.py`, `backend/app/services/sales_service.py` |
| GST calculator | Implemented in frontend | `frontend/app/(tabs)/gst-calculator.tsx`, `frontend/src/utils/gstCalculator.ts` |
| Refund processing | Partially implemented | Manual confirmation and balance recording; no payment provider integration |
| Dedicated payment transaction ledger / collection | Planned | No `payment_transactions` implementation verified |
| Causal elasticity estimation | Planned / not implemented in active repository | No estimator or research pipeline found |
| Dynamic promotion optimization | Planned / not implemented in active repository | No optimizer found |
| Pricing intelligence or research dashboard | Planned / not implemented in active repository | Pricing permissions exist, but no pricing router/engine was found |

## Data integrity

`backend/scripts/seed_demo_clothing_products.py` seeds example products and states that its prices are not verified market quotes. `backend/scripts/generate_demo_sales.py` generates synthetic sale records using active product data. Those records are demo data, not observed customer outcomes, and cannot substantiate causal claims or model performance.

## Technology

- Backend: Python, FastAPI, PyMongo, MongoDB, Pydantic Settings, JWT, password hashing.
- Frontend: React Native, Expo, TypeScript, Expo Router.
- Research stack: No pandas, NumPy, scikit-learn, causal ML, optimization, or Streamlit research implementation was found in the active repository.
