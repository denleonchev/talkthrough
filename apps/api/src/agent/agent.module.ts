import { Module } from '@nestjs/common';
import { ScenarioModule } from '../scenario/scenario.module';
import { AgentService } from './agent.service';
import { ConversationRepository } from './conversation.repository';

@Module({ imports: [ScenarioModule], providers: [AgentService, ConversationRepository], exports: [AgentService] })
export class AgentModule {}
