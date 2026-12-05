import { Injectable, type OnModuleInit } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { type Model, mongo } from 'mongoose';
import { ConflictError } from '../../../shared/domain/errors/errors.js';
import type { BoardRepository } from '../../application/ports/board-repository.port.js';
import { TacticalBoard } from '../../domain/aggregates/tactical-board.js';
import { BOARD_MODEL, type BoardDocument } from '../persistence/models/board.model.js';

@Injectable()
export class MongoBoardRepository implements BoardRepository, OnModuleInit {
  constructor(@InjectModel(BOARD_MODEL) private readonly model: Model<BoardDocument>) {}

  async onModuleInit(): Promise<void> {
    await this.model.init();
  }

  async findByGameId(gameId: string): Promise<TacticalBoard | null> {
    const doc = await this.model.findOne({ gameId }).lean().exec();
    if (!doc) return null;
    const { dimensions, actorPositions, scenery, version, movements } = doc;
    return TacticalBoard.fromLayout(gameId, version, { dimensions, actorPositions, scenery }, movements ?? []);
  }

  async create(board: TacticalBoard): Promise<void> {
    const { id: gameId, ...layout } = board.getProps();
    try {
      await this.model.create({ gameId, ...layout, version: 1 });
    } catch (error) {
      if (error instanceof mongo.MongoServerError && error.code === 11000) throw versionConflict(board);
      throw error;
    }
    board.restoreVersion(1);
  }

  async update(board: TacticalBoard): Promise<void> {
    const { id: gameId, ...layout } = board.getProps();
    const version = board.version;
    const result = await this.model.updateOne({ gameId, version }, { $set: layout, $inc: { version: 1 } }).exec();
    if (result.matchedCount === 0) throw versionConflict(board);
    board.restoreVersion(version + 1);
  }

  async deleteByGameId(gameId: string): Promise<boolean> {
    const result = await this.model.deleteOne({ gameId }).exec();
    return result.deletedCount > 0;
  }
}

function versionConflict(board: TacticalBoard): ConflictError {
  return new ConflictError(`Board ${board.id} changed since version ${board.version}`, 'version-conflict');
}
