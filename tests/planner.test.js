import test from "node:test";
import assert from "node:assert/strict";

import { buildFinancialProfile, generatePayoffPlan } from "../public/js/planner.js";
import { scanBenefits } from "../public/js/benefits.js";

test("payoff plan prioritizes urgent rent debt", () => {
  const extracted = [
    {
      id: "rent",
      creditor: "Woningstichting",
      amount: 2300,
      reference: "H-1",
      deadline: "03-05-2026",
      interestRate: 0,
      debtType: "rent_arrears",
      urgency: 100,
      documentKind: "debt",
      confidence: 0.9,
      fileName: "rent.pdf",
      text: "",
      incomeIndicators: []
    },
    {
      id: "webshop",
      creditor: "Intrum",
      amount: 4900,
      reference: "I-2",
      deadline: "",
      interestRate: 8,
      debtType: "commercial_debt",
      urgency: 45,
      documentKind: "debt",
      confidence: 0.8,
      fileName: "intrum.pdf",
      text: "",
      incomeIndicators: []
    }
  ];
  const household = {
    city: "Amsterdam",
    adults: 1,
    children: 0,
    netMonthlyIncome: 1700,
    annualIncome: 28000,
    assets: 500,
    rent: 750,
    fixedCosts: 450,
    repaymentCapacity: 120,
    hasHealthInsurance: true,
    lowIncomeYears: 2
  };
  const profile = buildFinancialProfile(extracted, household);
  const benefits = scanBenefits(profile);
  const plan = generatePayoffPlan(profile, benefits);

  assert.equal(plan.schedule[0].debtType, "rent_arrears");
  assert.ok(plan.schedule.some((debt) => debt.settlementCandidate));
  assert.ok(plan.monthlyPool >= 120);
});

test("income documents do not become debts", () => {
  const profile = buildFinancialProfile([
    {
      id: "salary",
      creditor: "Loonstrook",
      amount: 1690,
      debtType: "unknown_debt",
      urgency: 35,
      documentKind: "income",
      fileName: "loonstrook.png",
      text: "",
      incomeIndicators: [{ amount: 1690, cadence: "monthly", label: "Netto salaris" }]
    }
  ], { adults: 1, children: 0, netMonthlyIncome: 0 });

  assert.equal(profile.totalDebt, 0);
  assert.equal(profile.debts.length, 0);
  assert.equal(profile.incomeIndicators.length, 1);
});
