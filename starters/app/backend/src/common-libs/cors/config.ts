import { CorsOptions } from '@nestjs/common/interfaces/external/cors-options.interface';
import { ConfigService } from '@nestjs/config';

/** Which browser origins may call the API: the list in CORS_WHITELIST, nothing else. */
export class CorsService {
  constructor(private readonly config: ConfigService) {}

  getCorsConfig(): CorsOptions {
    return { origin: this.config.get<string[]>('cors.whitelistUrls') ?? [], credentials: true };
  }
}
