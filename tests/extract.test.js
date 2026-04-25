import test from "node:test";
import assert from "node:assert/strict";

import { extractDocumentData, extractAmounts, classifyDebtType } from "../public/js/extract.js";
import { parseEuro } from "../public/js/money.js";

test("parseEuro handles Dutch money formats", () => {
  assert.equal(parseEuro("€ 1.234,56"), 1234.56);
  assert.equal(parseEuro("980,30"), 980.3);
  assert.equal(parseEuro("4.870"), 4870);
});

test("extractDocumentData finds CJIB debt fields", () => {
  const doc = extractDocumentData(
    "cjib.jpg",
    "CJIB\nAanmaning\nBetalingskenmerk 4040 8821 9900\nOpenstaand bedrag € 980,30\nBetaal uiterlijk 18-05-2026."
  );

  assert.equal(doc.creditor, "CJIB");
  assert.equal(doc.amount, 980.3);
  assert.equal(doc.reference, "4040 8821 9900");
  assert.equal(doc.deadline, "18-05-2026");
  assert.equal(doc.debtType, "cjib_fine");
  assert.ok(doc.confidence > 0.7);
});

test("amount extraction prioritizes debt context", () => {
  const amounts = extractAmounts("Factuurdatum 01-04-2026\nKvK 12345678\nTotaal openstaand € 2.340,00");
  assert.equal(amounts[0].value, 2340);
});

test("classifyDebtType detects rent arrears", () => {
  assert.equal(classifyDebtType("Huurachterstand huisuitzetting verhuurder"), "rent_arrears");
});

test("salary slips are classified as income documents", () => {
  const doc = extractDocumentData("loonstrook.png", "Loonstrook maart 2026\nNetto salaris € 1.690,00\nFiscaal loon jaarindicatie € 27.900,00");
  assert.equal(doc.documentKind, "income");
  assert.equal(doc.incomeIndicators.length, 2);
});

test("toeslagen benefit notices do not become debts", () => {
  const doc = extractDocumentData(
    "voorschotbeschikking.pdf",
    "Dienst Toeslagen\nVoorschotbeschikking toeslagen 2026\nU krijgt zorgtoeslag € 129,00 per maand\nControleer uw gegevens in Mijn toeslagen."
  );
  assert.equal(doc.documentKind, "benefit");
  assert.equal(doc.debtType, "unknown_debt");
});
