import { Schema } from 'mongoose';
import type {
  ActorPosition,
  BoardDimensions,
  BoardLayout,
  BoardMovement,
  Point,
  Scenery,
} from '../../../domain/aggregates/tactical-board.js';

export const BOARD_MODEL = 'TacticalBoard';

export type BoardDocument = BoardLayout & { gameId: string; version: number; movements?: BoardMovement[] };

const point = new Schema<Point>({ x: { type: Number, required: true }, y: { type: Number, required: true } }, { _id: false });

const dimensions = new Schema<BoardDimensions>(
  { width: { type: Number, required: true }, height: { type: Number, required: true }, grid: { type: Number, required: true } },
  { _id: false },
);

const actorPosition = new Schema<ActorPosition>(
  { actorId: { type: String, required: true }, position: { type: point, required: true }, facing: { type: Number, required: false } },
  { _id: false },
);

const scenery = new Schema<Scenery>(
  {
    id: { type: String, required: true },
    kind: { type: String, required: true },
    position: { type: point, required: true },
    scale: { type: Number, required: true },
    rotation: { type: Number, required: true },
  },
  { _id: false },
);

const movement = new Schema<BoardMovement>(
  {
    actionId: { type: String, required: true },
    actorId: { type: String, required: true },
    round: { type: Number, required: true },
    from: { type: point, required: true },
    destination: { type: point, required: true },
    to: { type: point, default: null },
  },
  { _id: false },
);

export const boardSchema = new Schema<BoardDocument>(
  {
    gameId: { type: String, required: true, unique: true },
    version: { type: Number, required: true },
    dimensions: { type: dimensions, required: true },
    actorPositions: { type: [actorPosition], required: true },
    scenery: { type: [scenery], required: true },
    movements: { type: [movement], default: [] },
  },
  { collection: 'boards', versionKey: false },
);
