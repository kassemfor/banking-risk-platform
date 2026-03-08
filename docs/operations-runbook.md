# Banking Risk Platform Operations Runbook

This runbook is for developers/operators running, validating, and troubleshooting the local stack.

## 1. Scope

Covers:

- dependency installation
- stack startup and shutdown
- service health validation
- API and dashboard smoke testing
- operational troubleshooting

## 2. Prerequisites

- Node.js + npm
- Python 3 (for simple static hosting)
- macOS/Linux shell

Optional for browser automation:

- `npx` available in `PATH`
- Playwright wrapper at `$CODEX_HOME/skills/playwright/scripts/playwright_cli.sh`

## 3. Environment Variables

Set before startup if you need non-default values:

```bash
export RISK_PLATFORM_API_KEY=demo-risk-key
export ALLOWED_ORIGINS=http://127.0.0.1:3000,http://localhost:3000,null
```

Defaults are already embedded in code if unset.

## 4. Install Dependencies

Install all service dependencies:

```bash
for svc in backend/services/*; do
  (cd "$svc" && npm install)
done
```

## 5. Start Stack

### 5.1 Backend services

Run each command in its own terminal:

```bash
cd backend/services/data-ingestion-service && npm start
cd backend/services/feature-engineering-service && npm start
cd backend/services/model-training-service && npm start
cd backend/services/model-validation-service && npm start
cd backend/services/model-registry-service && npm start
cd backend/services/decision-engine-service && npm start
cd backend/services/monitoring-service && npm start
cd backend/services/governance-service && npm start
cd backend/services/portfolio-analytics-service && npm start
```

Ports:

- `4001` ingestion
- `4002` features
- `4003` training
- `4004` validation
- `4005` registry
- `4006` decision
- `4007` monitoring
- `4008` governance
- `4009` portfolio

### 5.2 Frontend static host

From repository root:

```bash
python3 -m http.server 3000 --directory frontend
```

Dashboards:

- `http://127.0.0.1:3000/risk-dashboard/index.html`
- `http://127.0.0.1:3000/monitoring-dashboard/index.html`

## 6. Health Checks

Check all services:

```bash
curl -s http://127.0.0.1:4001/health
curl -s http://127.0.0.1:4002/health
curl -s http://127.0.0.1:4003/health
curl -s http://127.0.0.1:4004/health
curl -s http://127.0.0.1:4005/health
curl -s http://127.0.0.1:4006/health
curl -s http://127.0.0.1:4007/health
curl -s http://127.0.0.1:4008/health
curl -s http://127.0.0.1:4009/health
```

Expected: each returns JSON with `"status":"ok"`.

## 7. Smoke Test Commands

Underwriting pipeline:

```bash
curl -s \
  -H 'X-API-Key: demo-risk-key' \
  -H 'X-Risk-Role: underwriter' \
  http://127.0.0.1:4006/api/v1/decisions/pipeline
```

Portfolio overview:

```bash
curl -s \
  -H 'X-API-Key: demo-risk-key' \
  -H 'X-Risk-Role: risk_manager' \
  http://127.0.0.1:4009/api/v1/portfolio/overview
```

Monitoring summary:

```bash
curl -s \
  -H 'X-API-Key: demo-risk-key' \
  -H 'X-Risk-Role: model_risk' \
  http://127.0.0.1:4007/api/v1/monitoring/summary
```

Validation report:

```bash
curl -s \
  -H 'X-API-Key: demo-risk-key' \
  -H 'X-Risk-Role: model_risk' \
  http://127.0.0.1:4004/api/v1/validation/report
```

## 8. Browser Verification

Manual:

1. Open both dashboard URLs.
2. Verify key metrics render.
3. Switch roles and confirm role-restricted fallbacks display instead of hard failures.
4. On risk dashboard, click `Run underwriting` and validate decision package appears.

Optional Playwright check (headed):

```bash
export CODEX_HOME="${CODEX_HOME:-$HOME/.codex}"
export PWCLI="$CODEX_HOME/skills/playwright/scripts/playwright_cli.sh"
"$PWCLI" open http://127.0.0.1:3000/risk-dashboard/index.html --headed
"$PWCLI" open http://127.0.0.1:3000/monitoring-dashboard/index.html --headed
```

## 9. Shutdown

If started in individual terminals: stop with `Ctrl+C`.

If started in background:

```bash
pkill -f "node app.js"
pkill -f "python3 -m http.server 3000 --directory frontend"
```

Verify stop:

```bash
ps -ef | rg "node app.js|http.server 3000"
```

## 10. Troubleshooting

### 10.1 `401 unauthorized`

Cause:

- wrong `X-API-Key`

Fix:

- use `demo-risk-key` or the configured `RISK_PLATFORM_API_KEY`

### 10.2 `403 forbidden`

Cause:

- role not allowed for endpoint

Fix:

- switch to allowed role per endpoint matrix in `docs/api-reference.md`

### 10.3 `403 origin_not_allowed`

Cause:

- frontend origin not in `ALLOWED_ORIGINS`

Fix:

- include your frontend origin in `ALLOWED_ORIGINS`

### 10.4 `400 invalid_json`

Cause:

- malformed JSON body

Fix:

- validate JSON syntax before posting

### 10.5 `422 invalid_application` / `invalid_feature_payload`

Cause:

- missing or invalid numeric/string fields

Fix:

- send all required fields with valid ranges/types

### 10.6 `429 rate_limited`

Cause:

- over 120 requests per minute from the same source

Fix:

- slow request frequency and retry after one minute

### 10.7 Port binding errors (`EADDRINUSE`, `EPERM`)

Cause:

- service already running on port, or permission/sandbox restriction in your environment

Fix:

- stop existing process, then restart
- run with required permissions in restricted environments

## 11. Operational Notes

- Data is seeded and in-memory.
- No persistent database or migrations are required.
- The platform is a simulation-grade vertical slice, not a production deployment.
