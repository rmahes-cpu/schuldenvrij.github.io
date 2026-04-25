import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const sharp = require("sharp");
const { PDFDocument, StandardFonts, rgb } = require("pdf-lib");

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const datasetRoot = path.join(rootDir, "data", "datasets");

const A4 = { width: 595.28, height: 841.89 };
const euro = (value) => `EUR ${new Intl.NumberFormat("nl-NL", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value)}`;

const cases = [
  {
    id: "case_01_single_parent_amsterdam",
    title: "Single parent in Amsterdam with urgent rent arrears and missed benefits",
    profile: {
      city: "Amsterdam",
      adults: 1,
      children: 2,
      netMonthlyIncome: 1690,
      annualIncome: 27900,
      rent: 820,
      assets: 950
    },
    documents: [
      toeslagenIncomeLetter({
        id: "dienst_toeslagen_attendering_inkomen_photo",
        recipient: "B. Achternaam",
        address: "Straatweg 1\n1234AB Dorpstad",
        date: "12-08-2024",
        bsn: "123456789",
        ref: "INK VM24",
        currentRows: [["B. Achternaam", "EUR 20.000"], ["C. Achternaam", "EUR 10.500"]],
        newRows: [["B. Achternaam", "EUR 24.000"], ["C. Achternaam", "EUR 12.000"]],
        deadline: "26 augustus",
        photo: true
      }),
      debtLetter({
        id: "woningcorporatie_huurachterstand",
        org: "Woningstichting Stadgenoot",
        subject: "Huurachterstand - voorkom verdere maatregelen",
        ref: "H-2026-4412",
        date: "18 april 2026",
        amount: 2340,
        debtType: "rent_arrears",
        urgency: "urgent",
        photo: false,
        paragraphs: [
          "Volgens onze administratie is de huur van februari, maart en april niet volledig betaald.",
          "Neem voor 3 mei 2026 contact met ons op om huisuitzetting te voorkomen.",
          "Wij kunnen een betalingsregeling afspreken als u direct reageert."
        ]
      }),
      cjibLetter({ id: "cjib_aanmaning_verkeersboete_photo", amount: 980.3, ref: "4040 8821 9900", photo: true }),
      waternetLetter({ id: "waternet_waterschapsbelasting", amount: 316.2, ref: "WN-2026-7782", photo: false }),
      salarySlip({ id: "loonstrook_zorggroep_amstel", employer: "Zorggroep Amstel", net: 1690, annual: 27900, photo: true })
    ]
  },
  {
    id: "case_02_childcare_overpayment_family",
    title: "Two-parent household with childcare mismatch and Toeslagen repayment",
    profile: {
      city: "Utrecht",
      adults: 2,
      children: 1,
      netMonthlyIncome: 3120,
      annualIncome: 48100,
      rent: 1040,
      assets: 4200
    },
    documents: [
      toeslagenChildcareLetter({
        id: "dienst_toeslagen_attendering_kinderopvanguren",
        recipient: "R. van Dijk",
        address: "Plantsoenlaan 88\n3521ZZ Utrecht",
        date: "21-03-2026",
        ref: "KOT UUR26",
        declaredHours: 138,
        reportedHours: 92,
        photo: true
      }),
      childcareInvoice({ id: "kinderopvang_factuur_bso", org: "BSO De Springplank", amount: 1034.6, hours: 92, hourly: 11.25, photo: true }),
      toeslagenRepayment({ id: "dienst_toeslagen_terugvordering_kot", benefit: "kinderopvangtoeslag", amount: 1688.4, ref: "KOT-2025-662819", photo: false }),
      debtLetter({
        id: "zorgverzekeraar_premieachterstand",
        org: "VGZ Zorgverzekeraar",
        subject: "Premieachterstand zorgverzekering",
        ref: "VGZ-772019-26",
        date: "14 april 2026",
        amount: 536.88,
        debtType: "health_insurance",
        urgency: "high",
        photo: true,
        paragraphs: [
          "Wij hebben uw premie voor februari, maart en april nog niet ontvangen.",
          "Betaal voor 1 mei 2026 of spreek een regeling af.",
          "Zonder regeling kan de achterstand worden overgedragen."
        ]
      }),
      utilityLetter({ id: "energie_jaarafrekening_achterstand", org: "Eneco", amount: 742.15, ref: "EN-2026-32088", photo: false })
    ]
  },
  {
    id: "case_03_young_worker_low_income",
    title: "Young worker with small debts and likely zorgtoeslag",
    profile: {
      city: "Rotterdam",
      adults: 1,
      children: 0,
      netMonthlyIncome: 1420,
      annualIncome: 22600,
      rent: 710,
      assets: 300
    },
    documents: [
      toeslagenDecision({ id: "dienst_toeslagen_voorschotbeschikking_zorg", amount: 129, annualIncome: 22600, photo: true }),
      debtLetter({
        id: "telecom_laatste_aanmaning",
        org: "Odido Nederland",
        subject: "Laatste aanmaning abonnement",
        ref: "OD-4492011",
        date: "9 april 2026",
        amount: 188.64,
        debtType: "commercial_debt",
        urgency: "normal",
        photo: true,
        paragraphs: [
          "Wij hebben de facturen van januari en februari nog niet ontvangen.",
          "Betaal binnen 14 dagen om incassokosten te voorkomen.",
          "Als betaling niet mogelijk is, neem dan contact op voor een regeling."
        ]
      }),
      salarySlip({ id: "loonstrook_fietsenwinkel", employer: "Fietsenwinkel Maas", net: 1420, annual: 22600, photo: false }),
      utilityLetter({ id: "waterbedrijf_betalingsherinnering", org: "Evides Waterbedrijf", amount: 94.2, ref: "EV-100923", photo: false })
    ]
  },
  {
    id: "case_04_eviction_and_bailiff_priority",
    title: "Urgent eviction-risk case with bailiff, tax, and commercial debt",
    profile: {
      city: "Amsterdam",
      adults: 1,
      children: 0,
      netMonthlyIncome: 1810,
      annualIncome: 29600,
      rent: 930,
      assets: 120
    },
    documents: [
      bailiffLetter({ id: "deurwaarder_exploot_huur", amount: 3890.75, ref: "LAVG-2026-90311", photo: true }),
      debtLetter({
        id: "gemeente_amsterdam_dwangbevel",
        org: "Gemeente Amsterdam Belastingen",
        subject: "Dwangbevel gemeentelijke belastingen",
        ref: "GA-2026-882710",
        date: "7 april 2026",
        amount: 612.4,
        debtType: "government_tax",
        urgency: "high",
        photo: true,
        paragraphs: [
          "U hebt de aanslag gemeentelijke belastingen nog niet betaald.",
          "Betaal direct of vraag een betalingsregeling aan via Mijn Belastingen.",
          "Mogelijk komt u in aanmerking voor kwijtschelding."
        ]
      }),
      incassoLetter({ id: "intrum_webwinkel_vordering", amount: 2875.2, ref: "IN-22091-B", photo: false }),
      salarySlip({ id: "uitkeringsspecificatie_participatiewet", employer: "Gemeente Amsterdam Uitkering", net: 1810, annual: 29600, photo: false })
    ]
  },
  {
    id: "case_05_higher_income_no_benefits_commercial",
    title: "Higher-income household with commercial debts and no obvious benefit eligibility",
    profile: {
      city: "Haarlem",
      adults: 2,
      children: 0,
      netMonthlyIncome: 5200,
      annualIncome: 78000,
      rent: 1450,
      assets: 31000
    },
    documents: [
      invoiceLike({ id: "kvk_style_factuur_consultancy", org: "Noordzee Consultancy", amount: 2420, ref: "NC-2026-041", photo: true }),
      debtLetter({
        id: "creditcard_ics_achterstand",
        org: "ICS Cards",
        subject: "Achterstand creditcardbetaling",
        ref: "ICS-77820",
        date: "11 april 2026",
        amount: 3240.55,
        debtType: "commercial_debt",
        urgency: "normal",
        photo: true,
        paragraphs: [
          "Het minimaal te betalen bedrag is niet op tijd ontvangen.",
          "Betaal binnen 14 dagen of neem contact op voor een betalingsregeling.",
          "Bij uitblijven van betaling kan de kaart worden geblokkeerd."
        ]
      }),
      incassoLetter({ id: "incasso_meubelwinkel", amount: 1199.99, ref: "BOS-2026-7762", photo: false }),
      salarySlip({ id: "loonstrook_partner_hoog_inkomen", employer: "TechNova B.V.", net: 5200, annual: 78000, photo: false })
    ]
  }
];

await fs.rm(datasetRoot, { recursive: true, force: true });
await fs.mkdir(datasetRoot, { recursive: true });

const index = [];
for (const scenario of cases) {
  const caseDir = path.join(datasetRoot, scenario.id);
  const docsDir = path.join(caseDir, "documents");
  const photosDir = path.join(caseDir, "photos");
  const textDir = path.join(caseDir, "text");
  await fs.mkdir(docsDir, { recursive: true });
  await fs.mkdir(photosDir, { recursive: true });
  await fs.mkdir(textDir, { recursive: true });

  const documents = [];
  for (const document of scenario.documents) {
    const paths = await writeDocumentAssets(document, { docsDir, photosDir, textDir });
    documents.push({
      id: document.id,
      title: document.title,
      kind: document.kind,
      expected: document.expected,
      files: relativeFiles(paths)
    });
  }

  const manifest = {
    id: scenario.id,
    title: scenario.title,
    profile: scenario.profile,
    generatedAt: new Date().toISOString(),
    documents
  };
  await fs.writeFile(path.join(caseDir, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  index.push({
    id: scenario.id,
    title: scenario.title,
    profile: scenario.profile,
    documentCount: documents.length,
    photoCount: documents.reduce((sum, document) => sum + (document.files.photos?.length || (document.files.photo ? 1 : 0)), 0),
    manifest: path.relative(rootDir, path.join(caseDir, "manifest.json"))
  });
}

await fs.writeFile(path.join(datasetRoot, "index.json"), `${JSON.stringify({ generatedAt: new Date().toISOString(), cases: index }, null, 2)}\n`);
console.log(`Generated ${cases.length} datasets in ${path.relative(rootDir, datasetRoot)}`);

async function writeDocumentAssets(document, dirs) {
  const pdfPath = path.join(dirs.docsDir, `${document.id}.pdf`);
  const textPath = path.join(dirs.textDir, `${document.id}.txt`);
  const photoPath = path.join(dirs.photosDir, `${document.id}.jpg`);
  await fs.writeFile(textPath, document.text, "utf8");
  await writePdf(pdfPath, document);
  const paths = { pdf: pdfPath, text: textPath };
  if (document.photo) {
    const photoPaths = [];
    for (const [index] of document.pages.entries()) {
      const pagePhotoPath = document.pages.length === 1
        ? photoPath
        : path.join(dirs.photosDir, `${document.id}_page_${index + 1}.jpg`);
      await writeDocumentPhoto(pagePhotoPath, document, index);
      photoPaths.push(pagePhotoPath);
    }
    paths.photo = photoPaths[0];
    paths.photos = photoPaths;
  }
  return paths;
}

function relativeFiles(paths) {
  return Object.fromEntries(Object.entries(paths).map(([key, value]) => [
    key,
    Array.isArray(value) ? value.map((filePath) => path.relative(rootDir, filePath)) : path.relative(rootDir, value)
  ]));
}

async function writePdf(filePath, document) {
  const pdf = await PDFDocument.create();
  const fonts = {
    regular: await pdf.embedFont(StandardFonts.Helvetica),
    bold: await pdf.embedFont(StandardFonts.HelveticaBold),
    italic: await pdf.embedFont(StandardFonts.HelveticaOblique)
  };

  for (const pageSpec of document.pages) {
    const page = pdf.addPage([A4.width, A4.height]);
    drawPage(page, fonts, pageSpec, document.template);
  }

  await fs.writeFile(filePath, await pdf.save());
}

function drawPage(page, fonts, spec, template) {
  const colors = palette(template);
  if (template === "toeslagen") drawToeslagenHeader(page, fonts, colors, spec);
  else drawGenericHeader(page, fonts, colors, spec);

  drawTextBlock(page, fonts, spec, colors);
}

function drawToeslagenHeader(page, fonts, colors, spec) {
  page.drawRectangle({ x: 246, y: 730, width: 38, height: 106, color: rgb(0.08, 0.27, 0.48) });
  page.drawText("NL", { x: 258, y: 766, size: 13, font: fonts.bold, color: rgb(1, 1, 1) });
  page.drawText("Dienst Toeslagen", { x: 295, y: 760, size: 11, font: fonts.bold, color: colors.ink });
  page.drawText("Ministerie van Financien", { x: 295, y: 746, size: 10, font: fonts.italic, color: colors.ink });
  page.drawText(spec.returnAddress || "Dienst Toeslagen, Postbus 4510, 6401 JA Heerlen, The Netherlands", {
    x: 70,
    y: 684,
    size: 7,
    font: fonts.regular,
    color: colors.ink
  });
}

function drawGenericHeader(page, fonts, colors, spec) {
  page.drawRectangle({ x: 42, y: 786, width: 511, height: 28, color: colors.banner });
  page.drawText(spec.org || spec.title, { x: 54, y: 796, size: 13, font: fonts.bold, color: rgb(1, 1, 1) });
  if (spec.subOrg) page.drawText(spec.subOrg, { x: 54, y: 774, size: 9, font: fonts.regular, color: colors.muted });
}

function drawTextBlock(page, fonts, spec, colors) {
  for (const item of spec.items) {
    if (item.type === "address") {
      drawLines(page, fonts.bold, item.lines, item.x || 70, item.y, 9.5, 13, colors.ink);
    } else if (item.type === "meta") {
      let y = item.y;
      for (const row of item.rows) {
        page.drawText(row[0], { x: item.x, y, size: 7, font: fonts.bold, color: colors.ink });
        page.drawText(row[1], { x: item.x, y: y - 9, size: 7, font: fonts.regular, color: colors.ink });
        y -= 23;
      }
    } else if (item.type === "subject") {
      page.drawText(`Onderwerp: ${item.text}`, { x: item.x || 70, y: item.y, size: 9, font: fonts.bold, color: colors.ink });
    } else if (item.type === "heading") {
      page.drawText(item.text, { x: item.x || 70, y: item.y, size: item.size || 11, font: fonts.bold, color: colors.accent });
    } else if (item.type === "paragraph") {
      drawWrapped(page, fonts.regular, item.text, item.x || 70, item.y, item.width || 390, item.size || 9.5, item.lineHeight || 13, colors.ink);
    } else if (item.type === "bullet") {
      drawBullet(page, fonts, item.text, item.x || 82, item.y, item.width || 360, colors);
    } else if (item.type === "callout") {
      drawCallout(page, fonts, item, colors);
    } else if (item.type === "table") {
      drawTable(page, fonts, item, colors);
    } else if (item.type === "signature") {
      drawLines(page, fonts.regular, item.lines, item.x || 70, item.y, 9.5, 14, colors.ink);
    } else if (item.type === "pageNumber") {
      page.drawText(item.text, { x: item.x || 465, y: 28, size: 7, font: fonts.regular, color: colors.ink });
    }
  }
}

function drawCallout(page, fonts, item, colors) {
  page.drawRectangle({ x: item.x || 70, y: item.y - item.height + 10, width: item.width || 380, height: item.height, color: colors.callout });
  let y = item.y;
  for (const line of item.lines) {
    const font = line.bold ? fonts.bold : fonts.regular;
    const color = line.accent ? colors.accent : colors.ink;
    drawWrapped(page, font, line.text, (item.x || 70) + 10, y, (item.width || 380) - 20, line.size || 9, line.lineHeight || 12, color);
    y -= line.after || 17;
  }
}

function drawTable(page, fonts, item, colors) {
  let y = item.y;
  for (const row of item.rows) {
    page.drawText(row[0], { x: item.x, y, size: 9, font: fonts.bold, color: colors.ink });
    page.drawText(row[1], { x: item.x + 135, y, size: 9, font: fonts.bold, color: colors.ink });
    y -= 23;
  }
}

function drawBullet(page, fonts, text, x, y, width, colors) {
  page.drawText("-", { x, y, size: 9.5, font: fonts.bold, color: colors.ink });
  drawWrapped(page, fonts.regular, text, x + 15, y, width, 9, 12, colors.ink);
}

function drawLines(page, font, lines, x, y, size, lineHeight, color) {
  for (const line of lines) {
    page.drawText(line, { x, y, size, font, color });
    y -= lineHeight;
  }
}

function drawWrapped(page, font, text, x, y, width, size, lineHeight, color) {
  for (const line of wrapPdf(text, font, size, width)) {
    page.drawText(line, { x, y, size, font, color });
    y -= lineHeight;
  }
}

function wrapPdf(text, font, size, width) {
  const words = String(text).split(/\s+/).filter(Boolean);
  const lines = [];
  let current = "";
  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (font.widthOfTextAtSize(next, size) <= width) current = next;
    else {
      if (current) lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

async function writeDocumentPhoto(filePath, document, pageIndex = 0) {
  const svg = makePhotoSvg(document.pages[pageIndex], document.template);
  const pagePng = await sharp(Buffer.from(svg)).png().toBuffer();
  const angle = hashAngle(document.id);
  const rotated = await sharp(pagePng)
    .resize({ width: 1020 })
    .modulate({ brightness: 1.02, saturation: 0.92 })
    .blur(0.3)
    .rotate(angle, { background: "#ece8dd" })
    .png()
    .toBuffer();

  const metadata = await sharp(rotated).metadata();
  const background = await sharp({
    create: {
      width: metadata.width + 170,
      height: metadata.height + 170,
      channels: 3,
      background: "#d9d2c3"
    }
  })
    .composite([
      {
        input: Buffer.from(`<svg width="${metadata.width + 170}" height="${metadata.height + 170}" xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#eee7da"/><stop offset="1" stop-color="#c8c0b2"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#g)"/><circle cx="80" cy="120" r="130" fill="#ffffff" opacity=".18"/><circle cx="${metadata.width + 50}" cy="${metadata.height + 20}" r="190" fill="#8a8173" opacity=".12"/></svg>`),
        left: 0,
        top: 0
      },
      {
        input: Buffer.from(`<svg width="${metadata.width}" height="${metadata.height}" xmlns="http://www.w3.org/2000/svg"><rect x="18" y="22" width="${metadata.width - 36}" height="${metadata.height - 44}" rx="18" fill="#000" opacity=".20"/></svg>`),
        left: 83,
        top: 83
      },
      { input: rotated, left: 70, top: 70 }
    ])
    .jpeg({ quality: 88 })
    .toBuffer();

  await fs.writeFile(filePath, background);
}

function makePhotoSvg(spec, template) {
  const colors = svgPalette(template);
  const body = spec.items.map((item) => svgItem(item, colors)).join("\n");
  const header = template === "toeslagen" ? svgToeslagenHeader(colors) : svgGenericHeader(spec, colors);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1190" height="1684" viewBox="0 0 595 842">
    <rect width="595" height="842" fill="#fff"/>
    <rect x="1" y="1" width="593" height="840" fill="none" stroke="#d7d7d7"/>
    ${header}
    ${body}
  </svg>`;
}

function svgToeslagenHeader(colors) {
  return `<rect x="246" y="6" width="38" height="106" fill="#164777"/>
    <text x="257" y="75" font-size="13" font-weight="700" fill="#fff">NL</text>
    <text x="296" y="78" font-size="11" font-weight="700" fill="${colors.ink}">Dienst Toeslagen</text>
    <text x="296" y="93" font-size="10" font-style="italic" fill="${colors.ink}">Ministerie van Financien</text>
    <text x="70" y="156" font-size="7" fill="${colors.ink}">Dienst Toeslagen, Postbus 4510, 6401 JA Heerlen, The Netherlands</text>`;
}

function svgGenericHeader(spec, colors) {
  return `<rect x="42" y="28" width="511" height="31" fill="${colors.banner}"/>
    <text x="54" y="48" font-size="13" font-weight="700" fill="#fff">${esc(spec.org || spec.title)}</text>`;
}

function svgItem(item, colors) {
  if (item.type === "address") return svgLines(item.lines, item.x || 70, item.y, 9.5, 13, colors.ink, 700);
  if (item.type === "meta") {
    return item.rows.map((row, index) => {
      const y = item.y - index * 23;
      return `<text x="${item.x}" y="${842 - y}" font-size="7" font-weight="700" fill="${colors.ink}">${esc(row[0])}</text><text x="${item.x}" y="${842 - y + 9}" font-size="7" fill="${colors.ink}">${esc(row[1])}</text>`;
    }).join("");
  }
  if (item.type === "subject") return `<text x="${item.x || 70}" y="${842 - item.y}" font-size="9" font-weight="700" fill="${colors.ink}">Onderwerp: ${esc(item.text)}</text>`;
  if (item.type === "heading") return `<text x="${item.x || 70}" y="${842 - item.y}" font-size="${item.size || 11}" font-weight="700" fill="${colors.accent}">${esc(item.text)}</text>`;
  if (item.type === "paragraph") return svgWrapped(item.text, item.x || 70, item.y, item.width || 390, item.size || 9.5, item.lineHeight || 13, colors.ink);
  if (item.type === "bullet") return `<text x="${item.x || 82}" y="${842 - item.y}" font-size="9.5" font-weight="700" fill="${colors.ink}">-</text>${svgWrapped(item.text, (item.x || 82) + 15, item.y, item.width || 360, 9, 12, colors.ink)}`;
  if (item.type === "callout") {
    const lines = item.lines.map((line, index) => svgWrapped(line.text, (item.x || 70) + 10, item.y - index * 18, (item.width || 380) - 20, line.size || 9, line.lineHeight || 12, line.accent ? colors.accent : colors.ink, line.bold)).join("");
    return `<rect x="${item.x || 70}" y="${842 - item.y - 10}" width="${item.width || 380}" height="${item.height}" fill="${colors.callout}"/>${lines}`;
  }
  if (item.type === "table") {
    return item.rows.map((row, index) => {
      const y = 842 - (item.y - index * 23);
      return `<text x="${item.x}" y="${y}" font-size="9" font-weight="700" fill="${colors.ink}">${esc(row[0])}</text><text x="${item.x + 135}" y="${y}" font-size="9" font-weight="700" fill="${colors.ink}">${esc(row[1])}</text>`;
    }).join("");
  }
  if (item.type === "signature") return svgLines(item.lines, item.x || 70, item.y, 9.5, 14, colors.ink, 400);
  if (item.type === "pageNumber") return `<text x="${item.x || 465}" y="814" font-size="7" fill="${colors.ink}">${esc(item.text)}</text>`;
  return "";
}

function svgLines(lines, x, y, size, lineHeight, color, weight = 400) {
  return lines.map((line, index) => `<text x="${x}" y="${842 - y + index * lineHeight}" font-size="${size}" font-weight="${weight}" fill="${color}">${esc(line)}</text>`).join("");
}

function svgWrapped(text, x, y, width, size, lineHeight, color, bold = false) {
  const approx = Math.max(18, Math.floor(width / (size * 0.52)));
  const lines = wrapText(String(text), approx);
  return lines.map((line, index) => `<text x="${x}" y="${842 - y + index * lineHeight}" font-size="${size}" ${bold ? 'font-weight="700"' : ""} fill="${color}">${esc(line)}</text>`).join("");
}

function wrapText(text, maxChars) {
  const words = text.split(/\s+/).filter(Boolean);
  const lines = [];
  let current = "";
  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (next.length <= maxChars) current = next;
    else {
      if (current) lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function palette(template) {
  const colors = svgPalette(template);
  return Object.fromEntries(Object.entries(colors).map(([key, value]) => [key, hexToRgb(value)]));
}

function svgPalette(template) {
  if (template === "toeslagen") return { ink: "#111927", muted: "#5b6570", accent: "#4a1268", callout: "#e8deea", banner: "#174777" };
  if (template === "municipal") return { ink: "#17211f", muted: "#5b6570", accent: "#b00020", callout: "#f3ece2", banner: "#c31432" };
  if (template === "invoice") return { ink: "#18211f", muted: "#5b6570", accent: "#0f6d5f", callout: "#e8f3ef", banner: "#0f6d5f" };
  if (template === "salary") return { ink: "#18211f", muted: "#5b6570", accent: "#21548a", callout: "#e9f0f8", banner: "#21548a" };
  return { ink: "#18211f", muted: "#5b6570", accent: "#17342f", callout: "#eef4f1", banner: "#17342f" };
}

function hexToRgb(hex) {
  const n = Number.parseInt(hex.slice(1), 16);
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
}

function esc(value) {
  return String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function hashAngle(id) {
  let hash = 0;
  for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) | 0;
  return ((hash % 51) / 10) - 2.5;
}

function baseText(spec) {
  return [
    spec.org,
    spec.title,
    spec.subject,
    `Kenmerk: ${spec.ref || ""}`,
    `Datum: ${spec.date || ""}`,
    spec.amount ? `Openstaand bedrag: ${euro(spec.amount)}` : "",
    ...spec.plainLines
  ].filter(Boolean).join("\n");
}

function baseLetter({ id, title, template = "debt", org, subject, ref, date, amount, plainLines, pages, kind, expected, photo }) {
  return {
    id,
    title,
    template,
    org,
    subject,
    ref,
    date,
    amount,
    plainLines,
    pages,
    kind,
    expected,
    photo,
    text: `${baseText({ org, title, subject, ref, date, amount, plainLines })}\n`
  };
}

function debtLetter({ id, org, subject, ref, date, amount, debtType, urgency, paragraphs, photo }) {
  const items = [
    { type: "address", x: 54, y: 704, lines: ["S. Jansen", "Voorbeeldstraat 22", "1058 AB Amsterdam"] },
    { type: "meta", x: 410, y: 704, rows: [["Datum", date], ["Kenmerk", ref], ["Te betalen", euro(amount)]] },
    { type: "subject", y: 618, text: subject },
    { type: "paragraph", y: 572, text: "Geachte heer/mevrouw," },
    { type: "heading", y: 538, text: urgency === "urgent" ? "Reageer direct" : "Waarom krijgt u deze brief?" },
    ...paragraphs.map((text, index) => ({ type: "paragraph", y: 514 - index * 44, text })),
    { type: "callout", x: 54, y: 334, width: 455, height: 70, lines: [{ text: `Openstaand bedrag: ${euro(amount)}`, bold: true, accent: true }, { text: `Betaal onder vermelding van kenmerk ${ref}.` }] },
    { type: "signature", y: 210, lines: ["Met vriendelijke groet,", org] }
  ];
  return baseLetter({
    id,
    title: `${org} - ${subject}`,
    template: org.includes("Gemeente") ? "municipal" : "debt",
    org,
    subject,
    ref,
    date,
    amount,
    kind: "debt_notice",
    expected: { creditor: org, amount, debtType, documentKind: "debt" },
    plainLines: [...paragraphs, `Openstaand bedrag ${euro(amount)}`],
    pages: [{ org, title: subject, items }],
    photo
  });
}

function toeslagenIncomeLetter({ id, recipient, address, date, bsn, ref, currentRows, newRows, deadline, photo }) {
  const subject = `Pas het inkomen voor uw toeslag aan voor ${deadline}`;
  const lines = [
    "Waarom krijgt u deze brief?",
    "We hebben nieuwe gegevens gekregen vanuit de aangifte inkomstenbelasting. Daarom denken we dat het inkomen niet meer klopt.",
    `Pas het inkomen aan voor ${deadline}.`,
    "Als u niets doet, passen wij uw gegevens voor u aan. Uw toeslag kan daardoor lager worden."
  ];
  const page1 = {
    title: subject,
    items: [
      { type: "address", y: 650, lines: [recipient, ...address.split("\n")] },
      { type: "meta", x: 410, y: 650, rows: [["BelastingTelefoon", "0800 - 0543"], ["Datum", date], ["Uw bsn", bsn], ["Ons kenmerk", ref]] },
      { type: "subject", y: 510, text: subject },
      { type: "paragraph", y: 462, text: `Beste ${recipient},` },
      { type: "heading", y: 430, text: "Waarom krijgt u deze brief?" },
      { type: "paragraph", y: 408, text: lines[1], width: 380 },
      { type: "heading", y: 356, text: `Pas het inkomen aan voor ${deadline}` },
      { type: "paragraph", y: 334, text: "Maak een nieuwe schatting van de inkomens van u en uw toeslagpartner. Dit kan in de app Toeslagen of in Mijn toeslagen.", width: 390 },
      { type: "heading", y: 278, text: `Past u het inkomen niet voor ${deadline} aan?` },
      { type: "paragraph", y: 256, text: "Dan passen wij uw gegevens voor u aan. We doen dit omdat u over vorig jaar toeslag moest terugbetalen.", width: 390 },
      { type: "bullet", y: 202, text: "U krijgt een lager bedrag per maand als het inkomen hoger is dan de gegevens die we nu gebruiken." },
      { type: "callout", x: 65, y: 104, width: 370, height: 58, lines: [{ text: "In het overzicht hieronder staat welke gegevens wij nu gebruiken en onze nieuwe schatting.", bold: true }] },
      { type: "pageNumber", text: "Paginanummer 1 van 2" }
    ]
  };
  const page2 = {
    title: subject,
    items: [
      { type: "callout", x: 112, y: 640, width: 365, height: 195, lines: [{ text: "We berekenen uw toeslag nu met onder andere deze gegevens:", bold: true, accent: true }] },
      { type: "table", x: 128, y: 600, rows: currentRows },
      { type: "heading", x: 128, y: 536, text: "Dit is onze nieuwe schatting voor 2024:" },
      { type: "table", x: 128, y: 512, rows: newRows },
      { type: "heading", x: 122, y: 436, text: "Wilt u niet dat wij uw gegevens voor u aanpassen?" },
      { type: "paragraph", x: 122, y: 416, width: 390, text: `Pas dan zelf het inkomen aan voor ${deadline}. Of bel voor die datum de BelastingTelefoon: 0800 - 0543.` },
      { type: "heading", x: 122, y: 332, text: "U krijgt een nieuwe voorlopige berekening van uw toeslag" },
      { type: "paragraph", x: 122, y: 312, width: 390, text: "We noemen die berekening een voorschotbeschikking. U krijgt die in Mijn toeslagen, in de Berichtenbox op MijnOverheid en met de post." },
      { type: "callout", x: 122, y: 184, width: 385, height: 82, lines: [{ text: "Hebt u nog vragen?", bold: true, accent: true }, { text: "Ga naar toeslagen.nl/anderinkomen of bel de BelastingTelefoon: 0800 - 0543." }] },
      { type: "signature", x: 142, y: 96, lines: ["Met vriendelijke groet,", "namens Dienst Toeslagen,", "", "Coert Kleijweg", "Directeur toeslagen"] },
      { type: "pageNumber", text: "Paginanummer 2 van 2" }
    ]
  };
  return baseLetter({
    id,
    title: "Dienst Toeslagen - Attenderingsbrief inkomen",
    template: "toeslagen",
    org: "Dienst Toeslagen",
    subject,
    ref,
    date,
    kind: "benefit_notice",
    expected: { creditor: "Dienst Toeslagen", documentKind: "benefit" },
    plainLines: [...lines, ...currentRows.flat(), ...newRows.flat()],
    pages: [page1, page2],
    photo
  });
}

function toeslagenChildcareLetter({ id, recipient, address, date, ref, declaredHours, reportedHours, photo }) {
  return toeslagenIncomeLetter({
    id,
    recipient,
    address,
    date,
    bsn: "234567890",
    ref,
    currentRows: [["Opvanguren opgegeven", `${declaredHours} uur`], ["Opvanguren organisatie", `${reportedHours} uur`]],
    newRows: [["Nieuwe schatting", `${reportedHours} uur`], ["Verschil", `${declaredHours - reportedHours} uur`]],
    deadline: "15 april",
    photo
  });
}

function toeslagenRepayment({ id, benefit, amount, ref, photo }) {
  return debtLetter({
    id,
    org: "Dienst Toeslagen",
    subject: `Terugbetalen ${benefit}`,
    ref,
    date: "6 april 2026",
    amount,
    debtType: "government_tax",
    urgency: "high",
    photo,
    paragraphs: [
      `Uit de definitieve berekening blijkt dat u te veel ${benefit} hebt ontvangen.`,
      "Kunt u dit bedrag niet in een keer betalen? Vraag dan een persoonlijke betalingsregeling toeslagen aan.",
      "Zolang wij uw verzoek behandelen hoeft u niet te betalen."
    ]
  });
}

function toeslagenDecision({ id, amount, annualIncome, photo }) {
  const page = {
    title: "Voorschotbeschikking zorgtoeslag 2026",
    items: [
      { type: "address", y: 650, lines: ["M. de Jong", "Schiekade 9", "3033AA Rotterdam"] },
      { type: "meta", x: 410, y: 650, rows: [["Datum", "14 januari 2026"], ["Kenmerk", "ZT-2026-1129"], ["Toetsingsinkomen", euro(annualIncome)]] },
      { type: "subject", y: 510, text: "Voorschotbeschikking zorgtoeslag 2026" },
      { type: "paragraph", y: 462, text: "U krijgt zorgtoeslag. Wij berekenen dit voorschot met de gegevens die bij ons bekend zijn." },
      { type: "callout", x: 70, y: 392, width: 380, height: 82, lines: [{ text: `Zorgtoeslag: ${euro(amount)} per maand`, bold: true, accent: true }, { text: `Toetsingsinkomen: ${euro(annualIncome)}.` }] },
      { type: "paragraph", y: 276, text: "Controleer uw gegevens in Mijn toeslagen. Kloppen de gegevens niet? Geef de wijziging dan aan ons door." }
    ]
  };
  return baseLetter({
    id,
    title: "Dienst Toeslagen - Voorschotbeschikking zorgtoeslag",
    template: "toeslagen",
    org: "Dienst Toeslagen",
    subject: "Voorschotbeschikking zorgtoeslag 2026",
    ref: "ZT-2026-1129",
    date: "14 januari 2026",
    kind: "benefit_notice",
    expected: { creditor: "Dienst Toeslagen", documentKind: "benefit" },
    plainLines: [`Zorgtoeslag ${euro(amount)} per maand`, `Toetsingsinkomen ${euro(annualIncome)}`],
    pages: [page],
    photo
  });
}

function cjibLetter({ id, amount, ref, photo }) {
  return debtLetter({
    id,
    org: "CJIB",
    subject: "Aanmaning verkeersboete",
    ref,
    date: "19 april 2026",
    amount,
    debtType: "cjib_fine",
    urgency: "high",
    photo,
    paragraphs: [
      "U hebt de verkeersboete nog niet betaald.",
      "Betaal uiterlijk 18 mei 2026. Als u niet betaalt, kunnen extra kosten volgen.",
      "Kunt u niet in een keer betalen? Vraag dan een betalingsregeling aan."
    ]
  });
}

function waternetLetter({ id, amount, ref, photo }) {
  return debtLetter({
    id,
    org: "Waternet",
    subject: "Aanslag waterschapsbelasting",
    ref,
    date: "1 maart 2026",
    amount,
    debtType: "government_tax",
    urgency: "normal",
    photo,
    paragraphs: [
      "U betaalt waterschapsbelasting voor uw huishouden.",
      "Hebt u een laag inkomen? Dan kunt u misschien kwijtschelding aanvragen.",
      "Zolang uw verzoek in behandeling is, hoeft u de aanslag niet te betalen."
    ]
  });
}

function utilityLetter({ id, org, amount, ref, photo }) {
  return debtLetter({
    id,
    org,
    subject: "Betalingsherinnering termijnbedragen",
    ref,
    date: "16 april 2026",
    amount,
    debtType: "utilities",
    urgency: "normal",
    photo,
    paragraphs: [
      "Wij hebben nog geen betaling ontvangen voor de laatste termijnbedragen.",
      "Betaal voor de vervaldatum of neem contact op voor een betalingsregeling.",
      "Als u niet reageert, kunnen wij verdere stappen nemen."
    ]
  });
}

function incassoLetter({ id, amount, ref, photo }) {
  return debtLetter({
    id,
    org: id.includes("intrum") ? "Intrum Nederland B.V." : "Bos Incasso",
    subject: "Laatste aanmaning",
    ref,
    date: "22 april 2026",
    amount,
    debtType: "commercial_debt",
    urgency: "normal",
    photo,
    paragraphs: [
      "Onze opdrachtgever heeft ons gevraagd deze vordering te behandelen.",
      "Betaal binnen 14 dagen na ontvangst van deze brief.",
      "Bij uitblijven van betaling kunnen incassokosten en verdere maatregelen volgen."
    ]
  });
}

function bailiffLetter({ id, amount, ref, photo }) {
  return debtLetter({
    id,
    org: "LAVG Gerechtsdeurwaarders",
    subject: "Exploot en sommatie huurachterstand",
    ref,
    date: "10 april 2026",
    amount,
    debtType: "rent_arrears",
    urgency: "urgent",
    photo,
    paragraphs: [
      "Namens de verhuurder sommeren wij u de huurachterstand te betalen.",
      "Bij uitblijven van betaling kan een procedure tot ontbinding en ontruiming volgen.",
      "Neem direct contact op als u een betalingsregeling wilt voorstellen."
    ]
  });
}

function salarySlip({ id, employer, net, annual, photo }) {
  const items = [
    { type: "meta", x: 392, y: 704, rows: [["Periode", "Maart 2026"], ["Werknemer", "S. Jansen"], ["Personeelsnr.", "P-1042"]] },
    { type: "subject", y: 680, text: "Loonstrook maart 2026" },
    { type: "callout", x: 54, y: 598, width: 455, height: 132, lines: [{ text: `Bruto salaris: ${euro(Math.round(net * 1.24))}`, bold: true }, { text: `Netto salaris: ${euro(net)}`, bold: true, accent: true }, { text: `Fiscaal loon jaarindicatie: ${euro(annual)}` }, { text: `Vakantiegeld reservering: ${euro(Math.round(net * 0.0833))}` }] },
    { type: "paragraph", y: 416, text: "Deze loonstrook is een synthetische testfixture en bevat geen echte persoonsgegevens." }
  ];
  return baseLetter({
    id,
    title: `${employer} - Loonstrook`,
    template: "salary",
    org: employer,
    subject: "Loonstrook maart 2026",
    ref: "P-1042",
    date: "31 maart 2026",
    kind: "income_document",
    expected: { amount: net, documentKind: "income" },
    plainLines: [`Netto salaris ${euro(net)}`, `Fiscaal loon jaarindicatie ${euro(annual)}`],
    pages: [{ org: employer, title: "Loonstrook", items }],
    photo
  });
}

function childcareInvoice({ id, org, amount, hours, hourly, photo }) {
  const items = [
    { type: "address", x: 54, y: 704, lines: ["R. van Dijk", "Plantsoenlaan 88", "3521ZZ Utrecht"] },
    { type: "meta", x: 392, y: 704, rows: [["Factuurnummer", "KDV-2026-0418"], ["LRK-nummer", "123456789"], ["Vervaldatum", "25 april 2026"]] },
    { type: "subject", y: 628, text: "Factuur kinderopvang april 2026" },
    { type: "table", x: 66, y: 554, rows: [["Opvanguren april", `${hours} uur`], ["Uurtarief", euro(hourly)], ["Totaal te betalen", euro(amount)]] },
    { type: "callout", x: 54, y: 412, width: 455, height: 70, lines: [{ text: `Totaal te betalen: ${euro(amount)}`, bold: true, accent: true }, { text: "Bewaar deze factuur voor kinderopvangtoeslag." }] }
  ];
  return baseLetter({
    id,
    title: `${org} - Factuur kinderopvang`,
    template: "invoice",
    org,
    subject: "Factuur kinderopvang april 2026",
    ref: "KDV-2026-0418",
    date: "18 april 2026",
    amount,
    kind: "expense_document",
    expected: { creditor: org, amount, documentKind: "expense" },
    plainLines: [`Opvanguren april ${hours} uur`, `Uurtarief ${euro(hourly)}`, `Totaal te betalen ${euro(amount)}`],
    pages: [{ org, title: "Factuur kinderopvang", items }],
    photo
  });
}

function invoiceLike({ id, org, amount, ref, photo }) {
  return childcareInvoice({ id, org, amount, hours: 1, hourly: amount, photo, ref });
}
