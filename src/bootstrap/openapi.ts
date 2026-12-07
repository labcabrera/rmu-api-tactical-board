import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DocumentBuilder, type OpenAPIObject, SwaggerModule } from '@nestjs/swagger';

/** What the API is for and how it behaves, as the first thing a reader of the contract sees (Markdown). */
const DESCRIPTION = `
The Tactical Board API keeps the board of a tactical game of RMU Engine: the optional map a combat is played on. RMU
Engine is an online assistant for the Rolemaster Unified role-playing game: a fan project, not affiliated with Iron
Crown Enterprises.

## What it offers

- **Boards**: the layout of the board of a game: its dimensions and grid, where each actor stands and faces, and the
  scenery. A game that has no stored board yet answers with an empty one.
- **Movements**: where the movement actions of a round go on the board, and where they ended once resolved.
- **Live updates**: a stream of notices that tells the clients of a board that it changed.

The game, its actors and its actions belong to the Tactical API. This API reads the game from it and stores only the
board. Positions, dimensions and the grid are in feet, measured from the upper left corner of the board.

## Access

Every operation needs an access token of the RMU realm of Keycloak. The board follows its game: this API asks the
Tactical API for the game with the token of the caller, and the answer tells what the caller may do. Whoever reads
the game (\`read\`) reads its board and its stream, whoever acts in it (\`act\`) also turns actors and sets movements,
and whoever manages it (\`manage\`) also changes the layout.

## Conventions

- **Errors**: \`{ statusCode, error, code, message, timestamp, path }\`. \`code\` is stable and meant for clients.
- **Concurrent changes**: a board carries a \`version\`. A change of the layout may send the one it read, and gets 409
  \`version-conflict\` when the board has changed since. Facing and movements take no version.
- **Tactical API**: when it fails the answer is 502, and 504 when it does not answer in time.
- **Request limit**: requests are limited per client address, and answer 429 with \`Retry-After\` beyond the limit.
- **Who wrote**: a client may send \`X-RMU-Client\`, an identifier of its own, which the notices of the stream carry
  back so it can ignore the changes it made itself.
`.trim();

/** The tags of the operations, each with the resource it groups. */
const TAGS: Record<string, string> = {
  Boards: 'The board of a tactical game: its dimensions, the positions of its actors, its scenery and the stream of its changes.',
  Movements: 'Where the actors on a board face, and where their movement actions go and end.',
};

/** Identifier of the contract: the name of its file under docs/apis/provided. */
export const OPENAPI_ID = 'rmu-api-tactical-board-v1';

/**
 * The OpenAPI document of the API, from its controllers and DTOs. The Swagger UI serves it and `pnpm openapi:export`
 * writes it to docs/apis/provided, so both come from here. It takes the Keycloak address as an argument because the
 * export reads the modules without starting them, and has no ConfigService.
 */
export function buildOpenApiDocument(app: INestApplication, iam: { uri: string; realm: string }): OpenAPIObject {
  const oidcUri = `${iam.uri}/realms/${iam.realm}/protocol/openid-connect`;
  const openApiConfig = new DocumentBuilder()
    .setTitle('RMU Tactical Board API')
    .setDescription(DESCRIPTION)
    .setOpenAPIVersion('3.1.0')
    // Version of the contract, not of the service: it changes when the published contract does.
    .setVersion('1.0.0')
    .setLicense('GPL-3.0', 'https://www.gnu.org/licenses/gpl-3.0.html')
    .addExtension('x-api-id', OPENAPI_ID, 'info')
    .addExtension('x-audience', 'internal', 'info')
    .addExtension('x-owner-team', 'rmu-engine', 'info')
    .addExtension('x-lifecycle', 'beta', 'info')
    .setExternalDoc('Project documentation', 'https://github.com/labcabrera/rmu-api-tactical-board/tree/master/docs')
    .addOAuth2(
      {
        type: 'oauth2',
        flows: {
          authorizationCode: {
            authorizationUrl: `${oidcUri}/auth`,
            tokenUrl: `${oidcUri}/token`,
            scopes: {
              read: 'Read',
              write: 'Write',
            },
          },
        },
      },
      'oauth2',
    )
    .addBearerAuth(
      {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
      },
      'access-token',
    )
    .build();
  // Every tag the controllers use, with what its resource is.
  openApiConfig.tags = Object.entries(TAGS).map(([name, description]) => ({ name, description }));
  // The tags are the ones each operation declares, not the name of its controller.
  const document = SwaggerModule.createDocument(app, openApiConfig, { autoTagControllers: false });
  // DocumentBuilder.setContact() always writes an email: the contact has none.
  document.info.contact = { name: 'RMU Engine (Luis Cabrera)', url: 'https://github.com/labcabrera/rmu-api-tactical-board/issues' };
  // Every operation needs a token. The health check, which is public, is not part of the contract.
  for (const methods of Object.values(document.paths)) {
    for (const operation of Object.values(methods as Record<string, unknown>)) {
      if (operation && typeof operation === 'object' && 'responses' in operation) {
        (operation as { security?: Record<string, string[]>[] }).security = [{ oauth2: [], 'access-token': [] }];
      }
    }
  }
  moveParameterExamples(document);
  return document;
}

/**
 * The examples of a parameter belong to its schema, as a list (OpenAPI 3.1, where `example` is deprecated in a
 * schema). @nestjs/swagger writes that list on the parameter itself, where only a map is valid, and the `example` of
 * @ApiParam and @ApiQuery inside the schema.
 */
function moveParameterExamples(document: OpenAPIObject) {
  type Parameter = { examples?: unknown; schema?: { example?: unknown; examples?: unknown[] } };
  for (const methods of Object.values(document.paths)) {
    for (const operation of Object.values(methods as Record<string, { parameters?: Parameter[] }>)) {
      for (const parameter of operation?.parameters ?? []) {
        if (!parameter.schema) continue;
        if (Array.isArray(parameter.examples)) {
          parameter.schema.examples = parameter.examples;
          delete parameter.examples;
        }
        if (parameter.schema.example !== undefined) {
          parameter.schema.examples = [parameter.schema.example];
          delete parameter.schema.example;
        }
      }
    }
  }
}

export function configureOpenApi(app: INestApplication) {
  const config = app.get(ConfigService);
  const document = buildOpenApiDocument(app, {
    uri: config.get<string>('RMU_IAM_URI')!,
    realm: config.get<string>('RMU_IAM_REALM')!,
  });
  SwaggerModule.setup('api-docs', app, document, { jsonDocumentUrl: 'api-spec' });
}
