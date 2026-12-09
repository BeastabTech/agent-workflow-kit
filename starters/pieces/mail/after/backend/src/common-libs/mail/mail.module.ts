import { Global, Logger, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MailService } from './mail.service';
import { FileMailTransport, MAIL_TRANSPORT } from './mail.transport';
import { MailWorker } from './mail.worker';

// Global: any module can inject MailService. To send for real, replace the MAIL_TRANSPORT provider.
@Global()
@Module({
  providers: [
    MailService,
    MailWorker,
    {
      provide: MAIL_TRANSPORT,
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        if (config.get<string>('app.env') === 'production') new Logger('MailModule').warn('Mails are written to files (MAIL_DIR). Replace MAIL_TRANSPORT with a real provider before real use.');
        return new FileMailTransport(config.get<string>('mail.dir') as string, config.get<string>('mail.from') as string);
      },
    },
  ],
  exports: [MailService, MailWorker],
})
export class MailModule {}
