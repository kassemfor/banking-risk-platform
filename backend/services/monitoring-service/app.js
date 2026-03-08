const express = require('express');
const {
  fairnessMetrics,
  monitoringAlerts,
  monitoringSummary,
} = require('../../shared/risk-domain');
const {
  attachCommonMiddleware,
  json,
  requireApiKey,
} = require('../../shared/security');

const app = express();
const port = process.env.PORT || 4007;

app.use(express.json({ limit: '32kb' }));
attachCommonMiddleware(app, 'monitoring-service');

app.get('/health', (req, res) => {
  json(res, 200, {
    status: 'ok',
    service: 'monitoring-service',
    driftPsi: monitoringSummary().driftPsi,
  });
});

app.get('/api/v1/monitoring/summary', requireApiKey(['risk_manager', 'model_risk', 'admin']), (req, res) => {
  json(res, 200, {
    summary: monitoringSummary(),
  });
});

app.get('/api/v1/monitoring/alerts', requireApiKey(['risk_manager', 'model_risk', 'admin']), (req, res) => {
  json(res, 200, {
    alerts: monitoringAlerts(),
  });
});

app.get('/api/v1/monitoring/fairness', requireApiKey(['risk_manager', 'model_risk', 'admin']), (req, res) => {
  json(res, 200, {
    fairness: fairnessMetrics(),
  });
});

app.listen(port, () => {
  console.log(`monitoring-service listening on port ${port}`);
});
