'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { ROOT } = require('./helpers');
const { starter, safeName, STARTER, LITE, LITE_SHARED, PIECES } = require('../scripts/starter-project');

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
  for (const root of [STARTER, path.resolve(STARTER, '..', 'lite')]) {
    for (const spec of rel(root, walk(root)).filter((f) => f.endsWith('.spec.ts') && f.includes('src/'))) {
      const source = path.join(root, path.dirname(path.dirname(spec)), path.basename(spec, '.spec.ts') + '.ts');
      assert.equal(path.basename(path.dirname(spec)), 'tests', `${spec} is not in a tests folder`);
      assert.ok(fs.existsSync(source) || fs.existsSync(path.join(path.dirname(source), 'index.ts')), `${spec}: nothing named ${path.basename(source)} next to its tests folder`);
    }
  }
});

test('starter and lite: agent rules, guides and commands ship; without the kit AGENTS.md + CLAUDE.md, with it one section added', () => {
  const commands = ['feature', 'build', 'change', 'race-test', 'load-test', 'check-work'].map((c) => `.claude/commands/${c}.md`);
  for (const [opts, api] of [[{}, 'backend/'], [{ lite: true }, '']]) {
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
  for (const f of [...walk(STARTER), ...walk(LITE), path.join(ROOT, 'skills', 'backend-starter', 'SKILL.md'), path.join(ROOT, 'scripts', 'starter-project.js')]) {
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
  assert.throws(() => starter({ add: 'kv', target: full }), /already has every piece/);
  for (const p of Object.values(PIECES)) for (const f of p.files) assert.ok(fs.existsSync(path.join(p.from, f)), `${f} is listed in a piece but missing`);
});
