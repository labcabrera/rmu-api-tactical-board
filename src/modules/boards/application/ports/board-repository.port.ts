import type { TacticalBoard } from '../../domain/aggregates/tactical-board.js';

export const BOARD_REPOSITORY = Symbol('BOARD_REPOSITORY');

export interface BoardRepository {
  findByGameId(gameId: string): Promise<TacticalBoard | null>;
  create(board: TacticalBoard): Promise<void>;
  update(board: TacticalBoard): Promise<void>;
  /** True when the game had a board. */
  deleteByGameId(gameId: string): Promise<boolean>;
}
