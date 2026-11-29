import { Module } from '@nestjs/common';
import { BrowserContextManager } from './browser-context.manager';

@Module({ providers: [BrowserContextManager], exports: [BrowserContextManager] })
export class BrowserContextModule {}
