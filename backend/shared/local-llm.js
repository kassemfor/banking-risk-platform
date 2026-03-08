const DEFAULT_TIMEOUT_MS = Number(process.env.AGENTIC_LLM_TIMEOUT_MS || 45000);

const PROVIDERS = {
  ollama: {
    protocol: 'ollama',
    baseUrlEnv: 'OLLAMA_BASE_URL',
    defaultBaseUrl: 'http://127.0.0.1:11434',
    modelEnv: 'OLLAMA_MODEL',
    defaultModel: 'llama3.1:8b',
  },
  lmstudio: {
    protocol: 'openai',
    baseUrlEnv: 'LM_STUDIO_BASE_URL',
    defaultBaseUrl: 'http://127.0.0.1:1234',
    modelEnv: 'LM_STUDIO_MODEL',
    defaultModel: 'local-model',
  },
  llamacpp: {
    protocol: 'openai',
    baseUrlEnv: 'LLAMACPP_BASE_URL',
    defaultBaseUrl: 'http://127.0.0.1:8080',
    modelEnv: 'LLAMACPP_MODEL',
    defaultModel: 'local-model',
  },
};

function trimTrailingSlashes(value) {
  return String(value || '').replace(/\/+$/, '');
}

function normalizeProvider(value) {
  const raw = String(value || '').trim().toLowerCase();
  if (!raw) {
    return 'ollama';
  }

  const compact = raw.replace(/[\s._-]/g, '');
  if (compact === 'ollama') return 'ollama';
  if (compact === 'lmstudio') return 'lmstudio';
  if (compact === 'llamacpp') return 'llamacpp';

  return raw;
}

function resolveProvider(providerOverride, modelOverride) {
  const requestedProvider = normalizeProvider(
    providerOverride || process.env.AGENTIC_DEFAULT_PROVIDER || 'ollama'
  );
  const settings = PROVIDERS[requestedProvider];
  if (!settings) {
    const error = new Error(
      `Unsupported provider "${providerOverride}". Use one of: ${Object.keys(PROVIDERS).join(', ')}`
    );
    error.code = 'provider_not_supported';
    throw error;
  }

  const baseUrl = trimTrailingSlashes(
    process.env[settings.baseUrlEnv] || settings.defaultBaseUrl
  );
  const model = String(
    modelOverride || process.env[settings.modelEnv] || settings.defaultModel
  ).trim();

  return {
    provider: requestedProvider,
    protocol: settings.protocol,
    baseUrl,
    model,
    env: {
      baseUrlEnv: settings.baseUrlEnv,
      modelEnv: settings.modelEnv,
    },
  };
}

function listProviderConfigs() {
  return Object.keys(PROVIDERS).map((provider) => resolveProvider(provider));
}

function normalizeMessageContent(content) {
  if (typeof content === 'string') {
    return content;
  }
  if (Array.isArray(content)) {
    return content
      .map((part) => {
        if (typeof part === 'string') return part;
        if (part && typeof part.text === 'string') return part.text;
        if (part && part.type === 'text' && typeof part.content === 'string') {
          return part.content;
        }
        return '';
      })
      .join('')
      .trim();
  }
  return '';
}

async function fetchJsonWithTimeout(url, options = {}, timeoutMs = DEFAULT_TIMEOUT_MS) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      ...options,
      signal: controller.signal,
    });

    const text = await response.text();
    let payload = null;
    if (text) {
      try {
        payload = JSON.parse(text);
      } catch (parseError) {
        const error = new Error(`Provider returned non-JSON payload from ${url}`);
        error.code = 'provider_invalid_response';
        error.details = text.slice(0, 500);
        throw error;
      }
    }

    if (!response.ok) {
      const message = payload && payload.error && payload.error.message
        ? payload.error.message
        : `Provider HTTP ${response.status}`;
      const error = new Error(message);
      error.code = 'provider_http_error';
      error.status = response.status;
      error.details = payload || null;
      throw error;
    }

    if (!payload || typeof payload !== 'object') {
      const error = new Error(`Provider returned empty response from ${url}`);
      error.code = 'provider_invalid_response';
      throw error;
    }

    return payload;
  } catch (error) {
    if (error && error.name === 'AbortError') {
      const timeoutError = new Error(`Provider request timed out after ${timeoutMs}ms`);
      timeoutError.code = 'provider_timeout';
      throw timeoutError;
    }
    if (error && error.code) {
      throw error;
    }
    const unreachableError = new Error(`Could not reach provider at ${url}`);
    unreachableError.code = 'provider_unreachable';
    unreachableError.details = error ? error.message : null;
    throw unreachableError;
  } finally {
    clearTimeout(timeout);
  }
}

async function probeProviderHealth(providerOverride) {
  const config = resolveProvider(providerOverride);
  if (config.protocol === 'ollama') {
    const payload = await fetchJsonWithTimeout(`${config.baseUrl}/api/tags`, {
      method: 'GET',
    });
    const models = Array.isArray(payload.models)
      ? payload.models.map((model) => model.name).filter(Boolean)
      : [];
    return {
      provider: config.provider,
      baseUrl: config.baseUrl,
      reachable: true,
      models,
    };
  }

  const payload = await fetchJsonWithTimeout(`${config.baseUrl}/v1/models`, {
    method: 'GET',
  });
  const models = Array.isArray(payload.data)
    ? payload.data.map((model) => model.id).filter(Boolean)
    : [];
  return {
    provider: config.provider,
    baseUrl: config.baseUrl,
    reachable: true,
    models,
  };
}

function ensureMessages(messages, systemPrompt, userPrompt) {
  if (Array.isArray(messages) && messages.length > 0) {
    return messages;
  }

  const built = [];
  if (systemPrompt) {
    built.push({
      role: 'system',
      content: String(systemPrompt),
    });
  }
  built.push({
    role: 'user',
    content: String(userPrompt || ''),
  });
  return built;
}

async function chatWithProvider({
  provider,
  model,
  messages,
  systemPrompt,
  userPrompt,
  temperature = 0.15,
  maxTokens = 900,
  timeoutMs = DEFAULT_TIMEOUT_MS,
}) {
  const config = resolveProvider(provider, model);
  const resolvedMessages = ensureMessages(messages, systemPrompt, userPrompt);

  if (config.protocol === 'ollama') {
    const payload = await fetchJsonWithTimeout(
      `${config.baseUrl}/api/chat`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: config.model,
          stream: false,
          messages: resolvedMessages,
          options: {
            temperature,
            num_predict: maxTokens,
          },
        }),
      },
      timeoutMs
    );
    const content = normalizeMessageContent(
      payload && payload.message ? payload.message.content : payload.response
    );
    if (!content) {
      const error = new Error('Ollama response missing assistant content');
      error.code = 'provider_invalid_response';
      throw error;
    }
    return {
      provider: config.provider,
      baseUrl: config.baseUrl,
      model: config.model,
      content,
      raw: payload,
    };
  }

  const payload = await fetchJsonWithTimeout(
    `${config.baseUrl}/v1/chat/completions`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: config.model,
        messages: resolvedMessages,
        temperature,
        max_tokens: maxTokens,
      }),
    },
    timeoutMs
  );
  const content = normalizeMessageContent(
    payload &&
      Array.isArray(payload.choices) &&
      payload.choices[0] &&
      payload.choices[0].message
      ? payload.choices[0].message.content
      : null
  );
  if (!content) {
    const error = new Error('OpenAI-compatible provider response missing assistant content');
    error.code = 'provider_invalid_response';
    throw error;
  }
  return {
    provider: config.provider,
    baseUrl: config.baseUrl,
    model: config.model,
    content,
    raw: payload,
  };
}

module.exports = {
  chatWithProvider,
  listProviderConfigs,
  normalizeProvider,
  probeProviderHealth,
  resolveProvider,
};
