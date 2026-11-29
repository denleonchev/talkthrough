import { Module } from '@nestjs/common';
import { BrowserContextModule } from '../browser-context/browser-context.module';
import { ScreenshotService } from './screenshot.service';

@Module({ imports: [BrowserContextModule], providers: [ScreenshotService], exports: [ScreenshotService] })
export class ScreenshotModule {}
