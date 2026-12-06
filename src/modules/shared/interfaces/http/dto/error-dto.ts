import { ApiProperty, ApiSchema } from '@nestjs/swagger';

@ApiSchema({ description: 'An error of the API.' })
export class ErrorDto {
  @ApiProperty({ description: 'HTTP status code', example: 404 })
  statusCode: number;

  @ApiProperty({ description: 'Error class', example: 'NotFoundError' })
  error: string;

  @ApiProperty({
    description:
      'Stable error code for clients: not-found, forbidden, unauthorized, validation, bad-request, version-conflict, actor-not-placed, movement-placed, bad-gateway, upstream-timeout...',
    example: 'not-found',
  })
  code: string;

  @ApiProperty({
    description: 'Error message; a list of messages for request validation errors',
    oneOf: [{ type: 'string' }, { type: 'array', items: { type: 'string' } }],
    example: 'Tactical game 3f6c1a52-8d0e-4b8f-9a51-2f7d3c9e1b40 not found',
  })
  message: string | string[];

  @ApiProperty({ description: 'Timestamp', example: '2023-01-01T00:00:00Z' })
  timestamp: string;

  @ApiProperty({
    description: 'Request path, without the query string',
    example: '/v1/tactical-boards/3f6c1a52-8d0e-4b8f-9a51-2f7d3c9e1b40',
  })
  path: string;
}
