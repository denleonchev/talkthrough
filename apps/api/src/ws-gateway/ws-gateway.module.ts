import { Module } from '@nestjs/common';
import { SessionsModule } from '../sessions/sessions.module';
import { WsGateway } from './ws.gateway';

@Module({ imports: [SessionsModule], providers: [WsGateway] })
export class WsGatewayModule {}
