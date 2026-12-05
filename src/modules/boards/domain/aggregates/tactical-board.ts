import { BaseAggregateRoot } from '../../../shared/domain/aggregates/base-aggregate.js';
import { ConflictError, NotFoundError, ValidationError } from '../../../shared/domain/errors/errors.js';

export type Point = { x: number; y: number };
export type BoardDimensions = { width: number; height: number; grid: number };
export type ActorPosition = { actorId: string; position: Point };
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
    this.props = {
      ...this.props,
      movements: this.props.movements.map(each => (each.actionId === actionId ? { ...each, to: point } : each)),
      actorPositions: this.moveActor(movement.actorId, point),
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
  private moveActor(actorId: string, position: Point): ActorPosition[] {
    return this.props.actorPositions.map(entry => (entry.actorId === actorId ? { actorId, position } : entry));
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
      movements: this.props.movements,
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
