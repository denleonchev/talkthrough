import { Module } from '@nestjs/common';
import { SessionLogRepository } from './session-log.repository';
import { SessionLogService } from './session-log.service';

@Module({ providers: [SessionLogService, SessionLogRepository], exports: [SessionLogService] })
export class SessionLogModule {}
