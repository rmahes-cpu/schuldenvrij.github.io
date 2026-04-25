import { annualizedValue, recurringMonthlyValue } from "./benefits.js";
import { formatEuro } from "./money.js";
import { suggestedSettlementOffer } from "./planner.js";

const COPY = {
  nl: {
    title: "Schuldenvrij actiepakket",
    namePlaceholder: "[naam]",
    cityPlaceholder: "[postcode en woonplaats]",
    referencePlaceholder: "[kenmerk]",
    urgentOpening: "Ik wil voorkomen dat deze schuld verder escaleert en vraag daarom met spoed om een haalbare regeling.",
    normalOpening: "Ik wil deze schuld netjes oplossen en vraag om een haalbare betalingsregeling.",
    settlement: (amount) => `\n\nAls alternatief vraag ik u een minnelijke regeling te overwegen. Ik kan een eenmalig voorstel van ${formatEuro(amount)} voorbereiden zodra mijn totale schuldenoverzicht compleet is.`,
    letterTitle: (creditor) => `Betalingsregeling - ${creditor}`,
    dateLine: (city, date) => `${city ? `${city}, ` : ""}${date}`,
    subject: (reference) => `Betreft: verzoek betalingsregeling voor kenmerk ${reference}`,
    salutation: "Geachte heer/mevrouw,",
    debtLine: (amount) => `Volgens mijn administratie staat er bij u een bedrag open van ${formatEuro(amount)}.`,
    capacityLine: (monthly) => `Op basis van mijn actuele financiële overzicht kan ik ${formatEuro(monthly)} per maand betalen. Ik verzoek u dit voorstel te accepteren en tijdens de regeling rente, incassokosten en verdere maatregelen te pauzeren.`,
    confirmLine: "Wilt u mij schriftelijk bevestigen dat u akkoord gaat met deze regeling, inclusief het rekeningnummer, betalingskenmerk en de eerste betaaldatum?",
    closing: "Met vriendelijke groet,",
    checklistIdentity: "Controleer identiteit, DigiD en contactgegevens.",
    checklistFinancial: "Controleer inkomen, vermogen, toeslagpartner en medebewoners.",
    source: "Bron",
    overviewTitle: "Financieel overzicht",
    rowName: "Naam",
    rowCity: "Woonplaats",
    rowHousehold: "Huishouden",
    rowAnnualIncome: "Fiscaal jaarinkomen",
    rowNetIncome: "Netto maandinkomen",
    rowDebt: "Totale schuld",
    rowBenefits: "Geschatte terugkerende voordelen",
    rowCapacity: "Beschikbare aflosruimte",
    rowTimeline: "Geschatte looptijd",
    household: (adults, children) => `${adults} volwassene(n), ${children} kind(eren)`,
    months: (months) => `${months} maanden`,
    notCalculated: "Nog niet berekend"
  },
  en: {
    title: "Schuldenvrij action pack",
    namePlaceholder: "[name]",
    cityPlaceholder: "[postcode and city]",
    referencePlaceholder: "[reference]",
    urgentOpening: "I want to prevent this debt from escalating further, so I urgently request an affordable arrangement.",
    normalOpening: "I want to resolve this debt properly and request an affordable payment arrangement.",
    settlement: (amount) => `\n\nAs an alternative, I ask you to consider an amicable settlement. I can prepare a one-off proposal of ${formatEuro(amount, { locale: "en-US" })} once my full debt overview is complete.`,
    letterTitle: (creditor) => `Payment arrangement - ${creditor}`,
    dateLine: (city, date) => `${city ? `${city}, ` : ""}${date}`,
    subject: (reference) => `Subject: request for a payment arrangement for reference ${reference}`,
    salutation: "Dear Sir/Madam,",
    debtLine: (amount) => `According to my records, an amount of ${formatEuro(amount, { locale: "en-US" })} is outstanding with you.`,
    capacityLine: (monthly) => `Based on my current financial overview, I can pay ${formatEuro(monthly, { locale: "en-US" })} per month. I ask you to accept this proposal and pause interest, collection costs, and further measures during the arrangement.`,
    confirmLine: "Please confirm in writing that you accept this arrangement, including the bank account number, payment reference, and first payment date.",
    closing: "Kind regards,",
    checklistIdentity: "Check identity, DigiD, and contact details.",
    checklistFinancial: "Check income, assets, benefit partner status, and co-residents.",
    source: "Source",
    overviewTitle: "Financial overview",
    rowName: "Name",
    rowCity: "City",
    rowHousehold: "Household",
    rowAnnualIncome: "Fiscal annual income",
    rowNetIncome: "Net monthly income",
    rowDebt: "Total debt",
    rowBenefits: "Estimated recurring benefits",
    rowCapacity: "Available repayment capacity",
    rowTimeline: "Estimated timeline",
    household: (adults, children) => `${adults} adult${adults === 1 ? "" : "s"}, ${children} child${children === 1 ? "" : "ren"}`,
    months: (months) => `${months} months`,
    notCalculated: "Not calculated yet"
  }
};

const CREDITOR_ADDRESSES = [
  {
    match: /stadgenoot/i,
    lines: ["Stadgenoot", "Postbus 700", "1000 AS Amsterdam"]
  },
  {
    match: /\bcjib\b|centraal justitieel incassobureau/i,
    lines: ["Centraal Justitieel Incassobureau", "Postbus 1794", "8901 CB Leeuwarden"]
  },
  {
    match: /dienst toeslagen|toeslagen/i,
    lines: ["Dienst Toeslagen", "Postbus 4510", "6401 JA Heerlen"]
  },
  {
    match: /waternet/i,
    lines: ["Waternet", "Postbus 94370", "1090 GJ Amsterdam"]
  },
  {
    match: /intrum/i,
    lines: ["Intrum Nederland", "Postbus 36000", "1020 MA Amsterdam"]
  },
  {
    match: /gemeente amsterdam|amsterdam belastingen|gemeentebelasting/i,
    lines: ["Gemeente Amsterdam, afdeling Belastingen", "Postbus 23475", "1100 DZ Amsterdam"]
  },
  {
    match: /zilveren kruis|ziezo/i,
    lines: ["Klantenservice Zilveren Kruis", "Postbus 444", "2300 AK Leiden"]
  }
];

export function createActionPack(profile, benefits, plan, options = {}) {
  const copy = localizedCopy(options.language);
  const likelyBenefits = benefits.filter((benefit) => benefit.eligible);
  const letters = plan.schedule.map((debt) => creditorLetter(profile, debt, options));
  const checklists = likelyBenefits.map((benefit) => benefitChecklist(profile, benefit, options));
  const overview = financialOverview(profile, likelyBenefits, plan, options);

  return {
    title: copy.title,
    createdAt: new Date().toISOString(),
    language: options.language || "nl",
    overview,
    letters,
    checklists,
    sources: collectSources(likelyBenefits)
  };
}

export function creditorLetter(profile, debt, options = {}) {
  const copy = localizedCopy(options.language);
  const name = profile.household.name || copy.namePlaceholder;
  const monthly = debt.proposedMonthlyPayment || 25;
  const settlement = debt.settlementCandidate ? suggestedSettlementOffer(debt) : 0;
  const reference = debt.reference || copy.referencePlaceholder;
  const date = formatDisplayDate(new Date(), options.language);
  const opening = debt.urgency >= 75
    ? copy.urgentOpening
    : copy.normalOpening;
  const settlementText = settlement ? copy.settlement(settlement) : "";

  return {
    title: copy.letterTitle(debt.creditor),
    creditor: debt.creditor,
    body: [
      `${name}`,
      profile.household.postcode || copy.cityPlaceholder,
      "",
      ...creditorAddressLines(debt.creditor),
      "",
      copy.dateLine(profile.household.city, date),
      "",
      copy.subject(reference),
      "",
      copy.salutation,
      "",
      `${opening} ${copy.debtLine(debt.amount)}`,
      "",
      copy.capacityLine(monthly),
      settlementText.trim(),
      "",
      copy.confirmLine,
      "",
      copy.closing,
      "",
      name
    ].filter((line) => line !== undefined).join("\n")
  };
}

function creditorAddressLines(creditor) {
  const normalized = String(creditor || "");
  const entry = CREDITOR_ADDRESSES.find((item) => item.match.test(normalized));
  return entry ? [...entry.lines] : [normalized || "[schuldeiser]"];
}

export function benefitChecklist(profile, benefit, options = {}) {
  const copy = localizedCopy(options.language);
  return {
    title: `${benefit.name} checklist`,
    benefit: benefit.name,
    value: annualizedValue(benefit),
    items: [
      copy.checklistIdentity,
      copy.checklistFinancial,
      ...benefit.steps,
      ...benefit.sourceUrls.map((url) => `${copy.source}: ${url}`)
    ],
    prefilled: {
      name: profile.household.name || "",
      city: profile.household.city || "",
      postcode: profile.household.postcode || "",
      annualIncome: profile.annualIncome,
      assets: profile.household.assets || 0,
      adults: profile.household.adults || 1,
      children: profile.household.children || 0
    }
  };
}

export function financialOverview(profile, benefits, plan, options = {}) {
  const copy = localizedCopy(options.language);
  const locale = options.language === "en" ? "en-US" : "nl-NL";
  return {
    title: copy.overviewTitle,
    rows: [
      [copy.rowName, profile.household.name || copy.namePlaceholder],
      [copy.rowCity, profile.household.city || copy.cityPlaceholder],
      [copy.rowHousehold, copy.household(profile.household.adults, profile.household.children)],
      [copy.rowAnnualIncome, formatEuro(profile.annualIncome, { locale })],
      [copy.rowNetIncome, formatEuro(plan.netIncome, { locale })],
      [copy.rowDebt, formatEuro(profile.totalDebt, { locale })],
      [copy.rowBenefits, formatEuro(plan.benefitsMonthly, { locale })],
      [copy.rowCapacity, formatEuro(plan.monthlyPool, { locale })],
      [copy.rowTimeline, plan.totalMonths ? copy.months(plan.totalMonths) : copy.notCalculated]
    ],
    debts: plan.schedule.map((debt) => ({
      creditor: debt.creditor,
      amount: debt.amount,
      reference: debt.reference,
      priority: debt.urgency,
      monthly: debt.proposedMonthlyPayment,
      action: debt.action
    })),
    benefits: benefits.map((benefit) => ({
      name: benefit.name,
      monthly: recurringMonthlyValue(benefit),
      annualized: annualizedValue(benefit),
      confidence: benefit.confidence
    })),
    strategy: plan.strategy
  };
}

function collectSources(benefits) {
  const urls = new Set();
  benefits.forEach((benefit) => benefit.sourceUrls.forEach((url) => urls.add(url)));
  return [...urls];
}

function localizedCopy(language) {
  return COPY[language] || COPY.nl;
}

function formatDisplayDate(date, language = "nl") {
  const locale = language === "en" ? "en-GB" : "nl-NL";
  return new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "long",
    year: "numeric"
  }).format(date);
}
