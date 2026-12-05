import { Inject, Injectable } from '@nestjs/common';
import { CommandHandler, type ICommandHandler } from '@nestjs/cqrs';
import { ConflictError, ForbiddenError, NotFoundError } from '../../../../shared/domain/errors/errors.js';
import type { TacticalBoard } from '../../../domain/aggregates/tactical-board.js';
import { BOARD_REPOSITORY, type BoardRepository } from '../../ports/board-repository.port.js';
import { TACTICAL_GAME, type TacticalGamePort } from '../../ports/tactical-game.port.js';
import { type BoardView, boardView } from '../board-view.js';
import {
  PlaceBoardMovementCommand,
  RemoveBoardMovementCommand,
  SetActorFacingCommand,
  SetBoardMovementCommand,
} from '../commands/board-movement.commands.js';

/** Two participants moving different tokens write the same document: the loser reads it again and applies its change. */
const ATTEMPTS = 5;

/**
 * Applies a movement change to the stored board (workspace spec 106). Unlike the layout, it takes no version from the
 * client: any participant who acts in the game moves tokens (decision 2), and they must not get in each other's way.
 */
@Injectable()
export class BoardMovementWriter {
  constructor(
    @Inject(BOARD_REPOSITORY) private readonly boards: BoardRepository,
    @Inject(TACTICAL_GAME) private readonly tactical: TacticalGamePort,
  ) {}

  async apply(gameId: string, token: string, change: (board: TacticalBoard, actorIds: ReadonlySet<string>) => void): Promise<BoardView> {
    const game = await this.tactical.getGame(gameId, token);
    if (game.access === 'read') throw new ForbiddenError('Acting in the game is required to move on its board');
    const actorIds = new Set(game.actors.map(actor => actor.id));
    for (let attempt = 1; ; attempt++) {
      const board = await this.boards.findByGameId(gameId);
      if (!board) throw new NotFoundError('Tactical board', gameId);
      change(board, actorIds);
      try {
        if (board.hasChanges()) await this.boards.update(board);
        return boardView(board, actorIds);
      } catch (error) {
        if (!(error instanceof ConflictError) || error.code !== 'version-conflict' || attempt >= ATTEMPTS) throw error;
      }
    }
  }
}

@CommandHandler(SetBoardMovementCommand)
export class SetBoardMovementHandler implements ICommandHandler<SetBoardMovementCommand> {
  constructor(private readonly writer: BoardMovementWriter) {}

  execute({ gameId, token, target }: SetBoardMovementCommand) {
    return this.writer.apply(gameId, token, (board, actorIds) => board.setMovement(target, actorIds));
  }
}

@CommandHandler(PlaceBoardMovementCommand)
export class PlaceBoardMovementHandler implements ICommandHandler<PlaceBoardMovementCommand> {
  constructor(private readonly writer: BoardMovementWriter) {}

  execute({ gameId, token, actionId, to }: PlaceBoardMovementCommand) {
    return this.writer.apply(gameId, token, board => board.placeMovement(actionId, to));
  }
}

/** Turning a token is, like moving it, something any participant who acts in the game does. */
@CommandHandler(SetActorFacingCommand)
export class SetActorFacingHandler implements ICommandHandler<SetActorFacingCommand> {
  constructor(private readonly writer: BoardMovementWriter) {}

  execute({ gameId, token, actorId, facing }: SetActorFacingCommand) {
    return this.writer.apply(gameId, token, (board, actorIds) => board.setFacing(actorId, facing, actorIds));
  }
}

@CommandHandler(RemoveBoardMovementCommand)
export class RemoveBoardMovementHandler implements ICommandHandler<RemoveBoardMovementCommand> {
  constructor(private readonly writer: BoardMovementWriter) {}

  execute({ gameId, token, actionId }: RemoveBoardMovementCommand) {
    return this.writer.apply(gameId, token, board => board.removeMovement(actionId));
  }
}
