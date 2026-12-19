# qa-backend-api-contract-sql-framework

[![CI](https://github.com/jesusgarcia1371/qa-backend-api-contract-sql-framework/actions/workflows/backend-qa-pipeline.yml/badge.svg)](https://github.com/jesusgarcia1371/qa-backend-api-contract-sql-framework/actions/workflows/backend-qa-pipeline.yml)
[![Backend Report](https://img.shields.io/badge/Vitest_Report-Live-22C55E)](https://jesusgarcia1371.github.io/qa-backend-api-contract-sql-framework/)
[![Newman Report](https://img.shields.io/badge/Newman_Report-Live-FF6C37)](https://jesusgarcia1371.github.io/qa-backend-api-contract-sql-framework/postman-report.html)

Backend test suite covering OpenAPI 3.0 contract checks, PostgreSQL transaction verification, RBAC/SQLi security tests, and a Postman/Newman collection against a small Express + PostgreSQL 16 Orders API (`app/`).

- **Live Vitest report:** https://jesusgarcia1371.github.io/qa-backend-api-contract-sql-framework/
- **Live Newman report:** https://jesusgarcia1371.github.io/qa-backend-api-contract-sql-framework/postman-report.html

## Quickstart

```bash
npm install
npm run app:up

# Vitest suites (OpenAPI contracts, PostgreSQL SQL, RBAC & SQLi)
npm test

# Postman collection via Newman + unified HTML report
npm run test:postman
npm run report:build
```

Clean up containers and volumes:

```bash
npm run app:down
```

## What is verified

- **OpenAPI contracts (`tests/contract/`):** `src/helpers/openApiValidator.ts` loads `app/openapi.yaml` into Ajv (`ajv-formats`) with `additionalProperties: false` and validates success and error (`400`, `401`, `404`) responses against the spec.
- **PostgreSQL integrity (`tests/sql/`):** `src/helpers/dbClient.ts` queries PostgreSQL directly (`pg`) to check:
  - Inventory deduction and relational `JOIN` / `SUM(quantity * unit_price_cents) == orders.total_cents`.
  - Full `ROLLBACK` on multi-item orders when a later line item lacks stock (`409 Conflict`).
  - Exact stock restoration on `PATCH /api/orders/:id/cancel` and rejection of double cancellations (`409`).
  - `Idempotency-Key` retries returning `200`, keeping exactly one row in `orders` and deducting stock once.
  - Boundary validation (`quantity <= 0`, empty `items`).
- **Security (`tests/security/`):** Missing/forged JWTs (`401`), customer blocked from admin product creation (`403`), cross-user order read/cancel isolation (`403`), and parameterized SQL injection checks against `GET /api/products?search=`.
- **Postman / Newman (`postman/`):** 9-request chained collection verifying auth, RBAC, idempotent order retries, and cancellation, exported via `newman-reporter-htmlextra`.

## Target API endpoints (`app/server.ts`)

| Method | Path | Auth / Role |
| :--- | :--- | :--- |
| `GET` | `/health` | Public |
| `POST` | `/api/auth/register`, `/api/auth/login` | Public |
| `GET` | `/api/products?search=` | Public |
| `POST` | `/api/products` | Admin JWT |
| `POST` | `/api/orders` | Customer JWT (`Idempotency-Key` supported) |
| `GET` | `/api/orders/:id` | Owner or Admin JWT |
| `PATCH` | `/api/orders/:id/cancel` | Owner or Admin JWT |

## Docs

- [Backend Test Strategy](docs/backend-test-strategy.md)
- [Architecture Decisions](docs/architecture-decisions.md)
