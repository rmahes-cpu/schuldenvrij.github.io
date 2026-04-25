import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { PDFDocument, StandardFonts, rgb } = require("pdf-lib");

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const outputDir = path.join(rootDir, "data", "generated");

const samples = [
  {
    id: "toeslagen_voorschotbeschikking_2026",
    title: "Dienst Toeslagen - Voorschotbeschikking 2026",
    kind: "benefit_notice",
    expected: { creditor: "Dienst Toeslagen", amount: 3840, documentKind: "income" },
    sourceBasis: "Synthetic, based on Dienst Toeslagen public explanation of voorschotbeschikking.",
    text: `Dienst Toeslagen
Voorschotbeschikking toeslagen 2026
Beschikkingsnummer: TSL-2026-004812
Datum: 15 januari 2026

Geachte mevrouw Jansen,

U krijgt in 2026 de volgende voorschotten:
Zorgtoeslag EUR 129,00 per maand
Huurtoeslag EUR 238,00 per maand
Kindgebonden budget EUR 311,00 per maand

Wij gaan uit van een toetsingsinkomen van EUR 27.900,00.
Uw vermogen op 1 januari 2026 is lager dan de vermogensgrens.

Controleer uw gegevens in Mijn toeslagen. Geef wijzigingen binnen 4 weken door.`
  },
  {
    id: "toeslagen_terugvordering_zorgtoeslag",
    title: "Dienst Toeslagen - Terugbetalen zorgtoeslag",
    kind: "debt_notice",
    expected: { creditor: "Dienst Toeslagen", amount: 842.5, debtType: "government_tax" },
    sourceBasis: "Synthetic, based on Dienst Toeslagen public repayment and personal payment arrangement pages.",
    text: `Dienst Toeslagen
Terugbetalen zorgtoeslag
Kenmerk: TZ-2025-889201
Datum: 6 april 2026

Uit de definitieve berekening blijkt dat u te veel zorgtoeslag hebt ontvangen.
Openstaand bedrag: EUR 842,50

Betaal voor 20 mei 2026. Kunt u dit bedrag niet in een keer betalen?
Vraag dan een persoonlijke betalingsregeling toeslagen aan.
Zolang wij uw verzoek behandelen hoeft u niet te betalen.`
  },
  {
    id: "toeslagen_attendering_inkomen",
    title: "Dienst Toeslagen - Attenderingsbrief inkomen",
    kind: "benefit_notice",
    expected: { creditor: "Dienst Toeslagen", amount: 31900, documentKind: "income" },
    sourceBasis: "Synthetic, based on the public Evaluatie Pilot Muteren appendices about attenderingsbrieven.",
    text: `Dienst Toeslagen
Controleer uw inkomen voor uw toeslagen
Kenmerk: MUT-INK-2026-1183
Datum: 12 maart 2026

Wij hebben gegevens ontvangen waaruit blijkt dat uw inkomen mogelijk anders is dan het inkomen dat u hebt doorgegeven.
Doorgegeven toetsingsinkomen: EUR 27.900,00
Nieuwe inkomensindicatie: EUR 31.900,00

Controleer dit voor 8 april 2026 in Mijn toeslagen.
Als u niets doet, kunnen uw maandelijkse toeslagen worden aangepast.`
  },
  {
    id: "toeslagen_attendering_kinderopvanguren",
    title: "Dienst Toeslagen - Attenderingsbrief kinderopvanguren",
    kind: "benefit_notice",
    expected: { creditor: "Dienst Toeslagen", documentKind: "income" },
    sourceBasis: "Synthetic, based on the public Evaluatie Pilot Muteren appendices about KOT attenderingsbrieven.",
    text: `Dienst Toeslagen
Controleer de uren kinderopvang
Kenmerk: MUT-KOT-2026-4419
Datum: 21 maart 2026

Uw kinderopvangorganisatie heeft andere opvanguren aan ons doorgegeven dan u hebt opgegeven.
Doorgegeven door u: 96 uur per maand
Doorgegeven door opvangorganisatie: 72 uur per maand

Controleer de opvanguren voor 15 april 2026. Dit voorkomt dat u later kinderopvangtoeslag moet terugbetalen.`
  },
  {
    id: "woningcorporatie_huurachterstand",
    title: "Woningcorporatie - Huurachterstand",
    kind: "debt_notice",
    expected: { creditor: "Woningstichting Stadgenoot", amount: 2340, debtType: "rent_arrears" },
    sourceBasis: "Synthetic, representative of rent arrears and eviction-risk letters.",
    text: `Woningstichting Stadgenoot
Huurachterstand
Dossiernummer: H-2026-4412
Datum: 18 april 2026

Volgens onze administratie is de huur van februari, maart en april niet volledig betaald.
Nog te betalen: EUR 2.340,00

Neem voor 3 mei 2026 contact met ons op om huisuitzetting te voorkomen.
Wij kunnen een betalingsregeling afspreken als u direct reageert.`
  },
  {
    id: "cjib_aanmaning_verkeersboete",
    title: "CJIB - Aanmaning verkeersboete",
    kind: "debt_notice",
    expected: { creditor: "CJIB", amount: 980.3, debtType: "cjib_fine" },
    sourceBasis: "Synthetic, based on CJIB public payment-arrangement and letter-code guidance.",
    text: `CJIB
Aanmaning verkeersboete
Betalingskenmerk: 4040 8821 9900
Lettercode: M
Datum: 19 april 2026

U hebt de verkeersboete nog niet betaald.
Openstaand bedrag: EUR 980,30

Betaal uiterlijk 18 mei 2026. Als u niet betaalt, kunnen extra kosten volgen.
Kunt u niet in een keer betalen? Vraag dan een betalingsregeling aan.`
  },
  {
    id: "zorgverzekeraar_premieachterstand",
    title: "Zorgverzekeraar - Premieachterstand",
    kind: "debt_notice",
    expected: { creditor: "Zilveren Kruis", amount: 612.72, debtType: "health_insurance" },
    sourceBasis: "Synthetic, representative of health-insurance premium arrears.",
    text: `Zilveren Kruis
Premieachterstand zorgverzekering
Referentie: ZK-449020-26
Datum: 17 april 2026

Wij hebben uw premie voor januari, februari en maart niet ontvangen.
Openstaand saldo: EUR 612,72

Betaal voor 1 mei 2026 of spreek een regeling af.
Zonder regeling kan de achterstand worden overgedragen voor bestuursrechtelijke premie.`
  },
  {
    id: "waternet_waterschapsbelasting_aanslag",
    title: "Waternet - Waterschapsbelasting aanslag",
    kind: "debt_notice",
    expected: { creditor: "Waternet", amount: 316.2, debtType: "government_tax" },
    sourceBasis: "Synthetic, based on Waternet public kwijtschelding and payment-arrangement pages.",
    text: `Waternet
Aanslag waterschapsbelasting
Aanslagnummer: WN-2026-7782
Datum: 1 maart 2026

Te betalen bedrag: EUR 316,20
Betaal voor 30 april 2026.

Hebt u een laag inkomen? Dan kunt u misschien kwijtschelding aanvragen.
Zolang uw verzoek om kwijtschelding in behandeling is, hoeft u de aanslag niet te betalen.`
  },
  {
    id: "gemeente_amsterdam_belastingaanslag",
    title: "Gemeente Amsterdam - Gecombineerde aanslag",
    kind: "debt_notice",
    expected: { creditor: "Gemeente Amsterdam", amount: 486.44, debtType: "government_tax" },
    sourceBasis: "Synthetic, based on Amsterdam public pages for belastingaanslag, payment plans, and kwijtschelding.",
    text: `Gemeente Amsterdam Belastingen
Gecombineerde aanslag 2026
Aanslagnummer: GA-2026-219930
Datum: 2 maart 2026

Te betalen bedrag: EUR 486,44
Betalingskenmerk: 8490 2266 1100

U kunt in 8 delen automatisch betalen. Voor een betalingsregeling gelden extra kosten.
Heeft u een laag inkomen en weinig vermogen? Controleer of u kwijtschelding kunt aanvragen.`
  },
  {
    id: "incassobureau_14_dagenbrief",
    title: "Incassobureau - 14-dagenbrief",
    kind: "debt_notice",
    expected: { creditor: "Intrum Nederland B.V.", amount: 4870.45, debtType: "commercial_debt" },
    sourceBasis: "Synthetic, representative of Dutch WIK/14-day collection-warning letters.",
    text: `Intrum Nederland B.V.
Laatste aanmaning
Referentie: IN-882019-A
Datum: 22 april 2026

Onze opdrachtgever Webwinkel Noord heeft ons gevraagd deze vordering te behandelen.
Totaal openstaand: EUR 4.870,45
Rente: 8% per jaar

Betaal binnen 14 dagen na ontvangst van deze brief.
Bij uitblijven van betaling kunnen incassokosten en verdere maatregelen volgen.`
  },
  {
    id: "energie_aanmaning",
    title: "Energieleverancier - Aanmaning",
    kind: "debt_notice",
    expected: { creditor: "Vattenfall", amount: 428.9, debtType: "utilities" },
    sourceBasis: "Synthetic, representative of utility arrears and shut-off risk letters.",
    text: `Vattenfall
Aanmaning energie
Klantnummer: VF-2091901
Datum: 16 april 2026

Wij hebben uw termijnbedragen van maart en april nog niet ontvangen.
Nog te betalen: EUR 428,90

Betaal voor 30 april 2026 of neem contact op voor een betalingsregeling.
Als u niet reageert, kunnen wij verdere stappen nemen.`
  },
  {
    id: "loonstrook_netto_inkomen",
    title: "Loonstrook - Netto inkomen",
    kind: "income_document",
    expected: { amount: 1690, documentKind: "income" },
    sourceBasis: "Synthetic salary slip for profile-builder testing.",
    text: `Loonstrook maart 2026
Werkgever: Zorggroep Amstel
Werknemer: Samira Jansen

Bruto salaris: EUR 2.120,00
Netto salaris: EUR 1.690,00
Fiscaal loon jaarindicatie: EUR 27.900,00
Vakantiegeld reservering: EUR 141,33`
  },
  {
    id: "kinderopvang_factuur",
    title: "Kinderopvang - Factuur",
    kind: "expense_document",
    expected: { creditor: "Kinderdagverblijf De Kade", amount: 821.2 },
    sourceBasis: "Synthetic childcare invoice for kinderopvangtoeslag matching.",
    text: `Kinderdagverblijf De Kade
Factuur kinderopvang april 2026
Factuurnummer: KDV-2026-0418
LRK-nummer: 123456789

Opvanguren april: 73 uur
Uurtarief: EUR 11,25
Totaal te betalen: EUR 821,20

Betaal voor 25 april 2026.`
  }
];

await fs.mkdir(outputDir, { recursive: true });

const manifest = [];
for (const sample of samples) {
  const base = path.join(outputDir, sample.id);
  const txtPath = `${base}.txt`;
  const pdfPath = `${base}.pdf`;
  await fs.writeFile(txtPath, `${sample.title}\n\n${sample.text}\n`, "utf8");
  await writePdf(pdfPath, sample);
  manifest.push({
    id: sample.id,
    title: sample.title,
    kind: sample.kind,
    textFile: path.relative(rootDir, txtPath),
    pdfFile: path.relative(rootDir, pdfPath),
    sourceBasis: sample.sourceBasis,
    expected: sample.expected
  });
}

await fs.writeFile(
  path.join(outputDir, "generated_manifest.json"),
  `${JSON.stringify({ generatedAt: new Date().toISOString(), samples: manifest }, null, 2)}\n`,
  "utf8"
);

console.log(`Generated ${samples.length} synthetic sample letters in ${path.relative(rootDir, outputDir)}`);

async function writePdf(filePath, sample) {
  const doc = await PDFDocument.create();
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const page = doc.addPage([595.28, 841.89]);
  const margin = 54;
  let y = 780;

  page.drawText(sample.title, {
    x: margin,
    y,
    size: 17,
    font: bold,
    color: rgb(0.08, 0.16, 0.15)
  });
  y -= 28;
  page.drawText("SYNTHETIC TEST FIXTURE - no real personal data", {
    x: margin,
    y,
    size: 9,
    font: bold,
    color: rgb(0.58, 0.19, 0.16)
  });
  y -= 24;

  for (const paragraph of sample.text.split("\n")) {
    const lines = wrap(paragraph, regular, 11, 487);
    if (!paragraph.trim()) {
      y -= 11;
      continue;
    }
    for (const line of lines) {
      if (y < 64) {
        y = 780;
        doc.addPage([595.28, 841.89]);
      }
      page.drawText(line, {
        x: margin,
        y,
        size: 11,
        font: regular,
        color: rgb(0.08, 0.08, 0.08)
      });
      y -= 15;
    }
    y -= 3;
  }

  const pdfBytes = await doc.save();
  await fs.writeFile(filePath, pdfBytes);
}

function wrap(text, font, size, maxWidth) {
  if (!text.trim()) return [""];
  const words = text.split(/\s+/);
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
  return lines;
}
