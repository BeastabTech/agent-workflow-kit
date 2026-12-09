'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { ROOT } = require('./helpers');
const { FULL_PIECES, FULL_PIECES_DIR, starter, safeName, STARTER, LITE, LITE_SHARED, EXPRESS, EXPRESS_LITE, EXPRESS_SHARED, EXPRESS_COPIES, expressCopies, MIRRORED, PIECES } = require('../scripts/starter-project');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'awk-starter-'));
const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));
const rel = (base, files) => files.map((f) => path.relative(base, f).split(path.sep).join('/'));

test('starter: backend only by default, name filled in everywhere, .gitignore in place, kit set up', () => {
  const dir = path.join(tmp(), 'My Shop API');
  const r = starter({ target: dir });
  assert.equal(r.name, 'my-shop-api');
  const files = rel(dir, walk(dir));
  assert.ok(files.includes('backend/src/main.ts') && files.includes('docker-compose.yml') && files.includes('backend/.env.example'));
  assert.ok(files.includes('.gitignore') && !files.includes('gitignore'));
  assert.ok(!files.some((f) => f.startsWith('frontend/')), 'frontend is only added when asked');
  const compose = fs.readFileSync(path.join(dir, 'docker-compose.yml'), 'utf8');
  assert.doesNotMatch(compose, /^  web:|frontend/m, 'a backend-only project must not have a web service to build');
  assert.match(compose, /^  api:[\s\S]*^volumes:/m);
  for (const f of walk(dir)) assert.doesNotMatch(fs.readFileSync(f, 'utf8'), /__APP_NAME__/, `${f} still has the placeholder`);
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'backend', 'package.json'), 'utf8')).name, 'my-shop-api-backend');
  assert.match(fs.readFileSync(path.join(dir, 'docker-compose.yml'), 'utf8'), /^name: my-shop-api$/m);
  // the workflow kit is set up in it, with this project's commands
  assert.ok(files.includes('AGENTS.md') && files.includes('.agents/config.json'));
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, '.agents', 'config.json'), 'utf8')).commands.install, 'npm run setup');
  assert.match(fs.readFileSync(path.join(dir, '.gitignore'), 'utf8'), /node_modules\/[\s\S]*\.agents\/\.budget\//); // starter's lines and the kit's
});

test('starter: --with-frontend adds the frontend; --no-kit leaves the kit out; --dry-run writes nothing', () => {
  const dir = path.join(tmp(), 'app');
  starter({ target: dir, 'with-frontend': true, 'no-kit': true });
  assert.ok(fs.existsSync(path.join(dir, 'frontend', 'lib', 'api-client.ts')) && fs.existsSync(path.join(dir, 'frontend', 'Dockerfile')));
  const compose = fs.readFileSync(path.join(dir, 'docker-compose.yml'), 'utf8');
  assert.match(compose, /^  web:\n[\s\S]*context: \.\/frontend/m);
  assert.doesNotMatch(compose, /# (>>>|<<<) frontend/, 'the markers are for the kit, not for the project');
  assert.ok(fs.existsSync(path.join(dir, 'frontend', 'lib', 'types', 'api.generated.ts')));
  assert.equal(fs.existsSync(path.join(dir, '.agents')), false, '--no-kit leaves the kit out');
  assert.doesNotMatch(fs.readFileSync(path.join(dir, 'AGENTS.md'), 'utf8'), /Golden rules/, 'only the starter\'s own short AGENTS.md');
  const dry = path.join(tmp(), 'dry');
  assert.ok(starter({ target: dry, 'dry-run': true }).written.length > 50);
  assert.equal(fs.existsSync(dry), false);
});

test('starter: refuses a folder that has files; --force adds beside them and overwrites nothing', () => {
  const dir = tmp();
  fs.writeFileSync(path.join(dir, 'README.md'), 'mine\n');
  assert.throws(() => starter({ target: dir, 'no-kit': true }), /not empty/);
  starter({ target: dir, 'no-kit': true, force: true });
  assert.equal(fs.readFileSync(path.join(dir, 'README.md'), 'utf8'), 'mine\n');
  assert.ok(fs.existsSync(path.join(dir, 'backend', 'package.json')));
});

test('starter: the CLI takes the folder as a plain word and prints the next steps', () => {
  const dir = path.join(tmp(), 'cli-app');
  const r = spawnSync(process.execPath, [path.join(ROOT, 'bin', 'agent-workflow-kit.js'), 'starter', dir, '--no-kit'], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /Created cli-app[\s\S]*backend only[\s\S]*npm run setup[\s\S]*npm run dev:backend/);
  assert.doesNotMatch(r.stdout, /dev:frontend/);
  assert.equal(spawnSync(process.execPath, [path.join(ROOT, 'bin', 'agent-workflow-kit.js'), 'starter'], { encoding: 'utf8' }).status, 1);
});

test('safeName: anything becomes a name npm, Docker and Postgres accept', () => {
  assert.equal(safeName('My App_2'), 'my-app-2');
  assert.equal(safeName('--weird--'), 'weird');
  assert.equal(safeName('!!!'), 'my-app');
});

test('starter template: clean, complete and self-consistent', () => {
  const files = rel(STARTER, walk(STARTER));
  // nothing that must never ship
  for (const f of files) assert.doesNotMatch(f, /(^|\/)(node_modules|dist|\.next|coverage)\/|(^|\/)\.env$|package-lock\.json$|\.tsbuildinfo$/, `${f} must not be in the starter`);
  // every backend file with logic has a spec: the starter's own checker, which needs no install
  const check = spawnSync(process.execPath, [path.join(STARTER, 'backend', 'scripts', 'check-specs.js')], { encoding: 'utf8' });
  assert.equal(check.status, 0, check.stdout + check.stderr);
  // container health checks must not rely on how `localhost` resolves inside an image (IPv6 first on some)
  assert.doesNotMatch(fs.readFileSync(path.join(STARTER, 'docker-compose.yml'), 'utf8'), /wget[^\n]*localhost/);
  // every environment variable the code reads is documented in .env.example, and the reverse
  const constants = fs.readFileSync(path.join(STARTER, 'backend/src/common-libs/constants/index.ts'), 'utf8');
  const example = fs.readFileSync(path.join(STARTER, 'backend/.env.example'), 'utf8');
  const read = [...constants.matchAll(/process\.env\.([A-Z_]+)/g)].map((m) => m[1]).filter((v) => v !== 'NODE_ENV');
  for (const v of new Set(read)) assert.match(example, new RegExp(`^${v}=`, 'm'), `${v} is read but missing from .env.example`);
  // only the constants file reads the environment (plus the two entry scripts that must set it up)
  for (const f of files.filter((x) => x.startsWith('backend/src/') && x.endsWith('.ts') && !/constants\/index\.ts$|openapi\.ts$/.test(x))) {
    assert.doesNotMatch(fs.readFileSync(path.join(STARTER, f), 'utf8'), /process\.env/, `${f} reads process.env; use ConfigService`);
  }
  // the frontend's generated types were made from the API description that ships beside the backend
  const api = JSON.parse(fs.readFileSync(path.join(STARTER, 'backend/openapi.json'), 'utf8'));
  const generated = fs.readFileSync(path.join(STARTER, 'frontend/lib/types/api.generated.ts'), 'utf8');
  for (const schema of Object.keys(api.components.schemas)) assert.ok(generated.includes(`${schema}:`), `frontend types lack ${schema}: run api:types`);
  for (const route of Object.keys(api.paths)) assert.ok(generated.includes(`"${route}"`), `frontend types lack ${route}`);
});

test('starter and lite: a spec sits in the tests folder next to the file it tests', () => {
  for (const root of [STARTER, LITE, EXPRESS_LITE, EXPRESS]) {
    for (const spec of rel(root, walk(root)).filter((f) => f.endsWith('.spec.ts') && f.includes('src/'))) {
      const source = path.join(root, path.dirname(path.dirname(spec)), path.basename(spec, '.spec.ts') + '.ts');
      assert.equal(path.basename(path.dirname(spec)), 'tests', `${spec} is not in a tests folder`);
      assert.ok(fs.existsSync(source) || fs.existsSync(path.join(path.dirname(source), 'index.ts')), `${spec}: nothing named ${path.basename(source)} next to its tests folder`);
    }
  }
});

test('starter and lite: agent rules, guides and commands ship; without the kit AGENTS.md + CLAUDE.md, with it one section added', () => {
  const commands = ['feature', 'build', 'change', 'race-test', 'load-test', 'check-work'].map((c) => `.claude/commands/${c}.md`);
  for (const [opts, api] of [[{}, 'backend/'], [{ express: true }, 'backend/'], [{ lite: true }, ''], [{ express: true, lite: true }, '']]) {
    const bare = path.join(tmp(), 'bare');
    starter({ target: bare, 'no-kit': true, ...opts });
    const files = rel(bare, walk(bare));
    for (const f of [...commands, 'AGENTS.md', 'CLAUDE.md', `${api}docs/HOW_WE_BUILD.md`, `${api}docs/TESTING.md`, `${api}docs/CONCURRENCY.md`, `${api}docs/CPU_HEAVY.md`, `${api}scripts/check-size.js`]) assert.ok(files.includes(f), `${f} missing (${api ? 'full' : 'lite'})`);
    assert.ok(!files.includes('AGENTS.starter.md'));
    const agents = fs.readFileSync(path.join(bare, 'AGENTS.md'), 'utf8');
    assert.match(agents, /^# bare: agent index/);
    for (const m of agents.match(/`((?:backend\/)?docs\/[A-Z_]+\.md)`/g)) assert.ok(files.includes(m.slice(1, -1)), `AGENTS.md links ${m}, which is not there`);
    assert.match(fs.readFileSync(path.join(bare, 'CLAUDE.md'), 'utf8'), /@AGENTS\.md/);

    const kit = path.join(tmp(), 'kit');
    starter({ target: kit, ...opts });
    const merged = fs.readFileSync(path.join(kit, 'AGENTS.md'), 'utf8');
    assert.equal(merged.split('## This project (starter)').length, 2, 'the starter section is added once to the kit index');
    assert.match(merged, /Golden rules/, 'the kit index is kept');
    assert.ok(merged.split('\n').length < 100, 'the always-loaded index stays small');
  }
});

test('starter: the file size check passes on the template and fails on a long file', () => {
  const dir = path.join(tmp(), 'size');
  starter({ target: dir, lite: true, 'no-kit': true });
  const check = () => run(dir, path.join(dir, 'scripts', 'check-size.js'));
  assert.equal(check().status, 0, check().stderr);
  fs.writeFileSync(path.join(dir, 'src', 'big.ts'), 'export const x = 1;\n'.repeat(201));
  const r = check();
  assert.equal(r.status, 1);
  assert.match(r.stderr, /src\/big\.ts \(202\)/);
  fs.writeFileSync(path.join(dir, 'src', 'big.spec.ts'), 'export const x = 1;\n'.repeat(400));
  fs.rmSync(path.join(dir, 'src', 'big.ts'));
  assert.equal(check().status, 0, 'specs are not counted');
});

test('starter: sessions, audit fields and the two guides ship, and the README names them', () => {
  const files = rel(STARTER, walk(STARTER));
  for (const f of [
    'backend/src/common-libs/session/session.service.ts', 'backend/src/common-libs/session/session.guard.ts', 'backend/src/common-libs/session/cache-keys.ts',
    'backend/src/common-libs/audit/audit.ts', 'backend/tests/e2e/concurrency.e2e-spec.ts', 'backend/docs/CONCURRENCY.md', 'backend/docs/CPU_HEAVY.md',
  ]) assert.ok(files.includes(f), `${f} is missing from the starter`);
  const read = (f) => fs.readFileSync(path.join(STARTER, f), 'utf8');
  // the schema and the migrations must describe the same tables: a project is created from the migrations
  const schema = read('backend/src/common-libs/prisma/schema.prisma');
  const migrations = files.filter((f) => f.endsWith('migration.sql')).map(read).join('\n');
  assert.match(schema, /model Session \{/);
  assert.match(migrations, /CREATE TABLE "Session"/);
  for (const column of ['isActive', 'createdBy', 'updatedBy']) {
    assert.match(schema, new RegExp(`\\b${column}\\b`), `schema lacks ${column}`);
    assert.match(migrations, new RegExp(`"${column}"`), `no migration adds ${column}`);
  }
  assert.doesNotMatch(schema.slice(schema.indexOf('model User'), schema.indexOf('model Session')), /refreshTokenHash/, 'the refresh token hash lives on the session row');
  // per-address limit first (a flood costs no token check); the session check sits between "valid token" and "allowed role"
  const order = [...read('backend/src/app.module.ts').matchAll(/APP_GUARD, useClass: (\w+)/g)].map((m) => m[1]);
  assert.deepEqual(order, ['GlobalRateLimitGuard', 'JwtAuthGuard', 'SessionGuard', 'RolesGuard', 'RateLimiterGuard']);
  // audit values come from the signed-in user only: no DTO may accept them
  for (const f of files.filter((x) => /dto\.ts$/.test(x))) assert.doesNotMatch(read(f), /createdBy|updatedBy/, `${f} must not carry audit fields`);
  const readme = read('README.md');
  for (const word of ['SessionGuard', '/v1/auth/sessions', 'auditCreate', 'backend/docs/CONCURRENCY.md', 'backend/docs/CPU_HEAVY.md', '/health/live', 'GLOBAL_RATE_LIMIT_PER_MIN', 'TRUST_PROXY_HOPS']) assert.ok(readme.includes(word), `README does not mention ${word}`);
  // the guides point at code that exists
  const guides = read('backend/docs/CONCURRENCY.md') + read('backend/docs/CPU_HEAVY.md');
  for (const m of guides.matchAll(/`((?:tests|src)\/[\w./-]+\.ts)`/g)) assert.ok(files.includes(`backend/${m[1]}`), `a guide names ${m[1]}, which does not exist`);
});

test('starter and its skill say nothing about how or why someone might be assessed', () => {
  const banned = /interview|live[- ]coding|whiteboard/i;
  for (const f of [...walk(STARTER), ...walk(LITE), ...walk(EXPRESS), ...walk(EXPRESS_LITE), path.join(ROOT, 'skills', 'backend-starter', 'SKILL.md'), path.join(ROOT, 'skills', 'timebox', 'SKILL.md'), path.join(ROOT, 'scripts', 'starter-project.js')]) {
    assert.doesNotMatch(fs.readFileSync(f, 'utf8'), banned, f);
  }
});

// ---- lite starter and its pieces
const run = (cwd, ...a) => spawnSync(process.execPath, a, { cwd, encoding: 'utf8' });
const specCheck = (dir) => run(dir, path.join(dir, 'scripts', 'check-specs.js'));

test('lite: NestJS only, nothing that needs infrastructure, name filled in, every logic file has a spec', () => {
  const dir = path.join(tmp(), 'Small One');
  const r = starter({ target: dir, lite: true, 'no-kit': true });
  assert.equal(r.name, 'small-one');
  const files = rel(dir, walk(dir));
  assert.ok(files.includes('src/main.ts') && files.includes('src/app.module.ts') && files.includes('.gitignore') && files.includes('README.md'));
  assert.ok(!files.some((f) => /^(backend|frontend|pieces)\/|docker-compose|Dockerfile|prisma|\/redis\/|\/jwt\//.test(f)), 'lite must not carry Docker, database, Redis or login files');
  const pkg = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));
  assert.equal(pkg.name, 'small-one');
  for (const dep of ['@prisma/client', 'ioredis', '@nestjs/jwt', 'passport', 'bcryptjs']) assert.equal(pkg.dependencies[dep], undefined, `${dep} does not belong in lite`);
  for (const f of walk(dir)) assert.doesNotMatch(fs.readFileSync(f, 'utf8'), /__APP_NAME__/, f);
  const text = files.filter((f) => f.endsWith('.ts')).map((f) => fs.readFileSync(path.join(dir, f), 'utf8')).join('\n');
  assert.doesNotMatch(text, /@prisma\/client|ioredis|passport/, 'no import of a package lite does not install');
  const check = specCheck(dir);
  assert.equal(check.status, 0, check.stdout + check.stderr);
});

test('lite: shared files are byte-for-byte the full starter\'s, so the two cannot drift', () => {
  const dir = path.join(tmp(), 'same');
  starter({ target: dir, lite: true, 'no-kit': true });
  for (const f of LITE_SHARED) {
    assert.ok(fs.existsSync(path.join(STARTER, 'backend', f)), `${f} is listed as shared but is not in the full starter`);
    assert.equal(fs.readFileSync(path.join(dir, f), 'utf8'), fs.readFileSync(path.join(STARTER, 'backend', f), 'utf8'), f);
  }
});

test('lite: sets the kit up with its own commands, and the CLI prints lite next steps', () => {
  const dir = path.join(tmp(), 'with-kit');
  const r = run(tmp(), path.join(ROOT, 'bin', 'agent-workflow-kit.js'), 'starter', dir, '--lite');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /lite \(NestJS only\)[\s\S]*npm install[\s\S]*starter add kv/);
  assert.doesNotMatch(r.stdout, /npm run setup|Docker/);
  const cfg = JSON.parse(fs.readFileSync(path.join(dir, '.agents', 'config.json'), 'utf8'));
  assert.equal(cfg.commands.install, 'npm install');
});

test('add: copies a piece with what it needs, adds its dependency, prints the wiring, never overwrites', () => {
  const dir = path.join(tmp(), 'grow');
  starter({ target: dir, lite: true, 'no-kit': true });
  const r = starter({ add: 'idempotency', target: dir });
  assert.ok(r.added.includes('src/common-libs/redis/kv.service.ts') && r.added.includes('src/common-libs/idempotency/idempotency.interceptor.ts'), 'idempotency brings kv');
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8')).dependencies.ioredis, PIECES.kv.dependencies.ioredis);
  assert.match(r.steps.join('\n'), /npm install[\s\S]*RedisModule[\s\S]*@Idempotent\(\)[\s\S]*npm run check/);
  assert.equal(fs.readFileSync(path.join(dir, 'src/common-libs/redis/kv.service.ts'), 'utf8'), fs.readFileSync(path.join(STARTER, 'backend/src/common-libs/redis/kv.service.ts'), 'utf8'));

  fs.writeFileSync(path.join(dir, 'src/common-libs/redis/kv.service.ts'), '// mine\n');
  const again = starter({ add: 'kv', target: dir });
  assert.deepEqual(again.added, []);
  assert.equal(fs.readFileSync(path.join(dir, 'src/common-libs/redis/kv.service.ts'), 'utf8'), '// mine\n');
  assert.doesNotMatch(again.steps.join('\n'), /npm install/, 'the dependency is already there');

  starter({ add: 'auth-header', target: dir });
  assert.ok(fs.existsSync(path.join(dir, 'src/common-libs/auth/header-auth.guard.ts')));
  fs.writeFileSync(path.join(dir, 'src/common-libs/redis/kv.service.ts'), fs.readFileSync(path.join(STARTER, 'backend/src/common-libs/redis/kv.service.ts')));
  assert.equal(specCheck(dir).status, 0, 'every added file with logic came with its spec');
});

test('add: a piece copies every file its index.ts exports, so it compiles in a lite project', () => {
  for (const [name, piece] of Object.entries(PIECES)) {
    for (const index of piece.files.filter((f) => f.endsWith('/index.ts'))) {
      const dir = path.posix.dirname(index);
      for (const m of fs.readFileSync(path.join(piece.from, index), 'utf8').matchAll(/from '\.\/([\w.-]+)'/g)) {
        assert.ok(piece.files.includes(`${dir}/${m[1]}.ts`), `${name}: ${index} exports ./${m[1]} but the piece does not copy it`);
      }
    }
  }
});

test('add: says what exists for an unknown piece, and refuses a folder that is not a lite project', () => {
  assert.throws(() => starter({ add: 'nope', target: tmp() }), /kv[\s\S]*idempotency[\s\S]*auth-header/);
  assert.throws(() => starter({ add: 'kv', target: tmp() }), /not a lite starter project/);
  const full = path.join(tmp(), 'full');
  starter({ target: full, 'no-kit': true });
  assert.throws(() => starter({ add: 'kv', target: full }), /add to this full project[\s\S]*long-session/); // a full project gets the full pieces
  for (const p of Object.values(PIECES)) for (const f of p.files) assert.ok(fs.existsSync(path.join(p.from, f)), `${f} is listed in a piece but missing`);
});

// ---- Express lite starter

test('express lite: Express 5 only, no NestJS, name filled in, clean template, every logic file has a spec', () => {
  for (const f of rel(EXPRESS_LITE, walk(EXPRESS_LITE))) assert.doesNotMatch(f, /(^|\/)(node_modules|dist|coverage)\/|(^|\/)\.env$|package-lock\.json$|\.tsbuildinfo$/, `${f} must not be in the starter`);
  const dir = path.join(tmp(), 'Plain Api');
  const r = starter({ target: dir, express: true, lite: true, 'no-kit': true });
  assert.equal(r.name, 'plain-api');
  const files = rel(dir, walk(dir));
  for (const f of ['src/main.ts', 'src/app.ts', '.gitignore', 'README.md', '.vscode/launch.json', 'docs/HOW_WE_BUILD.md', 'src/common-libs/rate-limit/rate-limit.middleware.ts']) assert.ok(files.includes(f), `${f} missing`);
  const pkg = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));
  assert.equal(pkg.name, 'plain-api');
  assert.match(pkg.dependencies.express, /^\^5\./);
  assert.ok(!Object.keys({ ...pkg.dependencies, ...pkg.devDependencies }).some((d) => d.startsWith('@nestjs/')), 'no NestJS package');
  const ts = files.filter((f) => f.endsWith('.ts'));
  const text = ts.map((f) => fs.readFileSync(path.join(dir, f), 'utf8')).join('\n');
  assert.doesNotMatch(text, /@nestjs|@Injectable|@Controller/, 'no NestJS code');
  for (const f of walk(dir)) assert.doesNotMatch(fs.readFileSync(f, 'utf8'), /__APP_NAME__/, f);
  // settings: only constants reads the environment (bootstrap hands it to the start-up check); every variable is documented
  for (const f of ts.filter((x) => x.startsWith('src/') && !/constants\/index\.ts$|bootstrap\/main\.ts$/.test(x))) assert.doesNotMatch(fs.readFileSync(path.join(dir, f), 'utf8'), /process\.env/, `${f} reads process.env`);
  const example = fs.readFileSync(path.join(dir, '.env.example'), 'utf8');
  for (const v of new Set([...fs.readFileSync(path.join(dir, 'src/common-libs/constants/index.ts'), 'utf8').matchAll(/process\.env\.([A-Z_]+)/g)].map((m) => m[1]))) assert.match(example, new RegExp(`^${v}=`, 'm'), `${v} missing from .env.example`);
  const check = specCheck(dir);
  assert.equal(check.status, 0, check.stdout + check.stderr);
});

test('express lite: shared files are byte-for-byte the full starter\'s; the README names every setting and the debug entry', () => {
  const dir = path.join(tmp(), 'same-express');
  starter({ target: dir, express: true, lite: true, 'no-kit': true });
  for (const f of EXPRESS_SHARED) {
    assert.ok(fs.existsSync(path.join(STARTER, 'backend', f)), `${f} is listed as shared but is not in the full starter`);
    assert.doesNotMatch(fs.readFileSync(path.join(STARTER, 'backend', f), 'utf8'), /@nestjs/, `${f} is shared with Express but uses NestJS`);
    assert.equal(fs.readFileSync(path.join(dir, f), 'utf8'), fs.readFileSync(path.join(STARTER, 'backend', f), 'utf8'), f);
  }
  const readme = fs.readFileSync(path.join(dir, 'README.md'), 'utf8');
  for (const word of ['GLOBAL_RATE_LIMIT_PER_MIN', 'TRUST_PROXY_HOPS', 'CORS_WHITELIST', 'start:debug', 'x-request-id', 'API (breakpoints in src)']) assert.ok(readme.includes(word), `README does not mention ${word}`);
  assert.ok(JSON.parse(fs.readFileSync(path.join(dir, '.vscode', 'launch.json'), 'utf8')).configurations.some((c) => c.name === 'API (breakpoints in src)'));
});

test('express lite: the CLI sets the kit up and prints Express next steps; NestJS pieces are refused', () => {
  const dir = path.join(tmp(), 'exp-kit');
  const r = run(tmp(), path.join(ROOT, 'bin', 'agent-workflow-kit.js'), 'starter', dir, '--express', '--lite');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /Express 5[\s\S]*npm install[\s\S]*start:dev[\s\S]*9229/);
  assert.doesNotMatch(r.stdout, /starter add|Docker/);
  assert.match(JSON.parse(fs.readFileSync(path.join(dir, '.agents', 'config.json'), 'utf8')).stack || fs.readFileSync(path.join(dir, 'AGENTS.md'), 'utf8'), /Express/);
  assert.throws(() => starter({ add: 'kv', target: dir }), /NestJS code[\s\S]*rate-limit/);
});

test('small starters: every relative import resolves inside the template folder; mirrored copies equal the full starter', () => {
  for (const [name, root] of [['lite', LITE], ['express-lite', EXPRESS_LITE]]) {
    for (const f of rel(root, walk(root)).filter((x) => x.endsWith('.ts') && !x.startsWith('pieces/'))) {
      for (const m of fs.readFileSync(path.join(root, f), 'utf8').matchAll(/from '(\.{1,2}\/[^']+)'/g)) {
        const target = path.join(root, path.dirname(f), m[1]);
        assert.ok(fs.existsSync(`${target}.ts`) || fs.existsSync(path.join(target, 'index.ts')), `${name}/${f} imports ${m[1]}, which is not in the template folder`);
      }
    }
    for (const f of MIRRORED[name]) assert.equal(fs.readFileSync(path.join(root, f), 'utf8'), fs.readFileSync(path.join(STARTER, 'backend', f), 'utf8'), `${name}/${f} drifted from the full starter`);
  }
});

// ---- Express full starter: the same API as the NestJS one

test('express: the template folder is complete: clean, every logic file has a spec, every relative import resolves', () => {
  const files = rel(EXPRESS, walk(EXPRESS));
  for (const f of files) assert.doesNotMatch(f, /(^|\/)(node_modules|dist|coverage)\/|(^|\/)\.env$|package-lock\.json$|\.tsbuildinfo$/, `${f} must not be in the starter`);
  const check = run(ROOT, path.join(EXPRESS, 'backend', 'scripts', 'check-specs.js'));
  assert.equal(check.status, 0, check.stdout + check.stderr);
  for (const f of files.filter((x) => x.endsWith('.ts'))) {
    for (const m of fs.readFileSync(path.join(EXPRESS, f), 'utf8').matchAll(/(?:from|require\()\s*'(\.{1,2}\/[^']+)'/g)) {
      const target = path.join(EXPRESS, path.dirname(f), m[1]);
      assert.ok([target, `${target}.ts`, path.join(target, 'index.ts')].some((t) => fs.existsSync(t) && fs.statSync(t).isFile()), `express/${f} imports ${m[1]}, which is not in the template folder`);
    }
  }
  const text = files.filter((f) => f.endsWith('.ts')).map((f) => fs.readFileSync(path.join(EXPRESS, f), 'utf8')).join('\n');
  assert.doesNotMatch(text, /@nestjs|@Injectable|@Controller/, 'no NestJS code');
});

test('express: shared files are exact copies of the NestJS backend and of express-lite', () => {
  assert.ok(EXPRESS_COPIES.nest.length && EXPRESS_COPIES.lite.length);
  for (const [source, copy] of expressCopies()) {
    assert.ok(fs.existsSync(copy), `${path.relative(ROOT, copy)} is missing: copy it from ${path.relative(ROOT, source)}`);
    assert.doesNotMatch(fs.readFileSync(source, 'utf8'), /@nestjs/, `${path.relative(ROOT, source)} is shared with Express but uses NestJS`);
    assert.equal(fs.readFileSync(copy, 'utf8'), fs.readFileSync(source, 'utf8'), `${path.relative(ROOT, copy)} drifted from ${path.relative(ROOT, source)}: copy it again`);
  }
});

test('express: the same API as the NestJS starter: every route in openapi.json is mounted, and no other', () => {
  const backend = path.join(EXPRESS, 'backend');
  const app = fs.readFileSync(path.join(backend, 'src', 'app.ts'), 'utf8');
  const mounted = [];
  for (const [, prefix, fn] of app.matchAll(/app\.use\('(\/v1\/[\w-]+)', (\w+)\(/g)) {
    const file = rel(backend, walk(path.join(backend, 'src', 'modules'))).find((f) => f.endsWith('.routes.ts') && fs.readFileSync(path.join(backend, f), 'utf8').includes(`function ${fn}(`));
    assert.ok(file, `no routes file defines ${fn}`);
    for (const [, method, sub] of fs.readFileSync(path.join(backend, file), 'utf8').matchAll(/router\.(get|post|patch|put|delete)\('([^']*)'/g)) {
      mounted.push(`${method} ${(prefix + (sub === '/' ? '' : sub)).replace(/:(\w+)/g, '{$1}')}`);
    }
  }
  const api = JSON.parse(fs.readFileSync(path.join(backend, 'openapi.json'), 'utf8'));
  const described = Object.entries(api.paths).flatMap(([p, methods]) => Object.keys(methods).map((m) => `${m} ${p}`));
  assert.deepEqual(mounted.sort(), described.sort());
});

test('express: a project has the full layout, Express backend, the shared frontend and Docker, settings documented', () => {
  const dir = path.join(tmp(), 'Full Express');
  const r = starter({ target: dir, express: true, 'with-frontend': true, 'no-kit': true });
  assert.equal(r.name, 'full-express');
  assert.match(r.kind, /Express 5, with frontend/);
  const files = rel(dir, walk(dir));
  for (const f of ['docker-compose.yml', 'scripts/setup.js', 'scripts/check.js', '.vscode/launch.json', 'backend/src/app.ts', 'backend/Dockerfile', 'backend/openapi.json', 'backend/src/common-libs/prisma/schema.prisma', 'backend/tests/e2e/concurrency.e2e-spec.ts', 'frontend/lib/api-client.ts']) assert.ok(files.includes(f), `${f} missing`);
  assert.ok(!files.some((f) => /app\.module\.ts$|\.module\.ts$|nest-cli\.json$/.test(f)), 'no NestJS file');
  const pkg = JSON.parse(fs.readFileSync(path.join(dir, 'backend', 'package.json'), 'utf8'));
  assert.equal(pkg.name, 'full-express-backend');
  assert.match(pkg.dependencies.express, /^\^5\./);
  assert.ok(pkg.scripts.openapi, 'frontend api:check calls the backend openapi script');
  assert.ok(!Object.keys({ ...pkg.dependencies, ...pkg.devDependencies }).some((d) => d.startsWith('@nestjs/') || d.startsWith('passport')));
  for (const f of walk(dir)) assert.doesNotMatch(fs.readFileSync(f, 'utf8'), /__APP_NAME__/, f);
  const ts = files.filter((f) => f.startsWith('backend/src/') && f.endsWith('.ts'));
  for (const f of ts.filter((x) => !/constants\/index\.ts$|bootstrap\/main\.ts$/.test(x))) assert.doesNotMatch(fs.readFileSync(path.join(dir, f), 'utf8'), /process\.env/, `${f} reads process.env`);
  const example = fs.readFileSync(path.join(dir, 'backend', '.env.example'), 'utf8');
  for (const v of new Set([...fs.readFileSync(path.join(dir, 'backend/src/common-libs/constants/index.ts'), 'utf8').matchAll(/process\.env\.([A-Z_]+)/g)].map((m) => m[1]).filter((x) => x !== 'NODE_ENV'))) assert.match(example, new RegExp(`^${v}=`, 'm'), `${v} missing from .env.example`);
  const readme = fs.readFileSync(path.join(dir, 'README.md'), 'utf8');
  for (const word of ['Express 5', 'guard(UserRole.ADMIN)', 'limit(', 'idempotent(', '/v1/auth/sessions', 'auditCreate', 'openapi.json', 'GLOBAL_RATE_LIMIT_PER_MIN', 'TRUST_PROXY_HOPS', 'start:debug', 'x-request-id', 'API (breakpoints in backend/src)']) assert.ok(readme.includes(word), `README does not mention ${word}`);
  assert.ok(JSON.parse(fs.readFileSync(path.join(dir, '.vscode', 'launch.json'), 'utf8')).configurations.some((c) => c.name === 'API (breakpoints in backend/src)'));
});

test('express: the CLI prints the full next steps; NestJS pieces are refused in it', () => {
  const dir = path.join(tmp(), 'exp-full-kit');
  const r = run(tmp(), path.join(ROOT, 'bin', 'agent-workflow-kit.js'), 'starter', dir, '--express', '--no-kit');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /Express 5, backend only[\s\S]*npm run setup[\s\S]*9229[\s\S]*test:e2e/);
  assert.throws(() => starter({ add: 'kv', target: dir }), /NestJS code/);
});

// ---- full-project pieces (starters/pieces/<name>/{base,after}) ----

const pieceFiles = (name, kind) => {
  const root = path.join(FULL_PIECES_DIR, name, kind);
  return fs.existsSync(root) ? rel(root, walk(root)) : [];
};
/** Where a project file of the full starter lives in this repository. */
const templateOf = (projectPath) => (projectPath === '.gitignore' ? path.join(STARTER, 'gitignore') : path.join(STARTER, projectPath));
/** The lines a piece adds to one file: in after/, not in base/. */
const addedLines = (name, file) => {
  const base = new Set(fs.readFileSync(path.join(FULL_PIECES_DIR, name, 'base', file), 'utf8').split('\n'));
  return fs.readFileSync(path.join(FULL_PIECES_DIR, name, 'after', file), 'utf8').split('\n').filter((l) => l.trim() && !base.has(l));
};
const hasGit = spawnSync('git', ['--version']).status === 0;

test('full pieces: each folder is complete, and needs only pieces that exist', () => {
  assert.deepEqual(Object.keys(FULL_PIECES).sort(), fs.readdirSync(FULL_PIECES_DIR).sort());
  for (const [name, piece] of Object.entries(FULL_PIECES)) {
    assert.ok(piece.what && piece.steps.length, `${name}: what and steps`);
    for (const need of piece.needs || []) assert.ok(FULL_PIECES[need], `${name} needs ${need}`);
    const after = pieceFiles(name, 'after');
    for (const f of pieceFiles(name, 'base')) assert.ok(after.includes(f), `${name}: base/${f} has no after/ twin`);
    assert.ok(after.some((f) => /\.spec\.ts$/.test(f)), `${name} brings tests`);
  }
});

test('full pieces: base/ equals the starter today (or the piece it needs), so a core change cannot silently break a merge', () => {
  for (const [name, piece] of Object.entries(FULL_PIECES)) {
    for (const f of pieceFiles(name, 'base')) {
      const from = (piece.needs || []).map((n) => path.join(FULL_PIECES_DIR, n, 'after', f)).find((x) => fs.existsSync(x)) ?? templateOf(f);
      assert.equal(fs.readFileSync(path.join(FULL_PIECES_DIR, name, 'base', f), 'utf8'), fs.readFileSync(from, 'utf8'), `${name}/base/${f} drifted from ${path.relative(ROOT, from)}: rebuild the piece on the current starter`);
    }
  }
});

test('full pieces: each one alone, and all together in two orders, merge without conflict and keep every added line', { skip: !hasGit && 'git not found' }, () => {
  const orders = [...Object.keys(FULL_PIECES).map((n) => [n]), Object.keys(FULL_PIECES), [...Object.keys(FULL_PIECES)].reverse()];
  for (const order of orders) {
    const dir = path.join(tmp(), 'full-' + order.join('-'));
    starter({ target: dir, 'no-kit': true });
    const applied = new Set();
    for (const name of order) {
      const r = starter({ add: name, target: dir });
      for (const n of [...(FULL_PIECES[name].needs || []), name]) applied.add(n);
      assert.match(r.steps.join('\n'), /npm run check && npm run test:e2e$/);
    }
    for (const name of applied) {
      for (const f of pieceFiles(name, 'after')) {
        const text = fs.readFileSync(path.join(dir, f), 'utf8');
        assert.doesNotMatch(text, /^(<<<<<<<|>>>>>>>)/m, `${order}: conflict in ${f}`);
        if (fs.existsSync(path.join(FULL_PIECES_DIR, name, 'base', f))) for (const line of addedLines(name, f)) assert.ok(text.includes(line), `${order}: ${f} lost "${line.trim()}" of ${name}`);
      }
    }
    const again = starter({ add: order[order.length - 1], target: dir });
    assert.ok(again.skipped.includes(order[order.length - 1]), 'adding a piece twice changes nothing');
  }
});

test('add: full pieces only in full NestJS projects, lite pieces only in lite ones; the error lists what fits', () => {
  const full = path.join(tmp(), 'full-only');
  starter({ target: full, 'no-kit': true });
  assert.throws(() => starter({ add: 'kv', target: full }), /long-session[\s\S]*password-reset/);
  const lite = path.join(tmp(), 'lite-only');
  starter({ target: lite, lite: true, 'no-kit': true });
  assert.throws(() => starter({ add: 'password-reset', target: lite }), /kv[\s\S]*auth-header/);
  const express = path.join(tmp(), 'express-full');
  starter({ target: express, express: true, 'no-kit': true });
  assert.throws(() => starter({ add: 'mail', target: express }), /NestJS code/);
});

// ---- frontend look and rules (starters/app/frontend) ----

test('frontend: the UI rules doc, its rules test and the theme ship with the starter; the template itself keeps the rules', () => {
  const fe = path.join(STARTER, 'frontend');
  for (const f of ['docs/HOW_WE_BUILD_UI.md', 'tests/ui-rules.test.ts', 'tests/ui-components.test.tsx', 'app/globals.css', 'lib/theme.ts']) assert.ok(fs.existsSync(path.join(fe, f)), `${f} missing`);
  const css = fs.readFileSync(path.join(fe, 'app/globals.css'), 'utf8');
  for (const role of ['page', 'surface', 'sunken', 'line', 'ink', 'muted', 'faint', 'accent', 'danger', 'scrim']) assert.equal(css.match(new RegExp(`--${role}:`, 'g'))?.length, 2, `--${role} needs a light and a dark value`);
  // Same checks as the starter's tests/ui-rules.test.ts, so the kit's own template cannot drift (the kit never installs it).
  const palette = /\b(?:bg|text|border|ring|from|via|to)-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|green|emerald|blue|indigo|violet|purple|pink|rose|white|black)(?:-\d{2,3})?\b/;
  for (const f of rel(fe, walk(fe)).filter((x) => /^(app|components)\/.*\.tsx?$/.test(x))) {
    const text = fs.readFileSync(path.join(fe, f), 'utf8');
    assert.doesNotMatch(text, palette, `${f}: raw palette colour`);
    assert.doesNotMatch(text, /#[0-9a-fA-F]{3,8}\b/, `${f}: hex colour`);
    assert.doesNotMatch(text, /\bwindow\.(?:confirm|alert|prompt)\(/, `${f}: browser dialog`);
  }
  assert.match(fs.readFileSync(path.join(STARTER, 'AGENTS.starter.md'), 'utf8'), /frontend\/docs\/HOW_WE_BUILD_UI\.md/);
});
