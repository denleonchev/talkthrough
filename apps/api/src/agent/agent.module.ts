import { Module } from '@nestjs/common';
import { AgentService } from './agent.service';
import { ConversationRepository } from './conversation.repository';

@Module({ providers: [AgentService, ConversationRepository], exports: [AgentService] })
export class AgentModule {}
