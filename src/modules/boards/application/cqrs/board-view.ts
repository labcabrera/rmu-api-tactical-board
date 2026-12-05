import type { BoardLayout, TacticalBoard } from '../../domain/aggregates/tactical-board.js';

export type BoardView = BoardLayout & { gameId: string; version: number };

export function boardView(board: TacticalBoard, actorIds: ReadonlySet<string>): BoardView {
  return { gameId: board.id, version: board.version, ...board.layoutFor(actorIds) };
}
