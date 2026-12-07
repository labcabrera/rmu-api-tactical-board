export const TACTICAL_GAME = Symbol('TACTICAL_GAME');

export type TacticalActor = {
  id: string;
  name: string;
  type: 'character' | 'npc';
  faction: { id: string; name: string };
};

export type TacticalGame = {
  id: string;
  name: string;
  status: string;
  round: number;
  phase: string;
  access: 'read' | 'act' | 'manage';
  actors: TacticalActor[];
};

export interface TacticalGamePort {
  getGame(gameId: string, token: string): Promise<TacticalGame>;
}
