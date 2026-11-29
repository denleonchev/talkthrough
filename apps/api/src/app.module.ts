import { Module } from '@nestjs/common';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { LoggerModule } from 'nestjs-pino';
import { BrowserContextModule } from './browser-context/browser-context.module';
import { HealthModule } from './health/health.module';
import { WsGatewayModule } from './ws-gateway/ws-gateway.module';

@Module({
  imports: [
    BrowserContextModule,
    HealthModule,
    WsGatewayModule,
    EventEmitterModule.forRoot(),
    LoggerModule.forRoot({
      pinoHttp: {
        redact: ['req.headers.authorization', 'req.headers.cookie', 'res.headers["set-cookie"]'],
        // The page polls health every few seconds.
        autoLogging: { ignore: (req) => req.url === '/api/health' },
      },
    }),
  ],
})
export class AppModule {}
