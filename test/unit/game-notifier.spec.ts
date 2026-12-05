import { firstValueFrom, take, toArray } from 'rxjs';
import type { GameNotice } from '../../src/modules/shared/application/ports/game-notifier.port.js';
import { InMemoryGameNotifier } from '../../src/modules/shared/infrastructure/live/in-memory-game-notifier.js';
import { tokenLifetimeMs } from '../../src/modules/shared/interfaces/http/token-lifetime.js';

describe('InMemoryGameNotifier', () => {
  const notice = (gameId: string, event = 'board.layout-updated'): GameNotice => ({
    event,
    gameId,
    at: '2026-12-06T10:00:00.000Z',
    by: { userId: 'u', name: 'ana' },
    client: null,
    entity: { kind: 'board', id: gameId },
    summary: {},
  });

  it('sends the notices of a game to its streams only, numbered, after saying it is ready', async () => {
    const notifier = new InMemoryGameNotifier();
    const received = firstValueFrom(notifier.stream('g1').pipe(take(3), toArray()));
    const other = firstValueFrom(notifier.stream('g2').pipe(take(2), toArray()));
    notifier.notify(notice('g1'));
    notifier.notify(notice('g2', 'board.actor-faced'));
    notifier.notify(notice('g1', 'board.actor-moved'));
    expect((await received).map(message => [message.id, message.type])).toEqual([
      [undefined, 'ready'],
      ['1', 'board.layout-updated'],
      ['2', 'board.actor-moved'],
    ]);
    expect((await other)[1]).toMatchObject({ id: '1', type: 'board.actor-faced' });
    // Nobody listens any more.
    expect(notifier.listeners('g1')).toBe(0);
    expect(() => notifier.notify(notice('g1'))).not.toThrow();
  });

  it('ends the streams of a game that is closed', async () => {
    const notifier = new InMemoryGameNotifier();
    const all = firstValueFrom(notifier.stream('g1').pipe(toArray()));
    notifier.close('g1');
    expect((await all).map(message => message.type)).toEqual(['ready']);
  });

  it('beats while nothing happens', () => {
    vi.useFakeTimers();
    try {
      const notifier = new InMemoryGameNotifier();
      const types: string[] = [];
      const subscription = notifier.stream('g1').subscribe(message => types.push(message.type));
      vi.advanceTimersByTime(51_000);
      subscription.unsubscribe();
      expect(types).toEqual(['ready', 'ping', 'ping']);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('tokenLifetimeMs', () => {
  const token = (payload: object) => `Bearer x.${Buffer.from(JSON.stringify(payload)).toString('base64url')}.y`;

  it('reads the expiry of the token', () => {
    expect(tokenLifetimeMs(token({ exp: 1_000 }), 400_000)).toBe(600_000);
    expect(tokenLifetimeMs(token({ exp: 1 }), 400_000)).toBe(0);
    expect(tokenLifetimeMs(token({}))).toBe(30 * 60_000);
    expect(tokenLifetimeMs(undefined)).toBe(30 * 60_000);
    expect(tokenLifetimeMs('Bearer nonsense')).toBe(30 * 60_000);
  });
});
