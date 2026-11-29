import { Module } from '@nestjs/common';
import { BrowserContextModule } from '../browser-context/browser-context.module';
import { SessionsModule } from '../sessions/sessions.module';
import { ScenarioRunner } from './scenario.runner';
import { SessionExpiryWatcher } from './session-expiry.watcher';

@Module({
  imports: [BrowserContextModule, SessionsModule],
  providers: [ScenarioRunner, SessionExpiryWatcher],
  exports: [ScenarioRunner],
})
export class ScenarioModule {}
