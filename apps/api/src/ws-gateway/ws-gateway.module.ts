import { Module } from '@nestjs/common';
import { AgentModule } from '../agent/agent.module';
import { ScenarioModule } from '../scenario/scenario.module';
import { ScreencastModule } from '../screencast/screencast.module';
import { VoiceModule } from '../voice/voice.module';
import { WsGateway } from './ws.gateway';

@Module({ imports: [AgentModule, ScenarioModule, ScreencastModule, VoiceModule], providers: [WsGateway] })
export class WsGatewayModule {}
