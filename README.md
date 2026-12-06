# RMU Tactical Board API

Stores a tactical game's board dimensions, actor positions and scenery. The API loads the game, its actors and the caller's permissions from `rmu-api-tactical` for `rmu-mfe-tactical-board`.

## Run locally

Use Node.js 24 and pnpm 10. Run MongoDB, Kafka, Keycloak and Tactical through `rmu-platform`, or point the environment variables at running instances.

```sh
nvm use
pnpm install --frozen-lockfile
cp .env.example .env
pnpm start:dev
```

The local API listens on port 3013. `RMU_MONGO_TACTICAL_BOARD_URI` points to the `rmu-tactical-board` database, `RMU_API_TACTICAL_URI` includes the `/v1` prefix and `RMU_IAM_JWK_URI`, `RMU_IAM_ISSUER_URI` and `RMU_IAM_AUDIENCE` configure JWT validation. `RMU_KAFKA_BROKERS`, `RMU_KAFKA_CLIENT_ID` and `RMU_KAFKA_CONSUMER_GROUP_ID` connect the consumer of events; the service does not start without Kafka. See `.env.example` for HTTP settings and `.env.docker.example` for container settings.

For Docker on the platform network, copy `.env.docker.example` to `.env.docker` and run `make docker-run`. The platform starts the service with its `apis` profile. To use a local image through the gateway, run these commands from `rmu-platform`.

```sh
make build-local p=rmu-api-tactical-board
COMPOSE_PROFILES=infrastructure,apis,gateway RMU_API_TACTICAL_BOARD_VERSION=local docker compose up -d
```

## HTTP API

Use `GET /v1/tactical-boards/{gameId}` directly or `GET /api/tactical-board/v1/tactical-boards/{gameId}` through the gateway. Send the user's Keycloak access token as an Authorization bearer token.

```json
{
  "game": {
    "id": "bridge",
    "name": "Crossing the bridge",
    "status": "in_progress",
    "round": 1,
    "phase": "phase_1",
    "access": "manage",
    "actors": [
      {"id": "wolf-1", "name": "Wolf", "type": "npc", "faction": {"id": "wolves", "name": "Wolves"}}
    ]
  },
  "board": {
    "gameId": "bridge",
    "version": 1,
    "dimensions": {"width": 160, "height": 112, "grid": 2},
    "actorPositions": [{"actorId": "wolf-1", "position": {"x": 40.5, "y": 21}}],
    "scenery": [{"id": "tree-1", "kind": "tree", "position": {"x": 43, "y": 25}, "scale": 1, "rotation": 0}]
  }
}
```

Coordinates are meters from the upper-left corner. Scenery rotation is in degrees. An unplaced actor appears in `game.actors` with no entry in `board.actorPositions`. The initial layout is empty, with the dimensions above and version 0.

An entry of `actorPositions` may carry `facing`, where the actor faces: degrees clockwise from the positive x axis (0 right, 90 down). Anyone who acts in the game sets it with `PUT /v1/tactical-boards/:gameId/actors/:actorId/facing` and `{"facing": 90}`, without a version; a placed movement turns its actor the way it went, and a layout update that omits `facing` keeps the stored one.

`GET /v1/tactical-boards/:gameId/events` is a server-sent stream for whoever reads the game (workspace spec 111): `ready`, a `ping` every 25 seconds, and a notice after every write of the board that ends well (`board.layout-updated`, `board.actor-moved`, `board.actor-faced`, `board.movement-set`) with `{gameId, at, by, client, entity, summary: {actorId}}`. It carries no layout: the client loads the board again. `client` echoes the `X-RMU-Client` header of the write. The stream ends when the game is deleted and when its token expires; the streams live in the memory of the process.

A user with `game.access: "manage"` can `PATCH` the same URL with any layout field and the version returned when loading the board. A supplied layout field replaces that entire field. An omitted field retains its value and an empty array clears the corresponding positions or scenery. A stale version returns `409 version-conflict`. The response contains the saved board.

Swagger UI is at `/api-docs` and the OpenAPI JSON is at `/api-spec`. The JWT-protected `/v1/info` serves the package name and version. Public `/v1/health` checks MongoDB and process memory.

## Project layout and checks

The NestJS project follows the Core API template with TypeScript ESM, SWC and CQRS. `src/modules/boards` contains the domain aggregate, command and query handlers, Mongo and Tactical adapters, and HTTP DTOs. `src/modules/shared` contains the JWT and HTTP infrastructure.

```sh
make check
pnpm test:cov
pnpm build
```

When a tactical game is deleted, Tactical publishes `internal.rmu-tactical.game.deleted.v1` and this service deletes the board of that game (workspace spec 108). It only consumes; a game without a board and an event delivered twice are not errors. Boards left behind by a lost event are removed with migration `088` of `rmu-platform`.

The end-to-end suite runs against a local test JWKS, a simulated Tactical HTTP server and a disposable MongoDB instance. Commits use Conventional Commits. The release workflow follows the other APIs with `make create-release` from `develop`.
