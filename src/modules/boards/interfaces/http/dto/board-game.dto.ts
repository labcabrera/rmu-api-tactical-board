import { ApiProperty, ApiSchema } from '@nestjs/swagger';
import type { TacticalActor, TacticalGame } from '../../../application/ports/tactical-game.port.js';
import { BoardDto } from './board.dto.js';

@ApiSchema({ description: 'The faction an actor fights for.' })
class FactionDto {
  @ApiProperty({ description: 'Identifier of the faction', example: '9a4e2c1b-7d6f-4e3a-b2c1-5f8e7d6c4b3a' })
  id: string;

  @ApiProperty({ description: 'Name of the faction', example: 'Wolf pack' })
  name: string;
}

@ApiSchema({ description: 'An actor of the tactical game, as the Tactical API gives it.' })
class TacticalActorDto implements TacticalActor {
  @ApiProperty({ description: 'Identifier of the actor in its game', example: 'b7f0a6de-33a1-4f0c-8a55-6f1f0d5c2e91' })
  id: string;

  @ApiProperty({ description: 'Name of the actor', example: 'Wolf' })
  name: string;

  @ApiProperty({ type: String, enum: ['character', 'npc'], description: 'Whether the actor is a character or an NPC' })
  type: TacticalActor['type'];

  @ApiProperty({ type: FactionDto, description: 'Faction of the actor' })
  faction: FactionDto;
}

@ApiSchema({ description: 'What a board needs of its tactical game, read from the Tactical API with the token of the caller.' })
class TacticalGameDto implements TacticalGame {
  @ApiProperty({ description: 'Identifier of the game', example: '3f6c1a52-8d0e-4b8f-9a51-2f7d3c9e1b40' })
  id: string;

  @ApiProperty({ description: 'Name of the game', example: 'Crossing the bridge' })
  name: string;

  @ApiProperty({ description: 'Status of the game, as the Tactical API gives it', example: 'in_progress' })
  status: string;

  @ApiProperty({ description: 'Round in progress', example: 1 })
  round: number;

  @ApiProperty({ description: 'Phase in progress, as the Tactical API gives it', example: 'phase_1' })
  phase: string;

  @ApiProperty({
    type: String,
    enum: ['read', 'act', 'manage'],
    description:
      'What the caller may do: `read` only reads the board, `act` also turns actors and sets movements, `manage` also changes the layout',
  })
  access: TacticalGame['access'];

  @ApiProperty({ type: [TacticalActorDto], description: 'The actors that take part in the game' })
  actors: TacticalActorDto[];
}

@ApiSchema({ description: 'A tactical game and its board.' })
export class BoardGameDto {
  @ApiProperty({ type: TacticalGameDto, description: 'The game, with what the caller may do in it' })
  game: TacticalGameDto;

  @ApiProperty({ type: BoardDto, description: 'The board of the game; an empty one of 500 by 350 feet with version 0 when none is stored' })
  board: BoardDto;
}
