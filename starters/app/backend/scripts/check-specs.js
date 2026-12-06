#!/usr/bin/env node
'use strict';
/**
 * Fails when a source file with logic has no spec. A spec lives in the `tests/` folder of its
 * module: src/modules/users/user.service.ts -> src/modules/users/tests/user.service.spec.ts,
 * src/common-libs/redis/redis.service.ts -> src/common-libs/tests/redis.service.spec.ts.
 * Files without logic of their own are skipped (list below); controllers and the app wiring are
 * covered by the end-to-end tests in tests/e2e.
 */
const fs = require('fs');
const path = require('path');

const SRC = path.resolve(__dirname, '..', 'src');
const SKIP = [/(^|\/)index\.ts$/, /\.module\.ts$/, /\.controller\.ts$/, /\.decorator\.ts$/, /[.-]dto\.ts$/, /\.entity\.ts$/, /\.enum\.ts$/, /(^|\/)tests\//, /^main\.ts$/, /^openapi\.ts$/, /^common-libs\/(bootstrap|constants|prisma|swagger|cors)\//, /validationPipe\.ts$/];

const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));

/** The spec is looked for in every `tests/` folder from the file's own folder up to src. */
function hasSpec(file) {
  const name = path.basename(file, '.ts') + '.spec.ts';
  for (let dir = path.dirname(file); dir.startsWith(SRC); dir = path.dirname(dir)) {
    if (fs.existsSync(path.join(dir, 'tests', name))) return true;
  }
  return false;
}

const missing = walk(SRC)
  .filter((f) => f.endsWith('.ts'))
  .map((f) => path.relative(SRC, f).split(path.sep).join('/'))
  .filter((rel) => !SKIP.some((re) => re.test(rel)))
  .filter((rel) => !hasSpec(path.join(SRC, rel)));

if (missing.length) {
  console.error('No spec for:\n' + missing.map((m) => `  src/${m}  ->  add tests/${path.basename(m, '.ts')}.spec.ts in that module`).join('\n'));
  process.exit(1);
}
console.log('Every source file with logic has a spec.');
