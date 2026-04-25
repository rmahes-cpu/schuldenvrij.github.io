import { parseEuro } from "./money.js";

const KNOWN_CREDITORS = [
  "CJIB",
  "Belastingdienst",
  "Dienst Toeslagen",
  "Gemeente Amsterdam",
  "Waternet",
  "UWV",
  "SVB",
  "Zilveren Kruis",
  "VGZ",
  "CZ",
  "Menzis",
  "Eneco",
  "Vattenfall",
  "Essent",
  "Liander",
  "ING",
  "ABN AMRO",
  "Rabobank",
  "ICS",
  "Klarna",
  "Bol.com",
  "Intrum",
  "LAVG",
  "Syncasso",
  "Flanderijn",
  "Bos Incasso",
  "Gerechtsdeurwaarder"
];

const ADDRESS_OR_NOISE = /\b(postbus|antwoordnummer|iban|kvk|btw|telefoon|www\.|@|pagina|datum|factuurdatum)\b/i;
const MONEY_PATTERN = /(?:€\s*)?-?\d{1,3}(?:[.\u00a0 ]\d{3})*(?:,\d{2})?|(?:€\s*)?-?\d+(?:[,.]\d{2})?(?:\s*euro)?/gi;
const DATE_PATTERN = /\b(?:\d{1,2}[-/]\d{1,2}[-/]\d{2,4}|\d{1,2}\s+(?:januari|februari|maart|april|mei|juni|juli|augustus|september|oktober|november|december)\s+\d{4})\b/gi;
const REFERENCE_PATTERN = /\b(?:kenmerk|referentie|ref\.?|dossier(?:nummer)?|factuur(?:nummer)?|aanslag(?:nummer)?|betalingskenmerk|beschikking(?:snummer)?|zaaknummer)\s*[:#-]?\s*([A-Z0-9][A-Z0-9 ./-]{3,32})/i;
const INTEREST_PATTERN = /\b(?:rente|interest|vertragingsrente)[^\n]{0,28}?(\d{1,2}(?:[,.]\d{1,2})?)\s*%/i;

const AMOUNT_KEYWORDS = [
  "totaal",
  "openstaand",
  "nog te betalen",
  "te betalen",
  "vordering",
  "hoofdsom",
  "achterstand",
  "saldo",
  "bedrag",
  "aanmaning"
];

export function normalizeText(text) {
  return String(text || "")
    .replace(/\r/g, "\n")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function extractDocumentData(fileName, rawText) {
  const text = normalizeText(rawText);
  const lines = text.split("\n").map((line) => line.trim()).filter(Boolean);
  const amounts = extractAmounts(text);
  const amount = inferDebtAmount(text, amounts);
  const creditor = inferCreditor(lines, fileName);
  const reference = inferReference(text);
  const deadline = inferDeadline(text);
  const interestRate = inferInterestRate(text);
  const debtType = classifyDebtType(`${creditor}\n${text}`);
  const incomeIndicators = extractIncomeIndicators(text);
  const documentKind = inferDocumentKind(text, debtType, incomeIndicators);
  const confidence = scoreConfidence({ creditor, amount, reference, deadline, text });

  return {
    id: stableId(`${fileName}:${text.slice(0, 120)}`),
    fileName,
    creditor,
    amount,
    reference,
    deadline,
    interestRate,
    debtType,
    urgency: urgencyForDebtType(debtType),
    documentKind,
    incomeIndicators,
    text,
    confidence,
    signals: {
      amountCandidates: amounts.slice(0, 8),
      matchedLines: lines.slice(0, 16)
    }
  };
}

export function inferDocumentKind(text, debtType = classifyDebtType(text), incomeIndicators = extractIncomeIndicators(text)) {
  const lower = text.toLowerCase();
  const hasDebtSignal = /\b(aanmaning|incasso|deurwaarder|vordering|schuld|openstaand|achterstand|nog te betalen|betalingsregeling|boete|aanslag|sommering|vervaldatum|terugbetalen|te veel ontvangen)\b/.test(lower);
  const hasCurrentDebtSignal = /\b(aanmaning|incasso|deurwaarder|vordering|schuld|openstaand|achterstand|nog te betalen|betalingsregeling|boete|aanslag|sommering|vervaldatum|terugvordering|te veel ontvangen|betaal voor|terugbetalen zorgtoeslag|terugbetalen huurtoeslag|terugbetalen kinderopvangtoeslag|terugbetalen kindgebonden budget)\b/.test(lower);
  const hasCollectionSignal = /\b(aanmaning|incasso|deurwaarder|vordering|schuld|achterstand|sommering|terugvordering|te veel ontvangen|premieachterstand|huurachterstand)\b/.test(lower);
  const hasIncomeSignal = incomeIndicators.length > 0 || /\b(loonstrook|salaris|netto loon|fiscaal loon|uitkering|jaaropgaaf)\b/.test(lower);
  const hasBenefitNoticeSignal = /\b(voorschotbeschikking|krijgt u|u krijgt|controleer uw inkomen|controleer de uren|pas het inkomen voor uw toeslag|nieuwe schatting|kindgebonden budget|zorgtoeslag|huurtoeslag|kinderopvangtoeslag)\b/.test(lower);
  const hasExpenseSignal = /\b(factuur kinderopvang|lrk-nummer|opvanguren|uurtarief)\b/.test(lower);
  if (hasIncomeSignal && !hasDebtSignal) return "income";
  if (hasBenefitNoticeSignal && !hasCurrentDebtSignal) return "benefit";
  if (hasExpenseSignal && !hasCollectionSignal) return "expense";
  if (hasDebtSignal || debtType !== "unknown_debt") return "debt";
  return "unknown";
}

export function extractAmounts(text) {
  const matches = [];
  for (const match of text.matchAll(MONEY_PATTERN)) {
    const raw = match[0];
    const value = parseEuro(raw);
    if (!Number.isFinite(value) || value <= 0 || value > 250000) continue;
    const lineStart = Math.max(0, text.lastIndexOf("\n", match.index) + 1);
    const nextBreak = text.indexOf("\n", match.index + raw.length);
    const lineEnd = nextBreak === -1 ? text.length : nextBreak;
    const context = text.slice(lineStart, lineEnd).replace(/\s+/g, " ").trim();
    if (!/[€]|EUR|euro/i.test(raw) && /\b(kenmerk|referentie|dossier|factuur|aanslag|betalingskenmerk|beschikking|zaaknummer)\b/i.test(context)) {
      continue;
    }
    if (!/[€]|EUR|euro/i.test(raw) && !/[€]|EUR|euro/i.test(context) && !hasAmountKeyword(context)) {
      continue;
    }
    matches.push({
      raw,
      value,
      context,
      score: scoreAmountContext(context)
    });
  }
  return matches.sort((a, b) => b.score - a.score || b.value - a.value);
}

export function inferDebtAmount(text, amounts = extractAmounts(text)) {
  if (!amounts.length) return 0;
  const strong = amounts.filter((candidate) => candidate.score >= 3);
  if (strong.length) return strong[0].value;
  const realistic = amounts.filter((candidate) => candidate.value >= 10);
  if (!realistic.length) return amounts[0].value;
  return realistic.sort((a, b) => b.value - a.value)[0].value;
}

function scoreAmountContext(context) {
  const lower = context.toLowerCase();
  let score = 0;
  for (const keyword of AMOUNT_KEYWORDS) {
    if (lower.includes(keyword)) score += 2;
  }
  if (/[€]|euro/i.test(context)) score += 2;
  if (/\b(incl\.?|excl\.?|btw|termijn|maand|premie|huur)\b/i.test(context)) score += 1;
  if (/\b(rekeningnummer|iban|postcode|telefoon|kvk|btw nummer|betalingskenmerk|referentie)\b/i.test(context)) score -= 4;
  if (/\b(uur|uren|leeftijd|bsn|datum)\b/i.test(context)) score -= 3;
  if (/\b\d{2}[-/]\d{2}[-/]\d{4}\b/.test(context)) score -= 1;
  return score;
}

function hasAmountKeyword(context) {
  const lower = context.toLowerCase();
  return AMOUNT_KEYWORDS.some((keyword) => lower.includes(keyword));
}

function inferCreditor(lines, fileName) {
  const joined = lines.slice(0, 35).join("\n");
  for (const name of KNOWN_CREDITORS) {
    const pattern = new RegExp(`\\b${escapeRegExp(name)}\\b`, "i");
    if (pattern.test(joined)) return name;
  }

  const explicit = joined.match(/\b(?:crediteur|schuldeiser|afzender|incassant)\s*[:#-]?\s*(.{3,70})/i);
  if (explicit) return cleanCreditorLine(explicit[1]);

  const candidate = lines
    .slice(0, 12)
    .find((line) => line.length >= 4 && line.length <= 70 && !ADDRESS_OR_NOISE.test(line) && /[A-Za-z]{3}/.test(line));

  return cleanCreditorLine(candidate || fileName.replace(/\.[^.]+$/, ""));
}

function cleanCreditorLine(line) {
  return String(line || "Onbekende schuldeiser")
    .replace(/[|•]/g, " ")
    .replace(/\s{2,}/g, " ")
    .replace(/^[^A-Za-z0-9]+/, "")
    .trim()
    .slice(0, 70) || "Onbekende schuldeiser";
}

function inferReference(text) {
  const match = text.match(REFERENCE_PATTERN);
  return match ? match[1].replace(/\s{2,}/g, " ").trim() : "";
}

function inferDeadline(text) {
  const lines = text.split("\n");
  const urgencyLine = lines.find((line) => (
    /\b(voor|uiterlijk|binnen|vervaldatum|betaal|laatste)\b/i.test(line)
    && /\b(?:\d{1,2}[-/]\d{1,2}[-/]\d{2,4}|\d{1,2}\s+(?:januari|februari|maart|april|mei|juni|juli|augustus|september|oktober|november|december)\s+\d{4})\b/i.test(line)
  ));
  if (urgencyLine) {
    DATE_PATTERN.lastIndex = 0;
    const match = urgencyLine.match(DATE_PATTERN);
    if (match) return match[0];
  }
  DATE_PATTERN.lastIndex = 0;
  const first = text.match(DATE_PATTERN);
  return first ? first[0] : "";
}

function inferInterestRate(text) {
  const match = text.match(INTEREST_PATTERN);
  return match ? parseEuro(match[1]) : 0;
}

export function extractIncomeIndicators(text) {
  const lines = text.split("\n").map((line) => line.trim()).filter(Boolean);
  const indicators = [];
  for (const line of lines) {
    if (!/\b(netto|salaris|loon|uitkering|bijstand|uwv|svb|wajong|ww|ziektewet|jaarinkomen|fiscaal loon|fiscaal jaar)\b/i.test(line)) continue;
    const amounts = extractAmounts(line);
    if (!amounts.length) continue;
    indicators.push({
      label: line.slice(0, 120),
      amount: amounts[0].value,
      cadence: /\b(jaar|jaarloon|jaarinkomen|fiscaal)\b/i.test(line) ? "annual" : "monthly"
    });
  }
  return indicators.slice(0, 8);
}

export function classifyDebtType(text) {
  const lower = text.toLowerCase();
  if (/\b(cjib|boete|strafbeschikking)\b/.test(lower)) return "cjib_fine";
  if (/\b(huurachterstand|woningcorporatie|huisuitzetting|verhuurder|huur)\b/.test(lower)) return "rent_arrears";
  if (/\b(gemeentebelasting|aanslag|waterschap|waternet)\b/.test(lower)) return "government_tax";
  if (/\b(belastingdienst|toeslagen|dienst toeslagen)\b/.test(lower) && /\b(terugvordering|terugbetalen zorgtoeslag|terugbetalen huurtoeslag|terugbetalen kinderopvangtoeslag|terugbetalen kindgebonden budget|te veel ontvangen|openstaand|betalingsregeling|aanslag|kwijtschelding)\b/.test(lower)) return "government_tax";
  if (/\b(zorgverzekering|zorgverzekeraar|premieachterstand|zorginstituut|cak)\b/.test(lower)) return "health_insurance";
  if (/\b(energie|gas|elektriciteit|water|liander|essent|eneco|vattenfall)\b/.test(lower)) return "utilities";
  if (/\b(incasso|deurwaarder|vordering|aanmaning|krediet|bank|creditcard|klarna)\b/.test(lower)) return "commercial_debt";
  return "unknown_debt";
}

export function urgencyForDebtType(type) {
  const map = {
    rent_arrears: 100,
    cjib_fine: 95,
    government_tax: 82,
    health_insurance: 76,
    utilities: 72,
    commercial_debt: 45,
    unknown_debt: 35
  };
  return map[type] || 35;
}

function scoreConfidence(result) {
  let score = 0.15;
  if (result.text.length > 80) score += 0.2;
  if (result.creditor && result.creditor !== "Onbekende schuldeiser") score += 0.22;
  if (result.amount > 0) score += 0.28;
  if (result.reference) score += 0.1;
  if (result.deadline) score += 0.05;
  return Math.min(0.98, score);
}

function stableId(input) {
  let hash = 5381;
  for (let index = 0; index < input.length; index += 1) {
    hash = (hash * 33) ^ input.charCodeAt(index);
  }
  return `doc_${(hash >>> 0).toString(16)}`;
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
