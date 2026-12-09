#!/usr/bin/env node
'use strict';
/**
 * Creates a new project from the starter in starters/app: a NestJS + Prisma + PostgreSQL API with
 * login and users, ready to run, and (only when asked) a Next.js frontend that signs in against it.
 * Then sets the workflow kit up in it (AGENTS.md, .agents/), unless --no-kit.
 *
 *   starter-project.js <dir> [--name my-app] [--with-frontend] [--no-kit] [--force] [--dry-run]
 *   starter-project.js <dir> --express           the same API (routes, answers, database, Docker, frontend) on plain Express 5
 *   starter-project.js <dir> --lite              the small one: NestJS only, no Docker, no database, no login
 *   starter-project.js <dir> --express --lite    as small, on plain Express 5: no decorators, no DI, easy to step through
 *   starter-project.js add <piece> [--target <dir>]   add a building block to a lite project (kv, idempotency, auth-header)
 *   starter-project.js --target <dir> ...        same, with a flag instead of a position
 *
 * --lite is the same layout and the same code as the full starter with the parts that need
 * infrastructure left out. Most of its files are read straight from starters/app/backend (LITE_SHARED
 * below), so the two cannot drift; starters/lite/ holds only the few files that must differ.
 * `add <piece>` copies a block's files, again from the full starter, and prints how to wire it in.
 * --express --lite keeps the same folders, answer shape, checks and docs, with Express code of its own in
 * starters/express-lite/; the few files that need no framework (EXPRESS_SHARED) come from the full starter.
 * --express (full) is starters/app with its backend/ and README replaced by starters/express/. That
 * folder is complete on its own (it opens in an editor without errors): files it shares with the
 * NestJS backend or with express-lite are real copies, listed in EXPRESS_COPIES, kept equal by a test.
 *
 * What it does to the copied files, nothing else:
 *   - `__APP_NAME__` becomes the project name (default: the folder name, made safe for npm);
 *   - `gitignore` becomes `.gitignore` (npm leaves real .gitignore files out of a package);
 *   - `frontend/`, and the `web` service in docker-compose.yml, are left out unless --with-frontend.
 *   - `AGENTS.starter.md` (the project's own agent rules, small) becomes AGENTS.md with a CLAUDE.md
 *     that imports it; with the kit, its "This project" section is added to the kit's AGENTS.md instead.
 * It refuses a folder that already has files, unless --force (which still never deletes anything).
 * It installs nothing and starts nothing: the printed next steps do that (`npm run setup`).
 */
const fs = require('fs');
const path = require('path');

const STARTER = path.resolve(__dirname, '..', 'starters', 'app');
const LITE = path.resolve(__dirname, '..', 'starters', 'lite');
const EXPRESS = path.resolve(__dirname, '..', 'starters', 'express');
const EXPRESS_LITE = path.resolve(__dirname, '..', 'starters', 'express-lite');
const FULL_BACKEND = path.join(STARTER, 'backend');

/**
 * Files a lite project takes unchanged from the full starter's backend. A file that a lite-only file
 * imports is not listed here but kept as a copy in starters/lite (MIRRORED), so the folder opens in an
 * editor without "Cannot find module"; a test keeps each copy equal to the full starter's.
 */
const LITE_SHARED = [
  'nest-cli.json', 'tsconfig.json', 'tsconfig.build.json', 'scripts/check-specs.js', 'scripts/check-size.js', 'src/main.ts',
  'docs/HOW_WE_BUILD.md', 'docs/TESTING.md', 'docs/CONCURRENCY.md', 'docs/CPU_HEAVY.md',
  'src/common-libs/api-response/index.ts', 'src/common-libs/api-response/response-dto.ts', 'src/common-libs/api-response/response.interceptor.ts',
  'src/common-libs/bootstrap/index.ts', 'src/common-libs/bootstrap/main.ts',
  'src/common-libs/logger/index.ts', 'src/common-libs/logger/app-logger.ts', 'src/common-libs/logger/masker.ts', 'src/common-libs/logger/tests/masker.spec.ts', 'src/common-libs/logger/tests/app-logger.spec.ts',
  'src/common-libs/cors/index.ts', 'src/common-libs/cors/config.ts',
  'src/common-libs/swagger/index.ts', 'src/common-libs/swagger/swagger.service.ts',
  'src/common-libs/validation/index.ts', 'src/common-libs/validation/validationPipe.ts',
  'src/common-libs/utils/circuit-breaker.ts', 'src/common-libs/utils/pagination.ts',
  'src/common-libs/api-response/tests/response.interceptor.spec.ts',
  'src/common-libs/utils/tests/circuit-breaker.spec.ts', 'src/common-libs/utils/tests/pagination.spec.ts',
];

/** Files an Express project takes unchanged from the full starter's backend: they use no NestJS. */
const EXPRESS_SHARED = [
  'tsconfig.build.json', 'scripts/check-size.js', 'docs/TESTING.md', 'docs/CONCURRENCY.md', 'docs/CPU_HEAVY.md',
  'src/common-libs/utils/circuit-breaker.ts', 'src/common-libs/utils/pagination.ts',
  'src/common-libs/utils/tests/circuit-breaker.spec.ts', 'src/common-libs/utils/tests/pagination.spec.ts',
];

/** Copies of full-starter files kept inside a small starter's own folder; tests/starter.test.js checks they stay equal. */
const MIRRORED = {
  lite: ['src/common-libs/api-response/response-dto.ts', 'src/common-libs/constants/tests/fake-config.ts'],
  'express-lite': ['src/common-libs/api-response/response-dto.ts'],
};

/**
 * Files of starters/express/backend that are exact copies: of the NestJS backend (no NestJS in
 * them) or of express-lite. A path ending in / is a whole folder. When you change the original,
 * copy it here too; tests/starter.test.js fails until the two are equal.
 */
const EXPRESS_COPIES = {
  nest: [
    '.dockerignore', 'tsconfig.build.json', 'openapi.json', 'scripts/check-size.js', 'docs/TESTING.md', 'docs/CONCURRENCY.md', 'docs/CPU_HEAVY.md',
    'src/common-libs/prisma/schema.prisma', 'src/common-libs/prisma/seed.ts', 'src/common-libs/prisma/migrations/',
    'src/common-libs/api-response/response-dto.ts', 'src/common-libs/audit/', 'src/common-libs/utils/',
    'src/common-libs/user-roles/user-role.enum.ts', 'src/common-libs/jwt/jwt.dto.ts', 'src/common-libs/jwt/user.entity.ts',
    'src/common-libs/session/cache-keys.ts', 'src/common-libs/session/session.dto.ts', 'src/common-libs/session/tests/cache-keys.spec.ts',
    'src/common-libs/redis/memory-store.ts', 'src/common-libs/redis/tests/memory-store.spec.ts',
    'tests/e2e/env.ts', 'tests/e2e/global-setup.js', 'tests/e2e/jest-e2e.json',
  ],
  lite: [
    'tsconfig.json', 'scripts/check-specs.js', 'src/main.ts', 'src/common-libs/bootstrap/index.ts', 'src/common-libs/logger/',
    'src/common-libs/api-response/error-handler.ts', 'src/common-libs/api-response/http-error.ts', 'src/common-libs/api-response/respond.ts', 'src/common-libs/api-response/tests/error-handler.spec.ts', 'src/common-libs/api-response/tests/http-error.spec.ts', 'src/common-libs/api-response/tests/respond.spec.ts',
    'src/common-libs/validation/index.ts', 'src/common-libs/validation/parse.ts', 'src/common-libs/validation/tests/parse.spec.ts',
  ],
};

/** EXPRESS_COPIES as [source file, copy] pairs, folders expanded from the source side. */
function expressCopies() {
  const from = { nest: FULL_BACKEND, lite: EXPRESS_LITE };
  return Object.entries(EXPRESS_COPIES).flatMap(([side, list]) =>
    list.flatMap((rel) => (rel.endsWith('/') ? walk(path.join(from[side], rel)).map((f) => path.relative(from[side], f).split(path.sep).join('/')) : [rel])).map((rel) => [path.join(from[side], rel), path.join(EXPRESS, 'backend', rel)]),
  );
}

const FULL_PIECES_DIR = path.resolve(__dirname, '..', 'starters', 'pieces');
const MIGRATE = 'npm --prefix backend run db:migrate:deploy   (adds its table or column to your database)';
/**
 * Building blocks for a full NestJS project (`starter add <piece>` inside it). Each piece folder holds
 * after/ (every file the piece adds or changes, as it should end up) and base/ (the changed files as
 * the piece found them). A changed file is merged with `git merge-file --union`: your own edits stay,
 * and two pieces that add lines at the same place both keep theirs, in any order.
 */
const FULL_PIECES = {
  'long-session': {
    what: 'stay signed in 30 days (sliding refresh) with a hard end after 90 days (Session.expiresAt)',
    steps: [MIGRATE, 'Optional in backend/.env: JWT_REFRESH_TOKEN_EXPIRY=30d (the new default), SESSION_ABSOLUTE_DAYS=90.'],
  },
  'login-lockout': {
    what: 'lock one account for 15 minutes after 5 wrong passwords (429), same answer and timing for unknown emails',
    steps: ['Tune login.lockout in backend/src/common-libs/constants/index.ts if needed (maxFailures, windowMinutes, lockMinutes).'],
  },
  mail: {
    what: 'MailService.enqueue() + an outbox table and worker: retries with backoff, sent once across API copies; development mails are files in MAIL_DIR',
    steps: [MIGRATE, 'Before real use: replace MAIL_TRANSPORT in backend/src/common-libs/mail/mail.module.ts with your provider (SES, SendGrid, SMTP).'],
  },
  'password-reset': {
    what: 'POST /v1/auth/password/forgot and /reset: one-time 30-minute link (hashed), same answer for unknown emails, reset signs out every device',
    needs: ['mail'],
    steps: [
      MIGRATE,
      'Set APP_PUBLIC_URL in backend/.env: links point to <APP_PUBLIC_URL>/reset-password?token=...',
      'With the Next.js app: add a /reset-password page that reads ?token= and posts { token, newPassword }; then `npm --prefix frontend run api:types`.',
    ],
  },
};

const C = 'src/common-libs/';
/** Building blocks for a lite project: where the files come from, what they need, and the wiring a person or agent does by hand. */
const PIECES = {
  kv: {
    what: 'KvService (key-value store with expiry; Redis, or memory when REDIS_URL is empty) and @RateLimit',
    from: FULL_BACKEND,
    files: ['index.ts', 'kv.service.ts', 'memory-store.ts', 'rate-limit.ts', 'rate-limit.decorator.ts', 'rate-limiter.guard.ts', 'global-rate-limit.guard.ts', 'redis.module.ts'].map((f) => `${C}redis/${f}`).concat(['kv.service', 'memory-store', 'rate-limit', 'rate-limiter.guard', 'global-rate-limit.guard'].map((f) => `${C}redis/tests/${f}.spec.ts`)),
    dependencies: { ioredis: '^5.4.1' },
    steps: [
      "app.module.ts: import { GlobalRateLimitGuard, RateLimiterGuard, RedisModule } from 'common-libs/redis'; add RedisModule to imports.",
      "Per-address limit on every route: add FIRST in providers, before any auth guard: { provide: APP_GUARD, useClass: GlobalRateLimitGuard }  (APP_GUARD comes from '@nestjs/core'). 300 a minute; GLOBAL_RATE_LIMIT_PER_MIN=0 turns it off.",
      "Per-route limits: add to providers AFTER any auth guard: { provide: APP_GUARD, useClass: RateLimiterGuard }.",
      "Use it: add a rule to `rateLimit` in common-libs/constants/index.ts, then @RateLimit('<rule>') on the route. Inject KvService where you need get / set / setNx / incrWithTtl / delIfEquals.",
    ],
  },
  idempotency: {
    what: '@Idempotent(): a repeated request with the same Idempotency-Key returns the first answer',
    needs: ['kv'],
    from: FULL_BACKEND,
    files: ['index.ts', 'idempotency.interceptor.ts', 'idempotent.decorator.ts'].map((f) => `${C}idempotency/${f}`).concat([`${C}idempotency/tests/idempotency.interceptor.spec.ts`]),
    steps: [
      "Needs RedisModule in app.module.ts (see the kv steps).",
      "Use it: import { Idempotent } from 'common-libs/idempotency'; put @Idempotent() on a route that creates or changes something. Clients send the header Idempotency-Key: <fresh uuid per action>.",
      "Add an end-to-end test: same key twice gives the same answer and one record; same key with another body gives 422.",
    ],
  },
  'auth-header': {
    what: 'HeaderAuthGuard, @Public(), @User(): the caller is taken from the x-user-id header (a stand-in for real login)',
    from: path.join(LITE, 'pieces', 'auth-header'),
    files: ['index.ts', 'header-auth.guard.ts', 'public.decorator.ts', 'user.decorator.ts', 'user.entity.ts'].map((f) => `${C}auth/${f}`).concat([`${C}auth/tests/header-auth.guard.spec.ts`]),
    steps: [
      "app.module.ts: import { HeaderAuthGuard } from 'common-libs/auth'; add FIRST in providers: { provide: APP_GUARD, useClass: HeaderAuthGuard }.",
      "modules/health/health.controller.ts: add @Public() to check() (import { Public } from 'common-libs/auth'), or health needs the header too.",
      "Use it: @User('userId') userId: string in a handler; scope every query to that id. Update the e2e tests: send x-user-id, and add one test that a missing header is 401.",
    ],
  },
};
const PLACEHOLDER = /__APP_NAME__/g;
/** Rules for agents in a starter project. Not named AGENTS.md here, so tools do not load it while working on the kit. */
const NOTES = 'AGENTS.starter.md';
const NOTES_SECTION = '## This project (starter)';
/** Slash commands both starters ship (from starters/app). */
const COMMANDS = '.claude/commands';
/** In docker-compose.yml the web service sits between these two comment lines, so a backend-only project can leave it out. */
const FRONTEND_BLOCK = /^[ \t]*# >>> frontend\n[\s\S]*?^[ \t]*# <<< frontend\n/m;
const FRONTEND_MARK = /^[ \t]*# (>>>|<<<) frontend\n/gm;

const TEXT = /\.(ts|tsx|js|json|md|yml|yaml|prisma|sql|css|toml|example)$|(^|\/)(Dockerfile|gitignore|\.dockerignore)$/;

function args(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) {
      (out._ = out._ || []).push(a); // bare words: the folder, or `add <piece>`
      continue;
    }
    const next = argv[i + 1];
    if (next === undefined || next.startsWith('--')) out[a.slice(2)] = true;
    else out[a.slice(2)] = argv[++i];
  }
  const words = out._ || [];
  if (words[0] === 'add') {
    out.add = words[1] || true;
  } else if (!out.target) {
    out.target = words[0];
  }
  return out;
}

/** A name npm, Docker and Postgres all accept: lower case letters, digits and dashes. */
function safeName(name) {
  return String(name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'my-app';
}

const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));

/** How the two small starters differ: where their own files are, what they share, what to say next. */
const SMALL = {
  lite: {
    dir: LITE,
    shared: LITE_SHARED,
    flag: '--lite',
    kind: 'lite (NestJS only)',
    kit: { summary: 'API built from the agent-workflow-kit lite starter.', stack: 'NestJS 10, TypeScript' },
    next: [
      'npm run start:dev      # API on http://localhost:3000/v1, docs on /docs',
      'Add a building block when you need it:  npx @beastab/agent-workflow-kit starter add kv | idempotency | auth-header',
    ],
  },
  'express-lite': {
    dir: EXPRESS_LITE,
    shared: EXPRESS_SHARED,
    flag: '--express --lite',
    kind: 'Express 5, lite',
    kit: { summary: 'API built from the agent-workflow-kit Express lite starter.', stack: 'Express 5, TypeScript, zod' },
    next: [
      'npm run start:dev      # API on http://localhost:3000/v1/health',
      'Debug: VS Code "API (breakpoints in src)", or npm run start:debug and attach to port 9229',
    ],
  },
};

/** A small starter (lite or express): shared files from the full backend, then its own files on top. */
function small(opts, which) {
  const s = SMALL[which];
  if (!opts.target) throw new Error(`Give the folder to create: starter <dir> ${s.flag}`);
  const target = path.resolve(opts.target);
  const name = safeName(opts.name && opts.name !== true ? opts.name : path.basename(target));
  const dry = Boolean(opts['dry-run']);
  const report = { target, name, lite: true, express: which === 'express-lite', kind: s.kind, frontend: false, written: [], kit: null, next: [] };
  const existing = fs.existsSync(target) ? fs.readdirSync(target).filter((f) => f !== '.git') : [];
  if (existing.length && !opts.force) throw new Error(`${target} is not empty (${existing.slice(0, 3).join(', ')}${existing.length > 3 ? ', ...' : ''}). Choose a new folder, or pass --force to add beside what is there (existing files are kept).`);

  const own = walk(s.dir).map((f) => path.relative(s.dir, f).split(path.sep).join('/')).filter((rel) => !rel.startsWith('pieces/') && rel !== NOTES);
  const commands = walk(path.join(STARTER, COMMANDS)).map((f) => [f, path.relative(STARTER, f).split(path.sep).join('/')]);
  const sources = [...s.shared.map((rel) => [path.join(FULL_BACKEND, rel), rel]), ...commands, ...own.map((rel) => [path.join(s.dir, rel), rel === 'gitignore' ? '.gitignore' : rel])];
  for (const [src, rel] of sources) {
    const dest = path.join(target, rel);
    if (fs.existsSync(dest)) continue;
    if (!dry) {
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.writeFileSync(dest, fs.readFileSync(src, 'utf8').replace(PLACEHOLDER, name));
    }
    report.written.push(rel);
  }
  if (!opts['no-kit']) report.kit = setUpKit(target, name, { ...s.kit, sourceDirs: 'src', install: 'npm install', build: 'npm run build', dev: 'npm run start:dev', preset: opts.preset, dry });
  writeAgentNotes(target, path.join(s.dir, NOTES), name, !opts['no-kit'], dry, report);
  report.next = [`cd ${opts.target}`, 'npm install', 'npm run check && npm run test:e2e   # everything green before you change anything', ...s.next];
  return report;
}

/** Copy one building block into a lite project and say how to wire it. Existing files are never overwritten. */
function add(opts) {
  const piece = opts.add;
  const target = path.resolve(opts.target && opts.target !== true ? opts.target : '.');
  const list = (table) => Object.entries(table).map(([k, v]) => `\n  ${k.padEnd(15)} ${v.what}`).join('');
  if (fs.existsSync(path.join(target, 'backend', 'src', 'common-libs'))) {
    const backendDeps = (JSON.parse(fs.readFileSync(path.join(target, 'backend', 'package.json'), 'utf8')).dependencies) || {};
    if (!backendDeps['@nestjs/core']) throw new Error('These pieces are NestJS code. In an Express project, build the same thing by hand with the piece in starters/pieces/<name>/after as the reference.');
    if (piece === true || !FULL_PIECES[piece]) throw new Error(`Name the piece to add to this full project: ${list(FULL_PIECES)}`);
    return addToFull(target, piece);
  }
  if (piece === true || !PIECES[piece]) throw new Error(`Name the piece to add: ${list(PIECES)}`);
  if (!fs.existsSync(path.join(target, 'src', 'common-libs'))) throw new Error(`${target} is not a lite starter project (no src/common-libs). Run this inside the project, or pass --target <dir>.`);
  const deps = (JSON.parse(fs.readFileSync(path.join(target, 'package.json'), 'utf8')).dependencies) || {};
  if (!deps['@nestjs/core']) throw new Error('These pieces are NestJS code. An Express starter project already has a rate limit (common-libs/rate-limit); add the rest as plain middleware (see its README).');

  const order = [...(PIECES[piece].needs || []), piece];
  const report = { target, added: [], kept: [], dependencies: {}, steps: [] };
  for (const name of order) {
    const p = PIECES[name];
    for (const rel of p.files) {
      const dest = path.join(target, rel);
      if (fs.existsSync(dest)) {
        report.kept.push(rel);
        continue;
      }
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.copyFileSync(path.join(p.from, rel), dest);
      report.added.push(rel);
    }
    Object.assign(report.dependencies, p.dependencies || {});
    report.steps.push(...p.steps.map((s) => `[${name}] ${s}`));
  }
  const pkgFile = path.join(target, 'package.json');
  const pkg = JSON.parse(fs.readFileSync(pkgFile, 'utf8'));
  const missing = Object.entries(report.dependencies).filter(([dep]) => !(pkg.dependencies || {})[dep]);
  if (missing.length) {
    pkg.dependencies = Object.fromEntries(Object.entries({ ...pkg.dependencies, ...Object.fromEntries(missing) }).sort(([a], [b]) => a.localeCompare(b)));
    fs.writeFileSync(pkgFile, JSON.stringify(pkg, null, 2) + '\n');
    report.steps.unshift(`npm install   (added to package.json: ${missing.map(([d]) => d).join(', ')})`);
  }
  report.steps.push('npm run check && npm run test:e2e');
  return report;
}

/** Add a full-project piece (and the pieces it needs). A piece whose new files are all there already is skipped. */
function addToFull(target, piece) {
  const report = { target, added: [], merged: [], kept: [], skipped: [], dependencies: {}, steps: [] };
  for (const name of [...(FULL_PIECES[piece].needs || []), piece]) {
    const dir = path.join(FULL_PIECES_DIR, name);
    const files = walk(path.join(dir, 'after')).map((f) => path.relative(path.join(dir, 'after'), f).split(path.sep).join('/'));
    const isNew = (rel) => !fs.existsSync(path.join(dir, 'base', rel));
    if (files.filter(isNew).every((rel) => fs.existsSync(path.join(target, rel)))) {
      report.skipped.push(name);
      continue;
    }
    const missing = files.filter((rel) => !isNew(rel) && !fs.existsSync(path.join(target, rel)));
    if (missing.length) throw new Error(`${name} changes files this project does not have: ${missing.join(', ')}. Add it by hand, with ${path.join(dir, 'after')} as the reference.`);
    for (const rel of files) {
      const dest = path.join(target, rel);
      if (!isNew(rel)) {
        // current <- base -> after. --union: where both sides added lines at one place, keep both.
        require('child_process').execFileSync('git', ['merge-file', '--union', '-q', dest, path.join(dir, 'base', rel), path.join(dir, 'after', rel)]);
        report.merged.push(rel);
      } else if (fs.existsSync(dest)) {
        report.kept.push(rel);
      } else {
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        fs.copyFileSync(path.join(dir, 'after', rel), dest);
        report.added.push(rel);
      }
    }
    report.steps.push(...FULL_PIECES[name].steps.map((l) => `[${name}] ${l}`));
  }
  report.steps.push('npm run check && npm run test:e2e');
  return report;
}

/**
 * Write the starter's agent rules. Without the kit: AGENTS.md as is, and CLAUDE.md importing it.
 * With the kit: its "This project" section goes at the end of the kit's AGENTS.md (once).
 */
function writeAgentNotes(target, notesFile, name, withKit, dry, report) {
  const notes = fs.readFileSync(notesFile, 'utf8').replace(PLACEHOLDER, name);
  const agents = path.join(target, 'AGENTS.md');
  if (withKit && (fs.existsSync(agents) || dry)) {
    const text = dry ? '' : fs.readFileSync(agents, 'utf8');
    if (text.includes(NOTES_SECTION)) return;
    if (!dry) fs.writeFileSync(agents, `${text.trimEnd()}\n\n${notes.slice(notes.indexOf(NOTES_SECTION))}`);
    report.written.push('AGENTS.md (starter section)');
    return;
  }
  for (const [rel, text] of [['AGENTS.md', notes], ['CLAUDE.md', ['# Agent instructions', '', '@AGENTS.md', ''].join('\n')]]) {
    if (fs.existsSync(path.join(target, rel))) continue;
    if (!dry) fs.writeFileSync(path.join(target, rel), text);
    report.written.push(rel);
  }
}

/** The same setup `init` does, with the answers a starter already knows. */
function setUpKit(target, name, o) {
  const { init } = require('./init-project');
  const answers = path.join(require('os').tmpdir(), `starter-answers-${process.pid}.json`);
  fs.writeFileSync(
    answers,
    JSON.stringify({
      projectName: name,
      summary: o.summary,
      stack: o.stack,
      sourceDirs: o.sourceDirs,
      commands: { install: o.install, typecheck: 'npm run check', build: o.build, test: 'npm run check', lint: 'npm run check', dev: o.dev },
      baseBranch: 'main',
      stateSync: 'git',
      gitignore: [],
    }),
  );
  try {
    const kit = init({ target, answers, preset: o.preset && o.preset !== true ? o.preset : 'normal', 'dry-run': o.dry });
    return { written: kit.written.length, kept: kit.kept, unset: kit.unset };
  } finally {
    fs.rmSync(answers, { force: true });
  }
}

function starter(opts) {
  if (opts.add) return add(opts);
  if (opts.lite) return small(opts, opts.express ? 'express-lite' : 'lite');
  if (!opts.target) throw new Error('Give the folder to create: starter <dir> [--express] [--with-frontend]');
  const express = Boolean(opts.express);
  const target = path.resolve(opts.target);
  const name = safeName(opts.name && opts.name !== true ? opts.name : path.basename(target));
  const withFrontend = Boolean(opts['with-frontend']);
  const dry = Boolean(opts['dry-run']);
  const report = { target, name, express, kind: express ? `Express 5${withFrontend ? ', with frontend' : ', backend only'}` : undefined, frontend: withFrontend, written: [], kit: null, next: [] };

  const existing = fs.existsSync(target) ? fs.readdirSync(target).filter((f) => f !== '.git') : [];
  if (existing.length && !opts.force) throw new Error(`${target} is not empty (${existing.slice(0, 3).join(', ')}${existing.length > 3 ? ', ...' : ''}). Choose a new folder, or pass --force to add the starter beside what is there (existing files are kept).`);

  // Express: the whole of starters/express, then everything of starters/app except its backend and
  // the files starters/express has its own version of.
  const own = express ? walk(EXPRESS).map((src) => [src, path.relative(EXPRESS, src).split(path.sep).join('/')]) : [];
  const replaced = new Set(own.map(([, rel]) => rel));
  const base = walk(STARTER).map((src) => [src, path.relative(STARTER, src).split(path.sep).join('/')]).filter(([, rel]) => !express || (!rel.startsWith('backend/') && !replaced.has(rel)));
  for (const [src, from] of [...own, ...base]) {
    let rel = from;
    if (!withFrontend && rel.startsWith('frontend/')) continue;
    if (rel === NOTES) continue; // written after the kit, below
    if (rel === 'gitignore') rel = '.gitignore';
    const dest = path.join(target, rel);
    if (fs.existsSync(dest)) continue; // --force adds, it never overwrites
    if (!dry) {
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      if (TEXT.test(rel)) {
        let text = fs.readFileSync(src, 'utf8').replace(PLACEHOLDER, name);
        if (rel === 'docker-compose.yml') text = withFrontend ? text.replace(FRONTEND_MARK, '') : text.replace(FRONTEND_BLOCK, '');
        fs.writeFileSync(dest, text);
      }
      else fs.copyFileSync(src, dest);
    }
    report.written.push(rel);
  }

  if (!opts['no-kit']) {
    report.kit = setUpKit(target, name, {
      summary: `API${withFrontend ? ' and web app' : ''} built from the agent-workflow-kit ${express ? 'Express ' : ''}starter.`,
      stack: `${express ? 'Express 5, zod' : 'NestJS 10'}, Prisma 5, PostgreSQL 16, Redis 7 (optional)${withFrontend ? ', Next.js 14' : ''}`,
      sourceDirs: withFrontend ? 'backend/src, frontend' : 'backend/src',
      install: 'npm run setup',
      build: 'npm --prefix backend run build',
      dev: 'npm run dev:backend',
      preset: opts.preset,
      dry,
    });
  }
  writeAgentNotes(target, path.join(express ? EXPRESS : STARTER, NOTES), name, !opts['no-kit'], dry, report);

  report.next = [
    `cd ${opts.target}`,
    'npm run setup          # Postgres + Redis in Docker, install, migrate, demo data (needs Docker running)',
    'npm run dev:backend    # API on http://localhost:3000/v1, docs on /docs',
    ...(express ? ['Debug: VS Code "API (breakpoints in backend/src)", or npm --prefix backend run start:debug and attach to port 9229'] : []),
    ...(withFrontend ? ['npm run dev:frontend   # web app on http://localhost:3001'] : []),
    'Sign in: admin@example.com / Password123!  (locally, the password 157878 works for every account)',
    'npm run check && npm run test:e2e   # everything green before you change anything',
  ];
  return report;
}

if (require.main === module) {
  const opts = args(process.argv.slice(2));
  if (opts.help) {
    process.stdout.write('Usage: starter <dir> [--express] [--lite] [--with-frontend] [--name my-app] [--no-kit] [--force] [--dry-run]\n       starter add <piece> [--target <dir>]   lite: kv | idempotency | auth-header; full: long-session | login-lockout | mail | password-reset\n');
    process.exit(0);
  }
  try {
    const r = starter(opts);
    if (opts.add) {
      const merged = r.merged ? `, merged ${r.merged.length} changed file(s)` : '';
      const skipped = r.skipped && r.skipped.length ? `\nAlready in this project: ${r.skipped.join(', ')}.` : '';
      process.stdout.write(`Added ${r.added.length} file(s)${merged}${r.kept.length ? `, kept ${r.kept.length} that were already there` : ''}:${skipped}\n${[...r.added, ...(r.merged || [])].map((f) => `  ${f}`).join('\n')}\n\n${r.merged ? 'Next' : 'Wire it in'}:\n${r.steps.map((l, i) => `  ${i + 1}. ${l}`).join('\n')}\n`);
    } else {
      const kind = r.kind ? `, ${r.kind}` : r.frontend ? ', with frontend' : ', backend only';
      process.stdout.write(`${opts['dry-run'] ? 'Would create' : 'Created'} ${r.name} in ${r.target}: ${r.written.length} files${kind}${r.kit ? `, workflow kit set up (${r.kit.written} files)` : ''}.\n\nNext:\n${r.next.map((l) => `  ${l}`).join('\n')}\n`);
    }
  } catch (e) {
    process.stderr.write(`starter: ${e.message}\n`);
    process.exit(1);
  }
}

module.exports = { FULL_PIECES, FULL_PIECES_DIR, starter, safeName, STARTER, LITE, LITE_SHARED, EXPRESS, EXPRESS_LITE, EXPRESS_SHARED, EXPRESS_COPIES, expressCopies, MIRRORED, PIECES };
