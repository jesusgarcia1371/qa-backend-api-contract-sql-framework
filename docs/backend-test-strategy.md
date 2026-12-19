# Backend QA Test Strategy (OpenAPI, PostgreSQL & Postman)

## 1. Scope & Quality Objectives

This strategy targets the **Orders & Inventory Microservice** (`Express + TypeScript + PostgreSQL 16`). Because backend defects (wrong totals, race-condition stock leaks, silent contract drift, or broken RBAC) carry high financial and security impact, verification is split across three complementary layers:

1. **Contract Layer (`tests/contract/`):** Every live HTTP response—including error payloads (`400`, `401`, `404`)—is validated against `app/openapi.yaml` using Ajv (`additionalProperties: false`).
2. **Relational & Transactional SQL Layer (`tests/sql/`):** Direct PostgreSQL queries (`JOIN`, `SUM`, `COUNT`) assert atomicity, `ROLLBACK` behavior on insufficient stock, stock restoration on cancellation, double-cancel prevention, and `Idempotency-Key` deduplication.
3. **Security & Collaborative Regression Layer (`tests/security/` + `postman/`):** Enforces JWT validation (`401`), role-based access (`403`), cross-user IDOR isolation (`403`), parameterized SQLi resistance, and a portable Postman/Newman collection for team-wide API exploration and CI regression checks.

## 2. Database Isolation Policy

* Every test creates isolated users (`uniqueEmail`) and isolated products (`uniqueSku`), preventing cross-test interference in PostgreSQL.
* CI boots a fresh ephemeral `postgres:16-alpine` container per pipeline run and tears down volumes (`docker compose down -v`) upon exit.
