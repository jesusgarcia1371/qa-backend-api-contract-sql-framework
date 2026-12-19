# Architecture Decision Records (ADRs)

## ADR-001: Validating Live Responses Directly Against `openapi.yaml`

- **Status:** Accepted
- **Decision:** Parse `app/openapi.yaml` dynamically at test runtime with `yaml` + `ajv` (`ajv-formats`) instead of duplicating manual schema definitions in test files.
- **Consequences:** Single source of truth between API documentation and automated contract tests; any undocumented extra field or type drift fails CI immediately.

## ADR-002: Direct PostgreSQL Verification Alongside HTTP Assertions

- **Status:** Accepted
- **Decision:** Connect directly to PostgreSQL (`pg.Pool`) inside `tests/sql/` to execute relational `JOIN`/`SUM` integrity checks and verify transaction rollbacks.
- **Consequences:** Catches subtle persistence bugs (e.g., partial stock deductions when a multi-item order fails mid-transaction, or duplicate rows on idempotent retries) that HTTP status codes alone cannot prove.

## ADR-003: Dual-Engine Coverage (Vitest TypeScript + Postman/Newman)

- **Status:** Accepted
- **Decision:** Maintain code-first TypeScript specs (Vitest) for deep SQL and OpenAPI contract assertions alongside a version-controlled Postman collection executed via Newman (`htmlextra`) in CI.
- **Consequences:** Demonstrates both SDET engineering depth and practical cross-team collaboration with manual QAs, product managers, and backend developers who rely on Postman collections.
