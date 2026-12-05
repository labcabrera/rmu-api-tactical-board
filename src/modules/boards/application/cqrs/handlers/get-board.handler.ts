import { Inject } from '@nestjs/common';
import { type IQueryHandler, QueryHandler } from '@nestjs/cqrs';
import { TacticalBoard } from '../../../domain/aggregates/tactical-board.js';
import { BOARD_REPOSITORY, type BoardRepository } from '../../ports/board-repository.port.js';
import { TACTICAL_GAME, type TacticalGamePort } from '../../ports/tactical-game.port.js';
import { boardView } from '../board-view.js';
import { GetBoardQuery } from '../queries/get-board.query.js';

@QueryHandler(GetBoardQuery)
export class GetBoardHandler implements IQueryHandler<GetBoardQuery> {
  constructor(
    @Inject(BOARD_REPOSITORY) private readonly boards: BoardRepository,
    @Inject(TACTICAL_GAME) private readonly tactical: TacticalGamePort,
  ) {}

  async execute({ gameId, token }: GetBoardQuery) {
    const game = await this.tactical.getGame(gameId, token);
    const board = (await this.boards.findByGameId(gameId)) ?? TacticalBoard.initial(gameId);
    return { game, board: boardView(board, new Set(game.actors.map(actor => actor.id))) };
  }
}
