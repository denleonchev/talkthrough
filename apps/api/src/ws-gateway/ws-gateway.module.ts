import { Module } from '@nestjs/common';
import { ScenarioModule } from '../scenario/scenario.module';
import { ScreencastModule } from '../screencast/screencast.module';
import { WsGateway } from './ws.gateway';

@Module({ imports: [ScenarioModule, ScreencastModule], providers: [WsGateway] })
export class WsGatewayModule {}
