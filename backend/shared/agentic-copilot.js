const {
  riskPolicy,
} = require('./platform-data');
const {
  evaluateApplication,
  getUnderwritingQueue,
  governanceOverview,
  monitoringSummary,
  portfolioOverview,
  portfolioSegments,
  reviewPackage,
  stressTests,
} = require('./risk-domain');
const {
  chatWithProvider,
  listProviderConfigs,
  normalizeProvider,
  probeProviderHealth,
} = require('./local-llm');

const MAX_STEPS = Number(process.env.AGENTIC_MAX_STEPS || 4);

const TOOL_DEFINITIONS = {
  policy_snapshot: {
    description: 'Return current underwriting policy thresholds.',
    run: () => ({ policy: riskPolicy }),
  },
  underwriting_queue: {
    description: 'Return current underwriting queue with verdict and PD.',
    run: () => ({ queue: getUnderwritingQueue() }),
  },
  underwrite_application: {
    description: 'Run underwriting for an application payload and return decision outputs.',
    run: (input = {}) => {
      const application = input.application || input;
      return evaluateApplication(application);
    },
  },
  review_package: {
    description: 'Generate governance review package for an application payload.',
    run: (input = {}) => {
      const application = input.application || input;
      return reviewPackage(application);
    },
  },
  portfolio_overview: {
    description: 'Return funded exposure, expected loss, watchlist share, and concentration headline.',
    run: () => ({ overview: portfolioOverview() }),
  },
  portfolio_segments: {
    description: 'Return portfolio concentration by industry, segment, region, and stage.',
    run: () => ({ segments: portfolioSegments() }),
  },
  portfolio_stress: {
    description: 'Return stress scenario expected losses and uplift vs base.',
    run: () => ({ scenarios: stressTests() }),
  },
  monitoring_summary: {
    description: 'Return drift, alerts, fairness, and latency posture.',
    run: () => ({ summary: monitoringSummary() }),
  },
  governance_overview: {
    description: 'Return controls, concentration breaches, and outstanding actions.',
    run: () => ({ governance: governanceOverview() }),
  },
};

function toolListText() {
  return Object.entries(TOOL_DEFINITIONS)
    .map(([name, definition]) => `- ${name}: ${definition.description}`)
    .join('\n');
}

function safeParseJsonCandidate(text) {
  const raw = String(text || '').trim();
  if (!raw) {
    return null;
  }

  const directCandidate = raw.startsWith('{') && raw.endsWith('}')
    ? raw
    : null;
  if (directCandidate) {
    try {
      return JSON.parse(directCandidate);
    } catch (error) {
      // continue to fenced/body extraction
    }
  }

  const fencedMatch = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fencedMatch && fencedMatch[1]) {
    try {
      return JSON.parse(fencedMatch[1].trim());
    } catch (error) {
      // continue to body extraction
    }
  }

  const firstBrace = raw.indexOf('{');
  const lastBrace = raw.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    const bodyCandidate = raw.slice(firstBrace, lastBrace + 1);
    try {
      return JSON.parse(bodyCandidate);
    } catch (error) {
      return null;
    }
  }

  return null;
}

function preview(value, maxLength = 700) {
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  if (!text) {
    return '';
  }
  return text.length > maxLength
    ? `${text.slice(0, maxLength)}...`
    : text;
}

function summarizeFallback(toolName, result) {
  if (toolName === 'underwrite_application' && result && result.ok) {
    return `Verdict: ${result.decision.verdict}; risk grade ${result.decision.riskGrade}; PD ${(result.decision.probabilityOfDefault * 100).toFixed(2)}%; expected loss ${result.decision.expectedLoss}.`;
  }
  if (toolName === 'portfolio_stress' && result && Array.isArray(result.scenarios)) {
    const top = result.scenarios
      .slice()
      .sort((left, right) => right.upliftVsBase - left.upliftVsBase)[0];
    return `Highest stress uplift: ${top.scenario} at ${(top.upliftVsBase * 100).toFixed(1)}% vs base with stressed expected loss ${top.stressedExpectedLoss}.`;
  }
  if (toolName === 'portfolio_overview' && result && result.overview) {
    return `Funded exposure ${result.overview.fundedExposure}, expected loss ${result.overview.expectedLoss}, watchlist share ${(result.overview.watchlistShare * 100).toFixed(1)}%.`;
  }
  if (toolName === 'monitoring_summary' && result && result.summary) {
    return `Drift PSI ${result.summary.driftPsi}, open alerts ${result.summary.alertsOpen}, retraining recommendation: ${result.summary.retrainingRecommendation}.`;
  }
  return `Fallback used tool ${toolName}; result generated successfully.`;
}

function chooseFallbackTool(prompt, application) {
  const text = String(prompt || '').toLowerCase();
  if (application && Object.keys(application).length > 0) {
    return 'underwrite_application';
  }
  if (text.includes('stress')) return 'portfolio_stress';
  if (text.includes('monitor') || text.includes('drift') || text.includes('fairness')) {
    return 'monitoring_summary';
  }
  if (text.includes('governance') || text.includes('control')) return 'governance_overview';
  if (text.includes('policy')) return 'policy_snapshot';
  return 'portfolio_overview';
}

function runTool(toolName, input) {
  const tool = TOOL_DEFINITIONS[toolName];
  if (!tool) {
    const error = new Error(`Unknown tool "${toolName}"`);
    error.code = 'tool_not_found';
    throw error;
  }
  return tool.run(input || {});
}

function fallbackResponse(prompt, application) {
  const toolName = chooseFallbackTool(prompt, application);
  const toolInput = toolName === 'underwrite_application'
    ? { application: application || {} }
    : {};
  const result = runTool(toolName, toolInput);
  return {
    answer: summarizeFallback(toolName, result),
    toolCalls: [{ tool: toolName, status: 'fallback' }],
    trace: [
      {
        step: 1,
        type: 'fallback',
        detail: `Used deterministic fallback with tool ${toolName}`,
      },
    ],
  };
}

function buildSystemPrompt(role) {
  return [
    'You are a credit-risk copilot with strict JSON output.',
    `Current user role: ${role || 'unknown'}.`,
    'You may decide to call tools before producing a final answer.',
    'Output must be a single JSON object with this schema:',
    '{"action":"tool_call|final","tool":"tool_name_or_null","toolInput":{},"final":"final_answer_if_action_final"}',
    'Rules:',
    '- If action is "tool_call", tool must be one of the available tools.',
    '- If action is "final", set "final" to a concise answer for a risk operator.',
    '- Do not include markdown fences, explanation, or extra keys outside the JSON object.',
  ].join('\n');
}

function buildInitialUserPrompt({
  prompt,
  application,
}) {
  const context = {
    policy: {
      minBureauScore: riskPolicy.minBureauScore,
      minimumDscr: riskPolicy.minimumDscr,
      maxLeverage: riskPolicy.maxLeverage,
      targetApprovalPd: riskPolicy.targetApprovalPd,
      manualReviewPd: riskPolicy.manualReviewPd,
    },
    portfolioSnapshot: portfolioOverview(),
    queueSample: getUnderwritingQueue().slice(0, 3),
    application: application || null,
  };

  return [
    `User request: ${prompt}`,
    '',
    'Available tools:',
    toolListText(),
    '',
    `Context JSON: ${JSON.stringify(context)}`,
    '',
    'Decide whether to call a tool first, then return only the required JSON schema.',
  ].join('\n');
}

function normalizeAction(value) {
  const action = String(value || '').trim().toLowerCase();
  if (action === 'final_answer') return 'final';
  if (action === 'answer') return 'final';
  if (action === 'tool') return 'tool_call';
  return action;
}

async function probeLocalProviders() {
  const configs = listProviderConfigs();
  const checks = await Promise.all(configs.map(async (config) => {
    try {
      const health = await probeProviderHealth(config.provider);
      return {
        provider: config.provider,
        baseUrl: config.baseUrl,
        model: config.model,
        reachable: true,
        discoveredModels: health.models.slice(0, 8),
      };
    } catch (error) {
      return {
        provider: config.provider,
        baseUrl: config.baseUrl,
        model: config.model,
        reachable: false,
        error: error.message,
      };
    }
  }));
  return checks;
}

function getAgentRuntimeConfig() {
  return {
    defaultProvider: normalizeProvider(process.env.AGENTIC_DEFAULT_PROVIDER || 'ollama'),
    maxSteps: MAX_STEPS,
    providers: listProviderConfigs().map((provider) => ({
      provider: provider.provider,
      protocol: provider.protocol,
      baseUrl: provider.baseUrl,
      model: provider.model,
      env: provider.env,
    })),
    tools: Object.entries(TOOL_DEFINITIONS).map(([name, definition]) => ({
      name,
      description: definition.description,
    })),
  };
}

async function runRiskCopilotTurn({
  prompt,
  application,
  provider,
  model,
  role,
}) {
  const normalizedPrompt = String(prompt || '').trim();
  if (!normalizedPrompt) {
    const error = new Error('Prompt is required');
    error.code = 'invalid_agent_prompt';
    throw error;
  }

  const messages = [
    {
      role: 'system',
      content: buildSystemPrompt(role),
    },
    {
      role: 'user',
      content: buildInitialUserPrompt({
        prompt: normalizedPrompt,
        application,
      }),
    },
  ];

  const trace = [];
  const toolCalls = [];
  let completionMeta = null;

  for (let step = 1; step <= MAX_STEPS; step += 1) {
    const completion = await chatWithProvider({
      provider,
      model,
      messages,
      temperature: 0.1,
      maxTokens: 900,
    });
    completionMeta = completion;

    trace.push({
      step,
      type: 'model',
      provider: completion.provider,
      model: completion.model,
      outputPreview: preview(completion.content),
    });

    const parsed = safeParseJsonCandidate(completion.content);
    if (!parsed) {
      const fallback = fallbackResponse(normalizedPrompt, application);
      return {
        ok: true,
        provider: completion.provider,
        baseUrl: completion.baseUrl,
        model: completion.model,
        answer: fallback.answer,
        toolCalls: fallback.toolCalls,
        trace: trace.concat(fallback.trace),
        usedFallback: true,
      };
    }

    const action = normalizeAction(parsed.action);
    if (action === 'final') {
      const finalText = String(parsed.final || parsed.response || '').trim();
      return {
        ok: true,
        provider: completion.provider,
        baseUrl: completion.baseUrl,
        model: completion.model,
        answer: finalText || 'No final answer produced by model.',
        toolCalls,
        trace,
        usedFallback: false,
      };
    }

    if (action !== 'tool_call') {
      messages.push({
        role: 'assistant',
        content: completion.content,
      });
      messages.push({
        role: 'user',
        content: [
          'Invalid action. Respond with valid JSON schema only.',
          'Use action "tool_call" or "final".',
        ].join('\n'),
      });
      continue;
    }

    const toolName = String(parsed.tool || '').trim();
    if (!TOOL_DEFINITIONS[toolName]) {
      messages.push({
        role: 'assistant',
        content: completion.content,
      });
      messages.push({
        role: 'user',
        content: `Tool "${toolName}" is unavailable. Allowed tools:\n${toolListText()}`,
      });
      continue;
    }

    const toolInput = parsed.toolInput && typeof parsed.toolInput === 'object'
      ? parsed.toolInput
      : {};
    const hydratedToolInput = (toolName === 'underwrite_application' || toolName === 'review_package')
      ? (toolInput.application ? toolInput : { application: Object.keys(toolInput).length > 0 ? toolInput : (application || {}) })
      : toolInput;

    const toolResult = runTool(toolName, hydratedToolInput);
    toolCalls.push({
      tool: toolName,
      status: 'executed',
    });

    trace.push({
      step,
      type: 'tool',
      tool: toolName,
      inputPreview: preview(hydratedToolInput),
      resultPreview: preview(toolResult),
    });

    messages.push({
      role: 'assistant',
      content: completion.content,
    });
    messages.push({
      role: 'user',
      content: [
        `Tool result for ${toolName}:`,
        JSON.stringify(toolResult),
        '',
        'Now respond with JSON and either call another tool or return action "final".',
      ].join('\n'),
    });
  }

  const fallback = fallbackResponse(normalizedPrompt, application);
  return {
    ok: true,
    provider: completionMeta ? completionMeta.provider : normalizeProvider(provider),
    baseUrl: completionMeta ? completionMeta.baseUrl : null,
    model: completionMeta ? completionMeta.model : String(model || ''),
    answer: `${fallback.answer} (max-steps fallback)`,
    toolCalls: toolCalls.concat(fallback.toolCalls),
    trace: trace.concat(fallback.trace),
    usedFallback: true,
  };
}

module.exports = {
  getAgentRuntimeConfig,
  probeLocalProviders,
  runRiskCopilotTurn,
};
