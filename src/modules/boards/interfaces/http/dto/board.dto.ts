import { ApiProperty, ApiPropertyOptional, ApiSchema } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsArray, IsInt, IsNumber, IsObject, IsPositive, IsString, Matches, Min, ValidateIf, ValidateNested } from 'class-validator';
import type { BoardUpdate } from '../../../domain/aggregates/tactical-board.js';

@ApiSchema({ description: 'A point of the board, in feet from its upper left corner.' })
class PointDto {
  @ApiProperty({ description: 'Horizontal position in feet, from the left edge', example: 40.5 })
  @IsNumber()
  x: number;

  @ApiProperty({ description: 'Vertical position in feet, from the upper edge', example: 21 })
  @IsNumber()
  y: number;
}

@ApiSchema({ description: 'Size of a board and of the squares of its grid, in feet. The grid must fit both sides.' })
class DimensionsDto {
  @ApiProperty({ description: 'Width in feet', example: 500 })
  @IsNumber()
  @IsPositive()
  width: number;

  @ApiProperty({ description: 'Height in feet', example: 350 })
  @IsNumber()
  @IsPositive()
  height: number;

  @ApiProperty({ description: 'Side of a grid square in feet', example: 5 })
  @IsNumber()
  @IsPositive()
  grid: number;
}

@ApiSchema({ description: 'Where an actor of the game stands on the board and, when it is known, where it faces.' })
class ActorPositionDto {
  @ApiProperty({ description: 'Identifier of the actor in its tactical game', example: 'b7f0a6de-33a1-4f0c-8a55-6f1f0d5c2e91' })
  @IsString()
  @Matches(/\S/)
  actorId: string;

  @ApiProperty({ type: PointDto, description: 'Position of the actor, inside the board' })
  @IsObject()
  @ValidateNested()
  @Type(() => PointDto)
  position: PointDto;

  @ApiPropertyOptional({
    description:
      'Where the actor faces: degrees clockwise from the positive x axis (0 right, 90 down), stored from 0 up to 360 with one decimal. Absent until it is known; a layout that omits it keeps the stored one',
    example: 90,
  })
  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsNumber()
  facing?: number;
}

@ApiSchema({ description: 'A piece of scenery drawn on the board.' })
class SceneryDto {
  @ApiProperty({ description: 'Identifier of the piece, unique in its board and chosen by the client', example: 'tree-1' })
  @IsString()
  @Matches(/\S/)
  id: string;

  @ApiProperty({ description: 'Key in the client scenery catalog', example: 'tree' })
  @IsString()
  @Matches(/\S/)
  kind: string;

  @ApiProperty({ type: PointDto, description: 'Position of the piece, inside the board' })
  @IsObject()
  @ValidateNested()
  @Type(() => PointDto)
  position: PointDto;

  @ApiProperty({ description: 'Scale the piece is drawn with, above zero', example: 1 })
  @IsNumber()
  @IsPositive()
  scale: number;

  @ApiProperty({ description: 'Rotation in degrees', example: 0 })
  @IsNumber()
  rotation: number;
}

@ApiSchema({ description: 'Where a movement action of the game goes on the board and, once it is placed, where it ended.' })
class BoardMovementDto {
  @ApiProperty({ description: 'Identifier of the movement action in the Tactical API', example: 'c1d2e3f4-5a6b-4c7d-8e9f-0a1b2c3d4e5f' })
  actionId: string;

  @ApiProperty({ description: 'Identifier of the actor that moves', example: 'b7f0a6de-33a1-4f0c-8a55-6f1f0d5c2e91' })
  actorId: string;

  @ApiProperty({ description: 'Round of the action', example: 1 })
  round: number;

  @ApiProperty({ type: PointDto, description: 'Position of the actor when the destination was set' })
  from: PointDto;

  @ApiProperty({ type: PointDto, description: 'Where the actor means to go' })
  destination: PointDto;

  @ApiProperty({ type: PointDto, nullable: true, description: 'Where the resolved movement ended; null until it is placed' })
  to: PointDto | null;
}

export class MovementParamsDto {
  @Matches(/^(?!\.{1,2}$)(?!\s*$)[^/\\]+$/)
  gameId: string;

  @Matches(/^(?!\.{1,2}$)(?!\s*$)[^/\\]+$/)
  actionId: string;
}

@ApiSchema({ description: 'Where a movement action goes on the board.' })
export class SetMovementDto {
  @ApiProperty({
    description: 'Identifier of the actor that moves. It must be on the board',
    example: 'b7f0a6de-33a1-4f0c-8a55-6f1f0d5c2e91',
  })
  @IsString()
  @Matches(/\S/)
  actorId: string;

  @ApiProperty({ minimum: 0, description: 'Round of the action. The movements of earlier rounds are dropped', example: 1 })
  @IsInt()
  @Min(0)
  round: number;

  @ApiProperty({ type: PointDto, description: 'Where the actor means to go, inside the board' })
  @IsObject()
  @ValidateNested()
  @Type(() => PointDto)
  destination: PointDto;
}

export class ActorParamsDto {
  @Matches(/^(?!\.{1,2}$)(?!\s*$)[^/\\]+$/)
  gameId: string;

  @Matches(/^(?!\.{1,2}$)(?!\s*$)[^/\\]+$/)
  actorId: string;
}

@ApiSchema({ description: 'The direction an actor on the board turns to.' })
export class SetFacingDto {
  @ApiProperty({
    description: 'Degrees clockwise from the positive x axis (0 right, 90 down). Any number is taken and brought to 0 up to 360',
    example: 90,
  })
  @IsNumber()
  facing: number;
}

@ApiSchema({ description: 'Where a resolved movement ended.' })
export class PlaceMovementDto {
  @ApiProperty({ type: PointDto, description: 'Where the movement ended, inside the board' })
  @IsObject()
  @ValidateNested()
  @Type(() => PointDto)
  to: PointDto;
}

export class BoardParamsDto {
  @Matches(/^(?!\.{1,2}$)(?!\s*$)[^/\\]+$/)
  gameId: string;
}

@ApiSchema({
  description: 'Changes of the layout of a board. A field that is sent replaces the stored one whole, one that is omitted is kept.',
})
export class UpdateBoardDto implements BoardUpdate {
  @ApiPropertyOptional({
    minimum: 0,
    description: 'Version of the board the client read. When it is sent and the board has changed since, the answer is 409',
    example: 3,
  })
  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsInt()
  @Min(0)
  version?: number;

  @ApiPropertyOptional({ type: DimensionsDto, description: 'New size of the board and of its grid' })
  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsObject()
  @ValidateNested()
  @Type(() => DimensionsDto)
  dimensions?: DimensionsDto;

  @ApiPropertyOptional({
    type: [ActorPositionDto],
    description: 'Every actor on the board, one entry each. An actor left out is taken off the board; an empty list clears it',
  })
  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsArray()
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => ActorPositionDto)
  actorPositions?: ActorPositionDto[];

  @ApiPropertyOptional({ type: [SceneryDto], description: 'Every piece of scenery of the board; an empty list removes them all' })
  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsArray()
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => SceneryDto)
  scenery?: SceneryDto[];
}

@ApiSchema({ description: 'The board of a tactical game, with only the actors that are still in the game.' })
export class BoardDto {
  @ApiProperty({ description: 'Identifier of the tactical game of the board', example: '3f6c1a52-8d0e-4b8f-9a51-2f7d3c9e1b40' })
  gameId: string;

  @ApiProperty({ minimum: 0, description: 'Version of the stored board, one more with each change; 0 while nothing is stored', example: 3 })
  version: number;

  @ApiProperty({ type: DimensionsDto, description: 'Size of the board and of its grid' })
  dimensions: DimensionsDto;

  @ApiProperty({ type: [ActorPositionDto], description: 'The actors on the board. An actor of the game without an entry is not placed' })
  actorPositions: ActorPositionDto[];

  @ApiProperty({ type: [SceneryDto], description: 'The scenery of the board' })
  scenery: SceneryDto[];

  @ApiProperty({ type: [BoardMovementDto], description: 'Movement actions with a destination on the board' })
  movements: BoardMovementDto[];
}
