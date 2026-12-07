import { Query } from '@nestjs/cqrs';
import type { TacticalGame } from '../../ports/tactical-game.port.js';
import type { BoardView } from '../board-view.js';

export class GetBoardQuery extends Query<{ game: TacticalGame; board: BoardView }> {
  constructor(
    readonly gameId: string,
    readonly token: string,
  ) {
    super();
  }
}
