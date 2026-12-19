# Backend QA Automation Framework (OpenAPI Contracts + PostgreSQL SQL + Postman/Newman)

[![Backend QA Pipeline](https://github.com/jesusgarcia1371/qa-backend-api-contract-sql-framework/actions/workflows/backend-qa-pipeline.yml/badge.svg)](https://github.com/jesusgarcia1371/qa-backend-api-contract-sql-framework/actions/workflows/backend-qa-pipeline.yml)
[![Live QA Report](https://img.shields.io/badge/Live_QA_Report-GitHub_Pages-22C55E)](https://jesusgarcia1371.github.io/qa-backend-api-contract-sql-framework/)
[![Postman Newman Report](https://img.shields.io/badge/Postman_Newman-Dark_HTML_Report-FF6C37?logo=postman&logoColor=white)](https://jesusgarcia1371.github.io/qa-backend-api-contract-sql-framework/postman-report.html)
![PostgreSQL 16](https://img.shields.io/badge/PostgreSQL-16-4169E1?logo=postgresql&logoColor=white)
![OpenAPI 3.0](https://img.shields.io/badge/OpenAPI-3.0_Contracts-6BA539?logo=openapiinitiative&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6?logo=typescript&logoColor=white)

> **[View Live Unified Backend QA Report](https://jesusgarcia1371.github.io/qa-backend-api-contract-sql-framework/)** &bull; **[View Live Postman / Newman Dark HTML Report](https://jesusgarcia1371.github.io/qa-backend-api-contract-sql-framework/postman-report.html)**

A production-grade **Backend QA Automation Framework** demonstrating what happens *below* the UI layer: **OpenAPI 3.0 runtime contract validation (`Ajv`)**, **direct PostgreSQL 16 SQL relational & transactional integrity verification (`pg`)**, **Idempotency-Key & rollback testing**, **RBAC / IDOR / SQL Injection security gates**, and a **Postman + Newman** collection running side-by-side in Docker and GitHub Actions.

---

## Architecture Overview

```mermaid
flowchart LR
  CI["GitHub Actions CI/CD\n(Typecheck + Lint + Docker Compose)"] --> Suites

  subgraph Suites ["Dual-Engine Backend Verification"]
    VT["Vitest TypeScript Suites (15 specs)\n• OpenAPI 3.0 Contracts (Ajv)\n• PostgreSQL SQL Transactions\n• RBAC, IDOR & SQLi Gates"]
    NM["Postman / Newman Suite (9 requests)\n• Chained JWT & Idempotency\n• Dark HTML Extra Report"]
  end

  VT --> API["Orders & Inventory API\n(Express + TypeScript :4000)"]
  NM --> API
  API --> PG[("PostgreSQL 16\n(users, products, orders, order_items)")]
  VT -. "Direct SQL Assertions\n(JOIN, SUM, Stock Rollback)" .-> PG
  Suites --> Pages["Live HTML Dashboard +\nNewman Report (GitHub Pages)"]
```

---

## What Sets This Backend QA Portfolio Apart

1. **Direct PostgreSQL 16 SQL Verification (`tests/sql/`):**
   Doesn't trust HTTP `201` alone. Executes real SQL `JOIN`, `SUM`, and `COUNT` queries against PostgreSQL to prove:
   * Multi-item orders atomically deduct inventory and match `SUM(quantity * unit_price_cents) == orders.total_cents`.
   * Failed orders (e.g., item #2 exceeds stock → `409 Conflict`) **roll back the entire SQL transaction**, leaving item #1's stock untouched.
   * Order cancellations restore exact stock and block double-cancellation (`409`) without double-restoring inventory.
   * **Idempotency-Key** retries return `200`, create exactly **1** row in `orders`, and deduct stock **once**.
2. **Dynamic OpenAPI 3.0 Contract Validation (`tests/contract/`):**
   Loads `app/openapi.yaml` directly into **Ajv** (`ajv-formats`) and validates every live endpoint response (including `400/401/404` `ErrorResponse` payloads) with `additionalProperties: false` — catching silent schema drift immediately.
3. **Backend Security, RBAC & SQL Injection Resistance (`tests/security/`):**
   Verifies `401` on missing/forged JWTs, `403` when a `customer` attempts admin-only product creation or accesses/cancels another user's order (**IDOR isolation**), and confirms parameterized queries safely defeat classic SQLi payloads (`' OR '1'='1' --`, `'; DROP TABLE products; --`).
4. **Postman Collection + Newman Dark Report in CI (`postman/`):**
   Proves fluency in both code-first automation (TypeScript + Vitest) and collaborative API testing (Postman + Newman `htmlextra`), publishing both reports live to GitHub Pages.

---

## 30-Second Quick Start

```bash
# 1. Install dependencies
npm install

# 2. Build & start PostgreSQL 16 + Orders API via Docker Compose
npm run app:up

# 3. Run OpenAPI Contract, PostgreSQL SQL & Security suites
npm test

# 4. Run Postman collection via Newman & generate unified HTML dashboard
npm run test:postman
npm run report:build
```

Tear down containers & volumes:
```bash
npm run app:down
```

---

## Project Structure

```text
qa-backend-api-contract-sql-framework/
├── .github/workflows/backend-qa-pipeline.yml   # Docker Compose + Vitest + Newman + GitHub Pages
├── app/
│   ├── Dockerfile                              # Containerized Express/TS microservice
│   ├── openapi.yaml                            # Source-of-truth OpenAPI 3.0.3 contract
│   ├── schema.sql                              # PostgreSQL 16 relational DDL with constraints
│   └── server.ts                               # Transactional Orders & Inventory API
├── postman/
│   ├── local.postman_environment.json          # Environment variables for Newman
│   └── orders-api.postman_collection.json      # 9-step chained Postman regression suite
├── scripts/
│   └── generate-backend-report.mjs             # Builds unified HTML report + GitHub Step Summary
├── src/
│   ├── config/env.ts                           # Typed API & PostgreSQL connection config
│   └── helpers/
│       ├── apiClient.ts                        # Typed fetch helper & unique data builders
│       ├── dbClient.ts                         # Direct PostgreSQL verification queries (pg)
│       └── openApiValidator.ts                 # Dynamic OpenAPI 3.0 -> Ajv contract validator
└── tests/
    ├── contract/openapi-contracts.spec.ts      # 6 OpenAPI schema compliance specs
    ├── security/rbac-and-sqli.spec.ts          # 4 JWT, RBAC, IDOR & SQLi specs
    └── sql/order-transactions.sql.spec.ts      # 5 SQL transaction, rollback & idempotency specs
```
