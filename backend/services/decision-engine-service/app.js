const express = require('express');
const {
  evaluateApplication,
  getUnderwritingQueue,
} = require('../../shared/risk-domain');
const { riskPolicy } = require('../../shared/platform-data');
const {
  attachCommonMiddleware,
  error,
  json,
  requireApiKey,
} = require('../../shared/security');

const app = express();
const port = process.env.PORT || 4006;

app.use(express.json({ limit: '32kb' }));
attachCommonMiddleware(app, 'decision-engine-service');

app.get('/health', (req, res) => {
  json(res, 200, {
    status: 'ok',
    service: 'decision-engine-service',
    activeModel: 'credit-scorecard-v3.4',
  });
});

app.get('/api/v1/decisions/policy', requireApiKey(['underwriter', 'risk_manager', 'admin']), (req, res) => {
  json(res, 200, {
    policy: riskPolicy,
  });
});

app.get('/api/v1/decisions/pipeline', requireApiKey(['underwriter', 'risk_manager', 'admin']), (req, res) => {
  json(res, 200, {
    queue: getUnderwritingQueue(),
  });
});

app.post('/api/v1/decisions/underwrite', requireApiKey(['underwriter', 'risk_manager', 'admin']), (req, res) => {
  const result = evaluateApplication(req.body);
  if (!result.ok) {
    return error(res, 422, 'invalid_application', 'Application payload failed validation', result.errors);
  }
  return json(res, 200, result);
});

app.use((err, req, res, next) => {
  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    return error(res, 400, 'invalid_json', 'Request body must contain valid JSON');
  }
  return next(err);
});

app.listen(port, () => {
  console.log(`decision-engine-service listening on port ${port}`);
});
