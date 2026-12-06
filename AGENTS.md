# ARTHIQ Project Instructions

ARTHIQ is a business operations application whose product vision is an AI-powered pricing intelligence platform. Treat the pricing and research capabilities described in the vision as planned unless active source code demonstrates otherwise.

## Source-first changes

- Inspect the current implementation and its callers before changing a module. Preserve existing business logic, data shapes, and API behavior wherever possible.
- Keep backend validation in schemas and services, and preserve the existing API/service/schema/core separation.
- Do not rewrite modules wholesale when a focused change will do.
- Do not change Python, TypeScript, configuration, environment, or database behavior as part of documentation-only work.
- Do not expose secrets, print environment values, or overwrite `.env` or other environment configuration.

## Business data and access control

- Business-owned records must remain scoped to the authenticated user's active business membership. Include `business_id` in database filters and writes where applicable; do not trust a client-supplied business ID without validating membership and permission.
- Preserve the role and permission checks in `backend/app/core/permissions.py` and the route-level membership checks. Invalid roles must not gain permissions.
- Keep password hashes and JWT secrets private. Tokens must continue to be validated using the configured algorithm and expiration.
- Tenant isolation is implemented through route checks and business-scoped queries, not automatically enforced by MongoDB or the `business_filter` helper. Review all affected query paths when changing data access.

## Sales, inventory, GST, and refunds

- Preserve invoice numbering, sale calculations, GST fields, inventory movements, cancellation, return quantities, refund balances, and their current API semantics when modifying related code.
- GST component calculations must preserve the existing GST-inclusive base calculation. Determine place of supply from captured transaction context and the applicable supply rule before classifying interstate/intrastate; state-code comparison alone is insufficient. Keep unsupported/special cases unavailable and never imply legal certification.
- Component calculations must reconcile at line and invoice level to the existing `tax_amount`, with deterministic Decimal rounding and residual-paise handling. Return reversals must use saved original-invoice components; legacy records without reliable source data remain unavailable.
- GST calculation fixtures must be explicitly tagged synthetic and isolated from operational sales and business reporting. Never run fixture generators against the `sales` collection or a production data path.
- Several workflows use MongoDB sessions and transactions. Confirm transaction support in the target MongoDB deployment before relying on those workflows operationally.
- Refund processing currently records manual confirmation. It is not a payment-provider integration or a dedicated payment transaction ledger.
- Do not create or imply historical payment transactions that are not present in source data.

## Research and data integrity

- No pricing engine, causal elasticity estimator, promotion optimizer, research dataset, or evaluation pipeline is verified in the active repository. Do not document these as implemented unless code and evidence are added.
- Label generated demo products and sales as demo/synthetic. Demo sales are not observed customer outcomes and must not be used to claim causal effects or model performance.
- Never invent model results, causal conclusions, datasets, or evaluation metrics.
- In the ARTHIQ development dataset, preserve synthetic provenance (`is_test_data`, `test_run_id`, `test_data_source`, and a synthetic note) on generated records and related audit/movement records. Do not let development records silently enter business-mode reporting.
- Never generate daily sales just to populate an empty period. An empty Today period must remain zero; test period filtering against existing, explicitly synthetic prior-period records.
- WhatsApp reminders are review-and-send handoffs only. Verify the recipient before opening the link; never tap Send or claim delivery. Keep authorized test recipients in development-only configuration and avoid exposing their numbers in logs or public UI.

## Verification and documentation

- Run relevant checks for code changes and report exact commands and outcomes. The repository currently has a frontend Jest test and backend operational/test-like scripts, but no conventional configured backend regression suite was found.
- Evaluate the complete user flow for approved features: source data, permissions, empty/error behavior, accessibility, theme behavior, responsive layout, and effects on existing callers. Do not treat a visible control as functional until its outcome is verified.
- For UI work, use the corresponding Stitch export as the visual authority; compare the running screen where possible and avoid unapproved hierarchy or interaction changes.
- For financial fields, preserve authoritative backend calculations and historical semantics. Do not infer unavailable values; component totals must reconcile with their source totals, and legacy records without source facts remain explicitly unavailable.
- Distinguish implemented, partially implemented, planned/recommended, and unknown behavior in documentation and status reports.
- Cite source paths for non-obvious technical claims. Update documentation when implementation changes make it stale.
- Explain technical changes in clear, simple Hinglish when reporting to the project owner.

## Active project locations

- Backend: `backend/app/`
- Active frontend: `frontend/`
- Demo scripts: `backend/scripts/`
- The `frontend-expo-seed/` directory is a separate seed tree. Its local `AGENTS.md` applies to that subtree, not to this repository root.
