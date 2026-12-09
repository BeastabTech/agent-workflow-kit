import { ConsoleLogger } from '@nestjs/common';
import { maskData } from './masker';

/**
 * The app's logger: Nest's console output, with everything masked first. setupApp installs it with
 * app.useLogger(new AppLogger()), so every `new Logger(MyService.name)` in the code, and Nest's own
 * lines, go through it: each line names its service, and no token or full email is printed.
 * Keep logging with `private readonly logger = new Logger(MyService.name)`; nothing else to do.
 */
export class AppLogger extends ConsoleLogger {
  override log(message: unknown, ...params: unknown[]): void {
    super.log(maskData(message), ...params.map((p) => maskData(p)));
  }

  override error(message: unknown, ...params: unknown[]): void {
    super.error(maskData(message), ...params.map((p) => maskData(p)));
  }

  override warn(message: unknown, ...params: unknown[]): void {
    super.warn(maskData(message), ...params.map((p) => maskData(p)));
  }

  override debug(message: unknown, ...params: unknown[]): void {
    super.debug(maskData(message), ...params.map((p) => maskData(p)));
  }

  override verbose(message: unknown, ...params: unknown[]): void {
    super.verbose(maskData(message), ...params.map((p) => maskData(p)));
  }
}
