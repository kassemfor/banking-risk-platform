const express = require('express');
const { fairnessMetrics, monitoringSummary } = require('../../shared/risk-domain');
const { clone, modelRegistry } = require('../../shared/platform-data');
const {
  attachCommonMiddleware,
  json,
  requireApiKey,
} = require('../../shared/security');

const app = express();
const port = process.env.PORT || 4004;

app.use(express.json({ limit: '32kb' }));
attachCommonMiddleware(app, 'model-validation-service');

app.get('/health', (req, res) => {
  json(res, 200, {
    status: 'ok',
    service: 'model-validation-service',
    lastValidation: '2026-03-06',
  });
});

app.get('/api/v1/validation/report', requireApiKey(['model_risk', 'risk_manager', 'admin']), (req, res) => {
  const monitoring = monitoringSummary();
  json(res, 200, {
    report: {
      activeModel: clone(modelRegistry.models.find((candidate) => candidate.status === 'active')),
      challengerModel: clone(modelRegistry.models.find((candidate) => candidate.status === 'challenger')),
      championMetrics: clone(modelRegistry.championMetrics),
      challengerMetrics: clone(modelRegistry.challengerMetrics),
      fairness: fairnessMetrics(),
      conclusions: [
        'Champion remains within performance thresholds.',
        'Challenger improves AUC and calibration with slightly better fairness.',
        `Current data drift PSI is ${monitoring.driftPsi}, which supports controlled parallel run rather than immediate full replacement.`,
      ],
    },
  });
});

app.listen(port, () => {
  console.log(`model-validation-service listening on port ${port}`);
});
