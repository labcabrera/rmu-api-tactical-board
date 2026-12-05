import { Body, Controller, Get, Param, Patch, Req, UseGuards } from '@nestjs/common';
import { CommandBus, QueryBus } from '@nestjs/cqrs';
import { ApiOkResponse, ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';
import { ExtractJwt } from 'passport-jwt';
import { UnauthorizedError } from '../../../shared/domain/errors/errors.js';
import { JwtAuthGuard } from '../../../shared/infrastructure/security/jwt-auth.guard.js';
import { ApiErrors } from '../../../shared/interfaces/http/api-errors.decorator.js';
import type { AuthenticatedRequest } from '../../../shared/interfaces/http/authenticated-request.js';
import { UpdateBoardCommand } from '../../application/cqrs/commands/update-board.command.js';
import { GetBoardQuery } from '../../application/cqrs/queries/get-board.query.js';
import { BoardGameDto } from './dto/board-game.dto.js';
import { BoardDto, BoardParamsDto, UpdateBoardDto } from './dto/board.dto.js';

const bearerToken = ExtractJwt.fromAuthHeaderAsBearerToken();

const tacticalErrors = {
  403: 'Access denied to the tactical game or permission to manage it is missing',
  404: 'Tactical game not found',
  502: 'Tactical failed to return valid game data',
  504: 'Tactical did not answer in time',
};

@ApiTags('Tactical boards')
@ApiParam({ name: 'gameId', type: String })
@UseGuards(JwtAuthGuard)
@Controller('v1/tactical-boards/:gameId')
export class BoardsController {
  constructor(
    private readonly queries: QueryBus,
    private readonly commands: CommandBus,
  ) {}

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
    return this.commands.execute(new UpdateBoardCommand(gameId, readToken(request), update));
  }
}

function readToken(request: AuthenticatedRequest): string {
  const token = bearerToken(request);
  if (!token) throw new UnauthorizedError('Missing access token');
  return token;
}
