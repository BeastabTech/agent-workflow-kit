'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { ROOT, tmpRepo } = require('./helpers');
const { findLeftovers } = require('../scripts/lib/leftovers');

const at = (file, text, line = 1) => ({ file, line, text });
const kinds = (lines) => findLeftovers(lines).map((f) => `${f.kind}:${f.file}`);

test('leftovers: a literal session secret, a blocking call in request code and a put-off marker are found', () => {
  const found = findLeftovers([
    at('src/common-libs/constants/index.ts', "    secret: 'linklock-default-secret',"),
    at('src/modules/email/email.service.ts', '  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);'),
    at('src/common-libs/constants/index.ts', '    // Same value as before. Known issue, fixed in its own step.'),
  ]);
  assert.deepEqual(found.map((f) => f.kind), ['secret', 'blocking', 'unfinished']);
  assert.match(found[1].name, /Atomics\.wait/);
  assert.ok(found.every((f) => f.advice.length > 20));
});

test('leftovers: no finding for tests, scripts, docs, plain strings, placeholders and allowed lines', () => {
  assert.deepEqual(kinds([
    at('src/modules/email/tests/email.service.spec.ts', 'const raw = readFileSync(file);'),
    at('src/auth/auth.spec.ts', "  const fixture = '# FIXME' + '1'; // TODO: more cases"),
    at('tests/fixtures.js', "const key = 'linklock-default-secret-value';"),
    at('scripts/build.js', "const text = fs.readFileSync('x', 'utf8');"),
    at('src/modules/users/users.service.ts', "throw new Error('Not available for now');"),
    at('docs/PLAN.md', '- TODO: write the rate limit'),
    at('src/config.ts', "  secret: process.env.SESSION_SECRET ?? 'changeme-placeholder-value',"),
    at('src/modules/files/files.service.ts', 'const raw = readFileSync(p); // awk-allow-leftover: runs once at boot'),
    at('src/modules/files/files.service.ts', 'const raw = await readFile(p);'),
  ]), []);
});

test('leftovers: markers in Python and Go comments, sync calls only in request code', () => {
  assert.deepEqual(kinds([
    at('app/views.py', '    # FIXME: no rate limit yet'),
    at('internal/handler.go', '\t// fix later: hash the token'),
    at('src/routes/login.ts', 'const hash = bcrypt.hashSync(pw, 12);'),
    at('src/lib/load.ts', 'const raw = readFileSync(p);'),
  ]), ['blocking:src/routes/login.ts', 'unfinished:app/views.py', 'unfinished:internal/handler.go']);
});

test('leftovers tool: reads added lines since the base, new files included, and exits 1', () => {
  const { dir, git } = tmpRepo();
  fs.mkdirSync(path.join(dir, 'src', 'services'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'src', 'services', 'mail.service.ts'), 'export const send = () => 1;\n');
  git('add', '.');
  git('commit', '-q', '-m', 'base');
  const base = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: dir, encoding: 'utf8' }).stdout.trim();
  fs.appendFileSync(path.join(dir, 'src', 'services', 'mail.service.ts'), 'const r = execSync("sendmail");\n');
  fs.writeFileSync(path.join(dir, 'src', 'auth.ts'), '// TODO: expire tokens\n');
  const tool = path.join(ROOT, 'scripts', 'agent-leftovers.js');
  const r = spawnSync('node', [tool, '--base', base, '--json'], { cwd: dir, encoding: 'utf8' });
  assert.equal(r.status, 1, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout).map((f) => `${f.kind}:${f.file}:${f.line}`), ['blocking:src/services/mail.service.ts:2', 'unfinished:src/auth.ts:1']);
  fs.rmSync(path.join(dir, 'src', 'auth.ts'));
  git('checkout', '--', '.');
  const clean = spawnSync('node', [tool, '--base', base], { cwd: dir, encoding: 'utf8' });
  assert.equal(clean.status, 0);
  assert.match(clean.stdout, /No leftovers/);
});

test('leftovers: init copies the tool and its libraries into the project', () => {
  const { dir } = tmpRepo();
  const r = spawnSync('node', [path.join(ROOT, 'scripts', 'init-project.js'), '--target', dir, '--preset', 'normal', '--yes'], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  for (const f of ['leftovers.js', 'lib/leftovers.js', 'lib/secrets.js', 'lib/config.js']) assert.ok(fs.existsSync(path.join(dir, '.agents', 'tools', f)), f);
  const run = spawnSync('node', [path.join(dir, '.agents', 'tools', 'leftovers.js'), '--all'], { cwd: dir, encoding: 'utf8' });
  assert.ok([0, 1].includes(run.status), run.stderr);
});
