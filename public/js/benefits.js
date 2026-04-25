import { clamp, sum } from "./money.js";

export const BENEFIT_SOURCES = {
  zorgtoeslagIncome: "https://www.belastingdienst.nl/wps/wcm/connect/nl/zorgtoeslag/content/maximaal-inkomen-voor-zorgtoeslag",
  zorgtoeslagAssets: "https://www.belastingdienst.nl/wps/wcm/connect/nl/zorgtoeslag/content/maximaal-vermogen-zorgtoeslag",
  huurtoeslagAssets: "https://www.belastingdienst.nl/wps/wcm/connect/nl/huurtoeslag/content/maximaal-vermogen-huurtoeslag",
  huurtoeslagAmount: "https://www.belastingdienst.nl/wps/wcm/connect/nl/huurtoeslag/content/hoeveel-huurtoeslag",
  kinderopvangTariffs: "https://www.belastingdienst.nl/wps/wcm/connect/bldcontentnl/belastingdienst/prive/toeslagen/kinderopvangtoeslag/hoeveel-kinderopvangtoeslag-kan-ik-krijgen/maximaal-uurtarief-voor-de-kinderopvang",
  kinderopvangHours: "https://www.belastingdienst.nl/wps/wcm/connect/bldcontentnl/belastingdienst/prive/toeslagen/kinderopvangtoeslag/hoeveel-kinderopvangtoeslag-kan-ik-krijgen/voor-hoeveel-uur-kinderopvangtoeslag",
  kindgebondenBudget: "https://www.belastingdienst.nl/wps/wcm/connect/nl/kindgebonden-budget/content/maximaal-inkomen-kindgebonden-budget",
  kindgebondenAssets: "https://www.belastingdienst.nl/wps/wcm/connect/nl/kindgebonden-budget/content/maximaal-vermogen-kindgebonden-budget",
  amsterdamLowIncome: "https://www.amsterdam.nl/werk-inkomen/hulp-bij-laag-inkomen/laag-inkomen-weinig-vermogen/",
  amsterdamTaxWaiver: "https://www.amsterdam.nl/belastingen/kwijtschelding/",
  amsterdamCollectiveInsurance: "https://www.amsterdam.nl/werk-inkomen/regelingen-bij-laag-inkomen-pak-je-kans/regelingen-alfabet/collectieve-zorgverzekering/",
  amsterdamSpecialAssistance: "https://www.amsterdam.nl/werk-en-inkomen/regelingen-bij-laag-inkomen-pak-je-kans/regelingen-alfabet/bijzondere-bijstand/",
  amsterdamIit: "https://www.amsterdam.nl/werk-en-inkomen/regelingen-bij-laag-inkomen-pak-je-kans/regelingen-alfabet/extra-geld-als-u-al-lang-een-laag/",
  leergeld: "https://www.leergeld.nl/werkwijze",
  kinderhulp: "https://kinderhulp.nl/"
};

const ZORGTOESLAG_2026 = {
  incomeSingle: 40857,
  incomePartner: 51142,
  assetsSingle: 146011,
  assetsPartner: 184633,
  maxMonthlySingle: 129,
  maxMonthlyPartner: 250
};

const HUURTOESLAG_2026 = {
  assetsSingle: 38479,
  assetsPartner: 76958,
  maxRentForCalculation: 932.93,
  maxRentForUnder21: 498.2,
  ownContributionApprox: 200
};

const AMSTERDAM_LOW_INCOME_2025 = {
  single: { annualIncome: 27926, assets: 7770 },
  singleParent: { annualIncome: 34263, assets: 15540 },
  partners: { annualIncome: 38070, assets: 15540 },
  childOnlySingleParentIncomeUpper: 39540,
  childOnlyPartnersIncomeUpper: 43930
};

const BENEFIT_COPY = {
  nl: {
    names: {
      zorgtoeslag: "Zorgtoeslag",
      huurtoeslag: "Huurtoeslag",
      kindgebonden_budget: "Kindgebonden budget",
      kinderopvangtoeslag: "Kinderopvangtoeslag",
      amsterdam_kwijtschelding: "Kwijtschelding gemeentebelastingen",
      collectieve_zorgverzekering_amsterdam: "Collectieve zorgverzekering Amsterdam",
      bijzondere_bijstand: "Bijzondere bijstand",
      individuele_inkomenstoeslag_amsterdam: "Individuele inkomenstoeslag",
      waterschapsbelasting_kwijtschelding: "Kwijtschelding waterschapsbelasting",
      stichting_leergeld: "Stichting Leergeld",
      nationaal_fonds_kinderhulp: "Nationaal Fonds Kinderhulp"
    },
    categories: {
      nationalBenefit: "Landelijke toeslag",
      municipalScheme: "Gemeentelijke regeling",
      nationalWaiver: "Landelijke kwijtschelding",
      foundationFund: "Stichting/fonds"
    },
    assessedIncome: (value, limit) => `Toetsingsinkomen ${formatLimitContext(value, limit, "nl")}`,
    assets: (value, limit) => `Vermogen ${formatLimitContext(value, limit, "nl")}`,
    healthInsuranceMissing: "Geen Nederlandse zorgverzekering ingevuld",
    healthInsurancePresent: "Nederlandse zorgverzekering aanwezig",
    zorgSteps: [
      "Controleer het toetsingsinkomen in Mijn toeslagen of met de proefberekening.",
      "Vraag zorgtoeslag aan of wijzig het geschatte inkomen in Mijn toeslagen."
    ],
    rentFilled: (filled) => `Huur ${filled ? "ingevuld" : "niet ingevuld"}`,
    rentExact: "Exact bedrag hangt af van leeftijd, medebewoners, rekenhuur en inkomen",
    rentSteps: [
      "Controleer zelfstandige woonruimte, huurovereenkomst en ingeschreven bewoners.",
      "Maak een proefberekening en vraag huurtoeslag aan via Mijn toeslagen."
    ],
    childrenFilled: (children) => `${children} kind${children === 1 ? "" : "eren"} ingevuld`,
    childBudgetExact: "Exact maximuminkomen is afhankelijk van gezinssamenstelling",
    childBudgetSteps: [
      "Controleer kinderbijslag, toeslagpartner en kindleeftijden.",
      "Vraag of wijzig kindgebonden budget via Mijn toeslagen."
    ],
    childcareFilled: (eligible) => eligible ? "Kinderopvangkosten en werk/studie ingevuld" : "Kinderopvangkosten of werk/studie ontbreekt",
    childcareMaxHours: "Maximaal 230 uur per maand per kind telt mee",
    childcareTariff: "Maximumuurtarief dagopvang 2026 is gebruikt voor de schatting",
    childcareSteps: [
      "Verzamel contract, LRK-nummer, uurtarief en opvanguren.",
      "Vraag kinderopvangtoeslag aan via Mijn toeslagen en geef wijzigingen direct door."
    ],
    amsterdamRegion: (inCity) => inCity ? "Amsterdam/Weesp ingevuld" : "Niet als Amsterdam/Weesp herkend",
    amsterdamLowIncome: (lowIncome) => lowIncome ? "Laag inkomen en weinig vermogen volgens Amsterdam-norm" : "Amsterdam-norm niet gehaald of onbekend",
    waternetMayApply: "Ook Waternet/AGV kan onder de kwijtschelding vallen",
    municipalTaxSteps: [
      "Doe de online checklist van Gemeente Amsterdam.",
      "Vraag kwijtschelding aan voordat of kort nadat de aanslag is betaald."
    ],
    collectiveContribution: "Gemeente betaalt in 2026 een bijdrage op aanvullende pakketten",
    collectiveConditions: "Voorwaarden: 18+, Amsterdam/Weesp, laag inkomen en weinig vermogen",
    collectiveSteps: [
      "Controleer of overstappen naar de gemeentepolis mogelijk is.",
      "Vraag aan via de Amsterdamse check of vraag een papieren formulier."
    ],
    specialCosts: (costs) => costs > 0 ? "Urgente bijzondere kosten ingevuld" : "Geen bijzondere kosten ingevuld",
    noOtherScheme: "Geen andere regeling mag de kosten al vergoeden",
    specialSteps: [
      "Verzamel bewijs van de kosten, bankafschriften, inkomen en vermogen.",
      "Start de Amsterdamse check of bel Werk en Inkomen."
    ],
    iitConditions: "Voor 21 jaar of ouder, geen AOW, en 3 jaar of langer laag inkomen",
    lowIncomeYears: (years) => `${years} jaar laag inkomen ingevuld`,
    iitSteps: [
      "Verzamel inkomensgegevens over 2023, 2024 en 2025.",
      "Vraag Individuele inkomenstoeslag aan via Gemeente Amsterdam."
    ],
    waterLowIncome: (lowIncome) => lowIncome ? "Laag inkomen of laag vermogen gesignaleerd" : "Inkomen/vermogen lijken te hoog",
    waterDebt: (hasDebt) => hasDebt ? "Waternet/waterschap gevonden in documenten" : "Geen waterschapsaanslag gevonden",
    waterSteps: [
      "Controleer de aanslag van Waternet of het eigen waterschap.",
      "Vraag kwijtschelding aan via gemeente of waterschap; in Amsterdam belt u Belastingen."
    ],
    leergeldLocal: "Leergeld beoordeelt lokaal en kijkt naar inkomen, schulden en noodzakelijke kindkosten",
    schoolChild: (likely) => likely ? "Schoolgaand kind waarschijnlijk aanwezig" : "Geen kind in Leergeld-leeftijd herkend",
    leergeldSteps: [
      "Zoek de lokale Leergeld-stichting met de postcode.",
      "Vraag hulp aan voor school, sport, cultuur of welzijnskosten."
    ],
    kinderhulpPoverty: "Kinderhulp is een vangnet voor kinderen en jongeren in armoede",
    professionalApplication: "Aanvragen lopen meestal via een professional, school, buurtteam of hulpverlener",
    kinderhulpSteps: [
      "Bespreek de aanvraag met buurtteam, school, bewindvoerder of maatschappelijk werker.",
      "Laat de professional een gemotiveerde aanvraag indienen."
    ]
  },
  en: {
    names: {
      zorgtoeslag: "Healthcare benefit",
      huurtoeslag: "Rent benefit",
      kindgebonden_budget: "Child budget",
      kinderopvangtoeslag: "Childcare benefit",
      amsterdam_kwijtschelding: "Municipal tax waiver",
      collectieve_zorgverzekering_amsterdam: "Amsterdam group health insurance",
      bijzondere_bijstand: "Special assistance",
      individuele_inkomenstoeslag_amsterdam: "Individual income supplement",
      waterschapsbelasting_kwijtschelding: "Water authority tax waiver",
      stichting_leergeld: "Leergeld Foundation",
      nationaal_fonds_kinderhulp: "National Child Support Fund"
    },
    categories: {
      nationalBenefit: "National benefit",
      municipalScheme: "Municipal scheme",
      nationalWaiver: "National waiver",
      foundationFund: "Foundation/fund"
    },
    assessedIncome: (value, limit) => `Assessment income ${formatLimitContext(value, limit, "en")}`,
    assets: (value, limit) => `Assets ${formatLimitContext(value, limit, "en")}`,
    healthInsuranceMissing: "No Dutch health insurance entered",
    healthInsurancePresent: "Dutch health insurance entered",
    zorgSteps: [
      "Check the assessment income in Mijn toeslagen or with the trial calculation.",
      "Apply for healthcare benefit or change the estimated income in Mijn toeslagen."
    ],
    rentFilled: (filled) => `Rent ${filled ? "filled in" : "not filled in"}`,
    rentExact: "Exact amount depends on age, co-residents, calculation rent, and income",
    rentSteps: [
      "Check independent housing, the rental agreement, and registered residents.",
      "Run a trial calculation and apply for rent benefit through Mijn toeslagen."
    ],
    childrenFilled: (children) => `${children} ${children === 1 ? "child" : "children"} filled in`,
    childBudgetExact: "Exact maximum income depends on household composition",
    childBudgetSteps: [
      "Check child benefit, benefit partner status, and children's ages.",
      "Apply for or change the child budget through Mijn toeslagen."
    ],
    childcareFilled: (eligible) => eligible ? "Childcare costs and work/study status filled in" : "Childcare costs or work/study status missing",
    childcareMaxHours: "Up to 230 hours per month per child count",
    childcareTariff: "The 2026 maximum day-care hourly rate is used for this estimate",
    childcareSteps: [
      "Collect the contract, LRK number, hourly rate, and childcare hours.",
      "Apply for childcare benefit through Mijn toeslagen and report changes immediately."
    ],
    amsterdamRegion: (inCity) => inCity ? "Amsterdam/Weesp filled in" : "Not recognized as Amsterdam/Weesp",
    amsterdamLowIncome: (lowIncome) => lowIncome ? "Low income and limited assets under the Amsterdam standard" : "Amsterdam standard not met or unknown",
    waternetMayApply: "Waternet/AGV may also fall under the waiver",
    municipalTaxSteps: [
      "Use the online checklist from the City of Amsterdam.",
      "Apply for a waiver before paying the assessment or shortly after paying it."
    ],
    collectiveContribution: "In 2026 the municipality contributes to supplementary insurance packages",
    collectiveConditions: "Conditions: 18+, Amsterdam/Weesp, low income, and limited assets",
    collectiveSteps: [
      "Check whether switching to the municipal policy is possible.",
      "Apply through the Amsterdam check or request a paper form."
    ],
    specialCosts: (costs) => costs > 0 ? "Urgent special costs filled in" : "No special costs filled in",
    noOtherScheme: "No other scheme may already reimburse the costs",
    specialSteps: [
      "Collect proof of costs, bank statements, income, and assets.",
      "Start the Amsterdam check or call Work and Income."
    ],
    iitConditions: "For people aged 21 or older, not receiving AOW, and on a low income for 3 years or more",
    lowIncomeYears: (years) => `${years} ${years === 1 ? "year" : "years"} of low income filled in`,
    iitSteps: [
      "Collect income details for 2023, 2024, and 2025.",
      "Apply for the individual income supplement through the City of Amsterdam."
    ],
    waterLowIncome: (lowIncome) => lowIncome ? "Low income or limited assets detected" : "Income/assets appear too high",
    waterDebt: (hasDebt) => hasDebt ? "Waternet/water authority found in documents" : "No water authority tax assessment found",
    waterSteps: [
      "Check the assessment from Waternet or your own water authority.",
      "Apply for a waiver through the municipality or water authority; in Amsterdam, call Amsterdam Taxes."
    ],
    leergeldLocal: "Leergeld assesses locally and looks at income, debts, and necessary child costs",
    schoolChild: (likely) => likely ? "School-age child likely present" : "No child in the Leergeld age range recognized",
    leergeldSteps: [
      "Find the local Leergeld foundation using the postcode.",
      "Apply for help with school, sports, culture, or wellbeing costs."
    ],
    kinderhulpPoverty: "Kinderhulp is a safety net for children and young people in poverty",
    professionalApplication: "Applications usually go through a professional, school, neighborhood team, or support worker",
    kinderhulpSteps: [
      "Discuss the application with a neighborhood team, school, debt administrator, or social worker.",
      "Ask the professional to submit a substantiated application."
    ]
  }
};

export const BENEFITS_DB = [
  {
    id: "zorgtoeslag",
    name: "Zorgtoeslag",
    category: "Landelijke toeslag",
    cadence: "monthly",
    sourceYear: 2026,
    sourceUrls: [BENEFIT_SOURCES.zorgtoeslagIncome, BENEFIT_SOURCES.zorgtoeslagAssets],
    check(profile, language = "nl") {
      const copy = benefitCopy(language);
      const hasPartner = profile.household.adults > 1;
      const incomeLimit = hasPartner ? ZORGTOESLAG_2026.incomePartner : ZORGTOESLAG_2026.incomeSingle;
      const assetLimit = hasPartner ? ZORGTOESLAG_2026.assetsPartner : ZORGTOESLAG_2026.assetsSingle;
      const income = annualIncome(profile);
      const assets = profile.household.assets || 0;
      const eligible = profile.household.hasHealthInsurance !== false && income <= incomeLimit && assets <= assetLimit;
      const value = eligible ? estimateZorgtoeslagMonthly(income, hasPartner) : 0;
      return result({
        eligible,
        confidence: eligible ? 0.82 : 0.58,
        monthly: value,
        reasons: [
          copy.assessedIncome(income, incomeLimit),
          copy.assets(assets, assetLimit),
          profile.household.hasHealthInsurance === false ? copy.healthInsuranceMissing : copy.healthInsurancePresent
        ],
        steps: copy.zorgSteps
      });
    }
  },
  {
    id: "huurtoeslag",
    name: "Huurtoeslag",
    category: "Landelijke toeslag",
    cadence: "monthly",
    sourceYear: 2026,
    sourceUrls: [BENEFIT_SOURCES.huurtoeslagAssets, BENEFIT_SOURCES.huurtoeslagAmount],
    check(profile, language = "nl") {
      const copy = benefitCopy(language);
      const hasPartner = profile.household.adults > 1;
      const rent = profile.household.rent || 0;
      const income = annualIncome(profile);
      const assets = profile.household.assets || 0;
      const assetLimit = hasPartner ? HUURTOESLAG_2026.assetsPartner : HUURTOESLAG_2026.assetsSingle;
      const lowEnoughIncome = income <= (hasPartner ? 52000 : 39000);
      const eligible = rent > 0 && assets <= assetLimit && lowEnoughIncome;
      const value = eligible ? estimateHuurtoeslagMonthly(rent, income, hasPartner) : 0;
      return result({
        eligible,
        confidence: eligible ? 0.68 : 0.5,
        monthly: value,
        reasons: [
          copy.rentFilled(rent > 0),
          copy.assets(assets, assetLimit),
          copy.rentExact
        ],
        steps: copy.rentSteps
      });
    }
  },
  {
    id: "kindgebonden_budget",
    name: "Kindgebonden budget",
    category: "Landelijke toeslag",
    cadence: "monthly",
    sourceYear: 2026,
    sourceUrls: [BENEFIT_SOURCES.kindgebondenBudget, BENEFIT_SOURCES.kindgebondenAssets],
    check(profile, language = "nl") {
      const copy = benefitCopy(language);
      const children = profile.household.children || 0;
      const hasPartner = profile.household.adults > 1;
      const income = annualIncome(profile);
      const assets = profile.household.assets || 0;
      const assetLimit = hasPartner ? ZORGTOESLAG_2026.assetsPartner : ZORGTOESLAG_2026.assetsSingle;
      const incomeSoftLimit = hasPartner ? 72000 + children * 6500 : 54000 + children * 6500;
      const eligible = children > 0 && assets <= assetLimit && income <= incomeSoftLimit;
      const value = eligible ? estimateKindgebondenBudgetMonthly(profile, income, hasPartner) : 0;
      return result({
        eligible,
        confidence: eligible ? 0.64 : 0.5,
        monthly: value,
        reasons: [
          copy.childrenFilled(children),
          copy.assets(assets, assetLimit),
          copy.childBudgetExact
        ],
        steps: copy.childBudgetSteps
      });
    }
  },
  {
    id: "kinderopvangtoeslag",
    name: "Kinderopvangtoeslag",
    category: "Landelijke toeslag",
    cadence: "monthly",
    sourceYear: 2026,
    sourceUrls: [BENEFIT_SOURCES.kinderopvangTariffs, BENEFIT_SOURCES.kinderopvangHours],
    check(profile, language = "nl") {
      const copy = benefitCopy(language);
      const cost = profile.household.childcareMonthlyCost || 0;
      const hours = profile.household.childcareHours || 0;
      const eligible = profile.household.children > 0 && cost > 0 && hours > 0 && profile.household.worksOrStudies;
      const cappedCost = Math.min(cost, Math.min(hours, 230 * Math.max(1, profile.household.children)) * 11.23);
      const value = eligible ? cappedCost * estimateChildcareRate(annualIncome(profile)) : 0;
      return result({
        eligible,
        confidence: eligible ? 0.62 : 0.42,
        monthly: value,
        reasons: [
          copy.childcareFilled(eligible),
          copy.childcareMaxHours,
          copy.childcareTariff
        ],
        steps: copy.childcareSteps
      });
    }
  },
  {
    id: "amsterdam_kwijtschelding",
    name: "Kwijtschelding gemeentebelastingen",
    category: "Gemeentelijke regeling",
    cadence: "annual",
    sourceYear: 2026,
    sourceUrls: [BENEFIT_SOURCES.amsterdamTaxWaiver, BENEFIT_SOURCES.amsterdamLowIncome],
    check(profile, language = "nl") {
      const copy = benefitCopy(language);
      const inCity = isAmsterdamRegion(profile);
      const lowIncome = isLowIncomeAmsterdam(profile);
      const eligible = inCity && lowIncome;
      return result({
        eligible,
        confidence: eligible ? 0.74 : 0.45,
        annual: eligible ? 450 : 0,
        reasons: [
          copy.amsterdamRegion(inCity),
          copy.amsterdamLowIncome(lowIncome),
          copy.waternetMayApply
        ],
        steps: copy.municipalTaxSteps
      });
    }
  },
  {
    id: "collectieve_zorgverzekering_amsterdam",
    name: "Collectieve zorgverzekering Amsterdam",
    category: "Gemeentelijke regeling",
    cadence: "monthly",
    sourceYear: 2026,
    sourceUrls: [BENEFIT_SOURCES.amsterdamCollectiveInsurance, BENEFIT_SOURCES.amsterdamLowIncome],
    check(profile, language = "nl") {
      const copy = benefitCopy(language);
      const eligible = isAmsterdamRegion(profile) && isLowIncomeAmsterdam(profile) && profile.household.hasHealthInsurance !== false;
      return result({
        eligible,
        confidence: eligible ? 0.7 : 0.44,
        monthly: eligible ? 14.5 : 0,
        reasons: [
          copy.collectiveContribution,
          copy.collectiveConditions
        ],
        steps: copy.collectiveSteps
      });
    }
  },
  {
    id: "bijzondere_bijstand",
    name: "Bijzondere bijstand",
    category: "Gemeentelijke regeling",
    cadence: "one_off",
    sourceYear: 2026,
    sourceUrls: [BENEFIT_SOURCES.amsterdamSpecialAssistance],
    check(profile, language = "nl") {
      const copy = benefitCopy(language);
      const costs = profile.household.urgentCosts || 0;
      const eligible = isAmsterdamRegion(profile) && costs > 0 && isLowIncomeAmsterdam(profile);
      return result({
        eligible,
        confidence: eligible ? 0.66 : 0.4,
        oneOff: eligible ? costs : 0,
        reasons: [
          copy.specialCosts(costs),
          copy.noOtherScheme
        ],
        steps: copy.specialSteps
      });
    }
  },
  {
    id: "individuele_inkomenstoeslag_amsterdam",
    name: "Individuele inkomenstoeslag",
    category: "Gemeentelijke regeling",
    cadence: "annual",
    sourceYear: 2026,
    sourceUrls: [BENEFIT_SOURCES.amsterdamIit, BENEFIT_SOURCES.amsterdamLowIncome],
    check(profile, language = "nl") {
      const copy = benefitCopy(language);
      const hasPartner = profile.household.adults > 1;
      const eligible = isAmsterdamRegion(profile) && isLowIncomeAmsterdam(profile) && (profile.household.lowIncomeYears || 0) >= 3;
      return result({
        eligible,
        confidence: eligible ? 0.78 : 0.45,
        annual: eligible ? (hasPartner ? 170 : 85) : 0,
        reasons: [
          copy.iitConditions,
          copy.lowIncomeYears(profile.household.lowIncomeYears || 0)
        ],
        steps: copy.iitSteps
      });
    }
  },
  {
    id: "waterschapsbelasting_kwijtschelding",
    name: "Kwijtschelding waterschapsbelasting",
    category: "Landelijke kwijtschelding",
    cadence: "annual",
    sourceYear: 2026,
    sourceUrls: [BENEFIT_SOURCES.amsterdamTaxWaiver],
    check(profile, language = "nl") {
      const copy = benefitCopy(language);
      const lowIncome = isLowIncomeAmsterdam(profile) || annualIncome(profile) <= (profile.household.adults > 1 ? 38070 : 27926);
      const hasWaterTaxDebt = profile.debts.some((debt) => /waternet|waterschap|gemeentebelasting/i.test(debt.creditor || debt.text || ""));
      const eligible = lowIncome;
      return result({
        eligible,
        confidence: hasWaterTaxDebt ? 0.72 : 0.55,
        annual: eligible ? 250 : 0,
        reasons: [
          copy.waterLowIncome(lowIncome),
          copy.waterDebt(hasWaterTaxDebt)
        ],
        steps: copy.waterSteps
      });
    }
  },
  {
    id: "stichting_leergeld",
    name: "Stichting Leergeld",
    category: "Stichting/fonds",
    cadence: "annual",
    sourceYear: 2026,
    sourceUrls: [BENEFIT_SOURCES.leergeld],
    check(profile, language = "nl") {
      const copy = benefitCopy(language);
      const children = profile.household.children || 0;
      const age = profile.household.youngestChildAge;
      const childAgeLikely = children > 0 && (age === 0 || (age >= 4 && age <= 17));
      const eligible = childAgeLikely && (isLowIncomeAmsterdam(profile) || profile.totalDebt > 0);
      return result({
        eligible,
        confidence: eligible ? 0.6 : 0.36,
        annual: eligible ? Math.min(900, 300 * children) : 0,
        reasons: [
          copy.leergeldLocal,
          copy.schoolChild(childAgeLikely)
        ],
        steps: copy.leergeldSteps
      });
    }
  },
  {
    id: "nationaal_fonds_kinderhulp",
    name: "Nationaal Fonds Kinderhulp",
    category: "Stichting/fonds",
    cadence: "one_off",
    sourceYear: 2026,
    sourceUrls: [BENEFIT_SOURCES.kinderhulp],
    check(profile, language = "nl") {
      const copy = benefitCopy(language);
      const children = profile.household.children || 0;
      const eligible = children > 0 && (isLowIncomeAmsterdam(profile) || profile.totalDebt > annualIncome(profile) * 0.25);
      return result({
        eligible,
        confidence: eligible ? 0.52 : 0.34,
        oneOff: eligible ? Math.min(750, 250 * children) : 0,
        reasons: [
          copy.kinderhulpPoverty,
          copy.professionalApplication
        ],
        steps: copy.kinderhulpSteps
      });
    }
  }
];

export function scanBenefits(profile, options = {}) {
  const language = options.language || "nl";
  const copy = benefitCopy(language);
  return BENEFITS_DB.map((benefit) => ({
    id: benefit.id,
    name: copy.names[benefit.id] || benefit.name,
    category: localizedCategory(benefit.category, copy),
    cadence: benefit.cadence,
    sourceYear: benefit.sourceYear,
    sourceUrls: benefit.sourceUrls,
    ...benefit.check(profile, language)
  })).sort((a, b) => Number(b.eligible) - Number(a.eligible) || annualizedValue(b) - annualizedValue(a));
}

export function annualizedValue(match) {
  return (match.monthly || 0) * 12 + (match.annual || 0) + (match.oneOff || 0);
}

export function recurringMonthlyValue(match) {
  return (match.monthly || 0) + (match.annual || 0) / 12;
}

export function benefitTotals(matches) {
  const likely = matches.filter((match) => match.eligible);
  return {
    monthlyRecurring: sum(likely.map(recurringMonthlyValue)),
    annual: sum(likely.map(annualizedValue)),
    oneOff: sum(likely.map((match) => match.oneOff || 0)),
    count: likely.length
  };
}

export function annualIncome(profile) {
  const explicit = profile.household.annualIncome || 0;
  if (explicit > 0) return explicit;
  const net = profile.household.netMonthlyIncome || 0;
  if (net > 0) return Math.round(net * 12.96);
  const annualSignals = profile.incomeIndicators.filter((signal) => signal.cadence === "annual").map((signal) => signal.amount);
  if (annualSignals.length) return Math.max(...annualSignals);
  const monthlySignals = profile.incomeIndicators.filter((signal) => signal.cadence === "monthly").map((signal) => signal.amount);
  if (monthlySignals.length) return Math.round(Math.max(...monthlySignals) * 12.96);
  return 0;
}

export function householdKind(profile) {
  if ((profile.household.adults || 1) > 1) return "partners";
  if ((profile.household.children || 0) > 0) return "singleParent";
  return "single";
}

export function isAmsterdamRegion(profile) {
  return /\b(amsterdam|weesp)\b/i.test(profile.household.city || "");
}

export function isLowIncomeAmsterdam(profile) {
  const kind = householdKind(profile);
  const threshold = AMSTERDAM_LOW_INCOME_2025[kind];
  if (!threshold) return false;
  return annualIncome(profile) <= threshold.annualIncome && (profile.household.assets || 0) <= threshold.assets;
}

function estimateZorgtoeslagMonthly(income, hasPartner) {
  const max = hasPartner ? ZORGTOESLAG_2026.maxMonthlyPartner : ZORGTOESLAG_2026.maxMonthlySingle;
  const lowerBound = hasPartner ? 38000 : 29500;
  const upperBound = hasPartner ? ZORGTOESLAG_2026.incomePartner : ZORGTOESLAG_2026.incomeSingle;
  if (income <= lowerBound) return max;
  const ratio = clamp(1 - (income - lowerBound) / (upperBound - lowerBound), 0, 1);
  return Math.round(max * ratio);
}

function estimateHuurtoeslagMonthly(rent, income, hasPartner) {
  const rentForCalculation = Math.min(rent, HUURTOESLAG_2026.maxRentForCalculation);
  const incomePressure = clamp((income - (hasPartner ? 27000 : 19000)) / (hasPartner ? 25000 : 20000), 0, 1);
  const ownContribution = HUURTOESLAG_2026.ownContributionApprox + incomePressure * 260;
  return Math.max(0, Math.round((rentForCalculation - ownContribution) * 0.72));
}

function estimateKindgebondenBudgetMonthly(profile, income, hasPartner) {
  const children = profile.household.children || 0;
  const base = children * 105 + (hasPartner ? 0 : 290);
  const phaseOutStart = hasPartner ? 36000 : 28000;
  const phaseOut = Math.max(0, income - phaseOutStart) * 0.065 / 12;
  return Math.max(0, Math.round(base - phaseOut));
}

function estimateChildcareRate(income) {
  if (income <= 28000) return 0.96;
  if (income <= 45000) return 0.88;
  if (income <= 75000) return 0.74;
  if (income <= 110000) return 0.56;
  return 0.33;
}

function result({ eligible, confidence, monthly = 0, annual = 0, oneOff = 0, reasons = [], steps = [] }) {
  return {
    eligible,
    confidence,
    monthly: Math.round(monthly),
    annual: Math.round(annual),
    oneOff: Math.round(oneOff),
    reasons,
    steps
  };
}

function benefitCopy(language) {
  return BENEFIT_COPY[language] || BENEFIT_COPY.nl;
}

function localizedCategory(category, copy) {
  const categoryMap = {
    "Landelijke toeslag": copy.categories.nationalBenefit,
    "Gemeentelijke regeling": copy.categories.municipalScheme,
    "Landelijke kwijtschelding": copy.categories.nationalWaiver,
    "Stichting/fonds": copy.categories.foundationFund
  };
  return categoryMap[category] || category;
}

function formatLimitContext(value, limit, language = "nl") {
  const locale = language === "en" ? "en-US" : "nl-NL";
  const limitLabel = language === "en" ? "limit" : "grens";
  const formatter = new Intl.NumberFormat(locale, {
    style: "currency",
    currency: "EUR",
    maximumFractionDigits: 0
  });
  return `${formatter.format(value || 0)} / ${limitLabel} ${formatter.format(limit || 0)}`;
}
