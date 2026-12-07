import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Joi from 'joi';
import { BadGatewayError, ForbiddenError, NotFoundError, UnauthorizedError } from '../../../shared/domain/errors/errors.js';
import { HttpClient, UpstreamHttpError } from '../../../shared/infrastructure/http/http-client.js';
import type { TacticalGame, TacticalGamePort } from '../../application/ports/tactical-game.port.js';

const tacticalGame = Joi.object<TacticalGame>({
  id: Joi.string().required(),
  name: Joi.string().allow('').required(),
  status: Joi.string().required(),
  round: Joi.number().integer().min(0).required(),
  phase: Joi.string().required(),
  access: Joi.string().valid('read', 'act', 'manage').required(),
  actors: Joi.array()
    .items(
      Joi.object({
        id: Joi.string().required(),
        name: Joi.string().allow('').required(),
        type: Joi.string().valid('character', 'npc').required(),
        faction: Joi.object({
          id: Joi.string().allow('').required(),
          name: Joi.string().allow('').required(),
        }).required(),
      }),
    )
    .unique('id')
    .required(),
}).required();

@Injectable()
export class HttpTacticalGameAdapter implements TacticalGamePort {
  private readonly base: string;

  constructor(
    private readonly http: HttpClient,
    config: ConfigService,
  ) {
    this.base = config.getOrThrow<string>('RMU_API_TACTICAL_URI').replace(/\/+$/, '');
  }

  async getGame(gameId: string, token: string): Promise<TacticalGame> {
    const url = new URL(`${this.base}/tactical-games/${encodeURIComponent(gameId)}`);
    let payload: unknown;
    try {
      payload = await this.http.get(url, token);
    } catch (error) {
      if (error instanceof UpstreamHttpError) {
        if (error.status === 401) throw new UnauthorizedError('Tactical rejected the access token');
        if (error.status === 403) throw new ForbiddenError('You do not have permission to read this tactical game');
        if (error.status === 404) throw new NotFoundError('Tactical game', gameId);
      }
      throw error;
    }

    const result = tacticalGame.validate(payload, { convert: false, stripUnknown: { objects: true } });
    const game = result.value as TacticalGame;
    if (result.error || game.id !== gameId) throw new BadGatewayError('Tactical returned invalid game data');
    return game;
  }
}
