# Banking Risk Platform User Manual

This guide is for operators, underwriters, risk managers, model risk teams, and executives using the live dashboards.

## 1. What You Can Do

You can use the platform to:

- run underwriting decisions with policy-aware outputs
- inspect queue posture, concentration, watchlist, and stress outcomes
- monitor drift, fairness, validation, and model lifecycle status
- review governance events, controls, and outstanding actions

## 2. Access Model

All API-backed dashboard actions require:

- `X-API-Key` (default local value: `demo-risk-key`)
- `X-Risk-Role` (role selected from the dashboard role dropdown)

Default local API key:

```text
demo-risk-key
```

Roles currently used by the platform:

- `admin`
- `underwriter`
- `risk_manager`
- `model_risk`
- `data_steward`
- `executive`

If your role does not have access to an endpoint, the dashboard will show partial/role-restricted states instead of crashing.

## 3. Start the Platform

1. Install dependencies in every service:

```bash
for svc in backend/services/*; do (cd "$svc" && npm install); done
```

2. Start all backend services (one terminal per service):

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

3. Start static frontend hosting:

```bash
python3 -m http.server 3000 --directory frontend
```

4. Open dashboards:

- `http://127.0.0.1:3000/risk-dashboard/index.html`
- `http://127.0.0.1:3000/monitoring-dashboard/index.html`

## 4. Risk Dashboard Manual

URL:

```text
http://127.0.0.1:3000/risk-dashboard/index.html
```

Main controls:

- `API key`: platform credential
- `Role`: access scope for displayed data
- `Sample borrower`: prefilled application profile
- `Load sample`: applies selected sample to form
- `Run underwriting`: calls decision + governance review APIs
- `Refresh data`: reloads queue/portfolio/widgets

### 4.1 Underwriting Workflow

1. Select `Role = underwriter` or `admin`.
2. Choose a sample borrower or enter custom values.
3. Click `Run underwriting`.
4. Review:

- decision verdict (`APPROVE`, `REVIEW`, `DECLINE`)
- risk grade and stage
- probability of default, all-in rate, expected loss
- policy warnings/breaches
- top model drivers
- covenant package
- stress outlook
- approvals required

### 4.2 Portfolio Workflow

1. Select `Role = risk_manager` or `admin` for full portfolio view.
2. Inspect:

- funded exposure and expected loss
- queue composition
- industry concentration bars
- watchlist escalations
- stress scenario loss uplifts

3. Click `Refresh data` after role or API key changes.

### 4.3 Role-Specific Behavior

The page now performs role-aware request gating:

- unavailable widgets render clear restricted messages
- no full-page failure when one data source is restricted

### 4.4 Local Agentic Copilot

Risk Dashboard includes a local-LLM copilot panel:

- `Local provider`: `Ollama`, `LM Studio`, or `llama.cpp`
- `Model`: optional override (uses server default if blank)
- `Copilot prompt`: free-text request for risk analysis

How to use:

1. Ensure one local provider is running and reachable.
2. Select provider/model.
3. Click `Use borrower context` (optional) to prefill prompt with current form context.
4. Click `Run copilot`.
5. Review returned memo plus tool trace chips.

The copilot executes tool-calling against live domain logic (underwriting, portfolio, monitoring, governance), then returns an operator-ready response.

## 5. Monitoring Dashboard Manual

URL:

```text
http://127.0.0.1:3000/monitoring-dashboard/index.html
```

Main controls:

- `API key`
- `Role`
- `Lens` (`All signals`, `Drift`, `Fairness`, `Governance`)
- `Pull telemetry`

### 5.1 Monitoring Workflow

1. Select `Role = model_risk`, `risk_manager`, or `admin`.
2. Click `Pull telemetry`.
3. Review:

- drift PSI and hotspots
- open alerts
- fairness parity and AIR
- champion vs challenger validation metrics
- latency envelope
- stress outcomes
- governance timeline
- model registry posture
- data quality
- training jobs and recommendations

### 5.2 Executive Workflow

For `Role = executive`, restricted technical panels show explicit unavailability messages while portfolio stress panels remain available.

## 6. Common Operating Playbooks

### 6.1 Credit Decision Sign-Off

1. Underwriter runs decision in Risk Dashboard.
2. Capture verdict, pricing, and covenants.
3. Review `Approvals required`.
4. Cross-check policy flags and stress impacts.
5. Escalate to governance reviewers for final sign-off.

### 6.2 Drift and Model Risk Triage

1. Open Monitoring Dashboard as `model_risk`.
2. Sort attention by:

- high-severity alerts
- drift hotspots above tolerance
- challenger uplift vs champion

3. Use training recommendation to prioritize retraining scope.

### 6.3 Portfolio Pressure Review

1. Open Risk Dashboard as `risk_manager`.
2. Compare watchlist concentrations with stress scenario uplift.
3. Escalate sector actions when concentration and stress uplift move together.

## 7. Troubleshooting for Users

Symptom: dashboard shows restricted messages.

- Cause: selected role lacks access.
- Action: switch to a role with required permissions or use `admin`.

Symptom: blank or error widget.

- Cause: service unavailable or invalid API key.
- Action: verify service health endpoints and API key.

Symptom: underwriting fails with validation errors.

- Cause: missing or out-of-range numeric inputs.
- Action: correct form values and rerun.

Symptom: copilot returns provider unreachable/timeout.

- Cause: local LLM server not running or wrong base URL/model.
- Action: start provider and verify `/api/v1/agents/providers/health` returns reachable.

## 8. Safety Notes

- Local data is seeded and not persistent.
- Outputs are synthetic/demo outputs and not production credit decisions.
- API key defaults are for local development only.
