import { annualIncome, benefitTotals, recurringMonthlyValue } from "./benefits.js";
import { sum } from "./money.js";

export function buildFinancialProfile(extractedDocuments, household) {
  const incomeIndicators = extractedDocuments.flatMap((doc) => doc.incomeIndicators || []);
  const debts = extractedDocuments
    .filter((doc) => doc.amount > 0 && doc.documentKind === "debt")
    .map((doc) => ({
      id: doc.id,
      creditor: doc.creditor,
      amount: doc.amount,
      reference: doc.reference,
      deadline: doc.deadline,
      interestRate: doc.interestRate || 0,
      debtType: doc.debtType,
      urgency: doc.urgency,
      confidence: doc.confidence,
      sourceFile: doc.fileName,
      text: doc.text
    }));

  const profile = {
    createdAt: new Date().toISOString(),
    household: normalizeHousehold(household),
    debts,
    incomeIndicators,
    totalDebt: sum(debts.map((debt) => debt.amount))
  };
  profile.annualIncome = annualIncome(profile);
  return profile;
}

export function generatePayoffPlan(profile, benefitMatches, options = {}) {
  const language = options.language || "nl";
  const totals = benefitTotals(benefitMatches);
  const debts = [...profile.debts].sort((a, b) => b.urgency - a.urgency || b.amount - a.amount);
  const netIncome = profile.household.netMonthlyIncome || estimateNetFromAnnual(profile.annualIncome);
  const existingCapacity = profile.household.repaymentCapacity || 0;
  const fixedCosts = (profile.household.rent || 0) + (profile.household.fixedCosts || 0);
  const calculatedCapacity = Math.max(0, netIncome + totals.monthlyRecurring - fixedCosts - 120);
  const monthlyPool = Math.max(existingCapacity, Math.min(calculatedCapacity, Math.max(50, netIncome * 0.18)));
  const tokenPayment = monthlyPool >= debts.length * 10 ? 10 : 0;
  const availableForPriority = Math.max(0, monthlyPool - tokenPayment * Math.max(0, debts.length - 1));
  let cursorMonth = 0;

  const schedule = debts.map((debt, index) => {
    const payment = index === 0 ? Math.max(availableForPriority, tokenPayment) : tokenPayment;
    const months = payment > 0 ? Math.ceil(debt.amount / payment) : null;
    const startsAtMonth = index === 0 ? 1 : cursorMonth + 1;
    if (months) cursorMonth += months;
    return {
      ...debt,
      proposedMonthlyPayment: Math.round(payment),
      months,
      startsAtMonth,
      action: actionForDebt(debt, language),
      settlementCandidate: isSettlementCandidate(debt, profile)
    };
  });

  const totalMonths = monthlyPool > 0 ? Math.ceil(profile.totalDebt / monthlyPool) : null;
  const urgent = schedule.filter((debt) => debt.urgency >= 75);
  const settlementCandidates = schedule.filter((debt) => debt.settlementCandidate);

  return {
    netIncome,
    benefitsMonthly: totals.monthlyRecurring,
    benefitsAnnual: totals.annual,
    fixedCosts,
    monthlyPool: Math.round(monthlyPool),
    totalMonths,
    schedule,
    urgent,
    settlementCandidates,
    strategy: buildStrategy({ profile, totals, monthlyPool, urgent, settlementCandidates, language })
  };
}

function normalizeHousehold(input) {
  return {
    name: input.name || "",
    city: input.city || "",
    postcode: input.postcode || "",
    adults: Math.max(1, Number(input.adults) || 1),
    children: Math.max(0, Number(input.children) || 0),
    youngestChildAge: Number(input.youngestChildAge) || 0,
    netMonthlyIncome: Number(input.netMonthlyIncome) || 0,
    annualIncome: Number(input.annualIncome) || 0,
    assets: Number(input.assets) || 0,
    rent: Number(input.rent) || 0,
    fixedCosts: Number(input.fixedCosts) || 0,
    repaymentCapacity: Number(input.repaymentCapacity) || 0,
    childcareMonthlyCost: Number(input.childcareMonthlyCost) || 0,
    childcareHours: Number(input.childcareHours) || 0,
    urgentCosts: Number(input.urgentCosts) || 0,
    lowIncomeYears: Number(input.lowIncomeYears) || 0,
    hasHealthInsurance: input.hasHealthInsurance !== false,
    worksOrStudies: Boolean(input.worksOrStudies)
  };
}

function estimateNetFromAnnual(value) {
  return value > 0 ? Math.round(value / 12.96) : 0;
}

function actionForDebt(debt, language = "nl") {
  const actions = language === "en"
    ? {
      rent_arrears: "Call the landlord or housing corporation today and propose a written payment arrangement to prevent eviction escalation.",
      cjib_fine: "Contact CJIB and request a payment arrangement before enforcement costs rise.",
      government_tax: "Request a waiver or payment arrangement, and ask to pause enforcement while the request is handled.",
      health_insurance: "Request a payment arrangement and check whether CAK/Zorginstituut escalation can be prevented.",
      utilities: "Ask for a payment plan and confirm that no shut-off procedure is active.",
      commercial_debt: "Send a payment-arrangement proposal and ask to freeze interest and collection costs.",
      unknown_debt: "Ask the creditor for a full debt specification and propose a temporary payment arrangement."
    }
    : {
      rent_arrears: "Bel vandaag de verhuurder of woningcorporatie en stel schriftelijk een betalingsregeling voor om huisuitzetting te voorkomen.",
      cjib_fine: "Neem contact op met het CJIB en vraag een betalingsregeling aan voordat executiekosten oplopen.",
      government_tax: "Vraag kwijtschelding of een betalingsregeling aan en vraag om invordering te pauzeren tijdens de behandeling.",
      health_insurance: "Vraag een betalingsregeling aan en controleer of escalatie naar CAK/Zorginstituut kan worden voorkomen.",
      utilities: "Vraag een betalingsregeling en laat bevestigen dat er geen afsluitprocedure loopt.",
      commercial_debt: "Stuur een voorstel voor een betalingsregeling en vraag om rente en incassokosten te bevriezen.",
      unknown_debt: "Vraag de schuldeiser om een volledige specificatie en stel tijdelijk een betalingsregeling voor."
    };
  return actions[debt.debtType] || actions.unknown_debt;
}

function isSettlementCandidate(debt, profile) {
  if (!["commercial_debt", "unknown_debt"].includes(debt.debtType)) return false;
  if (debt.amount < 500) return false;
  if (debt.urgency >= 75) return false;
  return profile.totalDebt > Math.max(2500, profile.annualIncome * 0.2);
}

function buildStrategy({ profile, totals, monthlyPool, urgent, settlementCandidates, language = "nl" }) {
  const notes = [];
  if (language === "en") {
    notes.push(`Use newly identified recurring benefits before lengthening repayment timelines: estimated recurring uplift is ${Math.round(totals.monthlyRecurring)} per month.`);
    if (urgent.length) notes.push(`Handle ${urgent.length} legally urgent debt${urgent.length === 1 ? "" : "s"} first, especially rent, CJIB, tax, utilities, and health insurance arrears.`);
    if (settlementCandidates.length) notes.push(`Prepare amicable settlement offers for ${settlementCandidates.length} lower-urgency commercial debt${settlementCandidates.length === 1 ? "" : "s"}.`);
    if (!monthlyPool) notes.push("No repayment capacity is available yet; prioritize benefit applications and request payment pauses.");
    if (profile.household.city) notes.push(`Use ${profile.household.city} municipal routes for tax waivers, special assistance, and neighborhood-team support.`);
    return notes;
  }

  notes.push(`Gebruik eerst de nieuw gevonden terugkerende toeslagen voordat aflosperiodes worden verlengd: geschatte terugkerende verbetering is ${Math.round(totals.monthlyRecurring)} per maand.`);
  if (urgent.length) notes.push(`Pak ${urgent.length} juridisch urgente schuld${urgent.length === 1 ? "" : "en"} eerst aan, vooral huur, CJIB, belasting, nutsvoorzieningen en zorgverzekering.`);
  if (settlementCandidates.length) notes.push(`Bereid minnelijke regelingen voor ${settlementCandidates.length} minder urgente commerciële schuld${settlementCandidates.length === 1 ? "" : "en"} voor.`);
  if (!monthlyPool) notes.push("Er is nog geen aflosruimte beschikbaar; geef voorrang aan toeslagaanvragen en vraag betalingspauzes aan.");
  if (profile.household.city) notes.push(`Gebruik de gemeentelijke routes in ${profile.household.city} voor kwijtschelding, bijzondere bijstand en buurtteam-ondersteuning.`);
  return notes;
}

export function suggestedSettlementOffer(debt) {
  const ratio = debt.amount >= 2500 ? 0.42 : 0.55;
  return Math.round(debt.amount * ratio);
}

export function selectedBenefitsForIncome(matches) {
  return matches.filter((match) => match.eligible && recurringMonthlyValue(match) > 0);
}
