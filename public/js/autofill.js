import { parseEuro } from "./money.js";

const FIELD_LABEL_KEYS = {
  name: "field.name",
  city: "field.city",
  postcode: "field.postcode",
  adults: "field.adults",
  children: "field.children",
  netMonthlyIncome: "field.netIncome",
  annualIncome: "field.annualIncome",
  rent: "field.rent",
  childcareMonthlyCost: "field.childcareCost",
  childcareHours: "field.childcareHours",
  hasHealthInsurance: "field.healthInsurance",
  worksOrStudies: "field.worksOrStudies"
};

export function inferProfileAutofill(documents) {
  const values = {};
  const sources = {};
  const texts = documents.map((document) => document.text || "").filter(Boolean);
  const allText = texts.join("\n");

  const identity = inferIdentity(allText);
  assign(values, sources, "name", identity.name, "identity");
  assign(values, sources, "postcode", identity.postcode, "identity");
  assign(values, sources, "city", identity.city || inferCity(allText), "identity");

  const income = inferIncome(documents);
  assign(values, sources, "netMonthlyIncome", income.netMonthlyIncome, "income");
  assign(values, sources, "annualIncome", income.annualIncome, "income");

  const rent = inferRent(documents);
  assign(values, sources, "rent", rent, "rent");

  const childcare = inferChildcare(documents);
  assign(values, sources, "childcareMonthlyCost", childcare.cost, "childcare");
  assign(values, sources, "childcareHours", childcare.hours, "childcare");
  if (childcare.detected) {
    assign(values, sources, "children", 1, "childcare");
    assign(values, sources, "worksOrStudies", true, "childcare");
  }

  if (/\b(zorgverzekering|zorgverzekeraar|zorgtoeslag|premieachterstand)\b/i.test(allText)) {
    assign(values, sources, "hasHealthInsurance", true, "health");
  }

  return {
    values,
    sources,
    fields: Object.keys(values),
    labelKeys: FIELD_LABEL_KEYS
  };
}

function assign(values, sources, field, value, source) {
  if (value === undefined || value === null || value === "") return;
  if (typeof value === "number" && (!Number.isFinite(value) || value <= 0)) return;
  values[field] = typeof value === "number" ? normalizeNumber(value) : value;
  sources[field] = source;
}

function normalizeNumber(value) {
  return Number.isInteger(value) ? value : Math.round(value * 100) / 100;
}

function inferIdentity(text) {
  const lines = text.split("\n").map((line) => line.trim()).filter(Boolean);
  const postcodeLineIndex = lines.findIndex((line) => /^\s*[1-9][0-9]{3}\s?[A-Z]{2}(?:\s+.+)?$/i.test(line));
  const postcodeLine = lines[postcodeLineIndex] || "";
  const postcodeMatch = postcodeLine.match(/\b([1-9][0-9]{3}\s?[A-Z]{2})\b/i);
  const postcode = postcodeMatch ? postcodeMatch[1].replace(/\s+/, " ").toUpperCase() : "";
  let city = "";
  let name = "";

  if (postcode) {
    const cityMatch = postcodeLine.match(/[1-9][0-9]{3}\s?[A-Z]{2}\s+(.+)$/i);
    city = cleanName(cityMatch?.[1] || "");
    const previous = lines[postcodeLineIndex - 2] || lines[postcodeLineIndex - 1] || "";
    if (isLikelyPersonName(previous)) name = cleanName(previous);
  }

  return { name, postcode, city };
}

function inferCity(text) {
  const knownCities = ["Amsterdam", "Utrecht", "Rotterdam", "Haarlem", "Weesp"];
  const match = knownCities.find((city) => new RegExp(`\\b${city}\\b`, "i").test(text));
  return match || "";
}

function inferIncome(documents) {
  const indicators = documents
    .flatMap((document) => document.incomeIndicators || [])
    .filter((indicator) => isHouseholdIncome(indicator.label));

  const monthly = indicators
    .filter((indicator) => indicator.cadence === "monthly" && indicator.amount >= 300 && indicator.amount <= 15000)
    .map((indicator) => indicator.amount);
  const annual = indicators
    .filter((indicator) => indicator.cadence === "annual" && indicator.amount >= 3000 && indicator.amount <= 250000)
    .map((indicator) => indicator.amount);

  return {
    netMonthlyIncome: monthly.length ? Math.max(...monthly) : 0,
    annualIncome: annual.length ? Math.max(...annual) : 0
  };
}

function isHouseholdIncome(label) {
  return /\b(netto salaris|netto loon|netto|fiscaal loon|fiscaal jaar|jaarindicatie|uitkering|bijstand|uwv|svb|loonstrook)\b/i.test(label)
    && !/\b(zorgtoeslag|huurtoeslag|kinderopvangtoeslag|kindgebonden budget|toeslag per maand|voorschot)\b/i.test(label);
}

function inferRent(documents) {
  const direct = findMoneyNear(documents.map((document) => document.text || "").join("\n"), /\b(basishuur|huur per maand|maandhuur|rekenhuur)\b/i);
  if (direct) return direct;

  const rentDebt = documents.find((document) => document.debtType === "rent_arrears" && document.amount > 0);
  if (!rentDebt) return 0;
  const monthCount = countRentMonths(rentDebt.text);
  if (monthCount >= 2 && monthCount <= 12) return rentDebt.amount / monthCount;
  return 0;
}

function inferChildcare(documents) {
  const childcareText = documents
    .filter((document) => /\b(kinderopvang|opvanguren|lrk-nummer|uurtarief)\b/i.test(document.text || ""))
    .map((document) => document.text || "")
    .join("\n");

  if (!childcareText) return { detected: false, cost: 0, hours: 0 };

  const invoiceText = documents
    .filter((document) => document.documentKind === "expense" && /\b(kinderopvang|opvanguren|lrk-nummer|uurtarief)\b/i.test(document.text || ""))
    .map((document) => document.text || "")
    .join("\n");
  const totalLineAmount = findMoneyNear(invoiceText || childcareText, /\b(totaal te betalen|openstaand bedrag)\b/i);
  const docAmount = documents
    .filter((document) => document.documentKind === "expense" && /\b(kinderopvang|opvanguren|lrk-nummer|uurtarief)\b/i.test(document.text || ""))
    .map((document) => document.amount || 0)
    .filter(Boolean)
    .sort((a, b) => b - a)[0] || 0;

  return {
    detected: true,
    cost: totalLineAmount || docAmount,
    hours: inferChildcareHours(invoiceText || childcareText)
  };
}

function inferChildcareHours(text) {
  const sameLine = text.match(/\b(?:opvanguren(?:\s+\w+)?|nieuwe schatting)\D{0,24}(\d{1,3}(?:[,.]\d{1,2})?)\s*uur\b/i);
  if (sameLine) return parseEuro(sameLine[1]);

  const lines = text.split("\n").map((line) => line.trim()).filter(Boolean);
  for (let index = 0; index < lines.length - 1; index += 1) {
    if (!/\b(opvanguren|nieuwe schatting)\b/i.test(lines[index])) continue;
    const next = lines[index + 1].match(/^(\d{1,3}(?:[,.]\d{1,2})?)\s*uur\b/i);
    if (next) return parseEuro(next[1]);
  }
  return 0;
}

function findMoneyNear(text, labelPattern) {
  const lines = text.split("\n").map((line) => line.trim()).filter(Boolean);
  for (const line of lines) {
    if (!labelPattern.test(line)) continue;
    if (!/[€]|EUR|euro/i.test(line)) continue;
    const amount = parseEuro(line);
    if (amount > 0) return amount;
  }
  return 0;
}

function countRentMonths(text) {
  let best = 0;
  for (const line of text.split("\n")) {
    if (!/\b(huur|februari|maart|april|januari|mei|juni|juli|augustus|september|oktober|november|december)\b/i.test(line)) continue;
    if (/\b(datum|betaal|neem voor|uiterlijk)\b/i.test(line)) continue;
    const months = new Set();
    for (const match of line.matchAll(/\b(januari|februari|maart|april|mei|juni|juli|augustus|september|oktober|november|december)\b/gi)) {
      months.add(match[1].toLowerCase());
    }
    best = Math.max(best, months.size);
  }
  return best;
}

function isLikelyPersonName(value) {
  return /^[A-Z][A-Za-zÀ-ÖØ-öø-ÿ'. -]{2,60}$/.test(value)
    && !/\b(straat|laan|weg|postbus|dienst|gemeente|waternet|cjib|belasting|factuur)\b/i.test(value);
}

function cleanName(value) {
  return String(value || "").replace(/\s{2,}/g, " ").trim();
}
