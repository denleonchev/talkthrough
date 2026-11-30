import { Module } from '@nestjs/common';
import { AgentModule } from '../agent/agent.module';
import { VoiceService } from './voice.service';

@Module({ imports: [AgentModule], providers: [VoiceService], exports: [VoiceService] })
export class VoiceModule {}
