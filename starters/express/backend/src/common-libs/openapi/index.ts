import { Router } from 'express';
import swaggerUi from 'swagger-ui-express';

// The API description, written by hand next to package.json (backend/openapi.json). The frontend
// generates its types from this same file (npm run api:check), and tests/e2e/app.e2e-spec.ts checks
// that every path in it is a real route. A new or changed route updates this file in the same change.
// Read with require, once at start: the path is the same from src/ (tsx) and from dist/ (node).
// eslint-disable-next-line @typescript-eslint/no-require-imports
const document = require('../../../openapi.json') as swaggerUi.JsonObject;

/** /docs: the page to try the API in a browser. /docs-json: the description as JSON. */
export function openApiRoutes(): Router {
  const router = Router();
  router.get('/docs-json', (_req, res) => {
    res.json(document);
  });
  router.use('/docs', swaggerUi.serve, swaggerUi.setup(document));
  return router;
}
