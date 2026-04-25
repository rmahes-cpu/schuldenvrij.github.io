export function parseEuro(value) {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (value == null) return 0;

  let input = String(value)
    .replace(/\u00a0/g, " ")
    .replace(/[€\s]/g, "")
    .replace(/[^\d,.-]/g, "");

  if (!input || input === "-" || input === "," || input === ".") return 0;

  const sign = input.startsWith("-") ? -1 : 1;
  input = input.replace(/^-/, "");

  const lastComma = input.lastIndexOf(",");
  const lastDot = input.lastIndexOf(".");

  if (lastComma >= 0 && lastDot >= 0) {
    if (lastComma > lastDot) {
      input = input.replace(/\./g, "").replace(",", ".");
    } else {
      input = input.replace(/,/g, "");
    }
  } else if (lastComma >= 0) {
    const decimals = input.length - lastComma - 1;
    input = decimals === 2 ? input.replace(/\./g, "").replace(",", ".") : input.replace(/,/g, "");
  } else if (lastDot >= 0) {
    const decimals = input.length - lastDot - 1;
    if (decimals !== 2) input = input.replace(/\./g, "");
  }

  const parsed = Number.parseFloat(input);
  return Number.isFinite(parsed) ? sign * parsed : 0;
}

export function formatEuro(value, options = {}) {
  const amount = Number.isFinite(value) ? value : 0;
  const digits = options.digits ?? (Math.abs(amount) >= 1000 ? 0 : 2);
  return new Intl.NumberFormat(options.locale || "nl-NL", {
    style: "currency",
    currency: "EUR",
    maximumFractionDigits: digits,
    minimumFractionDigits: digits
  }).format(amount);
}

export function formatNumber(value, digits = 0) {
  return new Intl.NumberFormat("nl-NL", {
    maximumFractionDigits: digits,
    minimumFractionDigits: digits
  }).format(Number.isFinite(value) ? value : 0);
}

export function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

export function sum(values) {
  return values.reduce((total, value) => total + (Number.isFinite(value) ? value : 0), 0);
}
