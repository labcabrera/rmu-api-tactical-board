import type { CommandBus } from '@nestjs/cqrs';
import type { KafkaContext } from '@nestjs/microservices';
import { DeleteBoardByGameIdCommand } from '../../src/modules/boards/application/cqrs/commands/delete-board-by-game-id.command.js';
import { DeleteBoardByGameIdHandler } from '../../src/modules/boards/application/cqrs/handlers/delete-board-by-game-id.handler.js';
import type { BoardRepository } from '../../src/modules/boards/application/ports/board-repository.port.js';
import {
  TACTICAL_GAME_DELETED_TOPIC,
  TacticalGameKafkaConsumer,
} from '../../src/modules/boards/interfaces/messaging/kafka.tactical-game.consumer.js';

describe('tactical game deleted', () => {
  const context = { getTopic: () => TACTICAL_GAME_DELETED_TOPIC } as KafkaContext;

  function setup() {
    const execute = vi.fn().mockResolvedValue(true);
    const close = vi.fn();
    const notifier = { close, notify: vi.fn(), stream: vi.fn() };
    return { consumer: new TacticalGameKafkaConsumer({ execute } as unknown as CommandBus, notifier), execute, close };
  }

  it('deletes the board of the game of the event', async () => {
    const { consumer, execute, close } = setup();
    await consumer.handleGameDeleted({ data: { id: 'game-1' } }, context);
    expect(execute).toHaveBeenCalledWith(new DeleteBoardByGameIdCommand('game-1'));
    // Its live streams end with it (workspace spec 111).
    expect(close).toHaveBeenCalledWith('game-1');
  });

  it.each([undefined, null, {}, { data: {} }, { data: { id: 7 } }, { data: { id: '' } }])('drops %j', async event => {
    const { consumer, execute } = setup();
    await expect(consumer.handleGameDeleted(event as never, context)).resolves.toBeUndefined();
    expect(execute).not.toHaveBeenCalled();
  });

  it('lets a failure through, so the message is delivered again', async () => {
    const { consumer, execute } = setup();
    execute.mockRejectedValue(new Error('Mongo down'));
    await expect(consumer.handleGameDeleted({ data: { id: 'game-1' } }, context)).rejects.toThrow('Mongo down');
  });
});

describe('delete board by game id', () => {
  function setup(deleted: boolean) {
    const deleteByGameId = vi.fn<BoardRepository['deleteByGameId']>().mockResolvedValue(deleted);
    return { handler: new DeleteBoardByGameIdHandler({ deleteByGameId } as unknown as BoardRepository), deleteByGameId };
  }

  it('deletes the board of the game', async () => {
    const { handler, deleteByGameId } = setup(true);
    await expect(handler.execute(new DeleteBoardByGameIdCommand('game-1'))).resolves.toBe(true);
    expect(deleteByGameId).toHaveBeenCalledWith('game-1');
  });

  it('accepts a game without a board', async () => {
    await expect(setup(false).handler.execute(new DeleteBoardByGameIdCommand('game-1'))).resolves.toBe(false);
  });
});
