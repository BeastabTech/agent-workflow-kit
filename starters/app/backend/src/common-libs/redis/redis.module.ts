import { Global, Module } from '@nestjs/common';
import { KvService } from './kv.service';

// Global: any module can inject KvService without importing this module.
@Global()
@Module({ providers: [KvService], exports: [KvService] })
export class RedisModule {}
