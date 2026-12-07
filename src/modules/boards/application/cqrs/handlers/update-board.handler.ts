import { Inject } from '@nestjs/common';
import { CommandHandler, type ICommandHandler } from '@nestjs/cqrs';
import { ForbiddenError } from '../../../../shared/domain/errors/errors.js';
import { TacticalBoard } from '../../../domain/aggregates/tactical-board.js';
import { BOARD_REPOSITORY, type BoardRepository } from '../../ports/board-repository.port.js';
import { TACTICAL_GAME, type TacticalGamePort } from '../../ports/tactical-game.port.js';
import { boardView } from '../board-view.js';
import { UpdateBoardCommand } from '../commands/update-board.command.js';

@CommandHandler(UpdateBoardCommand)
export class UpdateBoardHandler implements ICommandHandler<UpdateBoardCommand> {
  constructor(
    @Inject(BOARD_REPOSITORY) private readonly boards: BoardRepository,
    @Inject(TACTICAL_GAME) private readonly tactical: TacticalGamePort,
  ) {}

  async execute({ gameId, token, update }: UpdateBoardCommand) {
    const game = await this.tactical.getGame(gameId, token);
    if (game.access !== 'manage') throw new ForbiddenError('Managing the game is required to edit its board');

    const stored = await this.boards.findByGameId(gameId);
    const board = stored ?? TacticalBoard.initial(gameId);
    const actorIds = new Set(game.actors.map(actor => actor.id));
    board.update(update, actorIds);
    if (board.hasChanges()) {
      if (stored) await this.boards.update(board);
      else await this.boards.create(board);
    }
    return boardView(board, actorIds);
  }
}
