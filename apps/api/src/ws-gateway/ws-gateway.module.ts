import { Module } from '@nestjs/common';
import { ScenarioModule } from '../scenario/scenario.module';
import { ScreenshotModule } from '../screenshot/screenshot.module';
import { WsGateway } from './ws.gateway';

@Module({ imports: [ScenarioModule, ScreenshotModule], providers: [WsGateway] })
export class WsGatewayModule {}
