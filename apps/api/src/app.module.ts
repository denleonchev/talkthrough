import { Module } from '@nestjs/common';
import { LoggerModule } from 'nestjs-pino';
import { HealthController } from './health/health.controller';

@Module({
  imports: [
    LoggerModule.forRoot({
      pinoHttp: {
        redact: ['req.headers.authorization', 'req.headers.cookie', 'res.headers["set-cookie"]'],
        // The page polls health every few seconds.
        autoLogging: { ignore: (req) => req.url === '/api/health' },
      },
    }),
  ],
  controllers: [HealthController],
})
export class AppModule {}
