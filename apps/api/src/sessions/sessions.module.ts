import { Module } from '@nestjs/common';
import { SessionManager } from './session-manager.service';
import { SessionsGateway } from './sessions.gateway';

@Module({ providers: [SessionManager, SessionsGateway] })
export class SessionsModule {}
