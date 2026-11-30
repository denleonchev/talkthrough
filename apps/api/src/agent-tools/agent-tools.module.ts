import { Module } from '@nestjs/common';
import { CrmModule } from '../crm/crm.module';
import { AgentToolsService } from './agent-tools.service';

@Module({ imports: [CrmModule], providers: [AgentToolsService], exports: [AgentToolsService] })
export class AgentToolsModule {}
