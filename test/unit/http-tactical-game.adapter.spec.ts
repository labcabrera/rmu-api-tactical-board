import { ConfigService } from '@nestjs/config';
import { HttpTacticalGameAdapter } from '../../src/modules/boards/infrastructure/http/http-tactical-game.adapter.js';
import { HttpClient } from '../../src/modules/shared/infrastructure/http/http-client.js';

describe('Tactical HTTP adapter', () => {
  const config = new ConfigService({ RMU_API_TACTICAL_URI: 'http://tactical:3003/v1/', RMU_HTTP_TIMEOUT_MS: 1 });
  const tactical = new HttpTacticalGameAdapter(new HttpClient(config), config);
  const game = {
    id: 'my game',
    name: 'Board test',
    status: 'created',
    round: 0,
    phase: 'not_started',
    access: 'read',
    actors: [{ id: 'npc-1', name: 'Wolf', type: 'npc', faction: { id: 'pack', name: 'Wolves' } }],
  };
  const load = () => tactical.getGame(game.id, 'caller');

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('uses the caller token, encodes the id and projects only the public fields', async () => {
    const [actor] = game.actors;
    const fetch = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      Response.json({
        ...game,
        owner: 'other-user',
        actors: [{ ...actor, owner: 'other-user', faction: { ...actor.faction, extra: true } }],
      }),
    );

    await expect(load()).resolves.toEqual(game);
    const [url, options] = fetch.mock.calls[0];
    expect(url).toEqual(new URL('http://tactical:3003/v1/tactical-games/my%20game'));
    expect(options).toMatchObject({ headers: { Authorization: 'Bearer caller' }, redirect: 'manual' });
  });

  it.each([
    [401, 'unauthorized'],
    [403, 'forbidden'],
    [404, 'not-found'],
    [302, 'bad-gateway'],
    [500, 'bad-gateway'],
  ])('maps HTTP %s to %s', async (status, code) => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null, { status }));
    await expect(load()).rejects.toMatchObject({ code });
  });

  it.each([{ ...game, id: 'other' }, { ...game, access: 'unknown' }, { ...game, actors: [game.actors[0], game.actors[0]] }, null])(
    'rejects invalid game data %j',
    async body => {
      vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json(body));
      await expect(load()).rejects.toMatchObject({ code: 'bad-gateway' });
    },
  );

  it('maps malformed JSON and network failures to 502', async () => {
    const fetch = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response('invalid json')).mockRejectedValue(new Error('network'));
    await expect(load()).rejects.toMatchObject({ statusCode: 502 });
    await expect(load()).rejects.toMatchObject({ statusCode: 502 });
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('maps a timed-out response body to 504', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation((_url, options) => {
      const stream = new ReadableStream({
        start(controller) {
          options?.signal?.addEventListener('abort', () => controller.error(new Error('timeout')), { once: true });
        },
      });
      return Promise.resolve(new Response(stream));
    });
    await expect(load()).rejects.toMatchObject({ code: 'upstream-timeout', statusCode: 504 });
  });
});
