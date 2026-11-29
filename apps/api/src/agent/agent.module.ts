import { Module } from '@nestjs/common';
import { SessionsModule } from '../sessions/sessions.module';
import { AgentService } from './agent.service';
import { ConversationRepository } from './conversation.repository';

@Module({ imports: [SessionsModule], providers: [AgentService, ConversationRepository], exports: [AgentService] })
export class AgentModule {}
