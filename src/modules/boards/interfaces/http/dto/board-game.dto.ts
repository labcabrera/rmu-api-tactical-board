import { ApiProperty } from '@nestjs/swagger';
import type { TacticalActor, TacticalGame } from '../../../application/ports/tactical-game.port.js';
import { BoardDto } from './board.dto.js';

class FactionDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  name: string;
}

class TacticalActorDto implements TacticalActor {
  @ApiProperty()
  id: string;

  @ApiProperty()
  name: string;

  @ApiProperty({ type: String, enum: ['character', 'npc'] })
  type: TacticalActor['type'];

  @ApiProperty({ type: FactionDto })
  faction: FactionDto;
}

class TacticalGameDto implements TacticalGame {
  @ApiProperty()
  id: string;

  @ApiProperty()
  name: string;

  @ApiProperty({ example: 'in_progress' })
  status: string;

  @ApiProperty()
  round: number;

  @ApiProperty({ example: 'phase_1' })
  phase: string;

  @ApiProperty({ type: String, enum: ['read', 'act', 'manage'] })
  access: TacticalGame['access'];

  @ApiProperty({ type: [TacticalActorDto] })
  actors: TacticalActorDto[];
}

export class BoardGameDto {
  @ApiProperty({ type: TacticalGameDto })
  game: TacticalGameDto;

  @ApiProperty({ type: BoardDto })
  board: BoardDto;
}
