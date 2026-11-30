import { Module } from '@nestjs/common';
import { CrmModule } from '../crm/crm.module';
import { AgentToolsService } from './agent-tools.service';
import { FillFieldsTool } from './fill-fields.tool';
import { OpenContactFormTool } from './open-contact-form.tool';
import { ReadFormTool } from './read-form.tool';

@Module({
  imports: [CrmModule],
  providers: [AgentToolsService, OpenContactFormTool, ReadFormTool, FillFieldsTool],
  exports: [AgentToolsService],
})
export class AgentToolsModule {}
