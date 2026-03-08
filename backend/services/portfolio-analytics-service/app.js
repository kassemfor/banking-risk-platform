const express = require('express');
const {
  portfolioOverview,
  portfolioSegments,
  stressTests,
  watchlist,
} = require('../../shared/risk-domain');
const {
  attachCommonMiddleware,
  json,
  requireApiKey,
} = require('../../shared/security');

const app = express();
const port = process.env.PORT || 4009;

app.use(express.json({ limit: '32kb' }));
attachCommonMiddleware(app, 'portfolio-analytics-service');

app.get('/health', (req, res) => {
  json(res, 200, {
    status: 'ok',
    service: 'portfolio-analytics-service',
    portfolioSize: watchlist().length,
  });
});

app.get('/api/v1/portfolio/overview', requireApiKey(['risk_manager', 'executive', 'admin']), (req, res) => {
  json(res, 200, {
    overview: portfolioOverview(),
  });
});

app.get('/api/v1/portfolio/segments', requireApiKey(['risk_manager', 'executive', 'admin']), (req, res) => {
  json(res, 200, {
    segments: portfolioSegments(),
  });
});

app.get('/api/v1/portfolio/stress-tests', requireApiKey(['risk_manager', 'executive', 'admin']), (req, res) => {
  json(res, 200, {
    scenarios: stressTests(),
  });
});

app.get('/api/v1/portfolio/watchlist', requireApiKey(['risk_manager', 'underwriter', 'admin']), (req, res) => {
  json(res, 200, {
    watchlist: watchlist(),
  });
});

app.listen(port, () => {
  console.log(`portfolio-analytics-service listening on port ${port}`);
});
