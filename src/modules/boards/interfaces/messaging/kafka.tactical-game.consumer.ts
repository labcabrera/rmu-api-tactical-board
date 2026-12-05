import { Controller, Inject, Logger } from '@nestjs/common';
import { CommandBus } from '@nestjs/cqrs';
import { Ctx, EventPattern, KafkaContext, Payload } from '@nestjs/microservices';
import { GAME_NOTIFIER, type GameNotifier } from '../../../shared/application/ports/game-notifier.port.js';
import { DeleteBoardByGameIdCommand } from '../../application/cqrs/commands/delete-board-by-game-id.command.js';

export const TACTICAL_GAME_DELETED_TOPIC = 'internal.rmu-tactical.game.deleted.v1';

type TacticalGameEvent = { data?: { id?: unknown } } | null | undefined;

/** Events of rmu-api-tactical about its games (workspace spec 108). */
@Controller()
export class TacticalGameKafkaConsumer {
  private readonly logger = new Logger(TacticalGameKafkaConsumer.name);

  constructor(
    private readonly commandBus: CommandBus,
    @Inject(GAME_NOTIFIER) private readonly notifier: GameNotifier,
  ) {}

  /**
   * A deleted game takes its board with it. A message without the id of the game is dropped, since delivering it again
   * would not mend it; a failure of the database is thrown, so the message is not committed and comes back.
   */
  @EventPattern<string>(TACTICAL_GAME_DELETED_TOPIC)
  async handleGameDeleted(@Payload() event: TacticalGameEvent, @Ctx() context: KafkaContext): Promise<void> {
    const gameId = event?.data?.id;
    if (typeof gameId !== 'string' || gameId === '') {
      this.logger.warn(`Dropped a message of ${context.getTopic()} without the id of the game`);
      return;
    }
    await this.commandBus.execute(new DeleteBoardByGameIdCommand(gameId));
    // Workspace spec 111: nobody is left to tell.
    this.notifier.close(gameId);
  }
}
