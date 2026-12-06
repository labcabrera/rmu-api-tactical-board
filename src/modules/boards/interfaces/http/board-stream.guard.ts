import { type CanActivate, type ExecutionContext, Inject, Injectable } from '@nestjs/common';
import { ExtractJwt } from 'passport-jwt';
import { UnauthorizedError } from '../../../shared/domain/errors/errors.js';
import type { AuthenticatedRequest } from '../../../shared/interfaces/http/authenticated-request.js';
import { TACTICAL_GAME, type TacticalGamePort } from '../../application/ports/tactical-game.port.js';

const bearerToken = ExtractJwt.fromAuthHeaderAsBearerToken();

/**
 * Whoever reads the tactical game reads the stream of its board (workspace spec 111). Tactical is asked with the token
 * of the caller, as for the board itself; its 403 and 404 are answered before the stream starts, since a stream cannot
 * fail once its headers are sent.
 */
@Injectable()
export class BoardStreamGuard implements CanActivate {
  constructor(@Inject(TACTICAL_GAME) private readonly tactical: TacticalGamePort) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const token = bearerToken(request);
    if (!token) throw new UnauthorizedError('Missing access token');
    await this.tactical.getGame(request.params.gameId as string, token);
    return true;
  }
}
