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

describe('board movements', () => {
  const ids = new Set(['a', 'b']);
  const target = { actionId: 'move-1', actorId: 'a', round: 2, destination: { x: 60, y: 10 } };

  function placedBoard() {
    const board = TacticalBoard.initial('game');
    board.update(
      {
        actorPositions: [
          { actorId: 'a', position: { x: 10, y: 10 } },
          { actorId: 'b', position: { x: 20, y: 20 } },
        ],
      },
      ids,
    );
    return board;
  }

  it('starts at the actor, ends where it is placed and goes back when removed', () => {
    const board = placedBoard();
    board.setMovement(target, ids);
    expect(board.movementsFor(ids)).toEqual([{ ...target, from: { x: 10, y: 10 }, to: null }]);
    expect(board.layoutFor(ids).actorPositions[0].position).toEqual({ x: 10, y: 10 });

    board.setMovement({ ...target, destination: { x: 40, y: 10 } }, ids);
    expect(board.movementsFor(ids)).toHaveLength(1);

    board.placeMovement('move-1', { x: 35, y: 10 });
    expect(board.movementsFor(ids)[0].to).toEqual({ x: 35, y: 10 });
    expect(board.layoutFor(ids).actorPositions).toEqual([
      // It moved to the right: it faces that way.
      { actorId: 'a', position: { x: 35, y: 10 }, facing: 0 },
      { actorId: 'b', position: { x: 20, y: 20 } },
    ]);
    expect(() => board.placeMovement('move-1', { x: 1, y: 1 })).toThrow('already placed');
    expect(() => board.setMovement(target, ids)).toThrow('already placed');

    board.removeMovement('move-1');
    expect(board.movementsFor(ids)).toEqual([]);
    expect(board.layoutFor(ids).actorPositions[0].position).toEqual({ x: 10, y: 10 });
  });

  it('turns an actor, keeps where it faces through a layout update and turns it the way it moves', () => {
    const board = placedBoard();
    board.setFacing('a', 450, ids);
    expect(board.layoutFor(ids).actorPositions[0]).toEqual({ actorId: 'a', position: { x: 10, y: 10 }, facing: 90 });
    board.setFacing('b', -90, ids);
    expect(board.layoutFor(ids).actorPositions[1].facing).toBe(270);

    // The editor moves the token and says nothing of where it faces.
    board.update({ actorPositions: [{ actorId: 'a', position: { x: 12, y: 10 } }] }, ids);
    expect(board.layoutFor(ids).actorPositions).toEqual([{ actorId: 'a', position: { x: 12, y: 10 }, facing: 90 }]);

    board.setMovement({ ...target, destination: { x: 12, y: 60 } }, ids);
    board.placeMovement('move-1', { x: 12, y: 30 });
    expect(board.layoutFor(ids).actorPositions[0].facing).toBe(90);
    board.setMovement({ ...target, actionId: 'move-2', destination: { x: 2, y: 30 } }, ids);
    board.placeMovement('move-2', { x: 2, y: 30 });
    expect(board.layoutFor(ids).actorPositions[0].facing).toBe(180);
    // A movement that covers no ground turns nobody.
    board.setMovement({ ...target, actionId: 'move-3' }, ids);
    board.placeMovement('move-3', { x: 2, y: 30 });
    expect(board.layoutFor(ids).actorPositions[0].facing).toBe(180);
  });

  it('rejects a facing for an actor that is not on the board or in the game', () => {
    const board = placedBoard();
    expect(() => board.setFacing('ghost', 10, ids)).toThrow('does not belong');
    expect(() => board.setFacing('a', Number.NaN, ids)).toThrow('Invalid facing');
    const empty = TacticalBoard.initial('game');
    expect(() => empty.setFacing('a', 10, ids)).toThrow('not on the board');
  });

  it('drops the movements of earlier rounds and keeps them through a layout update', () => {
    const board = placedBoard();
    board.setMovement(target, ids);
    board.update({ scenery: [] }, ids);
    expect(board.movementsFor(ids)).toHaveLength(1);
    board.setMovement({ actionId: 'move-2', actorId: 'b', round: 3, destination: { x: 1, y: 1 } }, ids);
    expect(board.movementsFor(ids).map(movement => movement.actionId)).toEqual(['move-2']);
    expect(board.movementsFor(new Set(['a']))).toEqual([]);
  });

  it('rejects movements that do not fit the board or the game', () => {
    const board = placedBoard();
    expect(() => board.setMovement({ ...target, actorId: 'other' }, ids)).toThrow('does not belong');
    expect(() => board.setMovement({ ...target, destination: { x: 501, y: 1 } }, ids)).toThrow('outside the board');
    expect(() => TacticalBoard.initial('game').setMovement(target, ids)).toThrow('not on the board');
    expect(() => board.placeMovement('missing', { x: 1, y: 1 })).toThrow('not found');
    expect(() => board.removeMovement('missing')).toThrow('not found');
    board.setMovement(target, ids);
    expect(() => board.setMovement({ ...target, actorId: 'b' }, ids)).toThrow('another actor');
    expect(() => board.placeMovement('move-1', { x: -1, y: 1 })).toThrow('outside the board');
  });
});
