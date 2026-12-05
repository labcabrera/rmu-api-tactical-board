import { ValidationPipe } from '@nestjs/common';
import { UpdateBoardCommand } from '../../src/modules/boards/application/cqrs/commands/update-board.command.js';
import { GetBoardHandler } from '../../src/modules/boards/application/cqrs/handlers/get-board.handler.js';
import { UpdateBoardHandler } from '../../src/modules/boards/application/cqrs/handlers/update-board.handler.js';
import { GetBoardQuery } from '../../src/modules/boards/application/cqrs/queries/get-board.query.js';
import type { BoardRepository } from '../../src/modules/boards/application/ports/board-repository.port.js';
import type { TacticalGame, TacticalGamePort } from '../../src/modules/boards/application/ports/tactical-game.port.js';
import type { TacticalBoard } from '../../src/modules/boards/domain/aggregates/tactical-board.js';
import { BoardParamsDto, UpdateBoardDto } from '../../src/modules/boards/interfaces/http/dto/board.dto.js';

describe('board workflow', () => {
  const token = 'caller-token';
  const position = { actorId: 'actor', position: { x: 30, y: 1.5 } };
  const game: TacticalGame = {
    id: 'game',
    name: 'Test game',
    status: 'created',
    round: 0,
    phase: 'not_started',
    access: 'manage',
    actors: [{ id: 'actor', name: 'Character', type: 'character', faction: { id: 'team', name: 'Team' } }],
  };

  function setup() {
    let board: TacticalBoard | null = null;
    const findByGameId = vi.fn<BoardRepository['findByGameId']>(() => Promise.resolve(board));
    const create = vi.fn<BoardRepository['create']>(value => {
      board = value.restoreVersion(1);
      return Promise.resolve();
    });
    const update = vi.fn<BoardRepository['update']>(value => {
      board = value.restoreVersion(value.version + 1);
      return Promise.resolve();
    });
    const deleteByGameId = vi.fn<BoardRepository['deleteByGameId']>(() => {
      const had = board !== null;
      board = null;
      return Promise.resolve(had);
    });
    const repository = { findByGameId, create, update, deleteByGameId };
    const getGame = vi.fn<TacticalGamePort['getGame']>().mockResolvedValue(game);
    const tactical = { getGame };
    return {
      get: new GetBoardHandler(repository, tactical),
      patch: new UpdateBoardHandler(repository, tactical),
      repository,
      getGame,
    };
  }

  it('creates only on change and returns the authorized, current projection', async () => {
    const { get, patch, repository, getGame } = setup();
    await expect(get.execute(new GetBoardQuery('game', token))).resolves.toMatchObject({ board: { version: 0 } });
    expect(repository.create).not.toHaveBeenCalled();
    await expect(patch.execute(new UpdateBoardCommand('game', token, { actorPositions: [position] }))).resolves.toMatchObject({
      version: 1,
      actorPositions: [position],
    });

    getGame.mockResolvedValue({ ...game, name: 'New name', actors: [] });
    await expect(get.execute(new GetBoardQuery('game', token))).resolves.toMatchObject({
      game: { name: 'New name' },
      board: { actorPositions: [], version: 1 },
    });
    const clean = new UpdateBoardCommand('game', token, { scenery: [] });
    await expect(patch.execute(clean)).resolves.toMatchObject({ version: 2, actorPositions: [] });
    await expect(patch.execute(clean)).resolves.toMatchObject({ version: 2 });
    expect(repository.update).toHaveBeenCalledTimes(1);
    expect(getGame).toHaveBeenLastCalledWith('game', token);
  });

  it('authorizes before looking up the stored board', async () => {
    const { get, patch, repository, getGame } = setup();
    getGame.mockRejectedValueOnce(new Error('Tactical unavailable'));
    await expect(get.execute(new GetBoardQuery('game', token))).rejects.toThrow('Tactical unavailable');

    getGame.mockResolvedValue({ ...game, access: 'act' });
    await expect(patch.execute(new UpdateBoardCommand('game', token, { scenery: [] }))).rejects.toMatchObject({ code: 'forbidden' });
    expect(repository.findByGameId).not.toHaveBeenCalled();
  });
});

describe('board request validation', () => {
  const pipe = new ValidationPipe({ transform: true, whitelist: true });
  const body = (input: unknown) => pipe.transform(input, { type: 'body', metatype: UpdateBoardDto });

  it('retains the declared fields and rejects invalid nested values', async () => {
    await expect(
      body({ version: 0, actorPositions: [{ actorId: 'actor', position: { x: 2, y: 3 } }], gameId: 'ignored' }),
    ).resolves.toEqual(expect.objectContaining({ version: 0, actorPositions: [{ actorId: 'actor', position: { x: 2, y: 3 } }] }));
    await expect(body({ gameId: 'ignored' })).resolves.not.toHaveProperty('gameId');
    await expect(body({ dimensions: null })).rejects.toThrow('Bad Request');
    await expect(body({ scenery: [null] })).rejects.toThrow('Bad Request');
    await expect(body({ actorPositions: [{ actorId: 'actor', position: { x: '2', y: 3 } }] })).rejects.toThrow('Bad Request');
    await expect(body({ actorPositions: [{ actorId: 'actor', position: [] }] })).rejects.toThrow('Bad Request');
  });

  it.each(['..', '.', 'a/b', ' '])('rejects invalid game id %j', async gameId => {
    await expect(pipe.transform({ gameId }, { type: 'param', metatype: BoardParamsDto })).rejects.toThrow('Bad Request');
  });
});
