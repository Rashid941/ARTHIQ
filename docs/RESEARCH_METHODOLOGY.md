# Research Methodology and Evidence

## Current repository status

No active pricing engine, research module, causal elasticity estimator, promotion optimizer, research dataset, or model evaluation pipeline was found in the checked-in active repository. The `docs/research/` directory contains no files. The backend requirements do not include pandas, NumPy, scikit-learn, causal ML, Streamlit, or an optimization package.

Therefore, this document does not describe a currently implemented research methodology and reports no model results or performance metrics.

## Demo data is not research evidence

- `backend/scripts/seed_demo_clothing_products.py` creates example product records and notes that its prices are not verified supplier quotes or market prices.
- `backend/scripts/generate_demo_sales.py` creates synthetic sales using active product prices and tax rates. It supports preview, verification, and cleanup using a test run identifier.
- Synthetic sales are not observations of real customer behavior. They must not be used as proof of causal price response, elasticity, promotion lift, or model performance.
- Payment fields in demo sale records are simulated sale attributes, not a historical payment transaction ledger.

## Future research documentation requirements

When a research pipeline is implemented, document and version at least:

1. Dataset provenance, business consent, time coverage, units, and synthetic/observed labels.
2. Outcome, treatment, price, promotion, confounder, and unit-of-analysis definitions.
3. Identification assumptions and the causal design used to estimate price effects.
4. Data cleaning, exclusions, missingness handling, and leakage prevention.
5. Estimator implementation, baselines, hyperparameters, and reproducible environment.
6. Validation design, diagnostics, uncertainty intervals, subgroup checks, and limitations.
7. Optimization objective, constraints, guardrails, and operational evaluation before any recommendation is presented as causal or deployable.

These are documentation requirements for future work, not claims that these methods are currently implemented.
