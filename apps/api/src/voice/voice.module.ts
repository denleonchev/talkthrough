import { Module } from '@nestjs/common';
import { AgentModule } from '../agent/agent.module';
import { GeminiLiveModule } from '../gemini-live/gemini-live.module';
import { SessionsModule } from '../sessions/sessions.module';
import { VoiceConnectionRepository } from './voice-connection.repository';
import { VoiceService } from './voice.service';

@Module({
  imports: [AgentModule, GeminiLiveModule, SessionsModule],
  providers: [VoiceService, VoiceConnectionRepository],
  exports: [VoiceService],
})
export class VoiceModule {}
