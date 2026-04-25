import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import { extractDocumentData } from "../public/js/extract.js";
import { inferProfileAutofill } from "../public/js/autofill.js";

const datasetRoot = path.resolve("data/datasets");

function loadCase(caseId) {
  const manifest = JSON.parse(fs.readFileSync(path.join(datasetRoot, caseId, "manifest.json"), "utf8"));
  const textDir = path.join(datasetRoot, caseId, "text");
  const documents = fs.readdirSync(textDir)
    .filter((file) => file.endsWith(".txt"))
    .sort()
    .map((file) => extractDocumentData(file, fs.readFileSync(path.join(textDir, file), "utf8")));
  return { manifest, documents };
}

test("dataset debt extraction matches expected debt documents", () => {
  for (const caseId of fs.readdirSync(datasetRoot).filter((entry) => entry.startsWith("case_"))) {
    const { manifest, documents } = loadCase(caseId);
    const expectedDebt = manifest.documents
      .filter((document) => document.kind === "debt_notice")
      .reduce((total, document) => total + (document.expected.amount || 0), 0);
    const actualDebt = documents
      .filter((document) => document.documentKind === "debt")
      .reduce((total, document) => total + document.amount, 0);
    assert.equal(Math.round(actualDebt * 100), Math.round(expectedDebt * 100), caseId);
  }
});

test("case 1 autofills income and inferred rent from uploaded letters", () => {
  const { documents } = loadCase("case_01_single_parent_amsterdam");
  const { values } = inferProfileAutofill(documents);
  assert.equal(values.netMonthlyIncome, 1690);
  assert.equal(values.annualIncome, 27900);
  assert.equal(values.rent, 780);
});

test("case 2 keeps childcare invoices out of debts and autofills childcare fields", () => {
  const { documents } = loadCase("case_02_childcare_overpayment_family");
  const invoice = documents.find((document) => document.fileName === "kinderopvang_factuur_bso.txt");
  const attendering = documents.find((document) => document.fileName === "dienst_toeslagen_attendering_kinderopvanguren.txt");
  assert.equal(invoice.documentKind, "expense");
  assert.equal(attendering.documentKind, "benefit");

  const { values } = inferProfileAutofill(documents);
  assert.equal(values.childcareMonthlyCost, 1034.6);
  assert.equal(values.childcareHours, 92);
  assert.equal(values.children, 1);
  assert.equal(values.worksOrStudies, true);
});

test("income documents autofill the profile across dataset cases", () => {
  const expectations = {
    case_03_young_worker_low_income: { netMonthlyIncome: 1420, annualIncome: 22600 },
    case_04_eviction_and_bailiff_priority: { netMonthlyIncome: 1810, annualIncome: 29600 },
    case_05_higher_income_no_benefits_commercial: { netMonthlyIncome: 5200, annualIncome: 78000 }
  };

  for (const [caseId, expected] of Object.entries(expectations)) {
    const { documents } = loadCase(caseId);
    const { values } = inferProfileAutofill(documents);
    assert.equal(values.netMonthlyIncome, expected.netMonthlyIncome, caseId);
    assert.equal(values.annualIncome, expected.annualIncome, caseId);
  }
});
