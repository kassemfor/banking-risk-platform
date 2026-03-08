const model = require('../../ml-models/scorecard-model');
const {
  auditTrail,
  clone,
  loanPortfolio,
  modelRegistry,
  monitoringSnapshot,
  originationPipeline,
  policyControls,
  riskPolicy,
} = require('./platform-data');

const industryStressMap = {
  Agriculture: 0.18,
  'Business Services': 0.2,
  Construction: 0.39,
  'Food Processing': 0.16,
  Healthcare: 0.12,
  Hospitality: 0.48,
  'Infrastructure Services': 0.17,
  Manufacturing: 0.15,
  'Renewable Energy': 0.11,
  Retail: 0.42,
  Transportation: 0.34,
};

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function round(value, digits = 4) {
  const precision = 10 ** digits;
  return Math.round(value * precision) / precision;
}

function formatPercent(value, digits = 1) {
  return `${round(value * 100, digits)}%`;
}

function debtService(existingDebt, requestedAmount) {
  return (existingDebt * 0.11) + (requestedAmount * 0.18);
}

function normalizeApplication(payload = {}) {
  const numericFields = [
    'requestedAmount',
    'annualRevenue',
    'annualCashflow',
    'existingDebt',
    'collateralValue',
    'bureauScore',
    'utilization',
    'delinquencies12m',
    'monthsOnBook',
    'relationshipYears',
    'fraudRisk',
  ];
  const normalized = {
    applicationId: payload.applicationId || `APP-${Date.now()}`,
    borrowerName: String(payload.borrowerName || '').trim(),
    segment: String(payload.segment || 'SME').trim(),
    industry: String(payload.industry || 'Business Services').trim(),
    region: String(payload.region || 'Ontario').trim(),
    purpose: String(payload.purpose || 'General working capital').trim(),
  };

  numericFields.forEach((field) => {
    normalized[field] = Number(payload[field]);
  });

  return normalized;
}

function validateApplication(application) {
  const errors = [];
  const requiredTextFields = ['borrowerName', 'segment', 'industry', 'region', 'purpose'];
  requiredTextFields.forEach((field) => {
    if (!application[field]) {
      errors.push(`${field} is required`);
    }
  });

  const numericRules = {
    requestedAmount: [50000, 10000000],
    annualRevenue: [100000, 100000000],
    annualCashflow: [50000, 20000000],
    existingDebt: [0, 100000000],
    collateralValue: [0, 100000000],
    bureauScore: [300, 850],
    utilization: [0, 1],
    delinquencies12m: [0, 12],
    monthsOnBook: [0, 360],
    relationshipYears: [0, 80],
    fraudRisk: [0, 1],
  };

  Object.entries(numericRules).forEach(([field, [min, max]]) => {
    const value = application[field];
    if (!Number.isFinite(value)) {
      errors.push(`${field} must be numeric`);
      return;
    }
    if (value < min || value > max) {
      errors.push(`${field} must be between ${min} and ${max}`);
    }
  });

  return errors;
}

function deriveFeatures(application) {
  const annualDebtService = debtService(application.existingDebt, application.requestedAmount);
  const dscr = application.annualCashflow / Math.max(annualDebtService, 1);
  const leverage = (application.existingDebt + application.requestedAmount) / Math.max(application.annualCashflow * 4, 1);
  const collateralCoverage = application.collateralValue / Math.max(application.requestedAmount, 1);
  const scoreNormalized = clamp((application.bureauScore - 300) / 550, 0, 1);
  const monthsOnBook = application.monthsOnBook;
  const tenurePenalty = clamp((24 - monthsOnBook) / 24, 0, 1);
  const sectorStress = industryStressMap[application.industry] || 0.2;
  const utilization = clamp(application.utilization, 0, 1);
  const delinquencies12m = clamp(application.delinquencies12m, 0, 12);
  const fraudRisk = clamp(application.fraudRisk, 0, 1);
  const unsecuredRatio = clamp(
    1 - (application.collateralValue / Math.max(application.requestedAmount, 1)),
    0,
    1
  );

  return {
    annualDebtService: round(annualDebtService, 2),
    dscr: round(dscr),
    leverage: round(leverage),
    collateralCoverage: round(collateralCoverage),
    scoreNormalized: round(scoreNormalized),
    tenurePenalty: round(tenurePenalty),
    sectorStress: round(sectorStress),
    utilization: round(utilization),
    delinquencies12m,
    fraudRisk: round(fraudRisk),
    unsecuredRatio: round(unsecuredRatio),
  };
}

function riskGrade(pd) {
  if (pd <= 0.03) return 'A';
  if (pd <= 0.06) return 'B';
  if (pd <= 0.1) return 'C';
  if (pd <= 0.15) return 'D';
  return 'E';
}

function stageFromRisk(pd, delinquencies12m) {
  if (pd >= 0.15 || delinquencies12m >= 2) {
    return 2;
  }
  if (pd >= 0.08 || delinquencies12m >= 1) {
    return 1;
  }
  return 1;
}

function estimateLgd(features, application) {
  const securedDiscount = features.collateralCoverage >= 1 ? 0.17 : 0;
  const segmentPremium = application.segment === 'Mid-Market' ? -0.02 : 0.03;
  return clamp(0.58 - securedDiscount + segmentPremium + (features.sectorStress * 0.12), 0.22, 0.7);
}

function explainContributors(features) {
  const contributions = model.explain(features);
  return contributions.slice(0, 4).map((entry) => ({
    factor: entry.feature,
    effect: entry.contribution > 0 ? 'increases risk' : 'reduces risk',
    impact: round(Math.abs(entry.contribution), 3),
  }));
}

function policyBreaches(application, features, pd) {
  const breaches = [];
  const warnings = [];

  if (application.bureauScore < riskPolicy.minBureauScore) {
    breaches.push(`Bureau score ${application.bureauScore} is below policy floor ${riskPolicy.minBureauScore}`);
  }
  if (application.fraudRisk > riskPolicy.maxFraudRisk) {
    breaches.push(`Fraud risk ${formatPercent(application.fraudRisk)} is above policy ceiling ${formatPercent(riskPolicy.maxFraudRisk)}`);
  }
  if (features.dscr < riskPolicy.minimumDscr) {
    breaches.push(`DSCR ${features.dscr}x is below policy minimum ${riskPolicy.minimumDscr}x`);
  }
  if (features.leverage > riskPolicy.maxLeverage) {
    breaches.push(`Leverage ${features.leverage}x is above maximum ${riskPolicy.maxLeverage}x`);
  }
  if (riskPolicy.restrictedIndustries.includes(application.industry)) {
    breaches.push(`${application.industry} is restricted by credit policy`);
  }
  if (riskPolicy.reviewIndustries.includes(application.industry)) {
    warnings.push(`${application.industry} requires enhanced manual review`);
  }
  if (pd > riskPolicy.targetApprovalPd) {
    warnings.push(`Predicted default probability ${formatPercent(pd)} is above straight-through approval appetite`);
  }
  if (application.collateralValue < application.requestedAmount * 0.7) {
    warnings.push('Collateral coverage is thin for requested limit');
  }
  if (application.requestedAmount > riskPolicy.maxUnsecuredExposure && features.unsecuredRatio > 0.5) {
    warnings.push('Unsecured portion exceeds delegated authority');
  }

  return { breaches, warnings };
}

function decisionFor(application, features, pd, lgd) {
  const { breaches, warnings } = policyBreaches(application, features, pd);
  let verdict = 'APPROVE';

  if (breaches.length > 0 || pd > riskPolicy.manualReviewPd) {
    verdict = 'DECLINE';
  } else if (warnings.length > 0 || pd > riskPolicy.targetApprovalPd || features.dscr < riskPolicy.reviewDscr) {
    verdict = 'REVIEW';
  }

  const riskPremium = (pd * 0.42) + (lgd * 0.08);
  const allInRate = round(riskPolicy.pricingBaseRate + riskPremium, 4);
  const expectedLoss = round(application.requestedAmount * pd * lgd, 2);
  const covenantPackage = [
    `Minimum DSCR ${verdict === 'APPROVE' ? '1.20x' : '1.30x'}`,
    `Maximum leverage ${verdict === 'APPROVE' ? '4.75x' : '4.25x'}`,
    application.collateralValue >= application.requestedAmount
      ? 'Monthly collateral borrowing-base certificate'
      : 'Quarterly management accounts and liquidity reporting',
  ];

  if (application.industry === 'Transportation') {
    covenantPackage.push('Monthly fleet utilization report');
  }
  if (application.industry === 'Retail') {
    covenantPackage.push('Weekly inventory turns and markdown tracking');
  }

  return {
    verdict,
    riskGrade: riskGrade(pd),
    probabilityOfDefault: round(pd, 4),
    lossGivenDefault: round(lgd, 4),
    expectedLoss,
    pricing: {
      baseRate: riskPolicy.pricingBaseRate,
      riskPremium: round(riskPremium, 4),
      allInRate,
      commitmentFee: verdict === 'APPROVE' ? 0.0075 : 0.01,
    },
    stage: stageFromRisk(pd, application.delinquencies12m),
    policyBreaches: breaches,
    policyWarnings: warnings,
    covenantPackage,
    rationale: explainContributors(features),
  };
}

function stressOutlook(application, pd, lgd) {
  const scenarios = [
    {
      scenario: 'Base',
      pdMultiplier: 1,
      lgdMultiplier: 1,
    },
    {
      scenario: 'Stagflation',
      pdMultiplier: 1.35,
      lgdMultiplier: 1.1,
    },
    {
      scenario: 'Demand shock',
      pdMultiplier: 1.52,
      lgdMultiplier: 1.18,
    },
  ];

  return scenarios.map((scenario) => {
    const stressedPd = clamp(pd * scenario.pdMultiplier, 0, 0.99);
    const stressedLgd = clamp(lgd * scenario.lgdMultiplier, 0, 0.99);
    return {
      scenario: scenario.scenario,
      stressedPd: round(stressedPd, 4),
      stressedLoss: round(application.requestedAmount * stressedPd * stressedLgd, 2),
    };
  });
}

function evaluateApplication(payload) {
  const application = normalizeApplication(payload);
  const errors = validateApplication(application);
  if (errors.length > 0) {
    return {
      ok: false,
      errors,
    };
  }

  const features = deriveFeatures(application);
  const pd = model.predict(features);
  const lgd = estimateLgd(features, application);
  const decision = decisionFor(application, features, pd, lgd);

  return {
    ok: true,
    application,
    features,
    decision,
    stressOutlook: stressOutlook(application, pd, lgd),
  };
}

function getUnderwritingQueue() {
  return originationPipeline.map((application) => {
    const evaluation = evaluateApplication(application);
    return {
      applicationId: application.applicationId,
      borrowerName: application.borrowerName,
      segment: application.segment,
      industry: application.industry,
      requestedAmount: application.requestedAmount,
      verdict: evaluation.decision.verdict,
      riskGrade: evaluation.decision.riskGrade,
      pd: evaluation.decision.probabilityOfDefault,
    };
  });
}

function portfolioOverview() {
  const totalExposure = loanPortfolio.reduce((sum, loan) => sum + loan.balance + loan.undrawnCommitment, 0);
  const fundedExposure = loanPortfolio.reduce((sum, loan) => sum + loan.balance, 0);
  const watchlistExposure = loanPortfolio
    .filter((loan) => loan.watchlist)
    .reduce((sum, loan) => sum + loan.balance, 0);
  const stage2Exposure = loanPortfolio
    .filter((loan) => loan.stage === 2)
    .reduce((sum, loan) => sum + loan.balance, 0);
  const weightedPd = loanPortfolio.reduce((sum, loan) => sum + (loan.balance * loan.pd), 0) / fundedExposure;
  const weightedLgd = loanPortfolio.reduce((sum, loan) => sum + (loan.balance * loan.lgd), 0) / fundedExposure;
  const expectedLoss = loanPortfolio.reduce((sum, loan) => sum + (loan.balance * loan.pd * loan.lgd), 0);

  return {
    asOf: '2026-03-07',
    totalExposure: round(totalExposure, 2),
    fundedExposure: round(fundedExposure, 2),
    averagePd: round(weightedPd, 4),
    averageLgd: round(weightedLgd, 4),
    expectedLoss: round(expectedLoss, 2),
    watchlistExposure: round(watchlistExposure, 2),
    watchlistShare: round(watchlistExposure / fundedExposure, 4),
    stage2Share: round(stage2Exposure / fundedExposure, 4),
    concentrationHeadline: 'Retail and transportation inflows are pushing concentration toward policy limits.',
  };
}

function groupedExposure(field) {
  const grouped = loanPortfolio.reduce((accumulator, loan) => {
    const key = loan[field];
    if (!accumulator[key]) {
      accumulator[key] = {
        key,
        exposure: 0,
        expectedLoss: 0,
        averagePdWeighted: 0,
      };
    }
    accumulator[key].exposure += loan.balance;
    accumulator[key].expectedLoss += loan.balance * loan.pd * loan.lgd;
    accumulator[key].averagePdWeighted += loan.balance * loan.pd;
    return accumulator;
  }, {});

  return Object.values(grouped)
    .map((entry) => ({
      key: entry.key,
      exposure: round(entry.exposure, 2),
      expectedLoss: round(entry.expectedLoss, 2),
      averagePd: round(entry.averagePdWeighted / entry.exposure, 4),
      share: round(entry.exposure / portfolioOverview().fundedExposure, 4),
    }))
    .sort((left, right) => right.exposure - left.exposure);
}

function portfolioSegments() {
  return {
    byIndustry: groupedExposure('industry'),
    byRegion: groupedExposure('region'),
    bySegment: groupedExposure('segment'),
    byStage: groupedExposure('stage'),
  };
}

function watchlist() {
  return loanPortfolio
    .filter((loan) => loan.watchlist)
    .sort((left, right) => right.pd - left.pd)
    .map((loan) => ({
      loanId: loan.loanId,
      borrowerName: loan.borrowerName,
      industry: loan.industry,
      region: loan.region,
      balance: loan.balance,
      stage: loan.stage,
      pd: loan.pd,
      covenantBreaches: loan.covenantBreaches,
      nextAction: loan.daysPastDue >= 30 ? 'Transfer to special attention queue' : 'Senior underwriter review',
    }));
}

function stressTests() {
  const overview = portfolioOverview();
  const scenarios = [
    { name: 'Base', pdMultiplier: 1, lgdMultiplier: 1, description: 'Current macro path' },
    { name: 'Stagflation', pdMultiplier: 1.28, lgdMultiplier: 1.12, description: 'Sticky inflation, weak demand' },
    { name: 'Housing correction', pdMultiplier: 1.19, lgdMultiplier: 1.22, description: 'Collateral values reprice lower' },
    { name: 'Energy shock', pdMultiplier: 1.24, lgdMultiplier: 1.08, description: 'Transport and manufacturing margins compress' },
  ];

  return scenarios.map((scenario) => ({
    scenario: scenario.name,
    description: scenario.description,
    stressedExpectedLoss: round(
      loanPortfolio.reduce(
        (sum, loan) => sum + (loan.balance * clamp(loan.pd * scenario.pdMultiplier, 0, 0.99) * clamp(loan.lgd * scenario.lgdMultiplier, 0, 0.99)),
        0
      ),
      2
    ),
    upliftVsBase: round(
      (
        loanPortfolio.reduce(
          (sum, loan) => sum + (loan.balance * clamp(loan.pd * scenario.pdMultiplier, 0, 0.99) * clamp(loan.lgd * scenario.lgdMultiplier, 0, 0.99)),
          0
        ) / overview.expectedLoss
      ) - 1,
      4
    ),
  }));
}

function monitoringSummary() {
  const overview = portfolioOverview();
  const alerts = monitoringAlerts();
  const fairness = fairnessMetrics();
  return {
    asOf: '2026-03-07T12:00:00Z',
    activeModel: clone(modelRegistry.models[0]),
    challengerModel: clone(modelRegistry.models[1]),
    driftPsi: monitoringSnapshot.dataDriftPsi,
    featureDriftHotspots: clone(monitoringSnapshot.featureDriftHotspots),
    serviceLatencyMs: clone(monitoringSnapshot.serviceLatencyMs),
    incidentCount30d: monitoringSnapshot.incidentCount30d,
    retrainingRecommendation: monitoringSnapshot.retrainingRecommendation,
    alertsOpen: alerts.filter((alert) => alert.status === 'open').length,
    watchlistShare: overview.watchlistShare,
    fairness,
  };
}

function monitoringAlerts() {
  return [
    {
      alertId: 'ALT-3001',
      title: 'Utilization drift above threshold',
      severity: 'medium',
      source: 'Drift monitor',
      metric: 'PSI 0.22',
      status: 'open',
      owner: 'Model Monitoring',
    },
    {
      alertId: 'ALT-3002',
      title: 'Transportation concentration nearing policy ceiling',
      severity: 'high',
      source: 'Portfolio analytics',
      metric: '20.8% exposure share',
      status: 'open',
      owner: 'Portfolio Management',
    },
    {
      alertId: 'ALT-3003',
      title: 'Governance package pending for challenger deployment',
      severity: 'low',
      source: 'Governance',
      metric: '2 sign-offs outstanding',
      status: 'acknowledged',
      owner: 'Model Risk',
    },
  ];
}

function fairnessMetrics() {
  return {
    approvalRateByCohort: [
      { cohort: 'Women-owned SME', approvalRate: 0.63 },
      { cohort: 'Men-owned SME', approvalRate: 0.66 },
      { cohort: 'New-to-bank', approvalRate: 0.54 },
      { cohort: 'Existing relationship', approvalRate: 0.68 },
    ],
    parityGap: 0.021,
    adverseImpactRatio: 0.92,
    explanationCoverage: 0.99,
  };
}

function governanceOverview() {
  const concentrationBreaches = groupedExposure('industry')
    .filter((industry) => industry.share > riskPolicy.concentrationLimitByIndustry)
    .map((industry) => ({
      industry: industry.key,
      share: industry.share,
      limit: riskPolicy.concentrationLimitByIndustry,
    }));

  return {
    controls: clone(policyControls),
    auditTrail: clone(auditTrail),
    concentrationBreaches,
    outstandingActions: [
      'Approve challenger shadow deployment runbook',
      'Refresh transportation sector stress overlays',
      'Close manual override evidence gap for Prairie Freight Systems',
    ],
  };
}

function reviewPackage(payload) {
  const decision = evaluateApplication(payload);
  if (!decision.ok) {
    return decision;
  }

  return {
    ok: true,
    reviewId: `GR-${Date.now()}`,
    decisionSummary: {
      borrowerName: decision.application.borrowerName,
      verdict: decision.decision.verdict,
      riskGrade: decision.decision.riskGrade,
      allInRate: decision.decision.pricing.allInRate,
    },
    controlsChecked: policyControls.map((control) => ({
      controlId: control.controlId,
      name: control.name,
      status: decision.decision.policyBreaches.some((breach) => breach.toLowerCase().includes(control.name.split(' ')[1].toLowerCase()))
        ? 'breach'
        : 'pass',
    })),
    approvalsRequired: decision.decision.verdict === 'APPROVE'
      ? ['Credit manager']
      : decision.decision.verdict === 'REVIEW'
        ? ['Senior underwriter', 'Credit manager']
        : ['Senior underwriter', 'Head of credit'],
    evidenceChecklist: [
      'Borrower financial statements',
      'Sanctions and fraud screening',
      'Model explanation and top factors',
      'Stress scenario summary',
    ],
  };
}

module.exports = {
  deriveFeatures,
  evaluateApplication,
  fairnessMetrics,
  getUnderwritingQueue,
  governanceOverview,
  monitoringAlerts,
  monitoringSummary,
  portfolioOverview,
  portfolioSegments,
  reviewPackage,
  stressTests,
  watchlist,
};
