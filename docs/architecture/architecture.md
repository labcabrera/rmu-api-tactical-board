# Architecture

This document describes how rmu-api-tactical-board is built: its architectural style, components, technology and dependencies. It is intended for developers and architects working on or reviewing the service.

## Overview

rmu-api-tactical-board keeps the board of a tactical game: the optional map a combat of RMU Engine is played on. A board has dimensions and a grid, the position and facing of the actors placed on it, scenery, and the movements of the round: where each movement action goes and, once resolved, where it ended. Everything is measured in feet from the upper left corner.

The game itself belongs to rmu-api-tactical. This service stores only the board, one per game. On every request it reads the game from rmu-api-tactical with the token of the caller, which gives it the actors of the game and what the caller may do in it. When rmu-api-tactical deletes a game, its board is deleted too.

## Architectural style

The service follows hexagonal architecture with CQRS, on the template of rmu-api-core. It has one feature module, `src/modules/boards/`, with four layers:

- `domain`: the `TacticalBoard` aggregate, with the rules of the layout and of the movements. It imports nothing from the other layers.
- `application`: commands, queries and their handlers under `cqrs/`, and the ports the handlers depend on under `ports/`.
- `infrastructure`: adapters of the ports: the Mongo repository and the client of rmu-api-tactical.
- `interfaces`: the REST controller with its DTOs under `http/`, and the Kafka consumer under `messaging/`.

Dependencies point inwards. Ports are interfaces with a `Symbol` token exported next to them, and the module binds each token to its adapter.

`src/modules/shared/` holds what is not specific to boards: the base aggregate, the domain errors, the JWT strategy and guard, the HTTP client, the request limit, the error filter, the health and info endpoints and the live notices.

## Context

![C4 context](../diagrams/c4-context.svg)

Source: [c4-context.puml](../diagrams/c4-context.puml). Players and game masters use the board micro frontend of RMU Engine, which calls this API through the gateway and listens to its stream of notices. The service reads games from rmu-api-tactical, receives its deleted games through Kafka, stores the boards in MongoDB and validates tokens issued by Keycloak.

## Components

![C4 components](../diagrams/c4-component.svg)

Source: [c4-component.puml](../diagrams/c4-component.puml).

| Component | Responsibility |
| --- | --- |
| REST controller | Exposes the operations of the [OpenAPI contract](../apis/provided/rmu-api-tactical-board-v1.yaml), validates requests and announces every write. |
| Authentication | Validates access tokens. |
| Command and query handlers | Load the game, check what the caller may do in it and run the use case. |
| Domain model | The board, with the rules of its layout and of its movements. |
| Repository adapter | Loads and saves boards in MongoDB with a version check. |
| Tactical client | Reads a game and what the caller may do in it from rmu-api-tactical, and validates the answer. |
| Event consumer | Deletes the board of a game rmu-api-tactical has deleted. |
| Live notices | Tell the clients of a board, over a server-sent stream, that it changed. |

## Writes of the board

The layout (dimensions, positions and scenery) is changed by whoever manages the game, with `PATCH`. It may carry the `version` the client read, and is rejected with `409` `version-conflict` when the board has changed since.

Facing and movements are changed by whoever acts in the game, and take no version: two players moving different actors must not get in each other's way. The handler loads the board, applies the change and saves it with the stored version; when another write got in between, it loads the board again and repeats, up to five times.

A board that was never stored is answered as an empty one of 500 by 350 feet with version 0. The first change of the layout stores it. Positions and movements of actors that are no longer in the game are left out of the answers, and those positions are dropped at the next change of the layout.

## Live notices

`GET /v1/tactical-boards/{gameId}/events` is a server-sent stream for whoever reads the game. It carries only notices: a client loads the board again through `GET /v1/tactical-boards/{gameId}`. The controller sends a notice after every write that ends well: `board.layout-updated`, `board.actor-moved`, `board.actor-faced` or `board.movement-set`.

A notice carries `client`, the `X-RMU-Client` header of the write, so a browser tab tells its own changes apart. The stream sends `ready` when it opens and `ping` every 25 seconds, and ends when the game is deleted and when the token it was opened with expires. Access to the game is checked before the stream opens, since a stream cannot fail once its headers are sent.

The streams live in the memory of the process (`InMemoryGameNotifier`, behind the `GameNotifier` port). This is enough for one replica: with more, a client would only hear the writes that reach its own replica.

## Technology stack

| Technology | Version | Purpose |
| --- | --- | --- |
| Node.js | 24 | Runtime. |
| TypeScript | 6 | Language, as ES modules. |
| NestJS | 12 | Application framework, with its CQRS, microservices, Swagger, Terminus and throttler modules. |
| Mongoose | 9 | MongoDB object modelling. |
| kafkajs | 2 | Kafka consumer. |
| Passport JWT and jwks-rsa | 4 | Access token validation. |
| Joi | 18 | Validation of the environment at start-up and of the answers of rmu-api-tactical. |
| SWC | 1 | Build, without type checking. |
| Vitest | 5 | Unit and end-to-end tests. |
| pnpm | 10 | Package manager. |

## External dependencies

| Dependency | Type | Purpose | Reference |
| --- | --- | --- | --- |
| MongoDB | Database | Stores the boards. | [Persistence](persistence.md) |
| Kafka | Broker | Delivers the deleted games of rmu-api-tactical. | [Messaging](messaging.md) |
| Keycloak | Identity provider | Issues the access tokens the service validates. | [Security](security.md) |
| rmu-api-tactical | REST API | The game of a board, its actors and what the caller may do in it. | [Integrations](integrations.md) |

## Related decisions

The project has no architectural decision records of its own under `docs/adr/` yet.
