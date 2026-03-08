# Architecture Overview

This document describes the high-level architecture of the **AI-Driven Banking Risk Platform**. The platform combines microservices, shared domain logic, and operator dashboards to support underwriting, model risk management, portfolio steering, and governance workflows.

## High-Level Diagram

![Architecture Diagram](diagrams/architecture.png)

For editable visual diagrams (system architecture, underwriting flow, monitoring flow, and UI layout), see [Design & Workflow Diagrams](design-and-workflows.md).

## Platform Layers

1. **Data Layer**: connects to core banking systems, loan origination systems, bureau feeds, and macro overlays. The current repository uses seeded data to represent those feeds.
2. **Feature Layer**: transforms raw underwriting inputs into scorecard features such as DSCR, leverage, collateral coverage, tenure penalties, and sector stress overlays.
3. **Decision Layer**: exposes a secured decision engine API that applies scorecards, policy checks, pricing logic, covenant generation, stress views, and an agentic copilot loop in real time.
4. **Monitoring Layer**: tracks drift, fairness, alert posture, service latency, and portfolio pressure to surface issues before they become material losses.
5. **Governance Layer**: maintains audit trails, review packages, concentration controls, and approval evidence aligned to regulated credit-risk workflows.

## Microservices

Each service is independently deployable and exposes its own API surface:

- **Data Ingestion Service**: source freshness, data quality, and pipeline visibility
- **Feature Engineering Service**: feature catalog and live feature previews
- **Model Training Service**: training jobs and retraining recommendations
- **Model Validation Service**: validation, fairness, and challenger assessment
- **Model Registry Service**: active model details and model-version inventory
- **Decision Engine Service**: underwriting decisions, policy envelope, queue triage, and local-LLM agentic copilot endpoints
- **Monitoring Service**: drift, alerts, fairness, and operational telemetry
- **Governance Service**: control overview, audit trail, and review-package generation
- **Portfolio Analytics Service**: exposure, concentration, watchlist, and stress testing

## Shared Domain Layer

The repository now includes a shared implementation layer under `backend/shared/`:

- `platform-data.js`: seeded portfolio, pipeline, model, monitoring, and governance data
- `risk-domain.js`: core underwriting, portfolio analytics, monitoring, and governance logic
- `security.js`: shared API protections and consistent error/response helpers
- `local-llm.js`: adapters for local providers (`ollama`, `lmstudio`, `llama.cpp`)
- `agentic-copilot.js`: tool-using agent runtime with deterministic fallback

This keeps business rules, seeded data, and control logic consistent across services instead of duplicating them in each microservice.

## Security Model

All non-health endpoints require:

- `X-API-Key`
- `X-Risk-Role`

Shared middleware applies:

- request IDs
- body size limits
- in-memory rate limiting
- origin allow-list checks
- hardened response headers

## Front-End Dashboards

Two live dashboards consume the service APIs directly:

- **Risk Dashboard**: underwriting workbench, queue view, governance actions, watchlist, and stress scenarios
- **Monitoring Dashboard**: drift, fairness, validation, registry posture, training jobs, data quality, and governance events

These pages are static HTML/JavaScript assets, so they can be opened directly or served from any simple static host while still exercising the backend APIs.
