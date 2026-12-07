# Integrations

This document describes the external APIs rmu-api-tactical-board consumes. It is intended for developers of the service and of the API it calls.

## Overview

The service owns the boards but not the games they belong to. Every REST operation reads the game from rmu-api-tactical with a synchronous call, `GET /tactical-games/{id}`, that carries the access token of the caller, so rmu-api-tactical applies its own permissions and answers with what that caller may do: `read`, `act` or `manage`. The service has no token of its own. Nothing is cached between requests.

The answer is validated before it is used: the id, name, status, round and phase of the game, the `access` of the caller and its actors with their faction. Other fields are dropped.

| Answer of rmu-api-tactical | Answer of this API |
| --- | --- |
| `401` | `401` `unauthorized` |
| `403` | `403` `forbidden` |
| `404` | `404` `not-found` |
| Any other error, an invalid body or a redirect | `502` `bad-gateway` |
| No answer within `RMU_HTTP_TIMEOUT_MS` | `504` `upstream-timeout` |

The client is `src/modules/boards/infrastructure/http/http-tactical-game.adapter.ts`, behind the `TacticalGamePort`, over `shared/infrastructure/http/http-client.ts`.

## Consumed APIs

| API | Purpose | Owner | Contract |
| --- | --- | --- | --- |
| rmu-api-tactical | The game of a board, its actors and what the caller may do in it. | RMU Engine | `docs/apis/provided/rmu-api-tactical-v1.yaml` of rmu-api-tactical. |

The contract is not copied to `docs/apis/consumed/`.

## Consumers of this API

The board micro frontend of RMU Engine, rmu-mfe-tactical-board.
