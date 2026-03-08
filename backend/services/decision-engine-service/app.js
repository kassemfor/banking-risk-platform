const express = require('express');
const {
  evaluateApplication,
  getUnderwritingQueue,
} = require('../../shared/risk-domain');
const { riskPolicy } = require('../../shared/platform-data');
const {
  getAgentRuntimeConfig,
  probeLocalProviders,
  runRiskCopilotTurn,
} = require('../../shared/agentic-copilot');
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

app.get(
  '/api/v1/agents/config',
  requireApiKey(['admin', 'underwriter', 'risk_manager', 'model_risk', 'executive', 'data_steward']),
  (req, res) => {
    json(res, 200, {
      agent: getAgentRuntimeConfig(),
    });
  }
);

app.get(
  '/api/v1/agents/providers/health',
  requireApiKey(['admin', 'underwriter', 'risk_manager', 'model_risk', 'executive', 'data_steward']),
  async (req, res) => {
    try {
      const checks = await probeLocalProviders();
      return json(res, 200, {
        providers: checks,
      });
    } catch (providerError) {
      return error(res, 500, 'llm_provider_check_failed', providerError.message || 'Provider health checks failed');
    }
  }
);

app.post(
  '/api/v1/agents/copilot',
  requireApiKey(['admin', 'underwriter', 'risk_manager', 'model_risk', 'executive', 'data_steward']),
  async (req, res) => {
    const payload = req.body && typeof req.body === 'object' ? req.body : {};
    const prompt = String(payload.prompt || '').trim();
    if (!prompt) {
      return error(res, 422, 'invalid_agent_prompt', 'prompt is required');
    }
    if (prompt.length > 4000) {
      return error(res, 422, 'invalid_agent_prompt', 'prompt must be 4000 characters or fewer');
    }

    try {
      const result = await runRiskCopilotTurn({
        prompt,
        application: payload.application && typeof payload.application === 'object'
          ? payload.application
          : null,
        provider: payload.provider,
        model: payload.model,
        role: String(req.headers['x-risk-role'] || '').trim(),
      });

      return json(res, 200, result);
    } catch (agentError) {
      if (agentError.code === 'provider_not_supported') {
        return error(res, 422, 'unsupported_llm_provider', agentError.message);
      }
      if (
        agentError.code === 'provider_timeout' ||
        agentError.code === 'provider_unreachable' ||
        agentError.code === 'provider_http_error'
      ) {
        return error(res, 424, 'llm_provider_unreachable', agentError.message, {
          code: agentError.code,
          status: agentError.status || null,
        });
      }
      if (agentError.code === 'provider_invalid_response') {
        return error(res, 502, 'llm_response_invalid', agentError.message);
      }
      return error(res, 500, 'agent_execution_failed', agentError.message || 'Failed to execute risk copilot');
    }
  }
);

app.use((err, req, res, next) => {
  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    return error(res, 400, 'invalid_json', 'Request body must contain valid JSON');
  }
  return next(err);
});

app.listen(port, () => {
  console.log(`decision-engine-service listening on port ${port}`);
});
