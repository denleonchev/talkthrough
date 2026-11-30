import { Module } from '@nestjs/common';
import { CrmModule } from '../crm/crm.module';
import { AgentToolsService } from './agent-tools.service';
import { FillFieldsTool } from './fill-fields.tool';
import { OpenContactFormTool } from './open-contact-form.tool';
import { ReadBackTool } from './read-back.tool';
import { ReadFormTool } from './read-form.tool';
import { SaveTool } from './save.tool';

@Module({
  imports: [CrmModule],
  providers: [AgentToolsService, OpenContactFormTool, ReadFormTool, FillFieldsTool, ReadBackTool, SaveTool],
  exports: [AgentToolsService],
})
export class AgentToolsModule {}
