const express = require('express');
const { clone, loanPortfolio, originationPipeline } = require('../../shared/platform-data');
const {
  attachCommonMiddleware,
  json,
  requireApiKey,
} = require('../../shared/security');

const app = express();
const port = process.env.PORT || 4001;

app.use(express.json({ limit: '32kb' }));
attachCommonMiddleware(app, 'data-ingestion-service');

app.get('/health', (req, res) => {
  json(res, 200, {
    status: 'ok',
    service: 'data-ingestion-service',
    sources: 4,
  });
});

app.get('/api/v1/ingestion/sources', requireApiKey(['data_steward', 'risk_manager', 'admin']), (req, res) => {
  json(res, 200, {
    sources: [
      { name: 'Core banking', freshnessMinutes: 15, status: 'healthy', records: loanPortfolio.length },
      { name: 'Loan origination', freshnessMinutes: 5, status: 'healthy', records: originationPipeline.length },
      { name: 'Credit bureau', freshnessMinutes: 60, status: 'healthy', records: 1824 },
      { name: 'Macroeconomic overlays', freshnessMinutes: 1440, status: 'degraded', records: 42 },
    ],
  });
});

app.get('/api/v1/ingestion/quality', requireApiKey(['data_steward', 'risk_manager', 'admin']), (req, res) => {
  const nullCollateral = loanPortfolio.filter((loan) => loan.collateralValue <= 0).length;
  json(res, 200, {
    quality: {
      completeness: 0.992,
      timeliness: 0.981,
      duplicates: 1,
      exceptions: [
        'One macroeconomic overlay feed is 24 hours stale.',
        `${nullCollateral} funded facilities are missing collateral exceptions.`,
      ],
    },
  });
});

app.get('/api/v1/ingestion/pipeline', requireApiKey(['data_steward', 'underwriter', 'admin']), (req, res) => {
  json(res, 200, {
    applications: clone(originationPipeline),
  });
});

app.listen(port, () => {
  console.log(`data-ingestion-service listening on port ${port}`);
});
