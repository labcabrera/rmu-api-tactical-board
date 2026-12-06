import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { TerminusModule } from '@nestjs/terminus';
import { ThrottlerModule } from '@nestjs/throttler';
import { HttpClient } from './infrastructure/http/http-client.js';
import { HttpThrottlerGuard } from './infrastructure/http/http-throttler.guard.js';
import { AuthModule } from './infrastructure/security/auth.module.js';
import { HealthController } from './interfaces/http/health.controller.js';
import { InfoController } from './interfaces/http/info.controller.js';

import { GAME_NOTIFIER } from './application/ports/game-notifier.port.js';
import { InMemoryGameNotifier } from './infrastructure/live/in-memory-game-notifier.js';

@Module({
  imports: [
    TerminusModule,
    AuthModule,
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const limit = config.getOrThrow<number>('RMU_THROTTLE_LIMIT');
        return { throttlers: [{ limit, ttl: config.getOrThrow<number>('RMU_THROTTLE_TTL_MS') }], skipIf: () => limit === 0 };
      },
    }),
  ],
  controllers: [HealthController, InfoController],
  providers: [
    { provide: APP_GUARD, useClass: HttpThrottlerGuard },
    HttpClient,
    // Workspace spec 111: the live streams of the boards.
    InMemoryGameNotifier,
    { provide: GAME_NOTIFIER, useExisting: InMemoryGameNotifier },
  ],
  exports: [HttpClient, GAME_NOTIFIER],
})
export class SharedModule {}
