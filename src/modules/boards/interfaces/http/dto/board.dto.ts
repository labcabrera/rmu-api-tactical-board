import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsArray, IsInt, IsNumber, IsObject, IsPositive, IsString, Matches, Min, ValidateIf, ValidateNested } from 'class-validator';
import type { BoardUpdate } from '../../../domain/aggregates/tactical-board.js';

class PointDto {
  @ApiProperty({ description: 'Horizontal position in meters' })
  @IsNumber()
  x: number;

  @ApiProperty({ description: 'Vertical position in meters' })
  @IsNumber()
  y: number;
}

class DimensionsDto {
  @ApiProperty({ example: 160 })
  @IsNumber()
  @IsPositive()
  width: number;

  @ApiProperty({ example: 112 })
  @IsNumber()
  @IsPositive()
  height: number;

  @ApiProperty({ example: 2 })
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
}
