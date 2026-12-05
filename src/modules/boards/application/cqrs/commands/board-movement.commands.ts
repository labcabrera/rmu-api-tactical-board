import { Command } from '@nestjs/cqrs';
import type { MovementTarget, Point } from '../../../domain/aggregates/tactical-board.js';
import type { BoardView } from '../board-view.js';

/** Sets or changes the destination of a movement action that is not placed yet (workspace spec 106). */
export class SetBoardMovementCommand extends Command<BoardView> {
  constructor(
    readonly gameId: string,
    readonly token: string,
    readonly target: MovementTarget,
  ) {
    super();
  }
}

/** Ends a resolved movement at a point and takes its actor there. */
export class PlaceBoardMovementCommand extends Command<BoardView> {
  constructor(
    readonly gameId: string,
    readonly token: string,
    readonly actionId: string,
    readonly to: Point,
  ) {
    super();
  }
}

/** Removes a movement from the board; a placed one takes its actor back. */
export class RemoveBoardMovementCommand extends Command<BoardView> {
  constructor(
    readonly gameId: string,
    readonly token: string,
    readonly actionId: string,
  ) {
    super();
  }
}
