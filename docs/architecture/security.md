# Security

This document describes how rmu-api-tactical-board authenticates and authorizes requests and protects secrets and sensitive data. It is intended for developers and security reviewers.

## Overview

The service exposes a REST API to the board micro frontend of RMU Engine, consumes one Kafka topic and calls rmu-api-tactical. Every REST operation needs a valid access token except `GET /v1/health`, an operational endpoint outside the contract. Requests pass through `helmet`, a request limit per client IP and, when `RMU_CORS_ORIGINS` is set, CORS for those origins only. Bodies are limited to 100 KB.

## Inbound authentication

REST requests carry an OAuth 2.0 bearer access token issued by the Keycloak realm of RMU. The service validates its RS256 signature against the JWKS of `RMU_IAM_JWK_URI`, its issuer (`RMU_IAM_ISSUER_URI`), its audience (`RMU_IAM_AUDIENCE`) and its expiry. The keys are cached. The stream of notices is opened with the same token and ends when it expires.

Kafka events are not authenticated by the service: access to the broker is restricted by the network it runs in.

## Authorization

The service keeps no permissions of its own. A board follows its game: each operation asks rmu-api-tactical for the game with the token of the caller, and its answer carries `access`, what that caller may do in the game.

| `access` | What it allows on the board |
| --- | --- |
| `read` | Read the board and listen to its stream of notices. |
| `act` | Also turn actors, and set, place and remove movements. |
| `manage` | Also change the layout: dimensions, positions and scenery. |

A caller rmu-api-tactical does not let read the game gets its `403` or `404`. The check runs in the handlers of the board and of its movements, and in a guard for the stream, before it opens.

Acting in a game allows moving and turning any actor on its board, not only the caller's own.

The contract declares the scopes `read` and `write`, but the service does not check scopes.

## Outbound credentials

Calls to rmu-api-tactical carry the access token of the caller. The service has no credentials of its own for other APIs. The connections to MongoDB and Kafka use what their connection settings carry.

## Secrets management

| Secret | Store | Injection |
| --- | --- | --- |
| `RMU_MONGO_TACTICAL_BOARD_URI` | Environment of the deployment | Environment variable at start-up |

No rotation procedure is defined.

## Sensitive data

A stored board holds no personal data: the ids of the game, of its actors and of its movement actions, positions and scenery. A notice of the stream carries the Keycloak id and the user name of who made the change, and is not stored. Error responses carry a stable code and a message, never a stack trace.

## API security profile

Frontend-to-backend for the RMU Engine frontends, which sign in with Authorization Code and PKCE, and backend-to-backend for the call to rmu-api-tactical, with the token of the user. No exceptions are recorded.
