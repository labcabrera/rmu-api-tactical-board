import { Inject, Logger } from '@nestjs/common';
import { CommandHandler, type ICommandHandler } from '@nestjs/cqrs';
import { BOARD_REPOSITORY, type BoardRepository } from '../../ports/board-repository.port.js';
import { DeleteBoardByGameIdCommand } from '../commands/delete-board-by-game-id.command.js';

/**
 * Deletes the board of a tactical game that no longer exists. No permission is checked and Tactical is not asked: the
 * command comes from its own event. A game that never had a board, or an event delivered twice, is not an error.
 */
@CommandHandler(DeleteBoardByGameIdCommand)
export class DeleteBoardByGameIdHandler implements ICommandHandler<DeleteBoardByGameIdCommand, boolean> {
  private readonly logger = new Logger(DeleteBoardByGameIdHandler.name);

  constructor(@Inject(BOARD_REPOSITORY) private readonly repository: BoardRepository) {}

  async execute({ gameId }: DeleteBoardByGameIdCommand): Promise<boolean> {
    const deleted = await this.repository.deleteByGameId(gameId);
    this.logger.log(deleted ? `Board of game ${gameId} deleted` : `Game ${gameId} had no board`);
    return deleted;
  }
}
