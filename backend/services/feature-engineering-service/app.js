const express = require('express');
const { deriveFeatures } = require('../../shared/risk-domain');
const { attachCommonMiddleware, error, json, requireApiKey } = require('../../shared/security');

const app = express();
const port = process.env.PORT || 4002;

app.use(express.json({ limit: '32kb' }));
attachCommonMiddleware(app, 'feature-engineering-service');

app.get('/health', (req, res) => {
  json(res, 200, {
    status: 'ok',
    service: 'feature-engineering-service',
    catalogSize: 10,
  });
});

app.get('/api/v1/features/catalog', requireApiKey(['data_steward', 'model_risk', 'admin']), (req, res) => {
  json(res, 200, {
    features: [
      { name: 'dscr', description: 'Debt service coverage ratio', type: 'ratio' },
      { name: 'leverage', description: 'Debt to cashflow multiple', type: 'ratio' },
      { name: 'collateralCoverage', description: 'Collateral to requested amount', type: 'ratio' },
      { name: 'scoreNormalized', description: 'Normalized bureau score', type: 'continuous' },
      { name: 'tenurePenalty', description: 'Penalty for thin customer history', type: 'continuous' },
      { name: 'sectorStress', description: 'Industry macro stress overlay', type: 'continuous' },
      { name: 'unsecuredRatio', description: 'Unsecured share of requested facility', type: 'continuous' },
    ],
  });
});

app.post('/api/v1/features/preview', requireApiKey(['data_steward', 'model_risk', 'underwriter', 'admin']), (req, res) => {
  const requiredFields = [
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
  const missing = requiredFields.filter((field) => typeof req.body[field] !== 'number');
  if (missing.length > 0) {
    return error(res, 422, 'invalid_feature_payload', 'Feature preview requires numeric underwriting inputs', missing);
  }
  return json(res, 200, {
    features: deriveFeatures(req.body),
  });
});

app.listen(port, () => {
  console.log(`feature-engineering-service listening on port ${port}`);
});
