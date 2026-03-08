# Platform Design, Architecture, and Workflows

This document provides visual system design views for the Banking Risk Platform using Mermaid diagrams.

## 1. System Architecture

```mermaid
flowchart LR
  subgraph Client["Client Layer"]
    RD["Risk Dashboard UI"]
    MD["Monitoring Dashboard UI"]
  end

  subgraph Edge["Security + API Edge"]
    SEC["Security Middleware\nAPI Key + Role + Rate Limit + CORS"]
  end

  subgraph Services["Microservices Layer"]
    DE["Decision Engine Service"]
    PA["Portfolio Analytics Service"]
    MON["Monitoring Service"]
    GOV["Governance Service"]
    MR["Model Registry Service"]
    MV["Model Validation Service"]
    MT["Model Training Service"]
    FE["Feature Engineering Service"]
    DI["Data Ingestion Service"]
  end

  subgraph Shared["Shared Domain Layer"]
    PD["platform-data.js"]
    RDOM["risk-domain.js"]
    SS["security.js"]
  end

  subgraph Model["Model Layer"]
    SC["scorecard-model.js"]
  end

  RD --> SEC
  MD --> SEC

  SEC --> DE
  SEC --> PA
  SEC --> MON
  SEC --> GOV
  SEC --> MR
  SEC --> MV
  SEC --> MT
  SEC --> FE
  SEC --> DI

  DE --> RDOM
  PA --> RDOM
  MON --> RDOM
  GOV --> RDOM
  MR --> PD
  MV --> PD
  MT --> PD
  FE --> PD
  DI --> PD
  DE --> SC
  SS -. "middleware utilities" .-> SEC
```

## 2. Underwriting Workflow (Risk Dashboard)

```mermaid
sequenceDiagram
  actor UW as "Underwriter"
  participant UI as "Risk Dashboard"
  participant DE as "Decision Engine API"
  participant GOV as "Governance API"
  participant PA as "Portfolio Analytics API"

  UW->>UI: "Select role + borrower profile"
  UW->>UI: "Run underwriting"
  UI->>DE: "POST /api/v1/decisions (X-API-Key, X-Risk-Role)"
  DE-->>UI: "Decision package (verdict, PD, pricing, covenants, stress, approvals)"
  UI->>GOV: "GET /api/v1/review-packages/:id"
  GOV-->>UI: "Review controls + audit evidence"
  UI->>PA: "GET /api/v1/overview + concentration + watchlist + stress-tests"
  PA-->>UI: "Portfolio context"
  UI-->>UW: "Combined underwriting + governance view"
```

## 3. Monitoring Workflow (Monitoring Dashboard)

```mermaid
flowchart TD
  A["User selects role + lens"] --> B["Pull telemetry"]
  B --> C["Monitoring API\nDrift + Fairness + Alerts + Latency"]
  B --> D["Validation API\nChampion vs Challenger"]
  B --> E["Registry API\nModel lifecycle posture"]
  B --> F["Training API\nJobs + retraining recommendations"]
  B --> G["Ingestion API\nSource freshness + data quality"]
  B --> H["Governance API\nEvents + control status"]
  C --> I["Dashboard composites panels"]
  D --> I
  E --> I
  F --> I
  G --> I
  H --> I
  I --> J["Role-aware rendering\nrestricted panels shown explicitly"]
```

## 4. Dashboard UI Design Layout

```mermaid
flowchart TB
  subgraph Top["Global Header"]
    T1["Platform title + environment badge"]
    T2["API key input + role selector + action button"]
  end

  subgraph RiskUI["Risk Dashboard Layout"]
    R1["Borrower form + sample loader"]
    R2["Decision summary card"]
    R3["Policy + covenant + approvals panels"]
    R4["Portfolio widgets\nqueue, concentration, watchlist, stress"]
  end

  subgraph MonUI["Monitoring Dashboard Layout"]
    M1["Lens selector + pull telemetry action"]
    M2["Alert and drift panels"]
    M3["Fairness + validation + registry cards"]
    M4["Data quality + training + governance timeline"]
  end

  Top --> RiskUI
  Top --> MonUI
```

## 5. Agentic Copilot Workflow (Local LLM)

```mermaid
sequenceDiagram
  actor User as "Risk Operator"
  participant UI as "Risk Dashboard Copilot Panel"
  participant DE as "Decision Engine /agents/copilot"
  participant AG as "Agent Runtime"
  participant TOOL as "Risk-Domain Tools"
  participant LLM as "Local LLM Provider (Ollama / LM Studio / llama.cpp)"

  User->>UI: "Prompt + provider + model"
  UI->>DE: "POST /api/v1/agents/copilot"
  DE->>AG: "runRiskCopilotTurn()"
  AG->>LLM: "Request action JSON"
  LLM-->>AG: "tool_call or final"
  AG->>TOOL: "Execute selected tool(s)"
  TOOL-->>AG: "Tool result JSON"
  AG->>LLM: "Continue with tool result"
  LLM-->>AG: "final answer JSON"
  AG-->>DE: "Answer + trace + toolCalls"
  DE-->>UI: "Copilot response payload"
  UI-->>User: "Memo + trace chips"
```

## 6. Notes

- These diagrams represent the current implementation and API boundaries in this repository.
- Security is enforced at API entry using role and API-key checks before service logic executes.
- Dashboard pages are static assets but behave like full clients by directly invoking live service endpoints.
