#!/usr/bin/env node
'use strict';
/**
 * Fails when a source file is longer than MAX_LINES. A long file is split by what its parts do
 * (rules, mapping, queries, one helper), not cut in the middle. Specs and test helpers are not
 * counted: a spec may be as long as the cases need.
 * Run by `npm run check`. Reads src/**\/*.ts.
 */
const fs = require('fs');
const path = require('path');

const MAX_LINES = 200;
const SRC = path.resolve(__dirname, '..', 'src');
const SKIP = [/\.spec\.ts$/, /(^|\/)tests\//, /\.generated\.ts$/];

const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));

const tooLong = walk(SRC)
  .filter((f) => f.endsWith('.ts'))
  .map((f) => ({ rel: path.relative(SRC, f).split(path.sep).join('/'), lines: fs.readFileSync(f, 'utf8').split('\n').length }))
  .filter(({ rel, lines }) => lines > MAX_LINES && !SKIP.some((re) => re.test(rel)));

if (tooLong.length) {
  console.error(`Longer than ${MAX_LINES} lines:\n${tooLong.map((t) => `  src/${t.rel} (${t.lines})`).join('\n')}\nSplit each by what its parts do (rules, mapping, queries, a helper) into files next to it, each with its spec.`);
  process.exit(1);
}
console.log(`Every source file is ${MAX_LINES} lines or less.`);
