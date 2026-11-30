import { Module } from '@nestjs/common';
import { AgentToolsModule } from '../agent-tools/agent-tools.module';
import { AgentModule } from '../agent/agent.module';
import { GeminiLiveModule } from '../gemini-live/gemini-live.module';
import { SessionLogModule } from '../session-log/session-log.module';
import { SessionsModule } from '../sessions/sessions.module';
import { VoiceConnectionRepository } from './voice-connection.repository';
import { VoiceService } from './voice.service';

@Module({
  imports: [AgentModule, AgentToolsModule, GeminiLiveModule, SessionLogModule, SessionsModule],
  providers: [VoiceService, VoiceConnectionRepository],
  exports: [VoiceService],
})
export class VoiceModule {}
