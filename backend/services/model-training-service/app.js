const express = require('express');
const { monitoringSummary, portfolioOverview } = require('../../shared/risk-domain');
const {
  attachCommonMiddleware,
  json,
  requireApiKey,
} = require('../../shared/security');

const app = express();
const port = process.env.PORT || 4003;

app.use(express.json({ limit: '32kb' }));
attachCommonMiddleware(app, 'model-training-service');

app.get('/health', (req, res) => {
  json(res, 200, {
    status: 'ok',
    service: 'model-training-service',
    activeJobs: 2,
  });
});

app.get('/api/v1/training/jobs', requireApiKey(['model_risk', 'admin']), (req, res) => {
  json(res, 200, {
    jobs: [
      {
        jobId: 'TRN-4401',
        status: 'running',
        objective: 'Retrain challenger with refreshed retail and transport overlays',
        startedAt: '2026-03-07T08:15:00Z',
        progress: 0.67,
      },
      {
        jobId: 'TRN-4400',
        status: 'completed',
        objective: 'Champion stability backtest',
        startedAt: '2026-03-05T18:00:00Z',
        progress: 1,
      },
    ],
  });
});

app.get('/api/v1/training/recommendation', requireApiKey(['model_risk', 'admin']), (req, res) => {
  const monitoring = monitoringSummary();
  const overview = portfolioOverview();
  json(res, 200, {
    recommendation: {
      trigger: monitoring.retrainingRecommendation,
      targetSegments: ['Retail', 'Transportation'],
      expectedBenefit: 'Improve calibration while preserving approval parity guardrails.',
      portfolioImpact: {
        watchlistShare: overview.watchlistShare,
        averagePd: overview.averagePd,
      },
    },
  });
});

app.listen(port, () => {
  console.log(`model-training-service listening on port ${port}`);
});
