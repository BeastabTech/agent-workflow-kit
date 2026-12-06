import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DocumentBuilder, OpenAPIObject, SwaggerModule } from '@nestjs/swagger';

/** The API description: served as a page (/docs) and as JSON (/docs-json), and written to a file by src/openapi.ts. */
export class SwaggerService {
  private readonly config: ConfigService;

  constructor(private readonly app: INestApplication) {
    this.config = app.get(ConfigService);
  }

  buildDocument(): OpenAPIObject {
    const options = new DocumentBuilder().setTitle(this.config.get<string>('swagger.title') ?? 'API').setVersion('1').addBearerAuth().build();
    return SwaggerModule.createDocument(this.app, options);
  }

  setup(): void {
    SwaggerModule.setup(this.config.get<string>('swagger.path') ?? 'docs', this.app, this.buildDocument());
  }
}
