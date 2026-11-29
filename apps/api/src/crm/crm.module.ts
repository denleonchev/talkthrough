import { Module } from '@nestjs/common';
import { BrowserContextModule } from '../browser-context/browser-context.module';
import { CrmService } from './crm.service';

@Module({ imports: [BrowserContextModule], providers: [CrmService], exports: [CrmService] })
export class CrmModule {}
