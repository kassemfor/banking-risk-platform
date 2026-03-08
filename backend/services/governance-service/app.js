const express = require('express');
const {
  governanceOverview,
  reviewPackage,
} = require('../../shared/risk-domain');
const {
  attachCommonMiddleware,
  error,
  json,
  requireApiKey,
} = require('../../shared/security');

const app = express();
const port = process.env.PORT || 4008;

app.use(express.json({ limit: '32kb' }));
attachCommonMiddleware(app, 'governance-service');

app.get('/health', (req, res) => {
  json(res, 200, {
    status: 'ok',
    service: 'governance-service',
    openActions: governanceOverview().outstandingActions.length,
  });
});

app.get('/api/v1/governance/overview', requireApiKey(['model_risk', 'risk_manager', 'admin']), (req, res) => {
  json(res, 200, {
    governance: governanceOverview(),
  });
});

app.post('/api/v1/governance/reviews', requireApiKey(['model_risk', 'underwriter', 'admin']), (req, res) => {
  const review = reviewPackage(req.body);
  if (!review.ok) {
    return error(res, 422, 'invalid_review_payload', 'Unable to build governance review package', review.errors);
  }
  return json(res, 200, review);
});

app.listen(port, () => {
  console.log(`governance-service listening on port ${port}`);
});
