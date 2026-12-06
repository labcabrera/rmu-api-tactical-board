# Testing

This document describes how rmu-api-tactical-board is tested and how to run its test suites. It is intended for developers working on the service.

## Strategy

Unit tests cover the board aggregate, the handlers, the client of rmu-api-tactical, the Kafka consumer and the live notices, without infrastructure. End-to-end tests start the whole application against an in-memory MongoDB and call it over HTTP, with real tokens checked against a local JWKS. rmu-api-tactical is replaced by a local HTTP server with fixed answers, and no Kafka broker is used: the consumer is called directly.

## Test types

| Type | Scope | Location | Tooling |
| --- | --- | --- | --- |
| Unit | Domain, handlers, adapters and shared module | `test/unit/` | Vitest |
| End-to-end | The whole application over HTTP | `test/e2e/` | Vitest, supertest, mongodb-memory-server |

## Running the tests

| Command | What it runs |
| --- | --- |
| `pnpm test` | Unit tests. |
| `pnpm test:e2e` | End-to-end tests. The first run downloads a `mongod` binary. |
| `pnpm test:cov` | Both suites with coverage. CI runs this. |
| `pnpm check` | Lint, type check, the SWC metadata check and the unit tests. |
| `make check` | `pnpm check` and the end-to-end tests. |
| `make test` | `make test-unit` and `make test-integration`, which run `pnpm test` and `pnpm test:e2e`. |
| `make test-coverage` | `pnpm test:cov`. |
| `pnpm openapi:check` | Fails when the committed OpenAPI contract differs from the one the code generates. |
| `pnpm openapi:lint` | Validates the committed OpenAPI contract with Spectral and the rules of `.spectral.yaml`. |

`pnpm check:swc` looks for decorators that compile with `tsc` but break the application built with SWC.

## Test data

Tests create their own data. The end-to-end support under `test/e2e/support/` signs the tokens and serves their keys, and downloads the `mongod` binary once. There is no `testdata/` directory.

## Quality criteria

Coverage of both suites together must stay at or above 90 % of lines and 85 % of branches in the domain (`src/modules/boards/domain/`) and in the client of rmu-api-tactical (`src/modules/boards/infrastructure/http/`), as set in `vitest.config.ts`. The build fails on any test failure, on a lint or type error, and on a high or critical advisory in a production dependency.
