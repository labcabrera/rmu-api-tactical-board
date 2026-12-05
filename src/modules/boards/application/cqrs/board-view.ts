import type { BoardLayout, BoardMovement, TacticalBoard } from '../../domain/aggregates/tactical-board.js';

export type BoardView = BoardLayout & { gameId: string; version: number; movements: BoardMovement[] };

export function boardView(board: TacticalBoard, actorIds: ReadonlySet<string>): BoardView {
  return { gameId: board.id, version: board.version, ...board.layoutFor(actorIds), movements: board.movementsFor(actorIds) };
}
