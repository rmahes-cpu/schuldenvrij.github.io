# Sample Document Data

This folder contains OCR and extraction fixtures for Schuldenvrij.

## `source_documents/`

Publicly available source PDFs and specimen documents gathered from official/public sites:

- Dienst Toeslagen information sheets for zorgtoeslag, huurtoeslag, kinderopvangtoeslag, and kindgebonden budget 2026.
- Dienst Toeslagen personal payment arrangement form and explanatory notes.
- Open Overheid/Ipsos report with appendices for Toeslagen attenderingsbrief concepts.
- KVK specimen invoice, payment reminder, aanmaning, and direct-debit reversal documents.
- Waternet kwijtschelding source page saved as HTML because direct `curl` download returned the web page instead of the PDF in this environment; the direct PDF URL is still listed in `research/sources.json`.

## `generated/`

Synthetic upload fixtures for realistic debt-resolution workflows. These contain no real personal data. Each fixture is available as `.txt` and `.pdf`, with expected extraction hints in `generated_manifest.json`.

Covered cases:

- Toeslagen voorschotbeschikking
- Toeslagen terugvordering
- Toeslagen income attendering
- Toeslagen kinderopvanguren attendering
- Rent arrears
- CJIB fine
- Health-insurance arrears
- Waternet waterschapsbelasting
- Gemeente Amsterdam tax assessment
- Commercial collection/14-day letter
- Utility arrears
- Salary slip
- Childcare invoice

Regenerate synthetic files with:

```bash
NODE_PATH=/Users/roshan.mahes/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules /Users/roshan.mahes/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node scripts/generate_sample_letters.js
```

## `datasets/`

Multi-document case datasets for end-to-end upload testing. These are synthetic and contain no real personal data. Each case folder contains:

- `documents/`: real-layout PDFs for OCR/PDF parsing.
- `photos/`: phone-photo-style JPEGs of selected documents, with page rotation, shadows, and tabletop background.
- `text/`: matching OCR text fixtures.
- `manifest.json`: expected profile, document types, creditors, amounts, and generated file paths.

The cases intentionally vary income, household composition, benefit eligibility, urgency, and creditor mix:

- Single parent with rent arrears, CJIB, Waternet, salary slip, and a two-page Dienst Toeslagen income attendering letter.
- Two-parent childcare mismatch with kinderopvangtoeslag repayment, childcare invoice, health-insurance debt, and utility arrears.
- Young low-income worker with zorgtoeslag decision, telecom debt, salary slip, and water reminder.
- Eviction-risk case with bailiff letter, Amsterdam tax enforcement, collection letter, and benefit specification.
- Higher-income household with commercial invoices/debts and no obvious benefit eligibility.

Regenerate the dataset cases with:

```bash
NODE_PATH=/Users/roshan.mahes/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules /Users/roshan.mahes/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node scripts/generate_case_datasets.js
```
