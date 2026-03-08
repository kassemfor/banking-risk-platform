# Banking Risk Platform

This repository now contains a working vertical slice of an AI-driven credit risk platform for a modern bank. It includes:

- real underwriting logic with policy checks, pricing, covenants, expected loss, and stress scenarios
- secured APIs with API-key auth, role checks, rate limiting, CORS controls, request IDs, and hardened headers
- portfolio, monitoring, governance, training, validation, registry, ingestion, and feature-engineering services backed by shared domain logic
- an agentic risk copilot API that performs tool-calling across underwriting, governance, monitoring, and portfolio functions
- local LLM provider support for `ollama`, `lmstudio`, and `llama.cpp` server mode
- richer dashboards that call the live services instead of rendering hard-coded placeholder numbers

## Structure

```text
banking-risk-platform/
├── backend/
│   ├── shared/
│   └── services/
├── agents/
├── data-pipelines/
├── ml-models/
├── frontend/
├── infra/
└── docs/
```

## Documentation

- [Architecture Overview](docs/architecture.md)
- [Design & Workflow Diagrams](docs/design-and-workflows.md)
- [User Manual](docs/user-manual.md)
- [API Reference](docs/api-reference.md)
- [Operations Runbook](docs/operations-runbook.md)

## Backend Services

Each microservice under `backend/services/` is an Express server with `/health` plus domain APIs:

- `data-ingestion-service`: source freshness, data quality, origination pipeline
- `feature-engineering-service`: feature catalog and feature previews
- `model-training-service`: training jobs and retraining recommendations
- `model-validation-service`: validation and fairness report
- `model-registry-service`: active model and version inventory
- `decision-engine-service`: underwriting policy and live decisioning
- `monitoring-service`: drift, alerts, fairness, and service latency
- `governance-service`: governance overview and review-package generation
- `portfolio-analytics-service`: overview, concentration, watchlist, and stress tests

The shared domain layer lives under `backend/shared/`:

- `platform-data.js`: seeded portfolio, origination, governance, and model data
- `risk-domain.js`: underwriting, portfolio analytics, monitoring, and governance computations
- `security.js`: shared API protection and response helpers
- `local-llm.js`: provider adapters for Ollama / LM Studio / llama.cpp
- `agentic-copilot.js`: agent loop with structured tool calling and fallback behavior

## Frontend

The frontend is now two static HTML dashboards with embedded JavaScript:

- `frontend/risk-dashboard/index.html`
- `frontend/monitoring-dashboard/index.html`

They call the secured backend services directly and let you override the API key and role from the page.

## Security Model

All non-health endpoints require these headers:

- `X-API-Key`
- `X-Risk-Role`

Defaults:

- `RISK_PLATFORM_API_KEY=demo-risk-key`
- `ALLOWED_ORIGINS=http://127.0.0.1:3000,http://localhost:3000,http://127.0.0.1:3001,http://localhost:3001,null`

Shared middleware also adds:

- request IDs
- security headers
- 32 KB JSON payload limits
- in-memory per-IP rate limiting
- origin allow-list enforcement

## Agentic Copilot + Local LLM

Agent endpoints are exposed by `decision-engine-service`:

- `GET /api/v1/agents/config`
- `GET /api/v1/agents/providers/health`
- `POST /api/v1/agents/copilot`

Provider environment variables:

- `AGENTIC_DEFAULT_PROVIDER` (`ollama`, `lmstudio`, or `llamacpp`)
- `OLLAMA_BASE_URL`, `OLLAMA_MODEL`
- `LM_STUDIO_BASE_URL`, `LM_STUDIO_MODEL`
- `LLAMACPP_BASE_URL`, `LLAMACPP_MODEL`
- `AGENTIC_LLM_TIMEOUT_MS`

## Getting Started

1. Install dependencies in each service you want to run.

```bash
cd backend/services/decision-engine-service && npm install
```

Every service only depends on `express`.

2. Start the services you need. Example:

```bash
cd backend/services/decision-engine-service && npm start
cd backend/services/portfolio-analytics-service && npm start
cd backend/services/monitoring-service && npm start
cd backend/services/governance-service && npm start
cd backend/services/model-registry-service && npm start
```

3. Open either dashboard directly in a browser, or serve `frontend/` with any static file server:

- `frontend/risk-dashboard/index.html`
- `frontend/monitoring-dashboard/index.html`

4. Keep the default demo credentials, or override them before starting services:

```bash
export RISK_PLATFORM_API_KEY=demo-risk-key
export ALLOWED_ORIGINS=http://127.0.0.1:3000,http://localhost:3000,null
```

## Notes

- The data layer is seeded and in-memory; there is no persistent database yet.
- The scorecard model is defined in `ml-models/scorecard-model.js`.
- The legacy `agents/` folder remains scaffolding; the implemented agent runtime lives in `backend/shared/agentic-copilot.js` and is exposed through secured APIs.
