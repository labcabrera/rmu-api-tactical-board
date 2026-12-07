import { Body, Controller, Delete, Get, Inject, Param, Patch, Put, Req, Sse, UseGuards } from '@nestjs/common';
import { CommandBus, QueryBus } from '@nestjs/cqrs';
import { ApiOkResponse, ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { ExtractJwt } from 'passport-jwt';
import { type Observable, takeUntil, timer } from 'rxjs';
import { GAME_NOTIFIER, type GameNotifier, type GameStreamMessage } from '../../../shared/application/ports/game-notifier.port.js';
import { tokenLifetimeMs } from '../../../shared/interfaces/http/token-lifetime.js';
import type { BoardView } from '../../application/cqrs/board-view.js';
import { BoardStreamGuard } from './board-stream.guard.js';
import { UnauthorizedError } from '../../../shared/domain/errors/errors.js';
import { JwtAuthGuard } from '../../../shared/infrastructure/security/jwt-auth.guard.js';
import { ApiErrors } from '../../../shared/interfaces/http/api-errors.decorator.js';
import type { AuthenticatedRequest } from '../../../shared/interfaces/http/authenticated-request.js';
import {
  PlaceBoardMovementCommand,
  RemoveBoardMovementCommand,
  SetActorFacingCommand,
  SetBoardMovementCommand,
} from '../../application/cqrs/commands/board-movement.commands.js';
import { UpdateBoardCommand } from '../../application/cqrs/commands/update-board.command.js';
import { GetBoardQuery } from '../../application/cqrs/queries/get-board.query.js';
import { BoardGameDto } from './dto/board-game.dto.js';
import {
  ActorParamsDto,
  BoardDto,
  BoardParamsDto,
  MovementParamsDto,
  PlaceMovementDto,
  SetFacingDto,
  SetMovementDto,
  UpdateBoardDto,
} from './dto/board.dto.js';

const bearerToken = ExtractJwt.fromAuthHeaderAsBearerToken();

/** Header a browser tab identifies itself with, to ignore the notices of its own writes. */
const CLIENT_HEADER = 'x-rmu-client';

const GAME_ID = { name: 'gameId', type: String, description: 'Identifier of the tactical game of the board' };
const ACTION_ID = { name: 'actionId', type: String, description: 'Identifier of the movement action in the Tactical API' };

const tacticalErrors = {
  400: 'Invalid game identifier',
  403: 'The caller does not read the tactical game',
  404: 'Tactical game not found',
  502: 'The Tactical API failed or returned invalid game data',
  504: 'The Tactical API did not answer in time',
};

const movementErrors = {
  ...tacticalErrors,
  403: 'The caller does not read the tactical game, or only reads it',
};

@UseGuards(JwtAuthGuard)
@Controller('v1/tactical-boards/:gameId')
export class BoardsController {
  constructor(
    private readonly queries: QueryBus,
    private readonly commands: CommandBus,
    @Inject(GAME_NOTIFIER) private readonly notifier: GameNotifier,
  ) {}

  /**
   * Workspace spec 111: the live stream of the board of a game, for whoever reads the game. Only notices travel on it
   * (`board.layout-updated`, `board.actor-moved`, `board.actor-faced`, `board.movement-set`); the client loads the board
   * again. It ends when the game is deleted and when the token it was opened with expires.
   */
  @Sse('events')
  @SkipThrottle()
  @UseGuards(BoardStreamGuard)
  @ApiTags('Boards')
  @ApiOperation({
    operationId: 'streamBoardEvents',
    summary: 'Stream the notices of a board',
    description:
      'A server-sent stream that tells a client the board of the game changed, so it loads it again. The events are `ready`, `ping` (heartbeat) and one per change: `board.layout-updated`, `board.actor-moved`, `board.actor-faced` and `board.movement-set`. Their data is `{gameId, at, by, client, entity, summary}` and carries no layout. The stream ends when the game is deleted and when the token it was opened with expires.',
  })
  @ApiParam(GAME_ID)
  @ApiOkResponse({
    description: 'The stream of notices',
    content: { 'text/event-stream': { schema: { type: 'string', description: 'Server-sent events' } } },
  })
  @ApiErrors(tacticalErrors)
  events(@Param() { gameId }: BoardParamsDto, @Req() request: AuthenticatedRequest): Observable<GameStreamMessage> {
    return this.notifier.stream(gameId).pipe(takeUntil(timer(tokenLifetimeMs(request.headers.authorization))));
  }

  /** Tells the streams of the game what a write that ended well did, and who did it. */
  private async announce(
    request: AuthenticatedRequest,
    event: string,
    actorId: string | null,
    write: Promise<BoardView>,
  ): Promise<BoardView> {
    const board = await write;
    const client = request.headers[CLIENT_HEADER];
    const user = request.user;
    this.notifier.notify({
      event,
      gameId: board.gameId,
      at: new Date().toISOString(),
      by: user?.id ? { userId: user.id, name: user.username ?? user.name ?? null } : null,
      client: typeof client === 'string' && client ? client.slice(0, 64) : null,
      entity: { kind: 'board', id: board.gameId, version: board.version },
      summary: { actorId },
    });
    return board;
  }

  @Get()
  @ApiTags('Boards')
  @ApiOperation({
    operationId: 'getTacticalBoard',
    summary: 'Get a tactical game and its board',
    description:
      'Returns the game as the Tactical API gives it to the caller, with its actors and what the caller may do in it, and its board. A game without a stored board answers with an empty one, with version 0. Positions of actors that left the game are left out.',
  })
  @ApiParam(GAME_ID)
  @ApiOkResponse({ type: BoardGameDto, description: 'The game and its board' })
  @ApiErrors(tacticalErrors)
  get(@Param() { gameId }: BoardParamsDto, @Req() request: AuthenticatedRequest): Promise<BoardGameDto> {
    return this.queries.execute(new GetBoardQuery(gameId, readToken(request)));
  }

  @Patch()
  @ApiTags('Boards')
  @ApiOperation({
    operationId: 'updateTacticalBoard',
    summary: 'Update the layout of a board',
    description:
      'Changes the dimensions, the positions of the actors or the scenery of the board, for whoever manages the game. At least one of them is required; each one sent replaces the stored one whole. The first change stores the board.',
  })
  @ApiParam(GAME_ID)
  @ApiOkResponse({ type: BoardDto, description: 'The board, as it was saved' })
  @ApiErrors({
    ...tacticalErrors,
    400: 'Invalid layout: no field, a position outside the board, an actor that is not in the game, or a repeated actor or scenery id',
    403: 'The caller does not read the tactical game, or does not manage it',
    409: 'The board changed since the version sent, or at the same time',
  })
  update(@Param() { gameId }: BoardParamsDto, @Body() update: UpdateBoardDto, @Req() request: AuthenticatedRequest): Promise<BoardDto> {
    return this.announce(
      request,
      'board.layout-updated',
      null,
      this.commands.execute(new UpdateBoardCommand(gameId, readToken(request), update)),
    );
  }

  @Put('actors/:actorId/facing')
  @ApiTags('Movements')
  @ApiOperation({
    operationId: 'setActorFacing',
    summary: 'Turn an actor on the board',
    description: 'Sets where an actor that is on the board faces, for whoever acts in the game. It takes no version of the board.',
  })
  @ApiParam(GAME_ID)
  @ApiParam({ name: 'actorId', type: String, description: 'Identifier of the actor in its tactical game' })
  @ApiOkResponse({ type: BoardDto, description: 'The board, with the actor turned' })
  @ApiErrors({
    ...movementErrors,
    400: 'Invalid facing, or the actor is not in the game or not on the board',
    404: 'Tactical game not found, or it has no stored board',
    409: 'The board kept changing at the same time',
  })
  setFacing(
    @Param() { gameId, actorId }: ActorParamsDto,
    @Body() { facing }: SetFacingDto,
    @Req() request: AuthenticatedRequest,
  ): Promise<BoardDto> {
    const write = this.commands.execute(new SetActorFacingCommand(gameId, readToken(request), actorId, facing));
    return this.announce(request, 'board.actor-faced', actorId, write);
  }

  @Put('movements/:actionId')
  @ApiTags('Movements')
  @ApiOperation({
    operationId: 'setBoardMovement',
    summary: 'Set the destination of a movement',
    description:
      'Sets or changes where a movement action goes on the board, for whoever acts in the game. The movement starts at the current position of its actor, and the movements of earlier rounds are dropped. A movement that is already placed cannot change.',
  })
  @ApiParam(GAME_ID)
  @ApiParam(ACTION_ID)
  @ApiOkResponse({ type: BoardDto, description: 'The board, with the movement' })
  @ApiErrors({
    ...movementErrors,
    400: 'Invalid destination, the actor is not in the game or not on the board, or the movement belongs to another actor',
    404: 'Tactical game not found, or it has no stored board',
    409: 'The movement is already placed, or the board kept changing at the same time',
  })
  setMovement(
    @Param() { gameId, actionId }: MovementParamsDto,
    @Body() { actorId, round, destination }: SetMovementDto,
    @Req() request: AuthenticatedRequest,
  ): Promise<BoardDto> {
    const write = this.commands.execute(new SetBoardMovementCommand(gameId, readToken(request), { actionId, actorId, round, destination }));
    return this.announce(request, 'board.movement-set', actorId, write);
  }

  @Patch('movements/:actionId/place')
  @ApiTags('Movements')
  @ApiOperation({
    operationId: 'placeBoardMovement',
    summary: 'Place a resolved movement',
    description:
      'Ends a movement at a point of the board and moves its actor there, for whoever acts in the game. The actor is left facing the way it went. A movement is placed only once.',
  })
  @ApiParam(GAME_ID)
  @ApiParam(ACTION_ID)
  @ApiOkResponse({ type: BoardDto, description: 'The board, with the movement placed and its actor moved' })
  @ApiErrors({
    ...movementErrors,
    400: 'Invalid position, or one outside the board',
    404: 'Tactical game, board or movement not found',
    409: 'The movement is already placed, or the board kept changing at the same time',
  })
  async placeMovement(
    @Param() { gameId, actionId }: MovementParamsDto,
    @Body() { to }: PlaceMovementDto,
    @Req() request: AuthenticatedRequest,
  ): Promise<BoardDto> {
    const board = await this.commands.execute(new PlaceBoardMovementCommand(gameId, readToken(request), actionId, to));
    const actorId = board.movements.find(movement => movement.actionId === actionId)?.actorId ?? null;
    return this.announce(request, 'board.actor-moved', actorId, Promise.resolve(board));
  }

  @Delete('movements/:actionId')
  @ApiTags('Movements')
  @ApiOperation({
    operationId: 'removeBoardMovement',
    summary: 'Remove a movement',
    description:
      'Removes a movement from the board, for whoever acts in the game. A placed one takes its actor back to where the movement started.',
  })
  @ApiParam(GAME_ID)
  @ApiParam(ACTION_ID)
  @ApiOkResponse({ type: BoardDto, description: 'The board, without the movement' })
  @ApiErrors({
    ...movementErrors,
    404: 'Tactical game, board or movement not found',
    409: 'The board kept changing at the same time',
  })
  removeMovement(@Param() { gameId, actionId }: MovementParamsDto, @Req() request: AuthenticatedRequest): Promise<BoardDto> {
    // The movement is gone from the answer: the notice does not say whose it was.
    return this.announce(
      request,
      'board.actor-moved',
      null,
      this.commands.execute(new RemoveBoardMovementCommand(gameId, readToken(request), actionId)),
    );
  }
}

function readToken(request: AuthenticatedRequest): string {
  const token = bearerToken(request);
  if (!token) throw new UnauthorizedError('Missing access token');
  return token;
}
