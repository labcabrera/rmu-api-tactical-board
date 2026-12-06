# Persistence

This document describes how rmu-api-tactical-board stores its data. It is intended for developers and for whoever administers the database.

## Database

MongoDB, reached through Mongoose with the connection string of `RMU_MONGO_TACTICAL_BOARD_URI`. Locally it is the `rmu-mongo` container started from rmu-platform. The end-to-end tests use an in-memory server.

## Schema ownership

The service owns the `rmu-tactical-board` database. No other application reads or writes it: the board is reached through the REST API.

## Data model

One collection, `boards`, with one document per tactical game. `gameId` has a unique index.

| Field | Content |
| --- | --- |
| `gameId` | Identifier of the tactical game in rmu-api-tactical. |
| `version` | Number of the last write, starting at 1. |
| `dimensions` | Width, height and side of a grid square, in feet. |
| `actorPositions` | For each actor on the board, its position and, once known, where it faces in degrees. |
| `scenery` | Pieces of scenery: an id, a kind of the client catalog, a position, a scale and a rotation. |
| `movements` | Movement actions of the round: the action and its actor, the round, where the actor was, where it means to go and where it ended. |

Nothing of the game is copied: its name, actors and permissions are read from rmu-api-tactical on every request. A game has no document until the layout of its board is changed for the first time.

Writes use optimistic concurrency: an update is applied only while the stored `version` is still the one that was loaded, and each write adds one to it. Two first writes of the same board collide on the unique index, and the loser gets `409` `version-conflict`.

## Migrations

The service runs no migrations at start-up. Mongoose creates the collection and its index. Changes to stored documents are scripts applied with `make mongo-migrate` of rmu-platform, which records the ones already run.

## Data retention

A board is kept until its game is deleted in rmu-api-tactical, whose event deletes it. There is no scheduled purge. A board whose event was lost stays stored until a migration script of rmu-platform removes it.
