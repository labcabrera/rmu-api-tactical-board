import { BaseAggregateRoot } from '../../../shared/domain/aggregates/base-aggregate.js';
import { ValidationError } from '../../../shared/domain/errors/errors.js';

export type Point = { x: number; y: number };
export type BoardDimensions = { width: number; height: number; grid: number };
export type ActorPosition = { actorId: string; position: Point };
export type Scenery = { id: string; kind: string; position: Point; scale: number; rotation: number };

export type BoardLayout = {
  dimensions: BoardDimensions;
  actorPositions: ActorPosition[];
  scenery: Scenery[];
};
type BoardProps = BoardLayout & { id: string };
export type BoardUpdate = Partial<BoardLayout> & { version?: number };

export class TacticalBoard extends BaseAggregateRoot<BoardProps> {
  private constructor(props: BoardProps) {
    super(props);
  }

  static initial(gameId: string): TacticalBoard {
    return TacticalBoard.fromLayout(gameId, 0, {
      dimensions: { width: 160, height: 112, grid: 2 },
      actorPositions: [],
      scenery: [],
    });
  }

  static fromLayout(gameId: string, version: number, layout: BoardLayout): TacticalBoard {
    return new TacticalBoard({ id: gameId, ...layout }).restoreVersion(version);
  }

  layoutFor(actorIds: ReadonlySet<string>): BoardLayout {
    const { dimensions, actorPositions, scenery } = this.props;
    return { dimensions, actorPositions: actorPositions.filter(entry => actorIds.has(entry.actorId)), scenery };
  }

  update(update: BoardUpdate, actorIds: ReadonlySet<string>): void {
    this.checkVersion(update.version);
    if (update.dimensions === undefined && update.actorPositions === undefined && update.scenery === undefined) {
      throw new ValidationError('At least one layout field is required');
    }

    const current = this.layoutFor(actorIds);
    const dimensions = update.dimensions ?? current.dimensions;
    const actorPositions = update.actorPositions ?? current.actorPositions;
    const scenery = update.scenery ?? current.scenery;

    const { width, height, grid } = dimensions;
    if (![width, height, grid].every(isPositive) || grid > width || grid > height) {
      throw new ValidationError('Board dimensions must be positive and the grid must fit both axes');
    }

    const positionedActors = new Set<string>();
    for (const { actorId, position } of actorPositions) {
      if (!actorIds.has(actorId)) throw new ValidationError(`Actor ${actorId} does not belong to this game`);
      if (positionedActors.has(actorId)) throw new ValidationError(`Duplicate position for actor ${actorId}`);
      positionedActors.add(actorId);
      checkPosition(position, dimensions);
    }

    const sceneryIds = new Set<string>();
    for (const { id, kind, position, scale, rotation } of scenery) {
      if (!id.trim() || !kind.trim()) throw new ValidationError('Scenery id and kind are required');
      if (sceneryIds.has(id)) throw new ValidationError(`Duplicate scenery id ${id}`);
      if (!isPositive(scale) || !Number.isFinite(rotation)) throw new ValidationError('Invalid scenery scale or rotation');
      sceneryIds.add(id);
      checkPosition(position, dimensions);
    }

    this.props = {
      id: this.id,
      dimensions: { width, height, grid },
      actorPositions: actorPositions.map(({ actorId, position: { x, y } }) => ({ actorId, position: { x, y } })),
      scenery: scenery.map(({ id, kind, position: { x, y }, scale, rotation }) => ({ id, kind, position: { x, y }, scale, rotation })),
    };
  }
}

function isPositive(value: number): boolean {
  return Number.isFinite(value) && value > 0;
}

function checkPosition({ x, y }: Point, { width, height }: BoardDimensions): void {
  if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || y < 0 || x > width || y > height) {
    throw new ValidationError('Position is outside the board');
  }
}
