import { Module } from '@nestjs/common';
import { CqrsModule } from '@nestjs/cqrs';
import { MongooseModule } from '@nestjs/mongoose';
import { SharedModule } from '../shared/shared.module.js';
import {
  BoardMovementWriter,
  PlaceBoardMovementHandler,
  RemoveBoardMovementHandler,
  SetActorFacingHandler,
  SetBoardMovementHandler,
} from './application/cqrs/handlers/board-movement.handlers.js';
import { DeleteBoardByGameIdHandler } from './application/cqrs/handlers/delete-board-by-game-id.handler.js';
import { GetBoardHandler } from './application/cqrs/handlers/get-board.handler.js';
import { UpdateBoardHandler } from './application/cqrs/handlers/update-board.handler.js';
import { BOARD_REPOSITORY } from './application/ports/board-repository.port.js';
import { TACTICAL_GAME } from './application/ports/tactical-game.port.js';
import { MongoBoardRepository } from './infrastructure/db/mongo.board.repository.js';
import { HttpTacticalGameAdapter } from './infrastructure/http/http-tactical-game.adapter.js';
import { BOARD_MODEL, boardSchema } from './infrastructure/persistence/models/board.model.js';
import { BoardStreamGuard } from './interfaces/http/board-stream.guard.js';
import { BoardsController } from './interfaces/http/boards.controller.js';
import { TacticalGameKafkaConsumer } from './interfaces/messaging/kafka.tactical-game.consumer.js';

@Module({
  imports: [CqrsModule.forRoot(), MongooseModule.forFeature([{ name: BOARD_MODEL, schema: boardSchema }]), SharedModule],
  controllers: [BoardsController, TacticalGameKafkaConsumer],
  providers: [
    GetBoardHandler,
    UpdateBoardHandler,
    BoardMovementWriter,
    SetBoardMovementHandler,
    PlaceBoardMovementHandler,
    RemoveBoardMovementHandler,
    SetActorFacingHandler,
    DeleteBoardByGameIdHandler,
    BoardStreamGuard,
    { provide: BOARD_REPOSITORY, useClass: MongoBoardRepository },
    { provide: TACTICAL_GAME, useClass: HttpTacticalGameAdapter },
  ],
})
export class BoardsModule {}
