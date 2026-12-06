#!/usr/bin/env node
'use strict';
/**
 * Creates a new project from the starter in starters/app: a NestJS + Prisma + PostgreSQL API with
 * login and users, ready to run, and (only when asked) a Next.js frontend that signs in against it.
 * Then sets the workflow kit up in it (AGENTS.md, .agents/), unless --no-kit.
 *
 *   starter-project.js <dir> [--name my-app] [--with-frontend] [--no-kit] [--force] [--dry-run]
 *   starter-project.js --target <dir> ...        same, with a flag instead of a position
 *
 * What it does to the copied files, nothing else:
 *   - `__APP_NAME__` becomes the project name (default: the folder name, made safe for npm);
 *   - `gitignore` becomes `.gitignore` (npm leaves real .gitignore files out of a package);
 *   - `frontend/`, and the `web` service in docker-compose.yml, are left out unless --with-frontend.
 * It refuses a folder that already has files, unless --force (which still never deletes anything).
 * It installs nothing and starts nothing: the printed next steps do that (`npm run setup`).
 */
const fs = require('fs');
const path = require('path');

const STARTER = path.resolve(__dirname, '..', 'starters', 'app');
const PLACEHOLDER = /__APP_NAME__/g;
/** In docker-compose.yml the web service sits between these two comment lines, so a backend-only project can leave it out. */
const FRONTEND_BLOCK = /^[ \t]*# >>> frontend\n[\s\S]*?^[ \t]*# <<< frontend\n/m;
const FRONTEND_MARK = /^[ \t]*# (>>>|<<<) frontend\n/gm;

const TEXT = /\.(ts|tsx|js|json|md|yml|yaml|prisma|sql|css|toml|example)$|(^|\/)(Dockerfile|gitignore|\.dockerignore)$/;

function args(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) {
      out.target = out.target || a; // first bare word is the folder
      continue;
    }
    const next = argv[i + 1];
    if (next === undefined || next.startsWith('--')) out[a.slice(2)] = true;
    else out[a.slice(2)] = argv[++i];
  }
  return out;
}

/** A name npm, Docker and Postgres all accept: lower case letters, digits and dashes. */
function safeName(name) {
  return String(name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'my-app';
}

const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));

function starter(opts) {
  if (!opts.target) throw new Error('Give the folder to create: starter <dir> [--with-frontend]');
  const target = path.resolve(opts.target);
  const name = safeName(opts.name && opts.name !== true ? opts.name : path.basename(target));
  const withFrontend = Boolean(opts['with-frontend']);
  const dry = Boolean(opts['dry-run']);
  const report = { target, name, frontend: withFrontend, written: [], kit: null, next: [] };

  const existing = fs.existsSync(target) ? fs.readdirSync(target).filter((f) => f !== '.git') : [];
  if (existing.length && !opts.force) throw new Error(`${target} is not empty (${existing.slice(0, 3).join(', ')}${existing.length > 3 ? ', ...' : ''}). Choose a new folder, or pass --force to add the starter beside what is there (existing files are kept).`);

  for (const src of walk(STARTER)) {
    let rel = path.relative(STARTER, src).split(path.sep).join('/');
    if (!withFrontend && rel.startsWith('frontend/')) continue;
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
    // The same setup `init` does, with the answers this starter already knows.
    const { init } = require('./init-project');
    const answers = path.join(require('os').tmpdir(), `starter-answers-${process.pid}.json`);
    fs.writeFileSync(
      answers,
      JSON.stringify({
        projectName: name,
        summary: `API${withFrontend ? ' and web app' : ''} built from the agent-workflow-kit starter.`,
        stack: `NestJS 10, Prisma 5, PostgreSQL 16, Redis 7 (optional)${withFrontend ? ', Next.js 14' : ''}`,
        sourceDirs: withFrontend ? 'backend/src, frontend' : 'backend/src',
        commands: { install: 'npm run setup', typecheck: 'npm run check', build: 'npm --prefix backend run build', test: 'npm run check', lint: 'npm run check', dev: 'npm run dev:backend' },
        baseBranch: 'main',
        stateSync: 'git',
        gitignore: [],
      }),
    );
    try {
      const kit = init({ target, answers, preset: opts.preset && opts.preset !== true ? opts.preset : 'normal', 'dry-run': dry });
      report.kit = { written: kit.written.length, kept: kit.kept, unset: kit.unset };
    } finally {
      fs.rmSync(answers, { force: true });
    }
  }

  report.next = [
    `cd ${opts.target}`,
    'npm run setup          # Postgres + Redis in Docker, install, migrate, demo data (needs Docker running)',
    'npm run dev:backend    # API on http://localhost:3000/v1, docs on /docs',
    ...(withFrontend ? ['npm run dev:frontend   # web app on http://localhost:3001'] : []),
    'Sign in: admin@example.com / Password123!  (locally, the password 157878 works for every account)',
    'npm run check && npm run test:e2e   # everything green before you change anything',
  ];
  return report;
}

if (require.main === module) {
  const opts = args(process.argv.slice(2));
  if (opts.help) {
    process.stdout.write('Usage: starter <dir> [--name my-app] [--with-frontend] [--no-kit] [--force] [--dry-run]\n');
    process.exit(0);
  }
  try {
    const r = starter(opts);
    process.stdout.write(`${opts['dry-run'] ? 'Would create' : 'Created'} ${r.name} in ${r.target}: ${r.written.length} files${r.frontend ? ', with frontend' : ', backend only'}${r.kit ? `, workflow kit set up (${r.kit.written} files)` : ''}.\n\nNext:\n${r.next.map((l) => `  ${l}`).join('\n')}\n`);
  } catch (e) {
    process.stderr.write(`starter: ${e.message}\n`);
    process.exit(1);
  }
}

module.exports = { starter, safeName, STARTER };
