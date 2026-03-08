const express = require('express');
const { clone, modelRegistry } = require('../../shared/platform-data');
const {
  attachCommonMiddleware,
  json,
  requireApiKey,
} = require('../../shared/security');

const app = express();
const port = process.env.PORT || 4005;

app.use(express.json({ limit: '32kb' }));
attachCommonMiddleware(app, 'model-registry-service');

app.get('/health', (req, res) => {
  json(res, 200, {
    status: 'ok',
    service: 'model-registry-service',
    activeModelId: modelRegistry.activeModelId,
  });
});

app.get('/api/v1/models/active', requireApiKey(['model_risk', 'risk_manager', 'admin']), (req, res) => {
  json(res, 200, {
    model: clone(modelRegistry.models.find((candidate) => candidate.status === 'active')),
    championMetrics: clone(modelRegistry.championMetrics),
  });
});

app.get('/api/v1/models/versions', requireApiKey(['model_risk', 'risk_manager', 'admin']), (req, res) => {
  json(res, 200, {
    activeModelId: modelRegistry.activeModelId,
    versions: clone(modelRegistry.models),
    challengerMetrics: clone(modelRegistry.challengerMetrics),
  });
});

app.listen(port, () => {
  console.log(`model-registry-service listening on port ${port}`);
});
