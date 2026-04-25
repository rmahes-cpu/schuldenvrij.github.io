import test from "node:test";
import assert from "node:assert/strict";

import { scanBenefits, benefitTotals, isLowIncomeAmsterdam } from "../public/js/benefits.js";

const profile = {
  household: {
    city: "Amsterdam",
    adults: 1,
    children: 2,
    youngestChildAge: 8,
    netMonthlyIncome: 1690,
    annualIncome: 27900,
    assets: 950,
    rent: 820,
    fixedCosts: 455,
    hasHealthInsurance: true,
    lowIncomeYears: 3,
    childcareMonthlyCost: 0,
    childcareHours: 0,
    worksOrStudies: false
  },
  debts: [{ creditor: "Waternet", amount: 316, text: "Waterschapsbelasting" }],
  incomeIndicators: [],
  totalDebt: 4500
};

test("Amsterdam low income rule matches single parent threshold", () => {
  assert.equal(isLowIncomeAmsterdam(profile), true);
});

test("scanBenefits returns likely benefits with positive value", () => {
  const matches = scanBenefits(profile);
  const names = matches.filter((match) => match.eligible).map((match) => match.name);
  assert.ok(names.includes("Zorgtoeslag"));
  assert.ok(names.includes("Huurtoeslag"));
  assert.ok(names.includes("Kwijtschelding gemeentebelastingen"));

  const totals = benefitTotals(matches);
  assert.ok(totals.annual > 1000);
});

test("scanBenefits can render benefit explanations in English", () => {
  const matches = scanBenefits(profile, { language: "en" });
  const childBudget = matches.find((match) => match.id === "kindgebonden_budget");
  assert.equal(childBudget.name, "Child budget");
  assert.equal(childBudget.category, "National benefit");
  assert.deepEqual(childBudget.reasons.slice(0, 3), [
    "2 children filled in",
    "Assets €950 / limit €146,011",
    "Exact maximum income depends on household composition"
  ]);

  const visibleText = matches.flatMap((match) => [match.name, match.category, ...match.reasons, ...match.steps]).join("\n");
  assert.equal(/Kindgebonden budget|ingevuld|Vermogen|grens|maximuminkomen/.test(visibleText), false);
});
