import { Module } from '@nestjs/common';
import { LoggerModule } from 'nestjs-pino';
import { BrowserService } from './browser/browser.service';
import { HealthController } from './health/health.controller';
import { SessionsModule } from './sessions/sessions.module';

@Module({
  imports: [
    SessionsModule,
    LoggerModule.forRoot({
      pinoHttp: {
        redact: ['req.headers.authorization', 'req.headers.cookie', 'res.headers["set-cookie"]'],
        // The page polls health every few seconds.
        autoLogging: { ignore: (req) => req.url === '/api/health' },
      },
    }),
  ],
  controllers: [HealthController],
  providers: [BrowserService],
})
export class AppModule {}
