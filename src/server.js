import http from "node:http";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import fsSync from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

// Load .env manually (Node --env-file is unreliable in some versions)
{
  const envPath = new URL("../.env", import.meta.url).pathname;
  if (fsSync.existsSync(envPath)) {
    for (const line of fsSync.readFileSync(envPath, "utf8").split("\n")) {
      const eq = line.indexOf("=");
      if (eq > 0 && !line.trimStart().startsWith("#")) {
        const key = line.slice(0, eq).trim();
        const value = line.slice(eq + 1).trim().replace(/^["']|["']$/g, "");
        if (key && !process.env[key]) process.env[key] = value;
      }
    }
  }
}

const require = createRequire(import.meta.url);
const { PDFDocument, StandardFonts, rgb } = require("pdf-lib");

const EXTRACT_TOOL = {
  name: "extract_document",
  description: "Extract structured financial data from a Dutch debt letter, income statement, or benefit notice.",
  input_schema: {
    type: "object",
    properties: {
      documentKind: { type: "string", enum: ["debt", "income", "benefit", "unknown"] },
      creditor: { type: "string", description: "Name of the creditor or sender organisation" },
      amount: { type: "number", description: "Outstanding amount in euros (0 if not a debt)" },
      reference: { type: "string", description: "Reference or case number" },
      deadline: { type: "string", description: "Payment deadline date, empty string if none" },
      interestRate: { type: "number", description: "Annual interest rate as a percentage, 0 if not mentioned" },
      debtType: { type: "string", enum: ["rent_arrears", "cjib_fine", "government_tax", "health_insurance", "utilities", "commercial_debt", "unknown_debt"] },
      urgency: { type: "integer", description: "Urgency 0-100 based on legal consequences", minimum: 0, maximum: 100 },
      confidence: { type: "number", description: "Extraction confidence 0-1", minimum: 0, maximum: 1 },
      incomeIndicators: {
        type: "array",
        items: {
          type: "object",
          properties: {
            label: { type: "string" },
            amount: { type: "number" },
            cadence: { type: "string", enum: ["monthly", "annual"] }
          },
          required: ["label", "amount", "cadence"]
        }
      }
    },
    required: ["documentKind", "creditor", "amount", "debtType", "urgency", "confidence", "incomeIndicators"]
  }
};

const ASSESS_BENEFITS_TOOL = {
  name: "assess_benefits",
  description: "Assess eligibility for all standard Dutch social benefits for a household, using 2026 thresholds.",
  input_schema: {
    type: "object",
    properties: {
      matches: {
        type: "array",
        items: {
          type: "object",
          properties: {
            id: { type: "string", description: "Benefit identifier, e.g. zorgtoeslag" },
            name: { type: "string", description: "Dutch name of the benefit" },
            category: { type: "string", enum: ["Landelijke toeslag", "Gemeentelijke regeling", "Landelijke kwijtschelding", "Stichting/fonds"] },
            eligible: { type: "boolean" },
            confidence: { type: "number", minimum: 0, maximum: 1 },
            monthly: { type: "number", description: "Monthly recurring value in euros, 0 if not monthly" },
            annual: { type: "number", description: "Annual lump-sum value in euros, 0 if not annual" },
            oneOff: { type: "number", description: "One-off payment in euros, 0 if not applicable" },
            reasons: { type: "array", items: { type: "string" }, description: "2-3 reasons for the eligibility decision" },
            steps: { type: "array", items: { type: "string" }, description: "2-3 actionable application steps" },
            sourceUrls: { type: "array", items: { type: "string" } }
          },
          required: ["id", "name", "category", "eligible", "confidence", "monthly", "annual", "oneOff", "reasons", "steps", "sourceUrls"]
        }
      }
    },
    required: ["matches"]
  }
};

const GENERATE_PLAN_TOOL = {
  name: "generate_plan",
  description: "Generate a prioritised debt repayment plan using the avalanche method, adapted for Dutch law.",
  input_schema: {
    type: "object",
    properties: {
      monthlyPool: { type: "number", description: "Total euros available per month for debt repayment" },
      totalMonths: { type: "number", description: "Estimated total months until debt-free" },
      schedule: {
        type: "array",
        description: "Debts ordered by legal priority, highest first",
        items: {
          type: "object",
          properties: {
            creditor: { type: "string" },
            amount: { type: "number" },
            proposedMonthlyPayment: { type: "number", description: "Monthly payment this debt receives in phase 1" },
            debtType: { type: "string", enum: ["rent_arrears", "cjib_fine", "government_tax", "health_insurance", "utilities", "commercial_debt", "unknown_debt"] },
            urgency: { type: "integer", minimum: 0, maximum: 100 },
            action: { type: "string", description: "Specific concrete action to take with this creditor" },
            settlementCandidate: { type: "boolean", description: "True if a lump-sum settlement offer is worth trying" },
            reference: { type: "string" }
          },
          required: ["creditor", "amount", "proposedMonthlyPayment", "debtType", "urgency", "action", "settlementCandidate"]
        }
      },
      strategy: { type: "array", items: { type: "string" }, description: "3-5 strategic notes for the overall plan" }
    },
    required: ["monthlyPool", "totalMonths", "schedule", "strategy"]
  }
};

const PROFILE_TOOL = {
  name: "extract_profile",
  description: "Extract household profile information from one or more Dutch financial documents.",
  input_schema: {
    type: "object",
    properties: {
      name: { type: "string", description: "Full name of the person, empty string if not found" },
      city: { type: "string", description: "City / gemeente, empty string if not found" },
      postcode: { type: "string", description: "Dutch postcode (e.g. 1058 AB), empty string if not found" },
      adults: { type: "integer", description: "Number of adults in household, 1 if unknown", minimum: 1 },
      children: { type: "integer", description: "Number of children, 0 if unknown", minimum: 0 },
      youngestChildAge: { type: "integer", description: "Age of youngest child in years, 0 if no children or unknown", minimum: 0 },
      netMonthlyIncome: { type: "number", description: "Net take-home income per month in euros, 0 if unknown" },
      annualIncome: { type: "number", description: "Gross/fiscal annual income in euros, 0 if unknown" },
      assets: { type: "number", description: "Total savings and assets in euros, 0 if unknown" },
      rent: { type: "number", description: "Monthly base rent in euros, 0 if unknown" },
      fixedCosts: { type: "number", description: "Other fixed monthly costs (insurance, subscriptions) in euros, 0 if unknown" },
      repaymentCapacity: { type: "number", description: "Stated repayment capacity per month in euros, 0 if not stated" },
      childcareMonthlyCost: { type: "number", description: "Monthly childcare cost in euros, 0 if none or unknown" },
      childcareHours: { type: "number", description: "Monthly childcare hours, 0 if unknown" },
      urgentCosts: { type: "number", description: "Urgent one-off costs in euros, 0 if none" },
      lowIncomeYears: { type: "integer", description: "Years of low income (0, 1, 2, or 3 for 3+)", minimum: 0, maximum: 3 },
      hasHealthInsurance: { type: "boolean", description: "Whether the person has Dutch health insurance (zorgverzekering)" },
      worksOrStudies: { type: "boolean", description: "Whether the person works, studies, or follows an integration track" }
    },
    required: ["name", "city", "postcode", "adults", "children", "youngestChildAge", "netMonthlyIncome", "annualIncome", "assets", "rent", "fixedCosts", "repaymentCapacity", "childcareMonthlyCost", "childcareHours", "urgentCosts", "lowIncomeYears", "hasHealthInsurance", "worksOrStudies"]
  }
};

const DRAFT_TOOL = {
  name: "draft_letters",
  description: "Draft formal payment arrangement letters for each debt creditor in Dutch or English.",
  input_schema: {
    type: "object",
    properties: {
      letters: {
        type: "array",
        items: {
          type: "object",
          properties: {
            creditor: { type: "string" },
            title: { type: "string", description: "Letter title, e.g. 'Betalingsregeling – CJIB'" },
            body: { type: "string", description: "Full formal letter text, 150–300 words" }
          },
          required: ["creditor", "title", "body"]
        }
      }
    },
    required: ["letters"]
  }
};

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const publicDir = path.join(rootDir, "public");
const port = Number(process.env.PORT || 5173);
const host = process.env.HOST || "0.0.0.0";

const vendorRoots = resolveVendorRoots();
const mobileSessions = new Map();
const MOBILE_SESSION_TTL_MS = 15 * 60 * 1000;
const MOBILE_UPLOAD_LIMIT_BYTES = 35 * 1024 * 1024;

const server = http.createServer(async (request, response) => {
  try {
    const url = new URL(request.url, `http://${request.headers.host || "localhost"}`);

    if (request.method === "GET" && url.pathname === "/api/health") {
      return sendJson(response, { ok: true, vendorRoots: Object.keys(vendorRoots) });
    }

    if (request.method === "GET" && url.pathname === "/api/cases") {
      const indexPath = path.join(rootDir, "data/datasets/index.json");
      const content = JSON.parse(await fs.readFile(indexPath, "utf8"));
      return sendJson(response, content);
    }

    const caseIdMatch = url.pathname.match(/^\/api\/cases\/([a-zA-Z0-9_-]+)$/);
    if (request.method === "GET" && caseIdMatch) {
      const caseId = caseIdMatch[1];
      const manifestPath = path.join(rootDir, "data/datasets", caseId, "manifest.json");
      const manifest = JSON.parse(await fs.readFile(manifestPath, "utf8"));
      const documents = await Promise.all(manifest.documents.map(async (doc) => {
        const textPath = doc.files?.text ? path.join(rootDir, doc.files.text) : null;
        const text = textPath ? await fs.readFile(textPath, "utf8").catch(() => "") : "";
        const fileName = (doc.files?.text || doc.id).split("/").pop();
        return { id: doc.id, title: doc.title, fileName, text };
      }));
      return sendJson(response, { profile: manifest.profile, documents });
    }

    if (request.method === "POST" && url.pathname === "/api/profile") {
      const { documents, language } = await readJsonBody(request, 2 * 1024 * 1024);
      requireApiKey();
      const profile = await inferProfileWithClaude(documents, language);
      return sendJson(response, profile);
    }

    if (request.method === "POST" && url.pathname === "/api/extract") {
      const { text, fileName } = await readJsonBody(request, 512 * 1024);
      requireApiKey();
      const result = await extractWithClaude(text, fileName);
      return sendJson(response, result);
    }

    if (request.method === "POST" && url.pathname === "/api/benefits") {
      const { profile, language } = await readJsonBody(request, 512 * 1024);
      requireApiKey();
      const matches = await assessBenefitsWithClaude(profile, language);
      return sendJson(response, matches);
    }

    if (request.method === "POST" && url.pathname === "/api/plan") {
      const { profile, benefits, language } = await readJsonBody(request, 512 * 1024);
      requireApiKey();
      const plan = await generatePlanWithClaude(profile, benefits, language);
      return sendJson(response, plan);
    }

    if (request.method === "POST" && url.pathname === "/api/draft") {
      const payload = await readJsonBody(request, 512 * 1024);
      requireApiKey();
      const letters = await draftLettersWithClaude(payload);
      return sendJson(response, { letters });
    }

    if (request.method === "POST" && url.pathname === "/api/mobile-sessions") {
      return createMobileSession(request, response);
    }

    const mobileRoute = matchMobileSessionRoute(url.pathname);
    if (mobileRoute) {
      return handleMobileSessionRoute(request, response, url, mobileRoute);
    }

    if (request.method === "POST" && url.pathname === "/api/action-pack.pdf") {
      const payload = await readJsonBody(request, 4 * 1024 * 1024);
      const pdfBytes = await renderActionPackPdf(payload);
      response.writeHead(200, {
        "Content-Type": "application/pdf",
        "Content-Disposition": "attachment; filename=\"schuldenvrij-action-pack.pdf\"",
        "Content-Length": pdfBytes.length
      });
      return response.end(Buffer.from(pdfBytes));
    }

    if (request.method === "POST" && url.pathname === "/api/letter.pdf") {
      const payload = await readJsonBody(request, 1024 * 1024);
      const pdfBytes = await renderLetterPdf(payload);
      response.writeHead(200, {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${slugFileNameServer(payload.title || "schuldenvrij-brief")}.pdf"`,
        "Content-Length": pdfBytes.length
      });
      return response.end(Buffer.from(pdfBytes));
    }

    if (request.method === "POST" && url.pathname === "/api/action-pack.doc") {
      const payload = await readJsonBody(request, 4 * 1024 * 1024);
      const docBuffer = Buffer.from(renderActionPackDoc(payload), "utf8");
      response.writeHead(200, {
        "Content-Type": "application/msword; charset=utf-8",
        "Content-Disposition": "attachment; filename=\"schuldenvrij-action-pack.doc\"",
        "Content-Length": docBuffer.length
      });
      return response.end(docBuffer);
    }

    if (request.method !== "GET" && request.method !== "HEAD") {
      return sendText(response, 405, "Method not allowed");
    }

    const vendorFile = resolveVendorFile(url.pathname);
    if (vendorFile) return sendFile(response, vendorFile, request.method === "HEAD");

    const publicFile = resolvePublicFile(url.pathname);
    return sendFile(response, publicFile, request.method === "HEAD");
  } catch (error) {
    const status = error.statusCode || 500;
    return sendText(response, status, status === 500 ? `Server error: ${error.message}` : error.message);
  }
});

server.listen(port, host, () => {
  console.log(`Schuldenvrij running at http://127.0.0.1:${port}`);
  for (const address of localIpv4Addresses()) {
    console.log(`Phone upload URL base: http://${address}:${port}`);
  }
});

function createMobileSession(request, response) {
  cleanupMobileSessions();
  const id = randomToken(9);
  const token = randomToken(12);
  const expiresAt = Date.now() + MOBILE_SESSION_TTL_MS;
  const session = {
    id,
    token,
    expiresAt,
    files: []
  };
  mobileSessions.set(id, session);

  return sendJson(response, {
    id,
    token,
    expiresAt: new Date(expiresAt).toISOString(),
    uploadUrl: `${publicBaseUrl(request)}/mobile-upload.html?s=${encodeURIComponent(id)}&t=${encodeURIComponent(token)}`
  });
}

async function handleMobileSessionRoute(request, response, url, route) {
  cleanupMobileSessions();
  const session = mobileSessions.get(route.id);
  if (!session || session.token !== url.searchParams.get("token")) {
    return sendText(response, 404, "Upload session not found or expired");
  }

  if (request.method === "GET" && route.kind === "session") {
    return sendJson(response, mobileSessionSummary(session));
  }

  if (request.method === "GET" && route.kind === "files") {
    const includeData = url.searchParams.get("includeData") === "1";
    const files = session.files
      .filter((file) => includeData ? !file.consumed : true)
      .map((file) => mobileFilePayload(file, includeData));
    return sendJson(response, {
      ok: true,
      session: mobileSessionSummary(session),
      files
    });
  }

  if (request.method === "POST" && route.kind === "files") {
    const payload = await readJsonBody(request, MOBILE_UPLOAD_LIMIT_BYTES);
    const added = addMobileFiles(session, payload.files);
    return sendJson(response, {
      ok: true,
      session: mobileSessionSummary(session),
      files: added.map((file) => mobileFilePayload(file, false))
    });
  }

  if (request.method === "POST" && route.kind === "ack") {
    const file = session.files.find((item) => item.id === route.fileId);
    if (file) file.consumed = true;
    return sendJson(response, { ok: true });
  }

  return sendText(response, 405, "Method not allowed");
}

function addMobileFiles(session, files) {
  if (!Array.isArray(files) || files.length === 0) {
    const error = new Error("No files uploaded");
    error.statusCode = 400;
    throw error;
  }

  const added = [];
  for (const input of files.slice(0, 10)) {
    const dataUrl = String(input?.dataUrl || "");
    if (!/^data:[^;,]+;base64,/.test(dataUrl)) {
      const error = new Error("Invalid file payload");
      error.statusCode = 400;
      throw error;
    }

    const file = {
      id: randomToken(9),
      name: safeFileName(input.name || "mobile-document.jpg"),
      type: String(input.type || dataUrl.slice(5, dataUrl.indexOf(";")) || "application/octet-stream").slice(0, 120),
      size: Math.max(0, Number(input.size) || estimatedDataUrlBytes(dataUrl)),
      lastModified: Number(input.lastModified) || Date.now(),
      receivedAt: new Date().toISOString(),
      dataUrl,
      consumed: false
    };
    session.files.push(file);
    added.push(file);
  }
  return added;
}

function mobileSessionSummary(session) {
  return {
    id: session.id,
    expiresAt: new Date(session.expiresAt).toISOString(),
    pendingFiles: session.files.filter((file) => !file.consumed).length,
    totalFiles: session.files.length
  };
}

function mobileFilePayload(file, includeData) {
  const payload = {
    id: file.id,
    name: file.name,
    type: file.type,
    size: file.size,
    lastModified: file.lastModified,
    receivedAt: file.receivedAt
  };
  if (includeData) payload.dataUrl = file.dataUrl;
  return payload;
}

function matchMobileSessionRoute(pathname) {
  let match = pathname.match(/^\/api\/mobile-sessions\/([^/]+)$/);
  if (match) return { kind: "session", id: decodeURIComponent(match[1]) };

  match = pathname.match(/^\/api\/mobile-sessions\/([^/]+)\/files$/);
  if (match) return { kind: "files", id: decodeURIComponent(match[1]) };

  match = pathname.match(/^\/api\/mobile-sessions\/([^/]+)\/files\/([^/]+)\/ack$/);
  if (match) return { kind: "ack", id: decodeURIComponent(match[1]), fileId: decodeURIComponent(match[2]) };

  return null;
}

function cleanupMobileSessions() {
  const now = Date.now();
  for (const [id, session] of mobileSessions) {
    if (session.expiresAt < now) mobileSessions.delete(id);
  }
}

function publicBaseUrl(request) {
  if (process.env.PUBLIC_BASE_URL) return process.env.PUBLIC_BASE_URL.replace(/\/+$/, "");

  const requestHost = request.headers.host || `127.0.0.1:${port}`;
  const hostname = requestHost.split(":")[0].replace(/^\[|\]$/g, "");
  if (!["127.0.0.1", "localhost", "::1"].includes(hostname)) {
    return `http://${requestHost}`;
  }

  const lanAddress = localIpv4Addresses()[0] || "127.0.0.1";
  return `http://${lanAddress}:${port}`;
}

function localIpv4Addresses() {
  return Object.values(os.networkInterfaces())
    .flat()
    .filter((entry) => entry && entry.family === "IPv4" && !entry.internal)
    .map((entry) => entry.address);
}

function randomToken(bytes) {
  return crypto.randomBytes(bytes).toString("base64url");
}

function safeFileName(value) {
  return String(value)
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_")
    .slice(0, 120) || "mobile-document.jpg";
}

function estimatedDataUrlBytes(dataUrl) {
  const base64 = dataUrl.slice(dataUrl.indexOf(",") + 1);
  return Math.floor(base64.length * 0.75);
}

function resolveVendorRoots() {
  const packageRoot = (name) => path.dirname(require.resolve(`${name}/package.json`));
  return {
    "/vendor/tesseract/": path.join(packageRoot("tesseract.js"), "dist"),
    "/vendor/tesseract-core/": packageRoot("tesseract.js-core"),
    "/vendor/pdfjs/": path.join(packageRoot("pdfjs-dist"), "build")
  };
}

function resolveVendorFile(pathname) {
  for (const [prefix, root] of Object.entries(vendorRoots)) {
    if (!pathname.startsWith(prefix)) continue;
    const relative = decodeURIComponent(pathname.slice(prefix.length));
    const resolved = safeJoin(root, relative);
    return resolved;
  }
  return null;
}

function resolvePublicFile(pathname) {
  const cleanPath = pathname === "/" ? "index.html" : decodeURIComponent(pathname.replace(/^\/+/, ""));
  return safeJoin(publicDir, cleanPath);
}

function safeJoin(root, relative) {
  const resolved = path.resolve(root, relative || "");
  if (!resolved.startsWith(path.resolve(root))) {
    const error = new Error("Invalid path");
    error.statusCode = 400;
    throw error;
  }
  return resolved;
}

async function sendFile(response, filePath, headOnly = false) {
  let stat;
  try {
    stat = await fs.stat(filePath);
    if (stat.isDirectory()) {
      filePath = path.join(filePath, "index.html");
      stat = await fs.stat(filePath);
    }
  } catch {
    return sendText(response, 404, "Not found");
  }

  response.writeHead(200, {
    "Content-Type": mimeType(filePath),
    "Content-Length": stat.size,
    "Cache-Control": filePath.includes("/vendor/") ? "public, max-age=31536000, immutable" : "no-cache"
  });
  if (headOnly) return response.end();
  const file = await fs.readFile(filePath);
  return response.end(file);
}

function sendJson(response, payload) {
  const body = JSON.stringify(payload);
  response.writeHead(200, {
    "Content-Type": "application/json",
    "Content-Length": Buffer.byteLength(body),
    "Cache-Control": "no-store"
  });
  response.end(body);
}

function sendText(response, status, message) {
  response.writeHead(status, { "Content-Type": "text/plain; charset=utf-8" });
  response.end(message);
}

function mimeType(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  const types = {
    ".html": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".mjs": "text/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".webmanifest": "application/manifest+json; charset=utf-8",
    ".wasm": "application/wasm",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".svg": "image/svg+xml",
    ".pdf": "application/pdf",
    ".gz": "application/gzip"
  };
  return types[ext] || "application/octet-stream";
}

function readJsonBody(request, limit) {
  return new Promise((resolve, reject) => {
    let body = "";
    request.setEncoding("utf8");
    request.on("data", (chunk) => {
      body += chunk;
      if (Buffer.byteLength(body) > limit) {
        const error = new Error("Request body too large");
        error.statusCode = 413;
        reject(error);
        request.destroy();
      }
    });
    request.on("end", () => {
      try {
        resolve(JSON.parse(body || "{}"));
      } catch {
        const error = new Error("Invalid JSON");
        error.statusCode = 400;
        reject(error);
      }
    });
    request.on("error", reject);
  });
}

async function renderActionPackPdf(pack) {
  const copy = pdfCopy(pack.language);
  const doc = await PDFDocument.create();
  const fonts = {
    regular: await doc.embedFont(StandardFonts.Helvetica),
    bold: await doc.embedFont(StandardFonts.HelveticaBold)
  };

  const state = {
    doc,
    fonts,
    page: null,
    y: 0,
    margin: 48,
    width: 595.28,
    height: 841.89
  };

  addPage(state);
  title(state, safeText(pack.title || "Schuldenvrij action pack"));
  muted(state, `${copy.generated}: ${formatDateServer(pack.createdAt || Date.now(), pack.language)}`);
  gap(state, 14);

  sectionHeading(state, copy.overview);
  for (const row of pack.overview?.rows || []) {
    keyValue(state, safeText(row[0]), safeText(row[1]));
  }

  if (pack.overview?.strategy?.length) {
    gap(state, 8);
    subheading(state, copy.strategy);
    bulletList(state, pack.overview.strategy.map(safeText));
  }

  if (pack.overview?.debts?.length) {
    gap(state, 8);
    subheading(state, copy.debts);
    for (const debt of pack.overview.debts) {
      paragraph(state, `${safeText(debt.creditor)} - ${formatEuroServer(debt.amount, pack.language)} - ${copy.proposal} ${formatEuroServer(debt.monthly, pack.language)} ${copy.perMonth}`, { bold: true });
      paragraph(state, safeText(debt.action), { size: 9 });
    }
  }

  for (const checklist of pack.checklists || []) {
    addPage(state);
    sectionHeading(state, safeText(checklist.title));
    if (checklist.value) muted(state, `${copy.estimatedAnnualValue}: ${formatEuroServer(checklist.value, pack.language)}`);
    gap(state, 8);
    subheading(state, copy.prefilled);
    for (const [key, value] of Object.entries(checklist.prefilled || {})) {
      keyValue(state, key, String(value ?? ""));
    }
    gap(state, 8);
    subheading(state, copy.checklist);
    bulletList(state, (checklist.items || []).map(safeText));
  }

  for (const letter of pack.letters || []) {
    addPage(state);
    sectionHeading(state, safeText(letter.title));
    paragraph(state, safeText(letter.body), { size: 10, lineHeight: 14 });
  }

  if (pack.sources?.length) {
    addPage(state);
    sectionHeading(state, copy.sources);
    bulletList(state, pack.sources.map(safeText));
  }

  return doc.save();
}

function requireApiKey() {
  if (!process.env.ANTHROPIC_API_KEY) {
    const error = new Error("ANTHROPIC_API_KEY not set — add it to .env");
    error.statusCode = 503;
    throw error;
  }
}

function getAnthropicClient() {
  return {
    messages: {
      create: createAnthropicMessage
    }
  };
}

async function createAnthropicMessage(payload) {
  const response = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": process.env.ANTHROPIC_API_KEY,
      "anthropic-version": "2023-06-01"
    },
    body: JSON.stringify(payload)
  });
  if (!response.ok) {
    const error = new Error(await response.text());
    error.statusCode = response.status;
    throw error;
  }
  return response.json();
}

async function inferProfileWithClaude(documents, language = "nl") {
  const client = getAnthropicClient();
  const isNl = language !== "en";
  const combinedText = (documents || [])
    .map((doc, index) => `--- Document ${index + 1}: ${doc.fileName} ---\n${String(doc.text || "").slice(0, 4000)}`)
    .join("\n\n");

  const prompt = `Extract household profile information from these Dutch financial documents. Only fill in fields you can confidently identify from the text. Use 0 for unknown numeric fields and empty string for unknown text fields.

${isNl ? "Schrijf namen en plaatsen zoals ze in de documenten staan." : "Preserve names and place names as they appear."}

DOCUMENTS:
${combinedText}`;

  const response = await client.messages.create({
    model: "claude-sonnet-4-6",
    max_tokens: 1024,
    tools: [PROFILE_TOOL],
    tool_choice: { type: "tool", name: "extract_profile" },
    messages: [{ role: "user", content: prompt }]
  });

  const toolUse = response.content.find((block) => block.type === "tool_use");
  return toolUse?.input ?? {};
}

async function extractWithClaude(text, fileName) {
  const client = getAnthropicClient();
  const response = await client.messages.create({
    model: "claude-sonnet-4-6",
    max_tokens: 1024,
    tools: [EXTRACT_TOOL],
    tool_choice: { type: "tool", name: "extract_document" },
    messages: [{
      role: "user",
      content: `Extract the financial information from this Dutch document.\nFile: ${fileName}\n\n${text}`
    }]
  });
  const toolUse = response.content.find((b) => b.type === "tool_use");
  return toolUse?.input ?? {};
}

async function assessBenefitsWithClaude(profile, language = "nl") {
  const client = getAnthropicClient();
  const isNl = language !== "en";
  const hh = profile.household || {};
  const income = hh.annualIncome || profile.annualIncome || Math.round((hh.netMonthlyIncome || 0) * 12.96);

  const prompt = `Assess all standard Dutch benefits for this household using 2026 official thresholds.

PROFILE:
- City: ${hh.city || "unknown"}
- Household: ${hh.adults || 1} adult(s), ${hh.children || 0} child(ren)${hh.youngestChildAge > 0 ? ` (youngest: ${hh.youngestChildAge} yrs)` : ""}
- Net monthly income: €${hh.netMonthlyIncome || 0} | Annual taxable income: €${income}
- Assets: €${hh.assets || 0}
- Monthly rent: €${hh.rent || 0}
- Dutch health insurance: ${hh.hasHealthInsurance !== false ? "yes" : "no"}
- Works or studies: ${hh.worksOrStudies ? "yes" : "no"}
- Low income for: ${hh.lowIncomeYears || 0} year(s)
- Monthly childcare cost: €${hh.childcareMonthlyCost || 0}, hours/month: ${hh.childcareHours || 0}
- Urgent one-off costs: €${hh.urgentCosts || 0}
- Total debt: €${profile.totalDebt || 0}

BENEFITS TO ASSESS (2026 thresholds):
1. zorgtoeslag — income limit €40,857 single/€51,142 partner, assets €146,011/€184,633, max €129/m single €250/m partner, needs health insurance
2. huurtoeslag — needs rent >0, income ≤€39,000 single/€52,000 partner, assets ≤€38,479/€76,958, rent ≤€932.93
3. kindgebonden_budget — needs 1+ child, income ≤€54,000+€6,500/child (single)/€72,000+€6,500/child (partner), ~€105/child/m + €290 single parent bonus
4. kinderopvangtoeslag — needs children + childcare cost + work/study, 33-96% of cost up to €11.23/hr max tariff
5. amsterdam_kwijtschelding — Amsterdam/Weesp only, income ≤€27,926 single/€34,263 single-parent/€38,070 partners, assets ≤€7,770/€15,540, ~€450/yr
6. collectieve_zorgverzekering_amsterdam — Amsterdam low-income + health insurance, ~€14.50/m
7. bijzondere_bijstand — Amsterdam + urgent costs > 0 + Amsterdam low-income thresholds, value = urgent costs entered
8. individuele_inkomenstoeslag_amsterdam — Amsterdam + low income 3+ yrs + age 21+, €85/yr single €170/yr partner
9. waterschapsbelasting_kwijtschelding — low income (same thresholds), ~€250/yr
10. stichting_leergeld — children aged 4-17 + low income or debt, ~€300/child/yr up to €900
11. nationaal_fonds_kinderhulp — children + poverty (high debt or low income), ~€250/child up to €750 one-off

${isNl ? "Write all reasons and steps in Dutch." : "Write all reasons and steps in English."}
Use the official belastingdienst.nl / amsterdam.nl URLs as sourceUrls where relevant.`;

  const response = await client.messages.create({
    model: "claude-sonnet-4-6",
    max_tokens: 3000,
    system: "You are a Dutch social benefits expert. Assess eligibility accurately using 2026 official thresholds.",
    tools: [ASSESS_BENEFITS_TOOL],
    tool_choice: { type: "tool", name: "assess_benefits" },
    messages: [{ role: "user", content: prompt }]
  });

  const toolUse = response.content.find((b) => b.type === "tool_use");
  if (!toolUse?.input?.matches?.length) return null;
  return toolUse.input.matches.map((m) => ({
    id: m.id,
    name: m.name,
    category: m.category,
    cadence: m.monthly > 0 ? "monthly" : m.annual > 0 ? "annual" : "one_off",
    sourceYear: 2026,
    sourceUrls: m.sourceUrls || [],
    eligible: m.eligible,
    confidence: m.confidence,
    monthly: Math.round(m.monthly || 0),
    annual: Math.round(m.annual || 0),
    oneOff: Math.round(m.oneOff || 0),
    reasons: m.reasons || [],
    steps: m.steps || []
  })).sort((a, b) => Number(b.eligible) - Number(a.eligible));
}

async function generatePlanWithClaude(profile, benefits, language = "nl") {
  const client = getAnthropicClient();
  const isNl = language !== "en";
  const hh = profile.household || {};
  const debts = profile.debts || [];
  const benefitMonthly = (benefits || [])
    .filter((b) => b.eligible)
    .reduce((s, b) => s + (b.monthly || 0) + (b.annual || 0) / 12, 0);

  const debtLines = debts.map((d, i) =>
    `${i + 1}. ${d.creditor} (${d.debtType}) — €${d.amount}${d.reference ? ` — ref: ${d.reference}` : ""}${d.deadline ? ` — deadline: ${d.deadline}` : ""} [urgency: ${d.urgency}/100]`
  ).join("\n");

  const prompt = `Create a debt repayment plan for this person.

FINANCES:
- Net monthly income: €${hh.netMonthlyIncome || 0}
- New benefit uplift: €${Math.round(benefitMonthly)}/month
- Rent + fixed costs: €${(hh.rent || 0) + (hh.fixedCosts || 0)}/month
- Existing repayment capacity: €${hh.repaymentCapacity || 0}/month
- Total debt: €${profile.totalDebt || 0}

DEBTS:
${debtLines || "No debts identified"}

RULES:
- Priority: rent_arrears > cjib_fine > government_tax > health_insurance > utilities > commercial_debt
- Avalanche: full pool goes to highest-priority debt first; €10 token minimum on all others
- monthlyPool = min(income × 0.18, income + benefits − fixed costs − €120 buffer)
- Mark commercial/unknown debts >€500 with urgency <75 as settlementCandidate
- Write strategy and action texts in ${isNl ? "Dutch" : "English"}`;

  const response = await client.messages.create({
    model: "claude-sonnet-4-6",
    max_tokens: 2000,
    system: "You are a Dutch debt counsellor. Create practical repayment plans respecting Dutch legal priorities.",
    tools: [GENERATE_PLAN_TOOL],
    tool_choice: { type: "tool", name: "generate_plan" },
    messages: [{ role: "user", content: prompt }]
  });

  const toolUse = response.content.find((b) => b.type === "tool_use");
  if (!toolUse?.input) return null;
  const p = toolUse.input;

  const mergedSchedule = p.schedule.map((cd) => {
    const orig = debts.find((d) =>
      d.creditor?.toLowerCase().includes(cd.creditor?.toLowerCase()) ||
      cd.creditor?.toLowerCase().includes(d.creditor?.toLowerCase())
    ) || {};
    return {
      ...orig,
      creditor: cd.creditor || orig.creditor,
      amount: cd.amount || orig.amount || 0,
      proposedMonthlyPayment: Math.round(cd.proposedMonthlyPayment || 0),
      debtType: cd.debtType || orig.debtType || "unknown_debt",
      urgency: cd.urgency ?? orig.urgency ?? 35,
      action: cd.action || "",
      settlementCandidate: cd.settlementCandidate || false,
      reference: cd.reference || orig.reference || "",
      documentKind: orig.documentKind || "debt"
    };
  });

  const benefitsMonthly = Math.round(benefitMonthly);
  return {
    netIncome: hh.netMonthlyIncome || 0,
    benefitsMonthly,
    benefitsAnnual: benefitsMonthly * 12,
    fixedCosts: (hh.rent || 0) + (hh.fixedCosts || 0),
    monthlyPool: Math.round(p.monthlyPool || 0),
    totalMonths: p.totalMonths || null,
    schedule: mergedSchedule,
    urgent: mergedSchedule.filter((d) => d.urgency >= 75),
    settlementCandidates: mergedSchedule.filter((d) => d.settlementCandidate),
    strategy: p.strategy || []
  };
}

async function draftLettersWithClaude({ profile, schedule, language = "nl" }) {
  const client = getAnthropicClient();
  const isNl = language !== "en";
  const debts = (schedule || []).filter((d) => d.amount > 0 && d.documentKind !== "income");
  if (!debts.length) return [];

  const debtLines = debts.map((d) =>
    `- ${d.creditor}: €${d.amount} (${d.debtType}), ref: ${d.reference || "—"}, proposed €${d.proposedMonthlyPayment}/month`
  ).join("\n");

  const profileLines = [
    `Name: ${profile.household?.name || (isNl ? "De heer/mevrouw" : "the applicant")}`,
    `City: ${profile.household?.city || "Amsterdam"}`,
    `Net monthly income: €${profile.household?.netMonthlyIncome || 0}`,
    `Repayment capacity: €${profile.household?.repaymentCapacity || 0}/month`
  ].join("\n");

  const systemPrompt = isNl
    ? "Je bent een schuldhulpverlener. Schrijf formele maar toegankelijke betalingsregelingsbrieven in correct Nederlands."
    : "You are a debt counsellor. Write formal but accessible payment arrangement letters in correct English.";

  const userPrompt = isNl
    ? `Schrijf voor elke schuld hieronder een aparte betalingsregeling brief.\n\nProfiel:\n${profileLines}\n\nSchulden:\n${debtLines}`
    : `Write a separate payment arrangement letter for each debt below.\n\nProfile:\n${profileLines}\n\nDebts:\n${debtLines}`;

  const response = await client.messages.create({
    model: "claude-sonnet-4-6",
    max_tokens: 4096,
    system: systemPrompt,
    tools: [DRAFT_TOOL],
    tool_choice: { type: "tool", name: "draft_letters" },
    messages: [{ role: "user", content: userPrompt }]
  });

  const toolUse = response.content.find((b) => b.type === "tool_use");
  return toolUse?.input?.letters ?? [];
}

async function renderLetterPdf(letter) {
  const doc = await PDFDocument.create();
  const fonts = {
    regular: await doc.embedFont(StandardFonts.Helvetica),
    bold: await doc.embedFont(StandardFonts.HelveticaBold)
  };

  const state = {
    doc,
    fonts,
    page: null,
    y: 0,
    margin: 58,
    width: 595.28,
    height: 841.89
  };

  addPage(state);
  paragraph(state, safeText(letter.body), { size: 11, lineHeight: 16 });
  return doc.save();
}

function renderActionPackDoc(pack) {
  const copy = pdfCopy(pack.language);
  const createdAt = formatDateServer(pack.createdAt || Date.now(), pack.language);
  const rows = (pack.overview?.rows || [])
    .map(([label, value]) => `<tr><th>${escapeHtmlServer(label)}</th><td>${escapeHtmlServer(value)}</td></tr>`)
    .join("");
  const strategy = (pack.overview?.strategy || [])
    .map((item) => `<li>${escapeHtmlServer(item)}</li>`)
    .join("");
  const debts = (pack.overview?.debts || [])
    .map((debt) => `
      <tr>
        <td>${escapeHtmlServer(debt.creditor)}</td>
        <td>${escapeHtmlServer(formatEuroServer(debt.amount, pack.language))}</td>
        <td>${escapeHtmlServer(formatEuroServer(debt.monthly, pack.language))}</td>
        <td>${escapeHtmlServer(debt.action)}</td>
      </tr>
    `)
    .join("");
  const checklists = (pack.checklists || [])
    .map((checklist) => `
      <section class="page">
        <h1>${escapeHtmlServer(checklist.title)}</h1>
        ${checklist.value ? `<p class="muted">${escapeHtmlServer(copy.estimatedAnnualValue)}: ${escapeHtmlServer(formatEuroServer(checklist.value, pack.language))}</p>` : ""}
        <h2>${escapeHtmlServer(copy.prefilled)}</h2>
        <table>${Object.entries(checklist.prefilled || {}).map(([key, value]) => `<tr><th>${escapeHtmlServer(key)}</th><td>${escapeHtmlServer(value ?? "")}</td></tr>`).join("")}</table>
        <h2>${escapeHtmlServer(copy.checklist)}</h2>
        <ul>${(checklist.items || []).map((item) => `<li>${escapeHtmlServer(item)}</li>`).join("")}</ul>
      </section>
    `)
    .join("");
  const letters = (pack.letters || [])
    .map((letter) => `
      <section class="page letter">
        <h1>${escapeHtmlServer(letter.title)}</h1>
        <pre>${escapeHtmlServer(letter.body)}</pre>
      </section>
    `)
    .join("");
  const sources = (pack.sources || [])
    .map((source) => `<li>${escapeHtmlServer(source)}</li>`)
    .join("");

  return `<!doctype html>
<html>
  <head>
    <meta charset="utf-8">
    <title>${escapeHtmlServer(pack.title || "Schuldenvrij action pack")}</title>
    <style>
      @page { size: A4; margin: 22mm 20mm; }
      body { font-family: Arial, Helvetica, sans-serif; color: #111; line-height: 1.45; }
      h1 { color: #154273; font-size: 22pt; margin: 0 0 14pt; }
      h2 { color: #154273; font-size: 13pt; margin: 18pt 0 8pt; }
      .muted { color: #555; }
      .page { page-break-after: always; }
      table { width: 100%; border-collapse: collapse; margin: 8pt 0 14pt; }
      th, td { border-bottom: 1px solid #d7d7d7; padding: 6pt 4pt; text-align: left; vertical-align: top; }
      th { width: 32%; color: #154273; }
      pre { white-space: pre-wrap; font-family: Arial, Helvetica, sans-serif; font-size: 11pt; line-height: 1.55; }
      .letter h1 { font-size: 16pt; }
    </style>
  </head>
  <body>
    <section class="page">
      <h1>${escapeHtmlServer(pack.title || "Schuldenvrij action pack")}</h1>
      <p class="muted">${escapeHtmlServer(copy.generated)}: ${escapeHtmlServer(createdAt)}</p>
      <h2>${escapeHtmlServer(copy.overview)}</h2>
      <table>${rows}</table>
      ${strategy ? `<h2>${escapeHtmlServer(copy.strategy)}</h2><ul>${strategy}</ul>` : ""}
      ${debts ? `<h2>${escapeHtmlServer(copy.debts)}</h2><table><tr><th>${escapeHtmlServer(copy.creditor)}</th><th>${escapeHtmlServer(copy.amount)}</th><th>${escapeHtmlServer(copy.perMonthShort)}</th><th>${escapeHtmlServer(copy.action)}</th></tr>${debts}</table>` : ""}
    </section>
    ${checklists}
    ${letters}
    ${sources ? `<section class="page"><h1>${escapeHtmlServer(copy.sources)}</h1><ul>${sources}</ul></section>` : ""}
  </body>
</html>`;
}

function addPage(state) {
  state.page = state.doc.addPage([state.width, state.height]);
  state.y = state.height - state.margin;
  state.page.drawText("Schuldenvrij", {
    x: state.margin,
    y: 24,
    size: 8,
    font: state.fonts.bold,
    color: rgb(0.36, 0.4, 0.38)
  });
}

function ensureSpace(state, needed = 32) {
  if (state.y - needed < state.margin) addPage(state);
}

function title(state, text) {
  ensureSpace(state, 42);
  state.page.drawText(text, {
    x: state.margin,
    y: state.y,
    size: 23,
    font: state.fonts.bold,
    color: rgb(0.09, 0.2, 0.18)
  });
  state.y -= 34;
}

function sectionHeading(state, text) {
  ensureSpace(state, 38);
  state.page.drawText(text, {
    x: state.margin,
    y: state.y,
    size: 16,
    font: state.fonts.bold,
    color: rgb(0.09, 0.2, 0.18)
  });
  state.y -= 24;
}

function subheading(state, text) {
  ensureSpace(state, 26);
  state.page.drawText(text, {
    x: state.margin,
    y: state.y,
    size: 11,
    font: state.fonts.bold,
    color: rgb(0.1, 0.1, 0.1)
  });
  state.y -= 17;
}

function muted(state, text) {
  paragraph(state, text, { size: 9, color: rgb(0.36, 0.4, 0.38) });
}

function keyValue(state, key, value) {
  ensureSpace(state, 18);
  const keyWidth = 150;
  state.page.drawText(`${key}:`, {
    x: state.margin,
    y: state.y,
    size: 10,
    font: state.fonts.bold,
    color: rgb(0.1, 0.1, 0.1)
  });
  state.page.drawText(value || "-", {
    x: state.margin + keyWidth,
    y: state.y,
    size: 10,
    font: state.fonts.regular,
    color: rgb(0.1, 0.1, 0.1)
  });
  state.y -= 16;
}

function bulletList(state, items) {
  for (const item of items) {
    const wrapped = wrapText(item, state.fonts.regular, 10, state.width - state.margin * 2 - 18);
    ensureSpace(state, wrapped.length * 13 + 4);
    state.page.drawText("-", {
      x: state.margin,
      y: state.y,
      size: 10,
      font: state.fonts.bold
    });
    for (const line of wrapped) {
      state.page.drawText(line, {
        x: state.margin + 16,
        y: state.y,
        size: 10,
        font: state.fonts.regular,
        color: rgb(0.1, 0.1, 0.1)
      });
      state.y -= 13;
    }
    state.y -= 2;
  }
}

function paragraph(state, text, options = {}) {
  const size = options.size || 10;
  const lineHeight = options.lineHeight || 13;
  const font = options.bold ? state.fonts.bold : state.fonts.regular;
  const color = options.color || rgb(0.1, 0.1, 0.1);
  const paragraphs = String(text || "").split("\n");

  for (const block of paragraphs) {
    if (!block.trim()) {
      state.y -= lineHeight;
      continue;
    }
    const lines = wrapText(block, font, size, state.width - state.margin * 2);
    ensureSpace(state, lines.length * lineHeight + 4);
    for (const line of lines) {
      state.page.drawText(line, {
        x: state.margin,
        y: state.y,
        size,
        font,
        color
      });
      state.y -= lineHeight;
    }
    state.y -= 2;
  }
}

function gap(state, amount) {
  state.y -= amount;
}

function wrapText(text, font, size, maxWidth) {
  const words = String(text || "").replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
  const lines = [];
  let current = "";
  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (font.widthOfTextAtSize(next, size) <= maxWidth) {
      current = next;
    } else {
      if (current) lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines.length ? lines : [""];
}

function safeText(value) {
  return String(value ?? "")
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "")
    .slice(0, 8000);
}

function pdfCopy(language = "nl") {
  if (language === "en") {
    return {
      generated: "Generated",
      overview: "Financial overview",
      strategy: "Strategy",
      debts: "Debts",
      proposal: "proposal",
      perMonth: "per month",
      perMonthShort: "Per month",
      estimatedAnnualValue: "Estimated annual value",
      prefilled: "Prefilled details",
      checklist: "Checklist",
      sources: "Sources",
      creditor: "Creditor",
      amount: "Amount",
      action: "Action"
    };
  }
  return {
    generated: "Gemaakt op",
    overview: "Financieel overzicht",
    strategy: "Strategie",
    debts: "Schulden",
    proposal: "voorstel",
    perMonth: "per maand",
    perMonthShort: "Per maand",
    estimatedAnnualValue: "Geschatte jaarwaarde",
    prefilled: "Vooringevulde gegevens",
    checklist: "Checklist",
    sources: "Bronnen",
    creditor: "Schuldeiser",
    amount: "Bedrag",
    action: "Actie"
  };
}

function formatDateServer(value, language = "nl") {
  return new Intl.DateTimeFormat(language === "en" ? "en-GB" : "nl-NL", {
    day: "numeric",
    month: "long",
    year: "numeric"
  }).format(new Date(value));
}

function escapeHtmlServer(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function formatEuroServer(value, language = "nl") {
  return new Intl.NumberFormat(language === "en" ? "en-US" : "nl-NL", {
    style: "currency",
    currency: "EUR",
    maximumFractionDigits: 0
  }).format(Number(value) || 0);
}

function slugFileNameServer(value) {
  return String(value || "schuldenvrij-brief")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80) || "schuldenvrij-brief";
}
