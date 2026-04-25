import { extractDocumentData } from "./extract.js";
import { inferProfileAutofill } from "./autofill.js";
import { scanBenefits, annualizedValue, recurringMonthlyValue } from "./benefits.js";
import { buildFinancialProfile, generatePayoffPlan } from "./planner.js";
import { createActionPack } from "./templates.js";
import { formatEuro, formatNumber, parseEuro } from "./money.js";
import { createQrSvg } from "./qr.js";

const state = {
  files: [],
  documents: [],
  profile: null,
  benefits: [],
  plan: null,
  actionPack: null,
  language: getInitialLanguage(),
  status: { key: "status.waiting", values: {} },
  currentStep: 1,
  unlockedStep: 1,
  isProcessingDocuments: false,
  isAnalyzing: false,
  analysisDirty: false,
  autofill: { fields: [], labelKeys: {} },
  mobilePairing: {
    session: null,
    pollTimer: null,
    importedFileIds: new Set(),
    isImporting: false
  }
};

const dom = {
  dropzone: document.querySelector("#dropzone"),
  chooseFilesButton: document.querySelector("#chooseFilesButton"),
  takePhotoButton: document.querySelector("#takePhotoButton"),
  fileInput: document.querySelector("#fileInput"),
  cameraInput: document.querySelector("#cameraInput"),
  fileList: document.querySelector("#fileList"),
  fileTemplate: document.querySelector("#fileItemTemplate"),
  ocrStatus: document.querySelector("#ocrStatus"),
  clearFilesButton: document.querySelector("#clearFilesButton"),
  demoButton: document.querySelector("#demoButton"),
  exportButton: document.querySelector("#exportButton"),
  exportDocButton: document.querySelector("#exportDocButton"),
  profileForm: document.querySelector("#profileForm"),
  totalDebtMetric: document.querySelector("#totalDebtMetric"),
  benefitsMetric: document.querySelector("#benefitsMetric"),
  timelineMetric: document.querySelector("#timelineMetric"),
  benefitList: document.querySelector("#benefitList"),
  benefitsEmpty: document.querySelector("#benefitsEmpty"),
  planOutput: document.querySelector("#planOutput"),
  planEmpty: document.querySelector("#planEmpty"),
  actionPackPreview: document.querySelector("#actionPackPreview"),
  actionPackEmpty: document.querySelector("#actionPackEmpty"),
  languageButtons: document.querySelectorAll("[data-lang]"),
  stepLinks: document.querySelectorAll("[data-step-link]"),
  stepPanels: document.querySelectorAll("[data-step-panel]"),
  previousStepButton: document.querySelector("#previousStepButton"),
  nextStepButton: document.querySelector("#nextStepButton"),
  documentInsights: document.querySelector("#documentInsights"),
  mobilePairingModal: document.querySelector("#mobilePairingModal"),
  mobilePairingClose: document.querySelector("#mobilePairingClose"),
  mobilePairingQr: document.querySelector("#mobilePairingQr"),
  mobilePairingUrl: document.querySelector("#mobilePairingUrl"),
  mobilePairingStatus: document.querySelector("#mobilePairingStatus")
};

const EURO_PREFIX = "€ ";

let pdfjsPromise = null;
let workerPromise = null;
let workerLanguage = "";

const I18N = {
  nl: {
    "brand.agency": "Toeslagen & schuldhulp",
    "brand.name": "Schuldenvrij",
    "nav.documents": "Documenten",
    "nav.profile": "Profiel",
    "nav.plan": "Plan",
    "hero.kicker": "Documenten, toeslagen en betaalregelingen",
    "hero.title": "Schuldenvrij",
    "hero.subtitle": "Lees brieven en scans, vind mogelijke toeslagen en maak een haalbaar actieplan.",
    "button.generating": "Bezig...",
    "button.generatingDoc": "Word maken...",
    "button.clear": "Wissen",
    "button.previous": "Vorige",
    "button.next": "Volgende",
    "button.backToUpload": "Terug naar documenten",
    "button.downloadPdf": "Download pdf",
    "button.downloadLetterPdf": "Download brief als pdf",
    "workflow.eyebrow": "Proces",
    "workflow.title": "Schuldenvrij plan",
    "step.intake": "Documenten",
    "step.profile": "Financieel profiel",
    "step.benefits": "Toeslagencheck",
    "step.payoff": "Betaalplan",
    "step.actionPack": "Actiepakket",
    "stage.one": "Stap 1",
    "stage.two": "Stap 2",
    "stage.three": "Stap 3",
    "stage.four": "Stap 4",
    "stage.five": "Stap 5",
    "intake.title": "Documenten verzamelen",
    "intake.dropTitle": "Upload brieven, loonstroken, beschikkingen of scans",
    "intake.dropMeta": "PDF, JPG, PNG, TXT of CSV",
    "intake.chooseFiles": "Bestanden kiezen",
    "intake.takePhoto": "Foto maken",
    "mobilePairing.eyebrow": "Telefoon koppelen",
    "mobilePairing.title": "Scan om een documentfoto te maken",
    "mobilePairing.intro": "Scan deze QR-code met uw telefoon. Foto's die u uploadt verschijnen automatisch in deze desktopzaak.",
    "mobilePairing.close": "Sluiten",
    "mobilePairing.creating": "Nieuwe QR-code maken...",
    "mobilePairing.waiting": "Wachten op uploads vanaf telefoon.",
    "mobilePairing.received": ({ count }) => `${count} bestand${count === 1 ? "" : "en"} ontvangen vanaf telefoon.`,
    "mobilePairing.expired": "Deze QR-code is verlopen. Maak een nieuwe QR-code aan.",
    "mobilePairing.error": "Kon geen telefoonupload starten. Controleer of de lokale server draait.",
    "profile.title": "Financieel profiel",
    "profile.section.identity": "Persoonlijke gegevens",
    "profile.section.identityHelp": "Controleer de gegevens die uit de documenten zijn gehaald.",
    "profile.section.household": "Huishouden",
    "profile.section.householdHelp": "Deze waarden bepalen welke toeslagregels worden getest.",
    "profile.section.income": "Inkomen en vermogen",
    "profile.section.incomeHelp": "Vul aan wat niet duidelijk in de brieven staat.",
    "profile.section.costs": "Wonen en aflosruimte",
    "profile.section.costsHelp": "Gebruik maandbedragen zodat het betaalplan klopt.",
    "profile.section.support": "Zorg, opvang en regelingen",
    "profile.section.supportHelp": "Nodig voor zorgtoeslag, kinderopvangtoeslag en gemeentelijke regelingen.",
    "insights.title": "Voorlopige suggesties",
    "insights.processing": "Documenten worden gelezen. Suggesties verschijnen zodra de eerste bruikbare gegevens gevonden zijn.",
    "insights.noRelevant": "Het geüploade bestand is gelezen, maar er zijn geen schulden, inkomensgegevens, toeslagen of relevante kosten herkend. Upload een scherpere brief of vul het profiel handmatig aan.",
    "insights.ready": "Er staan al voorlopige suggesties klaar. Controleer het financiële profiel; wijzigingen worden automatisch verwerkt.",
    "insights.debts": ({ count }) => `${count} schuld${count === 1 ? "" : "en"} gevonden`,
    "insights.income": ({ count }) => `${count} inkomensdocument${count === 1 ? "" : "en"} gevonden`,
    "insights.benefits": ({ count }) => `${count} toeslag${count === 1 ? "brief" : "brieven"} gevonden`,
    "insights.expenses": ({ count }) => `${count} kostendocument${count === 1 ? "" : "en"} gevonden`,
    "insights.unknown": ({ count }) => `${count} bestand${count === 1 ? "" : "en"} zonder bruikbare gegevens`,
    "insights.possibleBenefits": "Mogelijke regelingen",
    "insights.noBenefitYet": "Nog geen concrete regeling gevonden; vul ontbrekende profielgegevens aan.",
    "field.name": "Naam",
    "field.city": "Woonplaats",
    "field.postcode": "Postcode",
    "field.adults": "Volwassenen",
    "field.children": "Kinderen",
    "field.youngestChildAge": "Leeftijd jongste kind",
    "field.netIncome": "Netto inkomen per maand",
    "field.annualIncome": "Fiscaal jaarinkomen",
    "field.assets": "Vermogen op peildatum",
    "field.rent": "Basishuur per maand",
    "field.fixedCosts": "Andere vaste lasten",
    "field.capacity": "Aflosruimte",
    "field.childcareCost": "Kinderopvang per maand",
    "field.childcareHours": "Opvanguren per maand",
    "field.urgentCosts": "Dringende eenmalige kosten",
    "field.lowIncomeYears": "Laag inkomen sinds",
    "field.healthInsurance": "Nederlandse zorgverzekering",
    "field.worksOrStudies": "Werk, studie of inburgering",
    "placeholder.name": "Voornaam Achternaam",
    "lowIncome.lessThanOne": "Korter dan 1 jaar",
    "lowIncome.one": "1 jaar",
    "lowIncome.two": "2 jaar",
    "lowIncome.three": "3+ jaar",
    "metric.totalDebt": "Totale schuld",
    "metric.benefits": "Mogelijke toeslagen",
    "metric.timeline": "Looptijd",
    "benefits.title": "Toeslagencheck",
    "benefits.empty": "Mogelijke regelingen verschijnen zodra er voldoende gegevens zijn.",
    "plan.title": "Betaalplan",
    "plan.empty": "Nog geen betaalplan.",
    "actionPack.title": "Actiepakket",
    "actionPack.empty": "Brieven en checklists verschijnen na de analyse.",
    "fileStatus.queued": "In wachtrij",
    "fileStatus.reading": "Lezen",
    "fileStatus.extracted": "Uitgelezen",
    "fileStatus.textRead": "Tekst gelezen",
    "fileStatus.noRelevantInfo": "Geen bruikbare gegevens",
    "fileStatus.needsReview": "Controle nodig",
    "fileStatus.demo": "Demo",
    "status.waiting": "",
    "status.uploadComplete": "Documenten gelezen. Controleer het aangevulde profiel.",
    "status.suggestionsReady": "Voorlopige suggesties zijn klaar. Wijzigingen in het profiel worden automatisch verwerkt.",
    "status.noRelevantInfo": "Bestand gelezen, maar er is geen relevante financiële informatie herkend.",
    "status.finishedFile": ({ name }) => `Klaar met ${name}.`,
    "status.ocrReading": ({ name }) => `OCR leest ${name}...`,
    "status.ocrPage": ({ name, page, pages }) => `OCR leest ${name}, pagina ${page}/${pages}...`,
    "status.ocrFinished": ({ name }) => `OCR klaar voor ${name}.`,
    "status.analyzingBenefits": "Claude beoordeelt toeslagen…",
    "status.generatingPlan": "Claude maakt betaalplan…",
    "log.profile": "Profiel samenstellen",
    "log.benefits": "Toeslagen beoordelen",
    "log.plan": "Betaalplan genereren",
    "log.letters": "Brieven opstellen",
    "status.agentsReady": "Analyse klaar: profiel, toeslagen, betaalplan en actiepakket zijn gereed.",
    "error.pdfServer": "PDF lezen werkt via de lokale ontwikkelserver. Start npm run dev en open http://127.0.0.1:5173.",
    "error.ocrServer": "OCR werkt via de lokale ontwikkelserver. Start npm run dev en open http://127.0.0.1:5173.",
    "error.ocrRuntime": "OCR is niet beschikbaar. Start via npm start zodat /vendor/tesseract wordt geserveerd.",
    "unit.perYear": "/j",
    "unit.perMonth": "/m",
    "unit.once": "eenmalig",
    "unit.monthsShort": "mnd",
    "unit.chars": "tekens",
    "error.fileRead": "Dit bestand kon niet worden gelezen.",
    "benefit.likely": "Waarschijnlijk recht",
    "benefit.needsData": "Gegevens nodig",
    "benefit.check": "Controleer",
    "benefit.confidence": "Zekerheid",
    "benefit.source": "Bron",
    "benefits.sectionTitle": "Rubriek 3: Toeslagen en regelingen",
    "benefits.monthlyColumn": "Per maand",
    "benefits.annualColumn": "Per jaar",
    "benefits.totalLikely": "Totaal waarschijnlijk recht",
    "benefits.noLikelyTotal": "Nog geen waarschijnlijk bedrag",
    "benefits.nextAction": "Controleer de voorwaarden en vraag de regeling aan via de genoemde bron. Bedragen zijn schattingen op basis van de gelezen documenten.",
    "category.Landelijke toeslag": "Landelijke toeslag",
    "category.Gemeentelijke regeling": "Gemeentelijke regeling",
    "category.Landelijke kwijtschelding": "Landelijke kwijtschelding",
    "category.Stichting/fonds": "Stichting/fonds",
    "plan.monthlyStrategy": "Maandstrategie",
    "plan.meta": ({ capacity, uplift }) => `Aflosruimte ${capacity} · toeslagen ${uplift}/m`,
    "plan.creditor": "Schuldeiser",
    "plan.amount": "Bedrag",
    "plan.payMonthly": "Per maand",
    "plan.action": "Actie",
    "plan.noDebts": "Nog geen schulden gevonden.",
    "plan.phaseLabel": ({ n }) => `Fase ${n}`,
    "plan.monthRange": ({ from, to }) => `Maand ${from} – ${to}`,
    "plan.monthRangeOpen": ({ from }) => `Vanaf maand ${from}`,
    "plan.tagUrgent": "Urgent",
    "plan.tagSettle": "Minnelijk voorstel",
    "plan.duration": "Looptijd",
    "plan.parallelLabel": "Loopt parallel (minimaal)",
    "plan.tokenNote": "min.",
    "actionPack.overview": "Financieel overzicht",
    "actionPack.annualValue": ({ value }) => `${value} geschatte jaarwaarde`,
    "demo.pickerTitle": "Kies een demozaak",
    "demo.close": "Sluiten",
    "demo.loading": ({ title }) => `Claude analyseert: ${title}…`,
    "demo.apiMissing": "API-sleutel niet ingesteld — ingebouwde demo wordt gebruikt."
  },
  en: {
    "brand.agency": "Benefits & debt support",
    "brand.name": "Schuldenvrij",
    "nav.documents": "Documents",
    "nav.profile": "Profile",
    "nav.plan": "Plan",
    "hero.kicker": "Documents, benefits and payment arrangements",
    "hero.title": "Schuldenvrij",
    "hero.subtitle": "Read letters and scans, find possible benefits, and create a practical action plan.",
    "button.generating": "Generating...",
    "button.generatingDoc": "Creating Word...",
    "button.clear": "Clear",
    "button.previous": "Previous",
    "button.next": "Next",
    "button.backToUpload": "Back to documents",
    "button.downloadPdf": "Download PDF",
    "button.downloadLetterPdf": "Download letter as PDF",
    "workflow.eyebrow": "Process",
    "workflow.title": "Schuldenvrij plan",
    "step.intake": "Documents",
    "step.profile": "Financial profile",
    "step.benefits": "Benefits check",
    "step.payoff": "Payment plan",
    "step.actionPack": "Action pack",
    "stage.one": "Step 1",
    "stage.two": "Step 2",
    "stage.three": "Step 3",
    "stage.four": "Step 4",
    "stage.five": "Step 5",
    "intake.title": "Collect documents",
    "intake.dropTitle": "Upload letters, salary slips, decisions or scans",
    "intake.dropMeta": "PDF, JPG, PNG, TXT or CSV",
    "intake.chooseFiles": "Choose files",
    "intake.takePhoto": "Take photo",
    "mobilePairing.eyebrow": "Pair phone",
    "mobilePairing.title": "Scan to take a document photo",
    "mobilePairing.intro": "Scan this QR code with your phone. Photos uploaded there will appear automatically in this desktop case.",
    "mobilePairing.close": "Close",
    "mobilePairing.creating": "Creating a new QR code...",
    "mobilePairing.waiting": "Waiting for uploads from phone.",
    "mobilePairing.received": ({ count }) => `Received ${count} file${count === 1 ? "" : "s"} from phone.`,
    "mobilePairing.expired": "This QR code has expired. Create a new QR code.",
    "mobilePairing.error": "Could not start phone upload. Check that the local server is running.",
    "profile.title": "Financial profile",
    "profile.section.identity": "Personal details",
    "profile.section.identityHelp": "Check the details extracted from the uploaded documents.",
    "profile.section.household": "Household",
    "profile.section.householdHelp": "These values decide which benefit rules are tested.",
    "profile.section.income": "Income and assets",
    "profile.section.incomeHelp": "Add anything that was not clear in the letters.",
    "profile.section.costs": "Housing and repayment room",
    "profile.section.costsHelp": "Use monthly amounts so the payment plan is realistic.",
    "profile.section.support": "Care, childcare and schemes",
    "profile.section.supportHelp": "Needed for healthcare benefit, childcare benefit and municipal schemes.",
    "insights.title": "Preliminary suggestions",
    "insights.processing": "Documents are being read. Suggestions appear as soon as usable data is found.",
    "insights.noRelevant": "The uploaded file was read, but no debts, income details, benefits, or relevant costs were recognized. Upload a clearer letter or complete the profile manually.",
    "insights.ready": "Preliminary suggestions are already available. Check the financial profile; changes are processed automatically.",
    "insights.debts": ({ count }) => `${count} debt${count === 1 ? "" : "s"} found`,
    "insights.income": ({ count }) => `${count} income document${count === 1 ? "" : "s"} found`,
    "insights.benefits": ({ count }) => `${count} benefit letter${count === 1 ? "" : "s"} found`,
    "insights.expenses": ({ count }) => `${count} expense document${count === 1 ? "" : "s"} found`,
    "insights.unknown": ({ count }) => `${count} file${count === 1 ? "" : "s"} without usable data`,
    "insights.possibleBenefits": "Possible schemes",
    "insights.noBenefitYet": "No concrete scheme found yet; complete missing profile details.",
    "field.name": "Name",
    "field.city": "City",
    "field.postcode": "Postcode",
    "field.adults": "Adults",
    "field.children": "Children",
    "field.youngestChildAge": "Youngest child age",
    "field.netIncome": "Net income per month",
    "field.annualIncome": "Fiscal annual income",
    "field.assets": "Assets on reference date",
    "field.rent": "Basic rent per month",
    "field.fixedCosts": "Other fixed costs",
    "field.capacity": "Repayment capacity",
    "field.childcareCost": "Childcare per month",
    "field.childcareHours": "Childcare hours per month",
    "field.urgentCosts": "Urgent one-off costs",
    "field.lowIncomeYears": "Low income since",
    "field.healthInsurance": "Dutch health insurance",
    "field.worksOrStudies": "Work, study or integration track",
    "placeholder.name": "First name Last name",
    "lowIncome.lessThanOne": "Less than 1 year",
    "lowIncome.one": "1 year",
    "lowIncome.two": "2 years",
    "lowIncome.three": "3+ years",
    "metric.totalDebt": "Total debt",
    "metric.benefits": "Possible benefits",
    "metric.timeline": "Timeline",
    "benefits.title": "Benefits check",
    "benefits.empty": "Possible schemes appear once enough details are available.",
    "plan.title": "Payment plan",
    "plan.empty": "No payment plan yet.",
    "actionPack.title": "Action pack",
    "actionPack.empty": "Letters and checklists appear after analysis.",
    "fileStatus.queued": "Queued",
    "fileStatus.reading": "Reading",
    "fileStatus.extracted": "Extracted",
    "fileStatus.textRead": "Text read",
    "fileStatus.noRelevantInfo": "No usable data",
    "fileStatus.needsReview": "Needs review",
    "fileStatus.demo": "Demo",
    "status.waiting": "",
    "status.uploadComplete": "Documents read. Check the completed profile.",
    "status.suggestionsReady": "Preliminary suggestions are ready. Profile changes are processed automatically.",
    "status.noRelevantInfo": "File read, but no relevant financial information was recognized.",
    "status.finishedFile": ({ name }) => `Finished ${name}.`,
    "status.ocrReading": ({ name }) => `OCR reading ${name}...`,
    "status.ocrPage": ({ name, page, pages }) => `OCR reading ${name}, page ${page}/${pages}...`,
    "status.ocrFinished": ({ name }) => `OCR finished ${name}.`,
    "status.analyzingBenefits": "Claude assessing benefits…",
    "status.generatingPlan": "Claude generating payment plan…",
    "log.profile": "Building profile",
    "log.benefits": "Assessing benefits",
    "log.plan": "Generating payment plan",
    "log.letters": "Drafting letters",
    "status.agentsReady": "Analysis complete: profile, benefits, payment plan, and action pack are ready.",
    "error.pdfServer": "PDF reading needs the local dev server. Run npm run dev and open http://127.0.0.1:5173.",
    "error.ocrServer": "OCR needs the local dev server. Run npm run dev and open http://127.0.0.1:5173.",
    "error.ocrRuntime": "OCR is not available. Run through npm start so /vendor/tesseract is served.",
    "unit.perYear": "/y",
    "unit.perMonth": "/m",
    "unit.once": "once",
    "unit.monthsShort": "mo",
    "unit.chars": "chars",
    "error.fileRead": "Could not read this file.",
    "benefit.likely": "Likely eligible",
    "benefit.needsData": "Needs data",
    "benefit.check": "Check",
    "benefit.confidence": "Confidence",
    "benefit.source": "Source",
    "benefits.sectionTitle": "Section 3: Benefits and schemes",
    "benefits.monthlyColumn": "Per month",
    "benefits.annualColumn": "Per year",
    "benefits.totalLikely": "Total likely entitlement",
    "benefits.noLikelyTotal": "No likely amount yet",
    "benefits.nextAction": "Check the conditions and apply through the listed source. Amounts are estimates based on the uploaded documents.",
    "category.Landelijke toeslag": "National benefit",
    "category.Gemeentelijke regeling": "Municipal scheme",
    "category.Landelijke kwijtschelding": "National waiver",
    "category.Stichting/fonds": "Foundation/fund",
    "plan.monthlyStrategy": "Monthly strategy",
    "plan.meta": ({ capacity, uplift }) => `Repayment capacity ${capacity} · benefit uplift ${uplift}/m`,
    "plan.creditor": "Creditor",
    "plan.amount": "Amount",
    "plan.payMonthly": "Pay/month",
    "plan.action": "Action",
    "plan.noDebts": "No debts extracted yet.",
    "plan.phaseLabel": ({ n }) => `Phase ${n}`,
    "plan.monthRange": ({ from, to }) => `Month ${from} – ${to}`,
    "plan.monthRangeOpen": ({ from }) => `From month ${from}`,
    "plan.tagUrgent": "Urgent",
    "plan.tagSettle": "Settlement offer",
    "plan.duration": "Duration",
    "plan.parallelLabel": "Running in parallel (minimum)",
    "plan.tokenNote": "min.",
    "actionPack.overview": "Financial overview",
    "actionPack.annualValue": ({ value }) => `${value} estimated annual value`,
    "demo.pickerTitle": "Choose a demo case",
    "demo.close": "Close",
    "demo.loading": ({ title }) => `Claude analysing: ${title}…`,
    "demo.apiMissing": "API key not set — using built-in demo."
  }
};

setupEvents();
applyLanguage();
renderAll();

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("/sw.js").catch(() => {});
}

function setupEvents() {
  setupCurrencyInputs();

  dom.languageButtons.forEach((button) => {
    button.addEventListener("click", () => {
      const language = button.dataset.lang;
      if (!I18N[language] || state.language === language) return;
      state.language = language;
      localStorage.setItem("schuldenvrij.language", language);
      rebuildAnalysisArtifacts();
      applyLanguage();
      renderAll();
    });
  });

  dom.stepLinks.forEach((link) => {
    link.addEventListener("click", async (event) => {
      const step = Number(link.dataset.stepLink);
      if (!step || step > state.unlockedStep) {
        event.preventDefault();
        return;
      }
      event.preventDefault();
      saveProfileDraft();
      await ensureAnalysisForStep(step);
      goToStep(step, { scroll: true });
    });
  });

  const handleProfileEdit = (event) => {
    if (event.target instanceof HTMLElement && event.isTrusted) {
      delete event.target.dataset.autofilled;
    }
    saveProfileDraft({ unlock: true, markDirty: true });
    renderAll();
  };
  dom.profileForm.addEventListener("input", handleProfileEdit);
  dom.profileForm.addEventListener("change", handleProfileEdit);

  dom.fileInput.addEventListener("change", (event) => {
    addFiles([...event.target.files]);
    event.target.value = "";
  });

  dom.cameraInput.addEventListener("change", (event) => {
    addFiles([...event.target.files]);
    event.target.value = "";
  });

  dom.chooseFilesButton.addEventListener("click", () => {
    dom.fileInput.click();
  });

  dom.takePhotoButton.addEventListener("click", () => {
    if (prefersDirectCameraCapture()) {
      dom.cameraInput.click();
      return;
    }
    openMobilePairing();
  });

  dom.mobilePairingClose.addEventListener("click", () => {
    closeMobilePairing();
  });

  dom.mobilePairingModal.addEventListener("click", (event) => {
    if (event.target === dom.mobilePairingModal) closeMobilePairing();
  });

  dom.dropzone.addEventListener("dragover", (event) => {
    event.preventDefault();
    dom.dropzone.classList.add("is-dragging");
  });

  dom.dropzone.addEventListener("dragleave", () => {
    dom.dropzone.classList.remove("is-dragging");
  });

  dom.dropzone.addEventListener("drop", (event) => {
    event.preventDefault();
    dom.dropzone.classList.remove("is-dragging");
    addFiles([...event.dataTransfer.files]);
  });

  dom.clearFilesButton.addEventListener("click", async () => {
    state.files = [];
    state.documents = [];
    state.profile = null;
    state.benefits = [];
    state.plan = null;
    state.actionPack = null;
    state.autofill = { fields: [], labelKeys: {} };
    clearAutofilledProfile();
    stopMobilePolling();
    state.mobilePairing.session = null;
    state.mobilePairing.importedFileIds = new Set();
    dom.mobilePairingModal.hidden = true;
    goToStep(1);
    setStatus("status.waiting");
    renderAll();
  });

  dom.previousStepButton?.addEventListener("click", () => {
    saveProfileDraft();
    goToStep(state.currentStep - 1, { scroll: true });
  });

  dom.nextStepButton?.addEventListener("click", async () => {
    saveProfileDraft();
    await ensureAnalysisForStep(state.currentStep + 1);
    goToStep(state.currentStep + 1, { scroll: true });
  });

  dom.demoButton?.addEventListener("click", () => {
    openCasePicker();
  });

  dom.exportButton?.addEventListener("click", () => {
    exportActionPackPdf(dom.exportButton);
  });

  dom.exportDocButton?.addEventListener("click", () => {
    exportActionPackDoc();
  });

}

function setupCurrencyInputs() {
  dom.profileForm.querySelectorAll('[data-currency="eur"]').forEach((field) => {
    ensureCurrencyPrefix(field);
    field.addEventListener("focus", () => ensureCurrencyPrefix(field));
    field.addEventListener("keydown", (event) => protectCurrencyPrefix(field, event));
    field.addEventListener("input", () => normalizeCurrencyInput(field));
    field.addEventListener("paste", () => requestAnimationFrame(() => normalizeCurrencyInput(field)));
  });
}

function protectCurrencyPrefix(field, event) {
  const start = field.selectionStart ?? 0;
  const end = field.selectionEnd ?? start;
  const removesPrefix = (
    (event.key === "Backspace" && start <= EURO_PREFIX.length && end <= EURO_PREFIX.length)
    || (event.key === "Delete" && start < EURO_PREFIX.length)
  );
  if (!removesPrefix) return;
  event.preventDefault();
  setCurrencyCaret(field);
}

function ensureCurrencyPrefix(field) {
  if (!String(field.value || "").startsWith(EURO_PREFIX)) {
    field.value = currencyInputValue(field.value);
  }
  setCurrencyCaret(field);
}

function normalizeCurrencyInput(field) {
  const rawValue = String(field.value || "");
  const selectionStart = field.selectionStart ?? rawValue.length;
  const selectionOffset = rawValue.startsWith(EURO_PREFIX)
    ? Math.max(0, selectionStart - EURO_PREFIX.length)
    : selectionStart;
  field.value = currencyInputValue(field.value);
  const caret = Math.min(field.value.length, EURO_PREFIX.length + selectionOffset);
  field.setSelectionRange(caret, caret);
}

function setCurrencyCaret(field) {
  requestAnimationFrame(() => {
    if (field.selectionStart == null || field.selectionStart >= EURO_PREFIX.length) return;
    field.setSelectionRange(EURO_PREFIX.length, EURO_PREFIX.length);
  });
}

function currencyInputValue(value) {
  const stripped = String(value ?? "").replace(/\u00a0/g, " ").replace(/€/g, "").trimStart();
  return `${EURO_PREFIX}${stripped}`;
}

function getInitialLanguage() {
  const saved = localStorage.getItem("schuldenvrij.language");
  if (saved === "en" || saved === "nl") return saved;
  const pageLanguage = document.documentElement.lang;
  return pageLanguage === "en" ? "en" : "nl";
}

function t(key, values = {}) {
  const dictionary = I18N[state.language] || I18N.nl;
  const fallback = I18N.nl[key] || key;
  const entry = dictionary[key] || fallback;
  if (typeof entry === "function") return entry(values);
  return String(entry).replace(/\{(\w+)\}/g, (_, name) => values[name] ?? "");
}

function applyLanguage() {
  document.documentElement.lang = state.language;
  document.querySelectorAll("[data-i18n]").forEach((element) => {
    element.textContent = t(element.dataset.i18n);
  });
  document.querySelectorAll("[data-i18n-placeholder]").forEach((element) => {
    element.placeholder = t(element.dataset.i18nPlaceholder);
  });
  dom.languageButtons.forEach((button) => {
    const isActive = button.dataset.lang === state.language;
    button.classList.toggle("is-active", isActive);
    button.setAttribute("aria-pressed", String(isActive));
  });
  renderStatusLine();
}

async function addFiles(files) {
  const accepted = files.filter(Boolean).map((file) => ({
    id: crypto.randomUUID(),
    file,
    name: file.name,
    size: file.size,
    status: "queued",
    text: "",
    error: ""
  }));

  if (!accepted.length) return;

  state.isProcessingDocuments = true;
  state.profile = null;
  state.benefits = [];
  state.plan = null;
  state.actionPack = null;
  state.autofill = { fields: [], labelKeys: {} };
  clearAutofilledProfile();
  state.unlockedStep = 1;
  state.currentStep = 1;
  state.files.push(...accepted);
  renderAll();

  for (const item of accepted) {
    item.status = "reading";
    renderAll();
    try {
      item.text = await extractTextFromFile(item.file);
      setRawStatus(`Claude analyseert ${item.name}…`);
      const doc = await extractDocument(item.name, item.text);
      state.documents.push(doc);
      item.documentKind = doc.documentKind;
      item.relevant = isRelevantDocument(doc);
      item.status = item.relevant ? "extracted" : "noRelevantInfo";
      setStatus("status.finishedFile", { name: item.name });
    } catch (error) {
      item.status = "needsReview";
      item.error = error.message || t("error.fileRead");
      setRawStatus(item.error);
    }
    renderAll();
  }

  state.isProcessingDocuments = false;
  if (state.documents.length) {
    await applyDocumentAutofillWithClaude();
    setStatus("status.uploadComplete");
    unlockStep(2);
    if (hasRelevantDocuments()) {
      await runAgents({ advance: false, statusKey: "status.suggestionsReady" });
    } else {
      setStatus("status.noRelevantInfo");
    }
    state.currentStep = 2;
    renderAll();
    scrollToStep(2);
  } else {
    renderAll();
  }
}

async function extractTextFromFile(file) {
  const type = file.type || "";
  if (type.includes("pdf") || file.name.toLowerCase().endsWith(".pdf")) {
    return extractTextFromPdf(file);
  }
  if (type.startsWith("image/")) {
    setStatus("status.ocrReading", { name: file.name });
    return recognizeImage(await fileToDataUrl(file), file.name);
  }
  return file.text();
}

async function loadPdfJs() {
  if (location.protocol === "file:") {
    throw new Error(t("error.pdfServer"));
  }
  if (!pdfjsPromise) {
    pdfjsPromise = import(new URL("../vendor/pdfjs/pdf.mjs", import.meta.url).href).then((module) => {
      module.GlobalWorkerOptions.workerSrc = new URL("../vendor/pdfjs/pdf.worker.mjs", import.meta.url).href;
      return module;
    });
  }
  return pdfjsPromise;
}

async function extractTextFromPdf(file) {
  const pdfjs = await loadPdfJs();
  const bytes = await file.arrayBuffer();
  const pdf = await pdfjs.getDocument({ data: new Uint8Array(bytes) }).promise;
  const pages = [];

  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
    const page = await pdf.getPage(pageNumber);
    setStatus("status.ocrPage", { name: file.name, page: pageNumber, pages: pdf.numPages });

    // Try native text extraction first (fast, works for generated PDFs)
    const nativeText = await extractNativePdfPageText(page);
    if (nativeText.trim().length > 30) {
      pages.push(nativeText);
      continue;
    }

    // Fall back to OCR for scanned/image PDFs
    const pageText = await recognizePdfPage(page, `${file.name} page ${pageNumber}`);
    pages.push(pageText);
  }

  return pages.join("\n\n--- page ---\n\n");
}

async function extractNativePdfPageText(page) {
  try {
    const content = await page.getTextContent();
    return content.items.map((item) => item.str).join(" ").replace(/ {2,}/g, " ").trim();
  } catch {
    return "";
  }
}

async function recognizePdfPage(page, label) {
  const viewport = page.getViewport({ scale: 2 });
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d", { alpha: false });
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  await page.render({ canvasContext: context, viewport }).promise;
  return recognizeImage(canvas.toDataURL("image/png"), label);
}

async function getOcrWorker() {
  await ensureTesseractRuntime();
  if (!window.Tesseract) {
    throw new Error(t("error.ocrRuntime"));
  }

  const language = "nld+eng";
  if (workerPromise && workerLanguage === language) return workerPromise;

  if (workerPromise) {
    const oldWorker = await workerPromise.catch(() => null);
    if (oldWorker) await oldWorker.terminate();
  }

  workerLanguage = language;
  const languages = language.includes("+") ? language.split("+") : language;
  const langPath = await resolveTessDataPath(Array.isArray(languages) ? languages : [languages]);
  workerPromise = window.Tesseract.createWorker(languages, 1, {
    workerPath: new URL("../vendor/tesseract/worker.min.js", import.meta.url).href,
    corePath: new URL("../vendor/tesseract-core", import.meta.url).href,
    langPath,
    logger: (message) => {
      if (!message.status) return;
      const progress = message.progress ? ` ${Math.round(message.progress * 100)}%` : "";
      setRawStatus(`${message.status}${progress}`);
    }
  }).then(async (worker) => {
    await worker.setParameters({
      preserve_interword_spaces: "1",
      user_defined_dpi: "220"
    });
    return worker;
  });

  return workerPromise;
}

async function ensureTesseractRuntime() {
  if (window.Tesseract) return;
  if (location.protocol === "file:") {
    throw new Error(t("error.ocrServer"));
  }
  await loadScript(new URL("../vendor/tesseract/tesseract.min.js", import.meta.url).href);
}

function loadScript(src) {
  return new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[src="${src}"]`);
    if (existing) {
      existing.addEventListener("load", resolve, { once: true });
      existing.addEventListener("error", () => reject(new Error(`Could not load ${src}`)), { once: true });
      return;
    }
    const script = document.createElement("script");
    script.src = src;
    script.onload = resolve;
    script.onerror = () => reject(new Error(`Could not load ${src}`));
    document.head.append(script);
  });
}

async function resolveTessDataPath(languages) {
  try {
    const checks = await Promise.all(languages.map((language) => (
      fetch(`/tessdata/${language}.traineddata.gz`, { method: "HEAD" }).then((response) => response.ok)
    )));
    if (checks.every(Boolean)) return "/tessdata";
  } catch {
    return "https://tessdata.projectnaptha.com/4.0.0";
  }
  return "https://tessdata.projectnaptha.com/4.0.0";
}

async function recognizeImage(image, label) {
  const worker = await getOcrWorker();
  const result = await worker.recognize(image);
  setStatus("status.ocrFinished", { name: label });
  return result.data.text || "";
}

function createAnalysisLog() {
  document.querySelector(".analysis-log")?.remove();

  const steps = [
    { id: "benefits", label: t("log.benefits") },
    { id: "plan",     label: t("log.plan") },
    { id: "letters",  label: t("log.letters") }
  ];

  const el = document.createElement("div");
  el.className = "analysis-log";
  el.innerHTML = steps.map((s) => `
    <div class="log-step log-step--pending" data-log-step="${s.id}">
      <span class="log-icon">○</span>
      <span class="log-label">${escapeHtml(s.label)}</span>
      <span class="log-time"></span>
    </div>
  `).join("");

  const heading = document.querySelector("#profile .panel-heading");
  heading.insertAdjacentElement("afterend", el);

  const timers = {};

  return {
    start(id) {
      timers[id] = Date.now();
      const row = el.querySelector(`[data-log-step="${id}"]`);
      if (!row) return;
      row.className = "log-step log-step--running";
      row.querySelector(".log-icon").innerHTML = '<span class="log-spinner"></span>';
    },
    done(id) {
      const row = el.querySelector(`[data-log-step="${id}"]`);
      if (!row) return;
      const secs = timers[id] ? `${((Date.now() - timers[id]) / 1000).toFixed(1)}s` : "";
      row.className = "log-step log-step--done";
      row.querySelector(".log-icon").textContent = "✓";
      row.querySelector(".log-time").textContent = secs;
    },
    remove() { el.remove(); }
  };
}

function isRelevantDocument(doc) {
  const kind = doc?.documentKind || "unknown";
  return Boolean(
    doc
    && (
      kind !== "unknown"
      || doc.amount > 0
      || (doc.incomeIndicators || []).length > 0
    )
  );
}

function hasRelevantDocuments() {
  return state.documents.some(isRelevantDocument);
}

async function ensureAnalysisForStep(step) {
  if (step < 3 || state.isAnalyzing || !state.analysisDirty) return;
  await runAgents({ advance: false, statusKey: "status.suggestionsReady" });
}

async function runAgents(options = {}) {
  if (state.isAnalyzing) return;

  saveProfileDraft({ unlock: true });
  state.isAnalyzing = true;
  const log = createAnalysisLog();

  try {
    log.start("benefits");
    try {
      const r = await fetch("/api/benefits", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ profile: state.profile, language: state.language })
      });
      const matches = r.ok ? await r.json() : null;
      state.benefits = matches?.length ? matches : scanBenefits(state.profile, { language: state.language });
    } catch {
      state.benefits = scanBenefits(state.profile, { language: state.language });
    }
    log.done("benefits");

    log.start("plan");
    try {
      const r = await fetch("/api/plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ profile: state.profile, benefits: state.benefits, language: state.language })
      });
      const plan = r.ok ? await r.json() : null;
      state.plan = plan?.schedule ? plan : generatePayoffPlan(state.profile, state.benefits, { language: state.language });
    } catch {
      state.plan = generatePayoffPlan(state.profile, state.benefits, { language: state.language });
    }
    log.done("plan");

    state.actionPack = createActionPack(state.profile, state.benefits, state.plan, { language: state.language });

    log.start("letters");
    try {
      const r = await fetch("/api/draft", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ profile: state.profile, schedule: state.plan.schedule, language: state.language })
      });
      if (r.ok) {
        const { letters } = await r.json();
        if (letters?.length) state.actionPack = { ...state.actionPack, letters };
      }
    } catch {
      // Keep template letters if Claude is unavailable.
    }
    log.done("letters");

    state.analysisDirty = false;
    setStatus(options.statusKey || "status.agentsReady");
    unlockStep(5);
    state.currentStep = options.advance === false ? Math.min(Math.max(state.currentStep, 2), 5) : 3;
  } finally {
    state.isAnalyzing = false;
    window.setTimeout(() => log.remove(), 400);
  }

  renderAll();
  if (options.advance !== false) scrollToStep(3);
}

function saveProfileDraft(options = {}) {
  state.profile = buildFinancialProfile(state.documents, readProfileForm());
  rebuildAnalysisArtifacts();
  if (options.unlock) unlockStep(5);
  if (options.markDirty) state.analysisDirty = true;
}

function rebuildAnalysisArtifacts() {
  if (!state.profile) return;
  state.benefits = scanBenefits(state.profile, { language: state.language });
  state.plan = generatePayoffPlan(state.profile, state.benefits, { language: state.language });
  state.actionPack = createActionPack(state.profile, state.benefits, state.plan, { language: state.language });
}

function readProfileForm() {
  const data = new FormData(dom.profileForm);
  return {
    name: String(data.get("name") || "").trim(),
    city: String(data.get("city") || "").trim(),
    postcode: String(data.get("postcode") || "").trim(),
    adults: Number(data.get("adults") || 1),
    children: Number(data.get("children") || 0),
    youngestChildAge: Number(data.get("youngestChildAge") || 0),
    netMonthlyIncome: parseEuro(data.get("netMonthlyIncome")),
    annualIncome: parseEuro(data.get("annualIncome")),
    assets: parseEuro(data.get("assets")),
    rent: parseEuro(data.get("rent")),
    fixedCosts: parseEuro(data.get("fixedCosts")),
    repaymentCapacity: parseEuro(data.get("repaymentCapacity")),
    childcareMonthlyCost: parseEuro(data.get("childcareMonthlyCost")),
    childcareHours: Number(data.get("childcareHours") || 0),
    urgentCosts: parseEuro(data.get("urgentCosts")),
    lowIncomeYears: Number(data.get("lowIncomeYears") || 0),
    hasHealthInsurance: data.get("hasHealthInsurance") === "on",
    worksOrStudies: data.get("worksOrStudies") === "on"
  };
}

function setProfileValues(values, options = {}) {
  const applied = [];
  for (const [key, value] of Object.entries(values)) {
    const field = dom.profileForm.elements[key];
    if (!field) continue;
    if (options.autofill && !shouldAutofillField(field, value)) continue;
    if (field.type === "checkbox") {
      field.checked = Boolean(value);
    } else if (field.dataset.currency === "eur") {
      field.value = currencyInputValue(value);
    } else {
      field.value = value;
    }
    if (options.autofill) {
      field.dataset.autofilled = "true";
      applied.push(key);
    }
  }
  return applied;
}

function shouldAutofillField(field, value) {
  if (field.dataset.autofilled === "true") return true;
  if (field.type === "checkbox") return Boolean(value) && !field.checked;
  const current = String(field.value || "").trim();
  if (!current) return true;
  if (field.dataset.currency === "eur" && parseEuro(current) === 0) return true;
  if (["0", "1"].includes(current) && ["adults", "children"].includes(field.name)) return true;
  return false;
}

function applyDocumentAutofill() {
  const inferred = inferProfileAutofill(state.documents);
  const applied = setProfileValues(inferred.values, { autofill: true });
  state.autofill = {
    fields: applied,
    labelKeys: inferred.labelKeys
  };
}

async function applyDocumentAutofillWithClaude() {
  setRawStatus(`${t("log.profile")}...`);
  try {
    const documents = state.documents.map((doc) => ({
      fileName: doc.fileName,
      text: doc.text || ""
    }));
    const response = await fetch("/api/profile", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ documents, language: state.language })
    });
    if (!response.ok) throw new Error(await response.text());
    const values = await response.json();
    const applied = setProfileValues(values, { autofill: true });
    state.autofill = {
      fields: applied,
      labelKeys: Object.fromEntries(applied.map((field) => [field, profileLabelKey(field)]))
    };
  } catch {
    applyDocumentAutofill();
  }
}

function profileLabelKey(field) {
  const aliases = {
    netMonthlyIncome: "field.netIncome",
    annualIncome: "field.annualIncome",
    repaymentCapacity: "field.capacity",
    childcareMonthlyCost: "field.childcareCost",
    childcareHours: "field.childcareHours",
    hasHealthInsurance: "field.healthInsurance",
    worksOrStudies: "field.worksOrStudies",
    youngestChildAge: "field.youngestChildAge",
    lowIncomeYears: "field.lowIncomeYears",
    fixedCosts: "field.fixedCosts",
    urgentCosts: "field.urgentCosts"
  };
  return aliases[field] || `field.${field}`;
}

function clearAutofilledProfile() {
  for (const field of [...dom.profileForm.elements]) {
    if (field.dataset?.autofilled !== "true") continue;
    if (field.type === "checkbox") field.checked = false;
    else if (field.dataset.currency === "eur") field.value = EURO_PREFIX;
    else field.value = "";
    delete field.dataset.autofilled;
  }
}

function unlockStep(step) {
  state.unlockedStep = Math.max(state.unlockedStep, step);
}

function goToStep(step, options = {}) {
  state.currentStep = Math.min(Math.max(1, step), state.unlockedStep);
  renderWizard();
  if (options.scroll) scrollToStep(state.currentStep);
}

function scrollToStep(step) {
  requestAnimationFrame(() => {
    const panel = [...dom.stepPanels].find((element) => Number(element.dataset.stepPanel) === step);
    panel?.scrollIntoView({ behavior: "smooth", block: "start" });
  });
}

function renderAll() {
  renderIntakeControls();
  renderWizard();
  renderFiles();
  renderDocumentInsights();
  renderMetrics();
  renderBenefits();
  renderPlan();
  renderActionPack();
  renderMobilePairingStatus();
  if (dom.exportButton) dom.exportButton.disabled = !state.actionPack;
  if (dom.exportDocButton) dom.exportDocButton.disabled = !state.actionPack;
}

function renderIntakeControls() {
  dom.clearFilesButton.hidden = state.files.length === 0;
  renderStatusLine();
}

function renderStatusLine() {
  const message = state.status.key === "status.raw"
    ? state.status.values.message || ""
    : state.status.key === "status.waiting"
      ? ""
      : t(state.status.key, state.status.values);
  dom.ocrStatus.textContent = message;
  dom.ocrStatus.hidden = !message;
}

function renderMobilePairingStatus(message) {
  if (!dom.mobilePairingStatus) return;
  if (message) {
    dom.mobilePairingStatus.textContent = message;
    return;
  }
  if (!state.mobilePairing.session) {
    dom.mobilePairingStatus.textContent = "";
    return;
  }
  dom.mobilePairingStatus.textContent = t("mobilePairing.waiting");
}

async function openMobilePairing() {
  dom.mobilePairingModal.hidden = false;
  dom.mobilePairingQr.textContent = "";
  dom.mobilePairingUrl.textContent = "";
  renderMobilePairingStatus(t("mobilePairing.creating"));

  try {
    stopMobilePolling();
    const response = await fetch("/api/mobile-sessions", { method: "POST" });
    if (!response.ok) throw new Error(await response.text());
    const session = await response.json();
    const uploadUrl = `${session.uploadUrl}&lang=${encodeURIComponent(state.language)}`;
    state.mobilePairing.session = { ...session, uploadUrl };
    state.mobilePairing.importedFileIds = new Set();

    dom.mobilePairingQr.innerHTML = createQrSvg(uploadUrl);
    dom.mobilePairingUrl.textContent = uploadUrl;
    renderMobilePairingStatus(t("mobilePairing.waiting"));
    startMobilePolling();
  } catch (error) {
    dom.mobilePairingQr.textContent = "";
    dom.mobilePairingUrl.textContent = "";
    renderMobilePairingStatus(t("mobilePairing.error"));
  }
}

function closeMobilePairing() {
  dom.mobilePairingModal.hidden = true;
}

function startMobilePolling() {
  stopMobilePolling();
  pollMobileUploads();
  state.mobilePairing.pollTimer = window.setInterval(pollMobileUploads, 1800);
}

function stopMobilePolling() {
  if (state.mobilePairing.pollTimer) {
    window.clearInterval(state.mobilePairing.pollTimer);
    state.mobilePairing.pollTimer = null;
  }
}

async function pollMobileUploads() {
  const session = state.mobilePairing.session;
  if (!session || state.mobilePairing.isImporting) return;
  if (new Date(session.expiresAt).getTime() < Date.now()) {
    stopMobilePolling();
    renderMobilePairingStatus(t("mobilePairing.expired"));
    return;
  }

  state.mobilePairing.isImporting = true;
  try {
    const response = await fetch(`/api/mobile-sessions/${encodeURIComponent(session.id)}/files?token=${encodeURIComponent(session.token)}&includeData=1`, {
      cache: "no-store"
    });
    if (!response.ok) throw new Error(await response.text());
    const payload = await response.json();
    if (state.mobilePairing.session?.id !== session.id) return;
    const incoming = (payload.files || []).filter((file) => !state.mobilePairing.importedFileIds.has(file.id));
    if (!incoming.length) return;

    const files = [];
    for (const item of incoming) {
      files.push(dataUrlToFile(item.dataUrl, item.name, item.type, item.lastModified));
      state.mobilePairing.importedFileIds.add(item.id);
    }

    if (state.mobilePairing.session?.id !== session.id) return;
    await addFiles(files);
    await Promise.all(incoming.map((item) => (
      fetch(`/api/mobile-sessions/${encodeURIComponent(session.id)}/files/${encodeURIComponent(item.id)}/ack?token=${encodeURIComponent(session.token)}`, {
        method: "POST"
      }).catch(() => null)
    )));
    renderMobilePairingStatus(t("mobilePairing.received", { count: incoming.length }));
  } catch {
    renderMobilePairingStatus(t("mobilePairing.error"));
  } finally {
    state.mobilePairing.isImporting = false;
  }
}

function dataUrlToFile(dataUrl, name, type, lastModified) {
  const [header, body] = String(dataUrl).split(",");
  const mime = type || header.match(/^data:([^;,]+)/)?.[1] || "application/octet-stream";
  const binary = atob(body || "");
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return new File([bytes], name || "mobile-document.jpg", {
    type: mime,
    lastModified: Number(lastModified) || Date.now()
  });
}

function prefersDirectCameraCapture() {
  return window.matchMedia("(pointer: coarse)").matches && window.matchMedia("(max-width: 900px)").matches;
}

function renderWizard() {
  dom.stepLinks.forEach((link) => {
    const step = Number(link.dataset.stepLink);
    const unlocked = step <= state.unlockedStep;
    const active = step === state.currentStep;
    const complete = unlocked && step < state.currentStep;
    link.classList.toggle("is-active", step === state.currentStep);
    link.classList.toggle("is-complete", complete);
    link.classList.toggle("is-locked", !unlocked);
    if (active) link.setAttribute("aria-current", "step");
    else link.removeAttribute("aria-current");
    link.setAttribute("aria-disabled", String(!unlocked));
    link.tabIndex = unlocked ? 0 : -1;
  });

  dom.stepPanels.forEach((panel) => {
    const step = Number(panel.dataset.stepPanel);
    panel.hidden = step !== state.currentStep;
    panel.classList.toggle("is-active-step", step === state.currentStep);
  });

  if (dom.previousStepButton) {
    dom.previousStepButton.disabled = state.currentStep <= 1;
  }
  if (dom.nextStepButton) {
    dom.nextStepButton.disabled = state.currentStep >= state.unlockedStep;
  }
}

function renderDocumentInsights() {
  if (!dom.documentInsights) return;
  dom.documentInsights.hidden = state.files.length === 0;
  if (!state.files.length) {
    dom.documentInsights.replaceChildren();
    return;
  }

  const counts = documentKindCounts();
  const hasRelevant = hasRelevantDocuments();
  const likelyBenefits = state.benefits.filter((benefit) => benefit.eligible).slice(0, 4);
  const statusClass = state.isProcessingDocuments ? "" : hasRelevant ? "success" : "warning";
  const rows = [
    ["debts", counts.debt, "insights.debts"],
    ["income", counts.income, "insights.income"],
    ["benefit", counts.benefit, "insights.benefits"],
    ["expense", counts.expense, "insights.expenses"],
    ["unknown", counts.unknown, "insights.unknown"]
  ].filter(([, count]) => count > 0);

  const benefitList = likelyBenefits.length
    ? `<ul class="inline-list">${likelyBenefits.map((benefit) => `<li class="pill success">${escapeHtml(benefit.name)} · ${escapeHtml(benefit.monthly ? `${formatMoney(benefit.monthly)}${t("unit.perMonth")}` : benefit.annual ? `${formatMoney(benefit.annual)}${t("unit.perYear")}` : t("benefit.check"))}</li>`).join("")}</ul>`
    : hasRelevant ? `<p class="small">${t("insights.noBenefitYet")}</p>` : "";

  dom.documentInsights.className = `document-insights ${statusClass}`.trim();
  dom.documentInsights.innerHTML = `
    <h3>${t("insights.title")}</h3>
    <p>${state.isProcessingDocuments ? t("insights.processing") : hasRelevant ? t("insights.ready") : t("insights.noRelevant")}</p>
    ${rows.length ? `<ul class="insight-list">${rows.map(([, count, key]) => `<li>${escapeHtml(t(key, { count }))}</li>`).join("")}</ul>` : ""}
    ${hasRelevant ? `<strong class="insight-subtitle">${t("insights.possibleBenefits")}</strong>${benefitList}` : ""}
  `;
}

function documentKindCounts() {
  return state.documents.reduce((counts, doc) => {
    const kind = doc.documentKind || "unknown";
    counts[kind] = (counts[kind] || 0) + 1;
    return counts;
  }, { debt: 0, income: 0, benefit: 0, expense: 0, unknown: 0 });
}

function renderFiles() {
  dom.fileList.replaceChildren();
  for (const item of state.files) {
    const node = dom.fileTemplate.content.firstElementChild.cloneNode(true);
    node.querySelector(".file-name").textContent = item.name;
    node.querySelector(".file-meta").textContent = item.error || `${formatFileSize(item.size)} ${item.text ? `· ${formatNumber(item.text.length)} ${t("unit.chars")}` : ""}`;
    const status = node.querySelector(".file-status");
    status.textContent = t(`fileStatus.${item.status}`);
    status.classList.toggle("success", ["extracted", "textRead", "demo"].includes(item.status));
    status.classList.toggle("warning", item.status === "reading" || item.status === "queued" || item.status === "noRelevantInfo");
    status.classList.toggle("danger", item.status === "needsReview");
    dom.fileList.append(node);
  }
}

function renderMetrics() {
  const totalDebt = state.profile?.totalDebt || 0;
  const likelyAnnual = state.benefits.filter((benefit) => benefit.eligible).reduce((total, benefit) => total + annualizedValue(benefit), 0);
  dom.totalDebtMetric.textContent = formatMoney(totalDebt);
  dom.benefitsMetric.textContent = `${formatMoney(likelyAnnual)}${t("unit.perYear")}`;
  dom.timelineMetric.textContent = state.plan?.totalMonths ? `${state.plan.totalMonths} ${t("unit.monthsShort")}` : "-";
}

function renderBenefits() {
  dom.benefitList.replaceChildren();
  const matches = state.benefits;
  dom.benefitsEmpty.hidden = matches.length > 0;
  if (!matches.length) return;

  const likely = matches.filter((benefit) => benefit.eligible);
  const totalMonthly = likely.reduce((total, benefit) => total + recurringMonthlyValue(benefit), 0);
  const totalAnnual = likely.reduce((total, benefit) => total + annualizedValue(benefit), 0);
  const sheet = document.createElement("article");
  sheet.className = "benefit-sheet";
  sheet.innerHTML = `
    <div class="benefit-sheet-bar"></div>
    <div class="benefit-sheet-head">
      <h3>${t("benefits.sectionTitle")}</h3>
      <div class="benefit-money-headings">
        <span>${t("benefits.monthlyColumn")}</span>
        <span>${t("benefits.annualColumn")}</span>
      </div>
    </div>
    <div class="benefit-sheet-body">
      ${matches.slice(0, 8).map((benefit, index) => renderBenefitSheetRow(benefit, index)).join("")}
    </div>
    <div class="benefit-sheet-total">
      <strong>${likely.length ? t("benefits.totalLikely") : t("benefits.noLikelyTotal")}</strong>
      <div class="benefit-money-columns">
        ${renderMoneyCell(totalMonthly)}
        ${renderMoneyCell(totalAnnual)}
      </div>
    </div>
    <div class="benefit-sheet-callout">
      <strong>i</strong>
      <p>${t("benefits.nextAction")}</p>
    </div>
  `;
  dom.benefitList.append(sheet);
}

function renderBenefitSheetRow(benefit, index) {
  const monthly = recurringMonthlyValue(benefit);
  const annual = annualizedValue(benefit);
  const statusClass = benefit.eligible ? "success" : "warning";
  return `
    <section class="benefit-sheet-row">
      <div class="benefit-sheet-copy">
        <h4>${index + 3}${String.fromCharCode(97 + index)}. ${escapeHtml(benefit.name)}</h4>
        <p>${escapeHtml(localizeCategory(benefit.category))} · ${benefit.eligible ? t("benefit.likely") : t("benefit.needsData")} · ${t("benefit.confidence")} ${Math.round(benefit.confidence * 100)}%</p>
        <ul class="inline-list">
          ${benefit.reasons.slice(0, 3).map((reason) => `<li class="pill ${statusClass}">${escapeHtml(reason)}</li>`).join("")}
        </ul>
        <p class="small">${benefit.sourceUrls.map((url, sourceIndex) => `<a class="source-link" target="_blank" rel="noreferrer" href="${escapeAttribute(url)}">${t("benefit.source")} ${sourceIndex + 1}</a>`).join(" · ")}</p>
      </div>
      <div class="benefit-money-columns">
        ${renderMoneyCell(monthly, { muted: !monthly })}
        ${renderMoneyCell(annual, { muted: !annual })}
      </div>
    </section>
  `;
}

function renderMoneyCell(value, options = {}) {
  const amount = Math.max(0, Number(value) || 0);
  const display = formatAmountOnly(amount);
  return `
    <span class="benefit-money ${options.muted ? "is-muted" : ""}">
      <span class="benefit-euro">€</span>
      <strong>${escapeHtml(display)}</strong>
    </span>
  `;
}

function renderPlan() {
  dom.planOutput.replaceChildren();
  dom.planEmpty.hidden = Boolean(state.plan);
  if (!state.plan) return;

  const plan = state.plan;
  const wrapper = document.createElement("div");
  wrapper.className = "stack";

  // Summary card
  const summaryCard = document.createElement("div");
  summaryCard.className = "debt-card";
  summaryCard.innerHTML = `
    <header>
      <div>
        <h3>${t("plan.monthlyStrategy")}</h3>
        <p class="benefit-meta">${t("plan.meta", { capacity: formatMoney(plan.monthlyPool), uplift: formatMoney(plan.benefitsMonthly) })}</p>
      </div>
      ${plan.totalMonths ? `<span class="plan-total-badge">${plan.totalMonths} ${t("unit.monthsShort")}</span>` : ""}
    </header>
    <ul>${plan.strategy.map((s) => `<li>${escapeHtml(s)}</li>`).join("")}</ul>
  `;
  wrapper.append(summaryCard);

  if (!plan.schedule.length) {
    const empty = document.createElement("p");
    empty.textContent = t("plan.noDebts");
    wrapper.append(empty);
    dom.planOutput.append(wrapper);
    return;
  }

  const phases = buildDisplayPhases(plan);
  const phasesEl = document.createElement("div");
  phasesEl.className = "plan-phases";

  for (const phase of phases) {
    const { debt, phaseNumber, from, to, focusMonths } = phase;
    const isUrgent = debt.urgency >= 75;
    const tokenDebts = plan.schedule.slice(phaseNumber);
    const rangeText = to
      ? t("plan.monthRange", { from, to })
      : t("plan.monthRangeOpen", { from });

    const phaseEl = document.createElement("div");
    phaseEl.className = `plan-phase${isUrgent ? " plan-phase--urgent" : ""}`;
    phaseEl.innerHTML = `
      <div class="plan-phase-header">
        <span class="plan-phase-num">${t("plan.phaseLabel", { n: phaseNumber })}</span>
        <span class="plan-phase-range">${rangeText}</span>
      </div>
      <div class="plan-focus-row">
        <div class="plan-focus-info">
          <div class="plan-focus-title">
            <strong>${escapeHtml(debt.creditor)}</strong>
            ${isUrgent ? `<span class="pill danger">${t("plan.tagUrgent")}</span>` : ""}
            ${debt.settlementCandidate ? `<span class="pill warning">${t("plan.tagSettle")}</span>` : ""}
          </div>
          <p class="small plan-focus-action">${escapeHtml(debt.action)}</p>
        </div>
        <div class="plan-focus-stats">
          <div class="plan-stat">
            <span class="plan-stat-label">${t("plan.amount")}</span>
            <strong>${formatMoney(debt.amount)}</strong>
          </div>
          <div class="plan-stat">
            <span class="plan-stat-label">${t("plan.payMonthly")}</span>
            <strong class="plan-stat-primary">${formatMoney(plan.monthlyPool)}/m</strong>
          </div>
          ${focusMonths ? `
          <div class="plan-stat">
            <span class="plan-stat-label">${t("plan.duration")}</span>
            <strong>~${focusMonths} ${t("unit.monthsShort")}</strong>
          </div>` : ""}
        </div>
      </div>
      ${tokenDebts.length ? `
      <div class="plan-parallel">
        <span class="plan-parallel-label">${t("plan.parallelLabel")}:</span>
        <ul class="plan-token-list">
          ${tokenDebts.map((d) => `
            <li class="plan-token-item">
              <span>${escapeHtml(d.creditor)}</span>
              <span class="plan-token-meta">${formatMoney(d.amount)} · ${formatMoney(d.proposedMonthlyPayment)}/m ${t("plan.tokenNote")}</span>
            </li>
          `).join("")}
        </ul>
      </div>` : ""}
    `;
    phasesEl.append(phaseEl);
  }

  wrapper.append(phasesEl);
  dom.planOutput.append(wrapper);
}

function buildDisplayPhases(plan) {
  const pool = plan.monthlyPool;
  let cursor = 0;
  return plan.schedule.map((debt, i) => {
    const focusMonths = pool > 0 ? Math.ceil(debt.amount / pool) : null;
    const from = cursor + 1;
    const to = focusMonths ? cursor + focusMonths : null;
    if (focusMonths) cursor += focusMonths;
    return { debt, phaseNumber: i + 1, from, to, focusMonths };
  });
}

function renderActionPack() {
  dom.actionPackPreview.replaceChildren();
  dom.actionPackEmpty.hidden = Boolean(state.actionPack);
  if (!state.actionPack) return;

  const wrapper = document.createElement("div");
  wrapper.className = "action-preview";
  const letters = state.actionPack.letters;
  const checklists = state.actionPack.checklists.slice(0, 4);
  wrapper.innerHTML = `
    <article class="letter-card">
      <h3>${t("actionPack.overview")}</h3>
      <ul>
        ${state.actionPack.overview.rows.map(([label, value]) => `<li><strong>${escapeHtml(label)}:</strong> ${escapeHtml(value)}</li>`).join("")}
      </ul>
    </article>
    ${checklists.map((checklist) => `
      <article class="letter-card">
        <h3>${escapeHtml(checklist.title)}</h3>
        <p class="small">${t("actionPack.annualValue", { value: formatMoney(checklist.value) })}</p>
      </article>
    `).join("")}
    ${letters.map((letter, index) => `
      <article class="letter-card letter-card--document">
        <div class="letter-card-heading">
          <h3>${escapeHtml(letter.title)}</h3>
          <button class="ghost-button compact" type="button" data-letter-pdf-index="${index}">${t("button.downloadLetterPdf")}</button>
        </div>
        <pre class="letter-page" contenteditable="true" spellcheck="true" data-letter-index="${index}">${escapeHtml(letter.body)}</pre>
      </article>
    `).join("")}
    <div class="action-pack-footer">
      <button class="primary-button" type="button" data-action-pack-pdf>${t("button.downloadPdf")}</button>
    </div>
  `;
  dom.actionPackPreview.append(wrapper);
  wrapper.querySelectorAll("[data-letter-index]").forEach((element) => {
    element.addEventListener("input", () => {
      const index = Number(element.dataset.letterIndex);
      if (state.actionPack?.letters?.[index]) {
        state.actionPack.letters[index].body = element.innerText;
      }
    });
  });
  wrapper.querySelectorAll("[data-letter-pdf-index]").forEach((button) => {
    button.addEventListener("click", () => {
      exportLetterPdf(Number(button.dataset.letterPdfIndex), button);
    });
  });
  wrapper.querySelector("[data-action-pack-pdf]")?.addEventListener("click", (event) => {
    exportActionPackPdf(event.currentTarget);
  });
}

async function exportActionPackPdf(trigger) {
  if (!state.actionPack) return;
  const button = trigger || dom.exportButton;
  const originalText = button?.textContent || "";
  if (button) {
    button.disabled = true;
    button.textContent = t("button.generating");
  }
  try {
    const response = await fetch("/api/action-pack.pdf", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(state.actionPack)
    });
    if (!response.ok) throw new Error(await response.text());
    const blob = await response.blob();
    downloadBlob(blob, `schuldenvrij-action-pack-${new Date().toISOString().slice(0, 10)}.pdf`);
  } catch (error) {
    setRawStatus(error.message || "Could not generate PDF.");
  } finally {
    if (button) {
      button.disabled = false;
      button.textContent = originalText || t("button.downloadPdf");
    }
  }
}

async function exportLetterPdf(index, trigger) {
  const letter = state.actionPack?.letters?.[index];
  if (!letter) return;
  const originalText = trigger.textContent;
  trigger.disabled = true;
  trigger.textContent = t("button.generating");
  try {
    const response = await fetch("/api/letter.pdf", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...letter, language: state.actionPack.language || state.language })
    });
    if (!response.ok) throw new Error(await response.text());
    const blob = await response.blob();
    downloadBlob(blob, `${slugify(letter.title)}-${new Date().toISOString().slice(0, 10)}.pdf`);
  } catch (error) {
    setRawStatus(error.message || "Could not generate letter PDF.");
  } finally {
    trigger.disabled = false;
    trigger.textContent = originalText;
  }
}

async function exportActionPackDoc() {
  if (!state.actionPack) return;
  if (!dom.exportDocButton) return;
  const originalText = dom.exportDocButton.textContent;
  dom.exportDocButton.disabled = true;
  dom.exportDocButton.textContent = t("button.generatingDoc");
  try {
    const response = await fetch("/api/action-pack.doc", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(state.actionPack)
    });
    if (!response.ok) throw new Error(await response.text());
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `schuldenvrij-action-pack-${new Date().toISOString().slice(0, 10)}.doc`;
    link.click();
    URL.revokeObjectURL(url);
  } catch (error) {
    setRawStatus(error.message || "Could not generate Word document.");
  } finally {
    dom.exportDocButton.disabled = false;
    dom.exportDocButton.textContent = originalText;
  }
}

function downloadBlob(blob, fileName) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
}

async function openCasePicker() {
  let cases;
  try {
    const response = await fetch("/api/cases");
    if (!response.ok) throw new Error();
    cases = (await response.json()).cases;
  } catch {
    setRawStatus(t("demo.apiMissing"));
    await loadBuiltinDemo();
    return;
  }

  const overlay = document.createElement("div");
  overlay.className = "case-picker-overlay";
  overlay.innerHTML = `
    <div class="case-picker">
      <h2>${t("demo.pickerTitle")}</h2>
      <ul class="case-list">
        ${cases.map((c) => `
          <li>
            <button class="case-card" data-case-id="${escapeAttribute(c.id)}">
              <strong>${escapeHtml(c.title)}</strong>
              <span>${escapeHtml(c.profile.city)} · ${c.profile.adults} volw. · €${c.profile.netMonthlyIncome}/m</span>
            </button>
          </li>
        `).join("")}
      </ul>
      <button class="ghost-button case-picker-close">${t("demo.close")}</button>
    </div>
  `;
  document.body.append(overlay);

  overlay.querySelector(".case-picker-close").addEventListener("click", () => overlay.remove());
  overlay.addEventListener("click", (event) => { if (event.target === overlay) overlay.remove(); });
  overlay.querySelectorAll(".case-card").forEach((btn) => {
    btn.addEventListener("click", async () => {
      overlay.remove();
      await loadDemoCase(btn.dataset.caseId);
    });
  });
}

async function loadDemoCase(caseId = "case_01_single_parent_amsterdam") {
  state.files = [];
  state.documents = [];
  state.profile = null;
  state.benefits = [];
  state.plan = null;
  state.actionPack = null;
  state.autofill = { fields: [], labelKeys: {} };
  state.unlockedStep = 1;
  state.currentStep = 1;
  clearAutofilledProfile();
  renderAll();

  let caseData;
  try {
    const response = await fetch(`/api/cases/${caseId}`);
    if (!response.ok) throw new Error();
    caseData = await response.json();
  } catch {
    setRawStatus(t("demo.apiMissing"));
    await loadBuiltinDemo();
    return;
  }

  setProfileValues(caseData.profile);

  state.files = caseData.documents.map((doc) => ({
    id: crypto.randomUUID(),
    name: doc.fileName,
    size: doc.text.length,
    status: "reading",
    text: "",
    error: ""
  }));
  renderAll();

  for (let i = 0; i < caseData.documents.length; i++) {
    const doc = caseData.documents[i];
    const fileItem = state.files[i];
    setRawStatus(t("demo.loading", { title: doc.title }));
    try {
      const extracted = await extractDocument(doc.fileName, doc.text);
      state.documents.push(extracted);
      fileItem.text = doc.text;
      fileItem.status = extracted.amount > 0 || extracted.incomeIndicators?.length ? "extracted" : "textRead";
    } catch (error) {
      fileItem.status = "needsReview";
      fileItem.error = error.message;
    }
    renderAll();
  }

  await applyDocumentAutofillWithClaude();
  setStatus("status.uploadComplete");
  unlockStep(2);
  state.currentStep = 2;
  renderAll();
  scrollToStep(2);
}

async function loadBuiltinDemo() {
  const samples = [
    { name: "cjib-aanmaning.txt", text: "CJIB\nAanmaning\nBetalingskenmerk 4040 8821 9900\nOpenstaand bedrag € 980,30\nBetaal uiterlijk 18-05-2026 om verdere verhogingen te voorkomen." },
    { name: "woningcorporatie-huurachterstand.txt", text: "Woningstichting Stadgenoot\nHuurachterstand\nDossiernummer H-2026-4412\nNog te betalen € 2.340,00\nNeem voor 03-05-2026 contact op om huisuitzetting te voorkomen." },
    { name: "intrum-incasso.txt", text: "Intrum Nederland B.V.\nVordering webwinkel\nReferentie IN-882019-A\nTotaal openstaand € 4.870,45\nRente 8% per jaar. Wij sommeren u binnen 14 dagen te betalen." },
    { name: "waternet-aanslag.txt", text: "Waternet Waterschapsbelasting\nAanslagnummer WN-2026-7782\nTe betalen bedrag € 316,20\nU kunt kwijtschelding aanvragen als uw inkomen laag is." },
    { name: "loonstrook.txt", text: "Loonstrook maart 2026\nNetto salaris € 1.690,00\nFiscaal loon jaarindicatie € 27.900,00" }
  ];
  setProfileValues({ name: "Samira Jansen", city: "Amsterdam", postcode: "1058 AB", adults: 1, children: 2, youngestChildAge: 7, netMonthlyIncome: "1690", annualIncome: "27900", assets: "950", rent: "820", fixedCosts: "455", repaymentCapacity: "130", lowIncomeYears: "3", hasHealthInsurance: true, worksOrStudies: true });
  state.files = samples.map((s) => ({ id: crypto.randomUUID(), name: s.name, size: s.text.length, status: "demo", text: s.text, error: "" }));
  state.documents = samples.map((s) => extractDocumentData(s.name, s.text));
  await runAgents();
}

async function extractDocument(fileName, text) {
  try {
    const response = await fetch("/api/extract", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ fileName, text })
    });
    if (!response.ok) throw new Error(await response.text());
    const apiData = await response.json();
    const regexData = extractDocumentData(fileName, text);
    return { ...regexData, ...apiData, id: regexData.id, text, fileName, signals: regexData.signals };
  } catch {
    return extractDocumentData(fileName, text);
  }
}

function setStatus(key, values = {}) {
  state.status = { key, values };
  renderStatusLine();
}

function setRawStatus(message) {
  state.status = { key: "status.raw", values: { message } };
  renderStatusLine();
}

function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

function formatFileSize(bytes) {
  if (!bytes) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatMoney(value, options = {}) {
  return formatEuro(value, {
    ...options,
    locale: state.language === "en" ? "en-US" : "nl-NL"
  });
}

function formatAmountOnly(value) {
  const amount = Number.isFinite(value) ? value : 0;
  const digits = Math.abs(amount) >= 1000 ? 0 : 2;
  return new Intl.NumberFormat(state.language === "en" ? "en-US" : "nl-NL", {
    maximumFractionDigits: digits,
    minimumFractionDigits: digits
  }).format(amount);
}

function slugify(value) {
  return String(value || "schuldenvrij-brief")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80) || "schuldenvrij-brief";
}

function localizeCategory(category) {
  const key = `category.${category}`;
  const translated = t(key);
  return translated === key ? category : translated;
}

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function escapeAttribute(value) {
  return escapeHtml(value).replace(/`/g, "&#096;");
}
