# Messaging

This document describes the Kafka topics rmu-api-tactical-board consumes. It is intended for developers of the service and of the services that exchange events with it.

## Overview

The service only consumes: it reads the deleted games of rmu-api-tactical to delete their boards, and publishes nothing. There is no AsyncAPI contract for the topic yet.

The consumer connects when the service starts, and the service does not start without the broker.

These events are apart from the live notices the browsers receive, which are a server-sent stream of the REST API and do not go through Kafka.

## Produced topics

Not applicable. The service produces no events.

## Consumed topics

The consumer group is the value of `RMU_KAFKA_CONSUMER_GROUP_ID`, `rmu-api-tactical-board-consumer` by default.

| Topic | Consumer group | Schema | Purpose |
| --- | --- | --- | --- |
| `internal.rmu-tactical.game.deleted.v1` | `rmu-api-tactical-board-consumer` | JSON, the event envelope of rmu-api-tactical; only `data.id` is read | Deletes the board of the deleted game and ends its streams of notices. |

## Delivery and ordering

Each event is handled on its own, so their order does not matter. Deleting can be repeated: a game that never had a board and an event delivered twice are not errors.

## Error handling

The service defines no dead letter topics and no retry topics. A message without the id of the game is logged and dropped, since delivering it again would not mend it. A failure of the database is thrown, so the message is not acknowledged and is delivered again.
