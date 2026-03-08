const { randomUUID } = require('crypto');

function json(res, statusCode, payload) {
  res.status(statusCode).json(payload);
}

function error(res, statusCode, code, message, details) {
  json(res, statusCode, {
    error: {
      code,
      message,
      details: details || null,
    },
  });
}

function attachCommonMiddleware(app, serviceName) {
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    res.setHeader('X-Request-Id', randomUUID());
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    res.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
    res.setHeader('Cache-Control', 'no-store');
    next();
  });
  app.use((req, res, next) => {
    const origin = req.headers.origin;
    const configuredOrigins = (process.env.ALLOWED_ORIGINS || 'http://127.0.0.1:3000,http://localhost:3000,http://127.0.0.1:3001,http://localhost:3001,null')
      .split(',')
      .map((entry) => entry.trim())
      .filter(Boolean);
    if (!origin || configuredOrigins.includes(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin || 'null');
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-API-Key, X-Risk-Role');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      if (req.method === 'OPTIONS') {
        return res.status(204).end();
      }
      return next();
    }
    return error(res, 403, 'origin_not_allowed', `${serviceName} rejected the request origin`);
  });
  app.use((req, res, next) => {
    const body = req.body;
    if (!body || typeof body !== 'object') {
      return next();
    }
    const bodySize = Buffer.byteLength(JSON.stringify(body));
    if (bodySize > 32 * 1024) {
      return error(res, 413, 'payload_too_large', 'Request body exceeds 32 KB limit');
    }
    return next();
  });
  app.use(createRateLimiter());
}

function createRateLimiter() {
  const buckets = new Map();
  const windowMs = 60 * 1000;
  const maxRequests = 120;

  return (req, res, next) => {
    const key = req.ip || req.socket.remoteAddress || 'unknown';
    const now = Date.now();
    const bucket = buckets.get(key) || { count: 0, startedAt: now };

    if (now - bucket.startedAt > windowMs) {
      bucket.count = 0;
      bucket.startedAt = now;
    }

    bucket.count += 1;
    buckets.set(key, bucket);

    res.setHeader('X-RateLimit-Limit', maxRequests);
    res.setHeader('X-RateLimit-Remaining', Math.max(maxRequests - bucket.count, 0));

    if (bucket.count > maxRequests) {
      return error(res, 429, 'rate_limited', 'Too many requests; retry in one minute');
    }

    return next();
  };
}

function requireApiKey(allowedRoles = []) {
  const expectedKey = process.env.RISK_PLATFORM_API_KEY || 'demo-risk-key';
  return (req, res, next) => {
    if (req.path === '/health') {
      return next();
    }
    const key = req.headers['x-api-key'];
    if (!key || key !== expectedKey) {
      return error(res, 401, 'unauthorized', 'Missing or invalid API key');
    }
    if (allowedRoles.length > 0) {
      const role = String(req.headers['x-risk-role'] || '').trim();
      if (!allowedRoles.includes(role)) {
        return error(res, 403, 'forbidden', `Role must be one of: ${allowedRoles.join(', ')}`);
      }
    }
    return next();
  };
}

module.exports = {
  attachCommonMiddleware,
  error,
  json,
  requireApiKey,
};
