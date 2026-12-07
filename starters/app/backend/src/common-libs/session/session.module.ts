import { Global, Module } from '@nestjs/common';
import { SessionService } from './session.service';

// Global: the auth and users modules, and the global SessionGuard, all use the same SessionService.
@Global()
@Module({ providers: [SessionService], exports: [SessionService] })
export class SessionModule {}
