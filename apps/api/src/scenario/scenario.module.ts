import { Module } from '@nestjs/common';
import { BrowserContextModule } from '../browser-context/browser-context.module';
import { SessionsModule } from '../sessions/sessions.module';
import { ScenarioRunner } from './scenario.runner';

@Module({
  imports: [BrowserContextModule, SessionsModule],
  providers: [ScenarioRunner],
  exports: [ScenarioRunner],
})
export class ScenarioModule {}
