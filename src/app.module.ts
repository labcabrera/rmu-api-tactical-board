import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { envSchema } from './config/env.schema.js';
import { BoardsModule } from './modules/boards/boards.module.js';
import { SharedModule } from './modules/shared/shared.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, envFilePath: '.env', validationSchema: envSchema }),
    MongooseModule.forRootAsync({
      useFactory: (config: ConfigService) => ({ uri: config.getOrThrow<string>('RMU_MONGO_TACTICAL_BOARD_URI') }),
      inject: [ConfigService],
    }),
    SharedModule,
    BoardsModule,
  ],
})
export class AppModule {}
