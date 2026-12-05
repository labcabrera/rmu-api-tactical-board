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

const tacticalErrors = {
  403: 'Access denied to the tactical game or permission to manage it is missing',
  404: 'Tactical game not found',
  502: 'Tactical failed to return valid game data',
  504: 'Tactical did not answer in time',
};

const movementErrors = {
  ...tacticalErrors,
  403: 'Access denied to the tactical game or permission to act in it is missing',
  404: 'Tactical game, board or movement not found',
  409: 'The movement is already placed',
};

@ApiTags('Tactical boards')
@ApiParam({ name: 'gameId', type: String })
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
  @ApiOperation({ operationId: 'streamBoardEvents', summary: 'Server-sent notices of every change of the board' })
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
  @ApiOperation({ operationId: 'getTacticalBoard', summary: 'Load a tactical game and its board' })
  @ApiOkResponse({ type: BoardGameDto })
  @ApiErrors({ ...tacticalErrors, 400: 'Invalid game identifier' })
  get(@Param() { gameId }: BoardParamsDto, @Req() request: AuthenticatedRequest): Promise<BoardGameDto> {
    return this.queries.execute(new GetBoardQuery(gameId, readToken(request)));
  }

  @Patch()
  @ApiOperation({ operationId: 'updateTacticalBoard', summary: 'Update the layout of a tactical board' })
  @ApiOkResponse({ type: BoardDto })
  @ApiErrors({ ...tacticalErrors, 400: 'Invalid layout', 409: 'Board version conflict' })
  update(@Param() { gameId }: BoardParamsDto, @Body() update: UpdateBoardDto, @Req() request: AuthenticatedRequest): Promise<BoardDto> {
    return this.announce(
      request,
      'board.layout-updated',
      null,
      this.commands.execute(new UpdateBoardCommand(gameId, readToken(request), update)),
    );
  }

  @Put('actors/:actorId/facing')
  @ApiOperation({ operationId: 'setActorFacing', summary: 'Turn an actor on the board to face a direction' })
  @ApiOkResponse({ type: BoardDto })
  @ApiErrors({
    ...tacticalErrors,
    403: 'Access denied to the tactical game or permission to act in it is missing',
    404: 'Tactical game or board not found',
    400: 'Invalid facing, or the actor is not on the board',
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
  @ApiOperation({ operationId: 'setBoardMovement', summary: 'Set the destination of a movement action' })
  @ApiOkResponse({ type: BoardDto })
  @ApiErrors({ ...movementErrors, 400: 'Invalid destination, or the actor is not on the board' })
  setMovement(
    @Param() { gameId, actionId }: MovementParamsDto,
    @Body() { actorId, round, destination }: SetMovementDto,
    @Req() request: AuthenticatedRequest,
  ): Promise<BoardDto> {
    const write = this.commands.execute(new SetBoardMovementCommand(gameId, readToken(request), { actionId, actorId, round, destination }));
    return this.announce(request, 'board.movement-set', actorId, write);
  }

  @Patch('movements/:actionId/place')
  @ApiOperation({ operationId: 'placeBoardMovement', summary: 'End a resolved movement at a point and move its actor there' })
  @ApiOkResponse({ type: BoardDto })
  @ApiErrors({ ...movementErrors, 400: 'Invalid position' })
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
  @ApiOperation({ operationId: 'removeBoardMovement', summary: 'Remove a movement; a placed one takes its actor back' })
  @ApiOkResponse({ type: BoardDto })
  @ApiErrors(movementErrors)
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
