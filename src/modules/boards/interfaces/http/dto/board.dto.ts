import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsArray, IsInt, IsNumber, IsObject, IsPositive, IsString, Matches, Min, ValidateIf, ValidateNested } from 'class-validator';
import type { BoardUpdate } from '../../../domain/aggregates/tactical-board.js';

class PointDto {
  @ApiProperty({ description: 'Horizontal position in feet' })
  @IsNumber()
  x: number;

  @ApiProperty({ description: 'Vertical position in feet' })
  @IsNumber()
  y: number;
}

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

class ActorPositionDto {
  @ApiProperty()
  @IsString()
  @Matches(/\S/)
  actorId: string;

  @ApiProperty({ type: PointDto })
  @IsObject()
  @ValidateNested()
  @Type(() => PointDto)
  position: PointDto;

  @ApiPropertyOptional({ description: 'Where the actor faces: degrees clockwise from the positive x axis (0 right, 90 down)', example: 90 })
  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsNumber()
  facing?: number;
}

class SceneryDto {
  @ApiProperty()
  @IsString()
  @Matches(/\S/)
  id: string;

  @ApiProperty({ description: 'Key in the client scenery catalog', example: 'tree' })
  @IsString()
  @Matches(/\S/)
  kind: string;

  @ApiProperty({ type: PointDto })
  @IsObject()
  @ValidateNested()
  @Type(() => PointDto)
  position: PointDto;

  @ApiProperty({ example: 1 })
  @IsNumber()
  @IsPositive()
  scale: number;

  @ApiProperty({ description: 'Rotation in degrees', example: 0 })
  @IsNumber()
  rotation: number;
}

class BoardMovementDto {
  @ApiProperty({ description: 'Movement action of Tactical' })
  actionId: string;

  @ApiProperty()
  actorId: string;

  @ApiProperty({ description: 'Round of the action' })
  round: number;

  @ApiProperty({ type: PointDto, description: 'Position of the actor when the destination was set' })
  from: PointDto;

  @ApiProperty({ type: PointDto })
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

export class SetMovementDto {
  @ApiProperty()
  @IsString()
  @Matches(/\S/)
  actorId: string;

  @ApiProperty({ minimum: 0 })
  @IsInt()
  @Min(0)
  round: number;

  @ApiProperty({ type: PointDto })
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

export class SetFacingDto {
  @ApiProperty({ description: 'Degrees clockwise from the positive x axis (0 right, 90 down)', example: 90 })
  @IsNumber()
  facing: number;
}

export class PlaceMovementDto {
  @ApiProperty({ type: PointDto })
  @IsObject()
  @ValidateNested()
  @Type(() => PointDto)
  to: PointDto;
}

export class BoardParamsDto {
  @Matches(/^(?!\.{1,2}$)(?!\s*$)[^/\\]+$/)
  gameId: string;
}

export class UpdateBoardDto implements BoardUpdate {
  @ApiPropertyOptional({ minimum: 0 })
  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsInt()
  @Min(0)
  version?: number;

  @ApiPropertyOptional({ type: DimensionsDto })
  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsObject()
  @ValidateNested()
  @Type(() => DimensionsDto)
  dimensions?: DimensionsDto;

  @ApiPropertyOptional({ type: [ActorPositionDto] })
  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsArray()
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => ActorPositionDto)
  actorPositions?: ActorPositionDto[];

  @ApiPropertyOptional({ type: [SceneryDto] })
  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsArray()
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => SceneryDto)
  scenery?: SceneryDto[];
}

export class BoardDto {
  @ApiProperty()
  gameId: string;

  @ApiProperty({ minimum: 0 })
  version: number;

  @ApiProperty({ type: DimensionsDto })
  dimensions: DimensionsDto;

  @ApiProperty({ type: [ActorPositionDto] })
  actorPositions: ActorPositionDto[];

  @ApiProperty({ type: [SceneryDto] })
  scenery: SceneryDto[];

  @ApiProperty({ type: [BoardMovementDto], description: 'Movement actions of the round with a destination (workspace spec 106)' })
  movements: BoardMovementDto[];
}
