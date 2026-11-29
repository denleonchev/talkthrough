import { Module } from '@nestjs/common';
import { LoggerModule } from 'nestjs-pino';
import { BrowserModule } from './browser/browser.module';
import { HealthModule } from './health/health.module';
import { WsGatewayModule } from './ws-gateway/ws-gateway.module';

@Module({
  imports: [
    BrowserModule,
    HealthModule,
    WsGatewayModule,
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
