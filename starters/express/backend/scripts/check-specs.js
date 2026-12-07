#!/usr/bin/env node
'use strict';
/**
 * Fails when a source file with logic has no spec. A spec lives in the `tests/` folder next to
 * its file: src/modules/users/user.service.ts -> src/modules/users/tests/user.service.spec.ts,
 * src/common-libs/rate-limit/fixed-window.ts -> src/common-libs/rate-limit/tests/fixed-window.spec.ts.
 * Files without logic of their own are skipped (list below): routes, controllers, schemas, enums, the
 * database files (prisma/) and the app wiring (app.ts) are covered by the end-to-end tests in tests/e2e.
 */
const fs = require('fs');
const path = require('path');

const SRC = path.resolve(__dirname, '..', 'src');
const SKIP = [/(^|\/)index\.ts$/, /\.routes\.ts$/, /\.controller\.ts$/, /\.schemas\.ts$/, /[.-]dto\.ts$/, /(^|\/)tests\//, /^main\.ts$/, /^app\.ts$/, /\.(enum|entity)\.ts$/, /^common-libs\/(bootstrap|constants|cors|prisma|openapi)\//];

const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));

/** The spec sits in the `tests/` folder next to the file, nowhere else: a reader finds it without searching. */
function hasSpec(file) {
  return fs.existsSync(path.join(path.dirname(file), 'tests', path.basename(file, '.ts') + '.spec.ts'));
}

const missing = walk(SRC)
  .filter((f) => f.endsWith('.ts'))
  .map((f) => path.relative(SRC, f).split(path.sep).join('/'))
  .filter((rel) => !SKIP.some((re) => re.test(rel)))
  .filter((rel) => !hasSpec(path.join(SRC, rel)));

if (missing.length) {
  console.error('No spec for:\n' + missing.map((m) => `  src/${m}  ->  add src/${path.posix.dirname(m)}/tests/${path.basename(m, '.ts')}.spec.ts`).join('\n'));
  process.exit(1);
}
console.log('Every source file with logic has a spec.');
