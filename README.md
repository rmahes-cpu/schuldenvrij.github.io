# Schuldenvrij

Schuldenvrij is a mobile- and desktop-friendly prototype for the workflow described in `schuldenvrij_plan.pdf`.

It implements:

- document upload and camera capture
- browser-side OCR for images and scanned PDF pages
- embedded-text extraction for searchable PDFs
- creditor, amount, reference, deadline, interest, and income signal extraction
- a structured financial profile
- Dutch benefits and municipal-regulation matching
- repayment prioritisation by legal urgency
- generated creditor letters, benefit checklists, and a one-page overview
- downloadable PDF action pack

## Run

```bash
npm install
npm run dev
```

Open `http://127.0.0.1:5173`.

The OCR engine uses Tesseract.js. The app serves the Tesseract worker and WebAssembly runtime locally from `node_modules`, while Dutch/English language data is downloaded and cached by Tesseract.js on first use. For a fully offline demo, place `nld.traineddata.gz` and `eng.traineddata.gz` in `public/tessdata`; the app will use them automatically.

## Sample datasets

Synthetic upload datasets live in `data/datasets`. They include real-layout PDFs, matching OCR text, expected extraction metadata, and phone-photo-style JPEGs for selected documents. Regenerate them with:

```bash
npm run generate:datasets
```

## Notes

The eligibility scanner is intentionally conservative. It uses official published thresholds where they are deterministic and estimates values when official sites require a personalised calculator. Every generated benefit item includes source links and application steps so the output can be checked before submission.

This is not legal or financial advice. It is a case-preparation tool for users, schuldhulpverleners, buurtteams, and hackathon demos.
