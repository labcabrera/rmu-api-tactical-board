import { BaseAggregateRoot } from '../../../shared/domain/aggregates/base-aggregate.js';
import { ConflictError, NotFoundError, ValidationError } from '../../../shared/domain/errors/errors.js';

export type Point = { x: number; y: number };
export type BoardDimensions = { width: number; height: number; grid: number };
/**
 * Where a token is and, once it is known, where its actor faces: degrees clockwise from the positive x axis (0 right,
 * 90 down, as the board is drawn), from 0 up to 360.
 */
export type ActorPosition = { actorId: string; position: Point; facing?: number };
export type Scenery = { id: string; kind: string; position: Point; scale: number; rotation: number };

/**
 * Where a movement action of Tactical goes on the board (workspace spec 106). `from` is the position of the actor when
 * the destination was set, `to` where it ended once the action was resolved; null until then.
 */
export type BoardMovement = { actionId: string; actorId: string; round: number; from: Point; destination: Point; to: Point | null };
export type MovementTarget = { actionId: string; actorId: string; round: number; destination: Point };

/** Positions, dimensions and the grid are in feet, the unit of the rules (workspace spec 106, decision 8). */
export type BoardLayout = {
  dimensions: BoardDimensions;
  actorPositions: ActorPosition[];
  scenery: Scenery[];
};
type BoardProps = BoardLayout & { id: string; movements: BoardMovement[] };
export type BoardUpdate = Partial<BoardLayout> & { version?: number };

export class TacticalBoard extends BaseAggregateRoot<BoardProps> {
  private constructor(props: BoardProps) {
    super(props);
  }

  static initial(gameId: string): TacticalBoard {
    return TacticalBoard.fromLayout(gameId, 0, {
      dimensions: { width: 500, height: 350, grid: 5 },
      actorPositions: [],
      scenery: [],
    });
  }

  static fromLayout(gameId: string, version: number, layout: BoardLayout, movements: BoardMovement[] = []): TacticalBoard {
    return new TacticalBoard({ id: gameId, ...layout, movements }).restoreVersion(version);
  }

  /** The movements of the actors still in the game. */
  movementsFor(actorIds: ReadonlySet<string>): BoardMovement[] {
    return this.props.movements.filter(movement => actorIds.has(movement.actorId));
  }

  /**
   * Sets where a movement action goes. It starts at the current position of the actor, and the movements of earlier
   * rounds are dropped.
   */
  setMovement({ actionId, actorId, round, destination }: MovementTarget, actorIds: ReadonlySet<string>): void {
    if (!actorIds.has(actorId)) throw new ValidationError(`Actor ${actorId} does not belong to this game`);
    const from = this.props.actorPositions.find(entry => entry.actorId === actorId)?.position;
    if (!from) throw new ValidationError(`Actor ${actorId} is not on the board`, 'actor-not-placed');
    checkPosition(destination, this.props.dimensions);
    const current = this.props.movements.find(movement => movement.actionId === actionId);
    if (current?.to) throw new ConflictError(`Movement ${actionId} is already placed`, 'movement-placed');
    if (current && current.actorId !== actorId) throw new ValidationError(`Movement ${actionId} belongs to another actor`);
    const movement: BoardMovement = {
      actionId,
      actorId,
      round,
      from: { ...from },
      destination: { x: destination.x, y: destination.y },
      to: null,
    };
    this.props = {
      ...this.props,
      movements: [...this.props.movements.filter(each => each.actionId !== actionId && each.round >= round), movement],
    };
  }

  /** The resolved movement ends at `to`, and so does its actor. */
  placeMovement(actionId: string, to: Point): void {
    const movement = this.findMovement(actionId);
    if (movement.to) throw new ConflictError(`Movement ${actionId} is already placed`, 'movement-placed');
    checkPosition(to, this.props.dimensions);
    const point = { x: to.x, y: to.y };
    // Whoever moves faces the way it goes; a movement that covers no ground turns nobody.
    const moved = Math.hypot(point.x - movement.from.x, point.y - movement.from.y) > 0.05;
    const facing = moved ? normalizeFacing((Math.atan2(point.y - movement.from.y, point.x - movement.from.x) * 180) / Math.PI) : undefined;
    this.props = {
      ...this.props,
      movements: this.props.movements.map(each => (each.actionId === actionId ? { ...each, to: point } : each)),
      actorPositions: this.moveActor(movement.actorId, point, facing),
    };
  }

  /** Turns the actor on the board to face that way. */
  setFacing(actorId: string, facing: number, actorIds: ReadonlySet<string>): void {
    if (!actorIds.has(actorId)) throw new ValidationError(`Actor ${actorId} does not belong to this game`);
    if (!Number.isFinite(facing)) throw new ValidationError('Invalid facing');
    const entry = this.props.actorPositions.find(each => each.actorId === actorId);
    if (!entry) throw new ValidationError(`Actor ${actorId} is not on the board`, 'actor-not-placed');
    const degrees = normalizeFacing(facing);
    if (entry.facing === degrees) return;
    this.props = {
      ...this.props,
      actorPositions: this.props.actorPositions.map(each => (each.actorId === actorId ? { ...each, facing: degrees } : each)),
    };
  }

  /** Removes the movement; a placed one takes its actor back to where it started. */
  removeMovement(actionId: string): void {
    const movement = this.findMovement(actionId);
    this.props = {
      ...this.props,
      movements: this.props.movements.filter(each => each.actionId !== actionId),
      actorPositions: movement.to ? this.moveActor(movement.actorId, { ...movement.from }) : this.props.actorPositions,
    };
  }

  private findMovement(actionId: string): BoardMovement {
    const movement = this.props.movements.find(each => each.actionId === actionId);
    if (!movement) throw new NotFoundError('Board movement', actionId);
    return movement;
  }

  /** A token taken off the board in the meantime stays off. */
  private moveActor(actorId: string, position: Point, facing?: number): ActorPosition[] {
    return this.props.actorPositions.map(entry =>
      entry.actorId === actorId ? withFacing({ actorId, position }, facing ?? entry.facing) : entry,
    );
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

    const known = new Map(this.props.actorPositions.map(entry => [entry.actorId, entry.facing]));
    const positionedActors = new Set<string>();
    for (const { actorId, position, facing } of actorPositions) {
      if (facing !== undefined && !Number.isFinite(facing)) throw new ValidationError('Invalid facing');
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
      // A layout that says nothing of where an actor faces keeps what the board knew.
      actorPositions: actorPositions.map(({ actorId, position: { x, y }, facing }) =>
        withFacing({ actorId, position: { x, y } }, facing ?? known.get(actorId)),
      ),
      scenery: scenery.map(({ id, kind, position: { x, y }, scale, rotation }) => ({ id, kind, position: { x, y }, scale, rotation })),
      movements: this.props.movements,
    };
  }
}

/** Degrees from 0 up to 360, with one decimal. */
function normalizeFacing(degrees: number): number {
  const turned = ((degrees % 360) + 360) % 360;
  const rounded = Math.round(turned * 10) / 10;
  return rounded >= 360 ? 0 : rounded;
}

function withFacing(entry: ActorPosition, facing: number | undefined): ActorPosition {
  return facing === undefined ? entry : { ...entry, facing: normalizeFacing(facing) };
}

function isPositive(value: number): boolean {
  return Number.isFinite(value) && value > 0;
}

function checkPosition({ x, y }: Point, { width, height }: BoardDimensions): void {
  if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || y < 0 || x > width || y > height) {
    throw new ValidationError('Position is outside the board');
  }
}
