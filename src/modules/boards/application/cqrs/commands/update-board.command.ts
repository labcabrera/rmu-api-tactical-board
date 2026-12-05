import { Command } from '@nestjs/cqrs';
import type { BoardUpdate } from '../../../domain/aggregates/tactical-board.js';
import type { BoardView } from '../board-view.js';

export class UpdateBoardCommand extends Command<BoardView> {
  constructor(
    readonly gameId: string,
    readonly token: string,
    readonly update: BoardUpdate,
  ) {
    super();
  }
}
