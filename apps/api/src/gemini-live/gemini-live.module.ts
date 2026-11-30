import { Module } from '@nestjs/common';
import { GeminiLiveClient } from './gemini-live.client';

@Module({ providers: [GeminiLiveClient], exports: [GeminiLiveClient] })
export class GeminiLiveModule {}
