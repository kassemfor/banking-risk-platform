# Banking Risk Platform API Reference

This reference documents all current HTTP endpoints exposed by the backend services.

## 1. Conventions

### 1.1 Base URLs (local)

- Data Ingestion: `http://127.0.0.1:4001`
- Feature Engineering: `http://127.0.0.1:4002`
- Model Training: `http://127.0.0.1:4003`
- Model Validation: `http://127.0.0.1:4004`
- Model Registry: `http://127.0.0.1:4005`
- Decision Engine: `http://127.0.0.1:4006`
- Monitoring: `http://127.0.0.1:4007`
- Governance: `http://127.0.0.1:4008`
- Portfolio Analytics: `http://127.0.0.1:4009`

### 1.2 Authentication

All non-`/health` endpoints require:

- `X-API-Key`
- `X-Risk-Role`

Default local key:

```text
demo-risk-key
```

### 1.3 Common Response Behavior

Security and control headers include:

- `X-Request-Id`
- `X-RateLimit-Limit`
- `X-RateLimit-Remaining`
- `Cache-Control: no-store`

Typical error format:

```json
{
  "error": {
    "code": "forbidden",
    "message": "Role must be one of: ...",
    "details": null
  }
}
```

## 2. Data Ingestion Service (`4001`)

| Method | Path | Roles | Description |
|---|---|---|---|
| GET | `/health` | public | Service heartbeat |
| GET | `/api/v1/ingestion/sources` | `data_steward`, `risk_manager`, `admin` | Source freshness/status summary |
| GET | `/api/v1/ingestion/quality` | `data_steward`, `risk_manager`, `admin` | Completeness/timeliness and exceptions |
| GET | `/api/v1/ingestion/pipeline` | `data_steward`, `underwriter`, `admin` | Origination applications |

## 3. Feature Engineering Service (`4002`)

| Method | Path | Roles | Description |
|---|---|---|---|
| GET | `/health` | public | Service heartbeat |
| GET | `/api/v1/features/catalog` | `data_steward`, `model_risk`, `admin` | Available engineered features |
| POST | `/api/v1/features/preview` | `data_steward`, `model_risk`, `underwriter`, `admin` | Compute engineered feature values from underwriting inputs |

`POST /api/v1/features/preview` request fields:

- `requestedAmount`
- `annualRevenue`
- `annualCashflow`
- `existingDebt`
- `collateralValue`
- `bureauScore`
- `utilization`
- `delinquencies12m`
- `monthsOnBook`
- `relationshipYears`
- `fraudRisk`

All are numeric and required.

## 4. Model Training Service (`4003`)

| Method | Path | Roles | Description |
|---|---|---|---|
| GET | `/health` | public | Service heartbeat |
| GET | `/api/v1/training/jobs` | `model_risk`, `admin` | Current/last training jobs |
| GET | `/api/v1/training/recommendation` | `model_risk`, `admin` | Retraining trigger and expected impact |

## 5. Model Validation Service (`4004`)

| Method | Path | Roles | Description |
|---|---|---|---|
| GET | `/health` | public | Service heartbeat |
| GET | `/api/v1/validation/report` | `model_risk`, `risk_manager`, `admin` | Champion/challenger metrics + fairness report |

## 6. Model Registry Service (`4005`)

| Method | Path | Roles | Description |
|---|---|---|---|
| GET | `/health` | public | Service heartbeat |
| GET | `/api/v1/models/active` | `model_risk`, `risk_manager`, `admin` | Active model metadata and champion metrics |
| GET | `/api/v1/models/versions` | `model_risk`, `risk_manager`, `admin` | Version inventory and challenger metrics |

## 7. Decision Engine Service (`4006`)

| Method | Path | Roles | Description |
|---|---|---|---|
| GET | `/health` | public | Service heartbeat |
| GET | `/api/v1/decisions/policy` | `underwriter`, `risk_manager`, `admin` | Credit policy envelope |
| GET | `/api/v1/decisions/pipeline` | `underwriter`, `risk_manager`, `admin` | Underwriting queue summary |
| POST | `/api/v1/decisions/underwrite` | `underwriter`, `risk_manager`, `admin` | Run underwriting decision |
| GET | `/api/v1/agents/config` | `admin`, `underwriter`, `risk_manager`, `model_risk`, `executive`, `data_steward` | Agent runtime configuration and available tools |
| GET | `/api/v1/agents/providers/health` | `admin`, `underwriter`, `risk_manager`, `model_risk`, `executive`, `data_steward` | Local LLM provider reachability (`ollama`, `lmstudio`, `llamacpp`) |
| POST | `/api/v1/agents/copilot` | `admin`, `underwriter`, `risk_manager`, `model_risk`, `executive`, `data_steward` | Run agentic copilot turn with tool-calling against local LLM |

`POST /api/v1/decisions/underwrite` request fields:

- `borrowerName` (string)
- `segment` (string)
- `industry` (string)
- `region` (string)
- `purpose` (string)
- `requestedAmount` (number)
- `annualRevenue` (number)
- `annualCashflow` (number)
- `existingDebt` (number)
- `collateralValue` (number)
- `bureauScore` (number)
- `utilization` (number)
- `delinquencies12m` (number)
- `monthsOnBook` (number)
- `relationshipYears` (number)
- `fraudRisk` (number)

Successful response includes:

- normalized application
- engineered features
- decision verdict and pricing
- policy warnings/breaches
- rationale (top model drivers)
- scenario stress outlook

`POST /api/v1/agents/copilot` request fields:

- `prompt` (string, required)
- `provider` (string, optional: `ollama`, `lmstudio`, `llamacpp`)
- `model` (string, optional model override)
- `application` (object, optional underwriting payload used by tools)

`POST /api/v1/agents/copilot` success response includes:

- `answer`
- `provider`
- `model`
- `toolCalls`
- `trace`
- `usedFallback`

## 8. Monitoring Service (`4007`)

| Method | Path | Roles | Description |
|---|---|---|---|
| GET | `/health` | public | Service heartbeat |
| GET | `/api/v1/monitoring/summary` | `risk_manager`, `model_risk`, `admin` | Aggregate monitoring summary |
| GET | `/api/v1/monitoring/alerts` | `risk_manager`, `model_risk`, `admin` | Open/acknowledged alerts |
| GET | `/api/v1/monitoring/fairness` | `risk_manager`, `model_risk`, `admin` | Fairness KPIs by cohort |

## 9. Governance Service (`4008`)

| Method | Path | Roles | Description |
|---|---|---|---|
| GET | `/health` | public | Service heartbeat |
| GET | `/api/v1/governance/overview` | `model_risk`, `risk_manager`, `admin` | Controls, audit trail, and actions |
| POST | `/api/v1/governance/reviews` | `model_risk`, `underwriter`, `admin` | Build governance review package for an application |

`POST /api/v1/governance/reviews` accepts the same application payload used by underwriting.

## 10. Portfolio Analytics Service (`4009`)

| Method | Path | Roles | Description |
|---|---|---|---|
| GET | `/health` | public | Service heartbeat |
| GET | `/api/v1/portfolio/overview` | `risk_manager`, `executive`, `admin` | Portfolio headline KPIs |
| GET | `/api/v1/portfolio/segments` | `risk_manager`, `executive`, `admin` | Exposure breakdowns by segment/industry/region/stage |
| GET | `/api/v1/portfolio/stress-tests` | `risk_manager`, `executive`, `admin` | Scenario loss projections |
| GET | `/api/v1/portfolio/watchlist` | `risk_manager`, `underwriter`, `admin` | Watchlist exposures and actions |

## 11. Error Codes

| HTTP | `error.code` | Meaning |
|---|---|---|
| 400 | `invalid_json` | Body is malformed JSON |
| 401 | `unauthorized` | Missing or invalid API key |
| 403 | `forbidden` | Role not allowed on endpoint |
| 403 | `origin_not_allowed` | Origin rejected by allow list |
| 413 | `payload_too_large` | Body exceeds 32 KB |
| 422 | `invalid_application` | Underwrite payload failed validation |
| 422 | `invalid_feature_payload` | Feature preview payload invalid |
| 422 | `invalid_review_payload` | Governance review payload invalid |
| 422 | `invalid_agent_prompt` | Copilot prompt missing/invalid |
| 422 | `unsupported_llm_provider` | Unknown provider was requested |
| 424 | `llm_provider_unreachable` | Local provider not reachable / timed out |
| 429 | `rate_limited` | Per-IP request quota exceeded |
| 500 | `agent_execution_failed` | Copilot runtime failed unexpectedly |
| 500 | `llm_provider_check_failed` | Provider health probe failed |
| 502 | `llm_response_invalid` | Provider returned invalid/non-parseable response |

## 12. Example Calls

Underwriting queue:

```bash
curl -s \
  -H 'X-API-Key: demo-risk-key' \
  -H 'X-Risk-Role: underwriter' \
  http://127.0.0.1:4006/api/v1/decisions/pipeline
```

Underwrite application:

```bash
curl -s \
  -H 'X-API-Key: demo-risk-key' \
  -H 'X-Risk-Role: underwriter' \
  -H 'Content-Type: application/json' \
  -d '{
    "borrowerName":"Cedar Peak Diagnostics",
    "segment":"SME",
    "industry":"Healthcare",
    "region":"Quebec",
    "purpose":"Lab expansion",
    "requestedAmount":680000,
    "annualRevenue":5200000,
    "annualCashflow":760000,
    "existingDebt":940000,
    "collateralValue":980000,
    "bureauScore":736,
    "utilization":0.31,
    "delinquencies12m":0,
    "monthsOnBook":58,
    "relationshipYears":7,
    "fraudRisk":0.03
  }' \
  http://127.0.0.1:4006/api/v1/decisions/underwrite
```

Monitoring summary:

```bash
curl -s \
  -H 'X-API-Key: demo-risk-key' \
  -H 'X-Risk-Role: model_risk' \
  http://127.0.0.1:4007/api/v1/monitoring/summary
```

Agentic copilot (Ollama example):

```bash
curl -s \
  -H 'X-API-Key: demo-risk-key' \
  -H 'X-Risk-Role: underwriter' \
  -H 'Content-Type: application/json' \
  -d '{
    "provider":"ollama",
    "model":"llama3.1:8b",
    "prompt":"Assess this borrower and propose decision rationale plus mitigants.",
    "application":{
      "borrowerName":"Cedar Peak Diagnostics",
      "segment":"SME",
      "industry":"Healthcare",
      "region":"Quebec",
      "purpose":"Lab expansion",
      "requestedAmount":680000,
      "annualRevenue":5200000,
      "annualCashflow":760000,
      "existingDebt":940000,
      "collateralValue":980000,
      "bureauScore":736,
      "utilization":0.31,
      "delinquencies12m":0,
      "monthsOnBook":58,
      "relationshipYears":7,
      "fraudRisk":0.03
    }
  }' \
  http://127.0.0.1:4006/api/v1/agents/copilot
```
