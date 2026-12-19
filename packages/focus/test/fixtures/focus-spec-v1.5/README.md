# FOCUS 1.5 example datasets (test fixtures)

These CSV files are copied unmodified from the official FOCUS specification
repository, tag `v1.5` (commit 09d09ab):

- `specification/data/ai_model_billing/*.csv`
- `specification/data/ai_prompt_caching/*.csv`
- `specification/data/contract_commitments/*.csv` (Contract Commitment dataset)
- `specification/data/sku_price_examples/*.csv` (SKU Price dataset, a preview in 1.5)
- `specification/data/invoice_detail/*.csv` (Invoice Detail dataset)

Source: https://github.com/FinOps-Open-Cost-and-Usage-Spec/FOCUS_Spec
Licence: CC-BY-4.0. Copyright (c) Joint Development Foundation Projects, LLC,
FinOps Open Cost and Usage Specification (FOCUS) Series and its contributors.

They are partial "slices" written to illustrate one feature each, so they do
not contain every Conditional column. FiceCal uses them to check that its
reader and metrics agree with the specification's own worked examples.
