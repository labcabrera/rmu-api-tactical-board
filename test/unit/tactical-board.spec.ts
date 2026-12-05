import { TacticalBoard } from '../../src/modules/boards/domain/aggregates/tactical-board.js';

describe('TacticalBoard', () => {
  const actors = new Set(['actor-1']);

  it('discards removed actors from the view and prunes them on a write', () => {
    const board = TacticalBoard.fromLayout('game', 2, {
      dimensions: { width: 10, height: 10, grid: 2 },
      actorPositions: [
        { actorId: 'actor-1', position: { x: 0, y: 1.5 } },
        { actorId: 'removed', position: { x: 5, y: 4 } },
      ],
      scenery: [],
    });

    expect(board.layoutFor(actors).actorPositions).toEqual([{ actorId: 'actor-1', position: { x: 0, y: 1.5 } }]);
    expect(board.hasChanges()).toBe(false);
    board.update({ scenery: [], version: 2 }, actors);
    expect(board.hasChanges()).toBe(true);
    expect(board.getProps().actorPositions).toEqual(board.layoutFor(actors).actorPositions);
  });

  it('validates the resulting layout before changing the aggregate', () => {
    const board = TacticalBoard.initial('game');
    board.update({ actorPositions: [{ actorId: 'actor-1', position: { x: 160, y: 112 } }] }, actors);
    const previous = board.getProps();

    expect(() => board.update({ dimensions: { width: 159, height: 112, grid: 2 } }, actors)).toThrow('Position is outside');
    expect(board.getProps()).toEqual(previous);
  });

  it.each([
    { width: -1, height: 112, grid: 2 },
    { width: 160, height: 1, grid: 2 },
    { width: 1, height: 112, grid: 2 },
    { width: Infinity, height: 112, grid: 2 },
    { width: 160, height: 112, grid: 0 },
  ])('rejects invalid dimensions %j', dimensions => {
    expect(() => TacticalBoard.initial('game').update({ dimensions }, actors)).toThrow('dimensions');
  });

  it('rejects coordinates and scenery properties outside the domain', () => {
    const board = TacticalBoard.initial('game');
    const tree = { id: 'tree-1', kind: 'tree', scale: 1, rotation: 0, position: { x: 1.5, y: 2 } };
    expect(() => board.update({ scenery: [{ ...tree, position: { x: NaN, y: 1 } }] }, actors)).toThrow('Position');
    expect(() => board.update({ scenery: [{ ...tree, position: { x: 1, y: -1 } }] }, actors)).toThrow('Position');
    expect(() => board.update({ scenery: [{ ...tree, id: ' ' }] }, actors)).toThrow('id and kind');
    expect(() => board.update({ scenery: [{ ...tree, kind: '' }] }, actors)).toThrow('id and kind');
    expect(() => board.update({ scenery: [{ ...tree, scale: 0 }] }, actors)).toThrow('scale or rotation');
    expect(() => board.update({ scenery: [{ ...tree, rotation: Infinity }] }, actors)).toThrow('scale or rotation');
    expect(() => board.update({ scenery: [tree, tree] }, actors)).toThrow('Duplicate scenery id');
    expect(() => board.update({ version: 0 }, actors)).toThrow('At least one layout field');
    expect(board.hasChanges()).toBe(false);
  });
});
