import { Module } from '@nestjs/common';
import { ScenarioModule } from '../scenario/scenario.module';
import { WsGateway } from './ws.gateway';

@Module({ imports: [ScenarioModule], providers: [WsGateway] })
export class WsGatewayModule {}
