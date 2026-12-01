import { Module } from '@nestjs/common';
import { CrmModule } from '../crm/crm.module';
import { AgentToolsService } from './agent-tools.service';
import { ExplainedSessionsRepository } from './explained-sessions.repository';
import { FillFieldsTool } from './fill-fields.tool';
import { OpenContactFormTool } from './open-contact-form.tool';
import { ReadBackTool } from './read-back.tool';
import { ReadFormTool } from './read-form.tool';
import { SaveStatesRepository } from './save-states.repository';
import { SaveTool } from './save.tool';

@Module({
  imports: [CrmModule],
  providers: [
    AgentToolsService,
    OpenContactFormTool,
    ReadFormTool,
    FillFieldsTool,
    ReadBackTool,
    SaveTool,
    SaveStatesRepository,
    ExplainedSessionsRepository,
  ],
  exports: [AgentToolsService],
})
export class AgentToolsModule {}
