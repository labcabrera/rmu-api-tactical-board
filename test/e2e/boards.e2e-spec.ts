import { createServer } from 'node:http';
import type { KafkaContext } from '@nestjs/microservices';
import {
  TACTICAL_GAME_DELETED_TOPIC,
  TacticalGameKafkaConsumer,
} from '../../src/modules/boards/interfaces/messaging/kafka.tactical-game.consumer.js';
import type { AddressInfo } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';
import { getConnectionToken } from '@nestjs/mongoose';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { MongoMemoryServer } from 'mongodb-memory-server';
import type { Connection } from 'mongoose';
import request from 'supertest';
import { configureHttp } from '../../src/bootstrap/http.js';
import { configureOpenApi } from '../../src/bootstrap/openapi.js';
import { BOARD_REPOSITORY, type BoardRepository } from '../../src/modules/boards/application/ports/board-repository.port.js';
import { TacticalBoard } from '../../src/modules/boards/domain/aggregates/tactical-board.js';
import type { BoardDocument } from '../../src/modules/boards/infrastructure/persistence/models/board.model.js';
import { AUDIENCE, ISSUER, LocalJwks } from './support/jwks.js';

const actor = {
  id: 'wolf-1',
  npcId: 'wolf',
  name: 'Wolf one',
  type: 'npc',
  faction: { id: 'pack', name: 'Wolf pack' },
  owner: 'other-user',
};
const baseGame = {
  id: 'game',
  name: 'Bridge',
  phase: 'phase_1',
  status: 'in_progress',
  round: 1,
  owner: 'another-user',
  actors: [actor, { ...actor, id: 'wolf-2', name: 'Wolf two' }],
};

const position = { actorId: 'wolf-1', position: { x: 99.5, y: 5 } };
const secondPosition = { actorId: 'wolf-2', position: { x: 160, y: 112 } };
const tree = { id: 'tree-1', kind: 'tree', position: { x: 15, y: 8.5 }, scale: 1.2, rotation: -9 };
const path = '/v1/tactical-boards/game';

describe('Tactical boards HTTP API', () => {
  const jwks = new LocalJwks();
  let mongo: MongoMemoryServer;
  let app: NestExpressApplication;
  let tokens: Record<'read' | 'act' | 'manage', string>;
  let game: typeof baseGame;
  let reply: { status?: number; body?: unknown; raw?: string; delay?: boolean; bodyDelay?: boolean };
  let calls: { url?: string; authorization?: string }[];

  const tactical = createServer((req, res) => {
    calls.push({ url: req.url, authorization: req.headers.authorization });
    const access = Object.entries(tokens).find(([, authorization]) => authorization === req.headers.authorization)?.[0];
    const currentReply = reply;
    const payload = currentReply.raw ?? JSON.stringify(currentReply.body ?? { ...game, access });
    const send = async () => {
      if (currentReply.delay) await delay(1_000);
      if (res.destroyed) return;
      res.writeHead(currentReply.status ?? (access ? 200 : 401), { 'Content-Type': 'application/json' });
      if (currentReply.bodyDelay) {
        res.flushHeaders();
        await delay(1_000);
      }
      res.end(payload);
    };
    void send();
  });

  const agent = () => request(app.getHttpServer());
  const boards = () => app.get<Connection>(getConnectionToken()).collection<BoardDocument>('boards');
  const get = (access: keyof typeof tokens = 'manage') => agent().get(path).set('Authorization', tokens[access]);
  const patch = (body: object, access: keyof typeof tokens = 'manage') =>
    agent().patch(path).set('Authorization', tokens[access]).send(body);

  beforeAll(async () => {
    await jwks.start();
    tokens = {
      read: `Bearer ${jwks.token({ sub: 'reader' })}`,
      act: `Bearer ${jwks.token({ sub: 'player' })}`,
      manage: `Bearer ${jwks.token({ sub: 'manager' })}`,
    };
    await new Promise<void>((resolve, reject) => tactical.once('error', reject).listen(0, '127.0.0.1', resolve));
    mongo = await MongoMemoryServer.create();
    Object.assign(process.env, {
      RMU_MONGO_TACTICAL_BOARD_URI: mongo.getUri('rmu-tactical-board-e2e'),
      RMU_API_TACTICAL_URI: `http://127.0.0.1:${(tactical.address() as AddressInfo).port}/v1/`,
      RMU_HTTP_TIMEOUT_MS: '400',
      RMU_IAM_JWK_URI: jwks.uri,
      RMU_IAM_ISSUER_URI: ISSUER,
      RMU_IAM_AUDIENCE: AUDIENCE,
      RMU_KAFKA_BROKERS: 'localhost:9092',
      RMU_THROTTLE_LIMIT: '0',
      RMU_CORS_ORIGINS: '',
    });
    const { AppModule } = await import('../../src/app.module.js');
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication<NestExpressApplication>({ logger: false });
    configureHttp(app);
    configureOpenApi(app);
    await app.listen(0, '127.0.0.1');
  });

  beforeEach(async () => {
    reply = {};
    game = structuredClone(baseGame);
    calls = [];
    await boards().deleteMany({});
  });

  afterAll(async () => {
    await app?.close();
    await jwks.stop();
    tactical.closeAllConnections();
    await new Promise<void>(resolve => tactical.close(() => resolve()));
    await mongo?.stop();
  });

  it('loads game metadata and the virtual board without inserting a document', async () => {
    for (const access of ['read', 'act', 'manage'] as const) {
      const result = await get(access).expect(200);
      expect(result.body).toEqual({
        game: {
          id: 'game',
          name: 'Bridge',
          phase: 'phase_1',
          status: 'in_progress',
          round: 1,
          access,
          actors: baseGame.actors.map(({ id, name, type, faction }) => ({ id, name, type, faction })),
        },
        board: {
          gameId: 'game',
          version: 0,
          dimensions: { width: 500, height: 350, grid: 5 },
          actorPositions: [],
          scenery: [],
          movements: [],
        },
      });
    }
    expect(calls).toEqual(Object.values(tokens).map(authorization => ({ url: '/v1/tactical-games/game', authorization })));
    expect(await boards().countDocuments()).toBe(0);
    await patch({ scenery: [], version: 0 }).expect(200);
    expect(await boards().countDocuments()).toBe(0);
  });

  it('stores the layout, loads fresh game data and keeps the remaining actor after clearing a token', async () => {
    const dimensions = { width: 180, height: 120, grid: 3 };
    const layout = { dimensions, actorPositions: [position, secondPosition], scenery: [tree] };
    const saved = await patch({ ...layout, version: 0 }).expect(200);
    expect(saved.body).toEqual({ gameId: 'game', version: 1, ...layout, movements: [] });
    const doc = await boards().findOne({ gameId: 'game' });
    expect(doc).toMatchObject({ gameId: 'game', version: 1, ...layout });
    expect(Object.keys(doc ?? {}).sort()).toEqual(['_id', 'actorPositions', 'dimensions', 'gameId', 'movements', 'scenery', 'version']);

    game.name = 'Old bridge';
    const fresh = await get().expect(200);
    expect(fresh.body).toMatchObject({ game: { name: 'Old bridge' }, board: { ...layout, version: 1 } });

    await patch({ actorPositions: [secondPosition], scenery: [], version: 1 }).expect(200);
    const cleared = await get().expect(200);
    expect(cleared.body).toMatchObject({
      game: { actors: [{ id: 'wolf-1' }, { id: 'wolf-2' }] },
      board: { actorPositions: [secondPosition], scenery: [], version: 2 },
    });
    await patch({ actorPositions: [secondPosition], version: 2 }).expect(200);
    expect(await boards().findOne({ gameId: 'game' })).toMatchObject({ version: 2 });
  });

  it('hides old positions on read and removes them from the next successful write', async () => {
    await patch({ actorPositions: [position, secondPosition] }).expect(200);
    game.actors.shift();
    const loaded = await get().expect(200);
    expect(loaded.body).toMatchObject({ board: { actorPositions: [secondPosition], version: 1 } });
    expect(await boards().findOne({ gameId: 'game' })).toMatchObject({ actorPositions: [position, secondPosition] });

    await patch({ scenery: [] }).expect(200);
    expect(await boards().findOne({ gameId: 'game' })).toMatchObject({ actorPositions: [secondPosition], version: 2 });
  });

  it('rejects invalid updates without changing the existing board', async () => {
    await patch({ actorPositions: [position] }).expect(200);
    for (const body of [
      {},
      { version: 1 },
      { dimensions: null },
      { scenery: [null] },
      { actorPositions: [{ ...position, position: [] }] },
      { actorPositions: [{ ...position, position: { x: -1, y: 0 } }] },
      { actorPositions: [{ ...position, actorId: 'unknown' }] },
      { actorPositions: [position, position] },
      { dimensions: { width: 90, height: 112, grid: 2 } },
      { scenery: [tree, tree] },
      { scenery: [{ ...tree, scale: -1 }] },
    ]) {
      await patch(body).expect(400);
    }
    expect(await boards().findOne({ gameId: 'game' })).toMatchObject({ version: 1, actorPositions: [position], scenery: [] });
  });

  it('rejects a stale client version and two concurrent writes from the same version', async () => {
    await patch({ scenery: [tree], version: 0 }).expect(200);
    const stale = await patch({ scenery: [], version: 0 }).expect(409);
    expect(stale.body).toMatchObject({ statusCode: 409, code: 'version-conflict', path });

    const concurrent = await Promise.all([
      patch({ actorPositions: [position], version: 1 }),
      patch({ actorPositions: [secondPosition], version: 1 }),
    ]);
    expect(concurrent.map(response => response.status).sort()).toEqual([200, 409]);
    expect(await boards().findOne({ gameId: 'game' })).toMatchObject({ version: 2 });
  });

  it('enforces the unique index and the conditional update even when handlers race in MongoDB', async () => {
    const repository = app.get<BoardRepository>(BOARD_REPOSITORY);
    const actors = new Set(['wolf-1', 'wolf-2']);
    const first = TacticalBoard.initial('game');
    const second = TacticalBoard.initial('game');
    first.update({ actorPositions: [position] }, actors);
    second.update({ actorPositions: [secondPosition] }, actors);
    const create = await Promise.allSettled([repository.create(first), repository.create(second)]);
    expect(create.filter(result => result.status === 'fulfilled')).toHaveLength(1);
    const failed = create.find(result => result.status === 'rejected');
    expect(failed?.reason).toMatchObject({ code: 'version-conflict' });
    expect(await boards().countDocuments({ gameId: 'game' })).toBe(1);

    const earlier = (await repository.findByGameId('game'))!;
    const later = (await repository.findByGameId('game'))!;
    earlier.update({ scenery: [tree] }, actors);
    later.update({ scenery: [{ ...tree, rotation: 10 }] }, actors);
    await repository.update(earlier);
    await expect(repository.update(later)).rejects.toMatchObject({ code: 'version-conflict' });
    expect(await boards().findOne({ gameId: 'game' })).toMatchObject({ scenery: [tree], version: 2 });
  });

  it('requires a valid JWT and manage access for updates', async () => {
    await agent().get(path).expect(401);
    await agent()
      .get(path)
      .set('Authorization', `Bearer ${jwks.token({ sub: 'reader', aud: 'wrong-audience' })}`)
      .expect(401);
    expect(calls).toHaveLength(0);
    for (const access of ['read', 'act'] as const) {
      await patch({ scenery: [tree] }, access).expect(403);
      expect(calls.at(-1)?.authorization).toBe(tokens[access]);
    }
    expect(await boards().countDocuments()).toBe(0);
  });

  it('returns Tactical access and dependency errors for reads and writes even when a board exists', async () => {
    await patch({ scenery: [tree] }).expect(200);
    const cases = [
      { status: 401, code: 'unauthorized' },
      { status: 403, code: 'forbidden' },
      { status: 404, code: 'not-found' },
      { status: 503, code: 'bad-gateway', expected: 502 },
    ];
    for (const { status, code, expected } of cases) {
      reply = { status };
      const loaded = await get().expect(expected ?? status);
      const updated = await patch({ scenery: [] }).expect(expected ?? status);
      expect(loaded.body).toMatchObject({ code, path });
      expect(updated.body).toMatchObject({ code, path });
    }
    reply = { body: { ...game, access: 'admin' } };
    await get().expect(502);
    reply = { body: { ...game, id: 'another-game', access: 'manage' } };
    await patch({ scenery: [] }).expect(502);
    reply = { raw: 'invalid JSON' };
    await get().expect(502);
    reply = { delay: true };
    const timeout = await get().expect(504);
    expect(timeout.body).toMatchObject({ code: 'upstream-timeout' });
    reply = { bodyDelay: true };
    await patch({ scenery: [] }).expect(504);
    expect(await boards().findOne({ gameId: 'game' })).toMatchObject({ scenery: [tree], version: 1 });
  });

  it('sets, places and removes movements for anyone who acts, without a client version', async () => {
    const movements = '/v1/tactical-boards/game/movements';
    const send = (method: 'put' | 'patch' | 'delete', url: string, body?: object, access: keyof typeof tokens = 'act') =>
      agent()[method](url).set('Authorization', tokens[access]).send(body);
    const target = { actorId: 'wolf-1', round: 1, destination: { x: 150, y: 5 } };
    const moves = (response: { body: unknown }) => (response.body as BoardDocument).movements ?? [];

    await send('put', `${movements}/move-1`, target).expect(404);
    await patch({ actorPositions: [position, secondPosition] }).expect(200);
    await send('put', `${movements}/move-1`, target, 'read').expect(403);
    await send('put', `${movements}/move-1`, { ...target, destination: { x: 900, y: 5 } }).expect(400);
    await send('put', `${movements}/move-1`, { ...target, round: -1 }).expect(400);

    // Two participants at once: both changes are stored.
    const [first, second] = await Promise.all([
      send('put', `${movements}/move-1`, target),
      send('put', `${movements}/move-2`, { actorId: 'wolf-2', round: 1, destination: { x: 10, y: 10 } }, 'manage'),
    ]);
    expect([first.status, second.status]).toEqual([200, 200]);
    const loaded = await get('read').expect(200);
    expect((loaded.body as { board: BoardDocument }).board).toMatchObject({ version: 3, movements: [{}, {}] });

    const placed = await send('patch', `${movements}/move-1/place`, { to: { x: 120, y: 5 } }).expect(200);
    expect(moves(placed).find(each => each.actionId === 'move-1')).toEqual({
      actionId: 'move-1',
      ...target,
      from: position.position,
      to: { x: 120, y: 5 },
    });
    // The actor ends where the movement does, facing the way it went.
    expect((placed.body as BoardDocument).actorPositions[0]).toMatchObject({ actorId: 'wolf-1', position: { x: 120, y: 5 } });
    expect((placed.body as BoardDocument).actorPositions[0].facing).toEqual(expect.any(Number));
    await send('patch', `${movements}/move-1/place`, { to: { x: 1, y: 5 } }).expect(409);
    await send('patch', `${movements}/move-9/place`, { to: { x: 1, y: 5 } }).expect(404);

    const removed = await send('delete', `${movements}/move-1`).expect(200);
    expect((removed.body as BoardDocument).actorPositions[0]).toMatchObject(position);

    // Anyone who acts turns a token; readers do not.
    const facing = '/v1/tactical-boards/game/actors/wolf-1/facing';
    await send('put', facing, { facing: 45 }, 'read').expect(403);
    await send('put', facing, { facing: 'north' }).expect(400);
    await send('put', '/v1/tactical-boards/game/actors/nobody/facing', { facing: 45 }).expect(400);
    const turned = await send('put', facing, { facing: 405 }).expect(200);
    expect((turned.body as BoardDocument).actorPositions[0]).toEqual({ ...position, facing: 45 });
    expect(await boards().findOne({ gameId: 'game' })).toMatchObject({ actorPositions: [{ actorId: 'wolf-1', facing: 45 }, {}] });
    expect(moves(removed).map(each => each.actionId)).toEqual(['move-2']);
    // The layout of the manager still needs the current version.
    await patch({ scenery: [], version: 1 }).expect(409);
  });

  it('tells whoever reads the game of the changes of the board, and ends with the game [spec 111]', async () => {
    const address = app.getHttpServer().address() as { port: number };
    const controller = new AbortController();
    const response = await fetch(`http://127.0.0.1:${address.port}/v1/tactical-boards/game/events`, {
      headers: { Authorization: tokens.read },
      signal: controller.signal,
    });
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('text/event-stream');
    const sent: { event: string; data: Record<string, unknown> }[] = [];
    let ended = false;
    const reading = (async () => {
      const decoder = new TextDecoder();
      let buffer = '';
      try {
        for await (const chunk of response.body!) {
          buffer += decoder.decode(chunk as Uint8Array, { stream: true });
          let cut: number;
          while ((cut = buffer.indexOf('\n\n')) >= 0) {
            const lines = buffer.slice(0, cut).split('\n');
            buffer = buffer.slice(cut + 2);
            const field = (name: string) => lines.find(line => line.startsWith(`${name}: `))?.slice(name.length + 2);
            const event = field('event');
            if (event) sent.push({ event, data: JSON.parse(field('data') ?? '{}') as Record<string, unknown> });
          }
        }
      } catch {
        // Aborted by the test.
      }
      ended = true;
    })();
    const until = async (check: () => boolean) => {
      for (let attempt = 0; attempt < 100 && !check(); attempt++) await new Promise(resolve => setTimeout(resolve, 20));
      expect(check()).toBe(true);
    };
    await until(() => sent.some(each => each.event === 'ready'));

    await patch({ actorPositions: [position, secondPosition] }).expect(200);
    await agent()
      .put('/v1/tactical-boards/game/actors/wolf-1/facing')
      .set('Authorization', tokens.act)
      .set('X-RMU-Client', 'tab-7')
      .send({ facing: 90 })
      .expect(200);
    await until(() => sent.some(each => each.event === 'board.actor-faced'));
    expect(sent.map(each => each.event).filter(event => event.startsWith('board.'))).toEqual(['board.layout-updated', 'board.actor-faced']);
    expect(sent.at(-1)?.data).toMatchObject({
      gameId: 'game',
      client: 'tab-7',
      by: { userId: expect.any(String) as string },
      entity: { kind: 'board', id: 'game', version: 2 },
      summary: { actorId: 'wolf-1' },
    });
    // A write that fails tells nobody.
    await agent().put('/v1/tactical-boards/game/actors/nobody/facing').set('Authorization', tokens.act).send({ facing: 1 }).expect(400);

    const context = { getTopic: () => TACTICAL_GAME_DELETED_TOPIC } as KafkaContext;
    await app.get(TacticalGameKafkaConsumer).handleGameDeleted({ data: { id: 'game' } }, context);
    await until(() => ended);
    expect(sent.filter(each => each.event.startsWith('board.'))).toHaveLength(2);
    controller.abort();
    await reading;

    await agent().get('/v1/tactical-boards/game/events').expect(401);
  });

  it('deletes the board of a deleted tactical game and no other [spec 108]', async () => {
    const context = { getTopic: () => TACTICAL_GAME_DELETED_TOPIC } as KafkaContext;
    const consumer = app.get(TacticalGameKafkaConsumer);
    const layout = { dimensions: { width: 100, height: 100, grid: 5 }, actorPositions: [], scenery: [], movements: [], version: 1 };
    await boards().insertMany([
      { gameId: 'game', ...layout },
      { gameId: 'other', ...layout },
    ] as never);

    await consumer.handleGameDeleted({ data: { id: 'game' } }, context);
    expect(await boards().countDocuments({ gameId: 'game' })).toBe(0);
    expect(await boards().countDocuments({ gameId: 'other' })).toBe(1);

    // Delivered again, or a game that never had a board.
    await expect(consumer.handleGameDeleted({ data: { id: 'game' } }, context)).resolves.toBeUndefined();
    await expect(consumer.handleGameDeleted({ data: {} }, context)).resolves.toBeUndefined();
    expect(await boards().countDocuments()).toBe(1);
  });

  // The health check and the info are operational endpoints: they are served, and left out of the contract.
  it('serves the health and info endpoints, and the contract without them', async () => {
    await agent().get('/v1/health').expect(200);
    await agent().get('/v1/info').expect(401);
    const info = await agent().get('/v1/info').set('Authorization', tokens.read).expect(200);
    expect(info.body).toMatchObject({ name: 'rmu-api-tactical-board' });
    const spec = await agent().get('/api-spec').expect(200);
    const document = spec.body as { openapi: string; paths: Record<string, Record<string, { security?: unknown; tags?: string[] }>> };
    expect(document.openapi).toBe('3.1.0');
    expect(document.paths['/v1/health']).toBeUndefined();
    expect(document.paths['/v1/info']).toBeUndefined();
    expect(document).toMatchObject({
      paths: {
        '/v1/tactical-boards/{gameId}': {
          get: { operationId: 'getTacticalBoard', tags: ['Boards'] },
          patch: { operationId: 'updateTacticalBoard' },
        },
        '/v1/tactical-boards/{gameId}/events': {
          get: { responses: { 200: { content: { 'text/event-stream': {} } } } },
        },
      },
    });
    const operations = Object.values(document.paths).flatMap(methods => Object.values(methods));
    expect(operations).toHaveLength(7);
    for (const operation of operations) expect(operation.security).toEqual([{ oauth2: [], 'access-token': [] }]);
  });
});
