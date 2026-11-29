import { Module } from '@nestjs/common';
import { BrowserContextModule } from '../browser-context/browser-context.module';
import { ScreencastService } from './screencast.service';

@Module({ imports: [BrowserContextModule], providers: [ScreencastService], exports: [ScreencastService] })
export class ScreencastModule {}
