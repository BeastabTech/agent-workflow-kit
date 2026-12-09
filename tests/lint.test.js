'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { ROOT } = require('./helpers');
const { vars, normalise } = require('../scripts/init-project');

function frontmatter(file) {
  const text = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
  const m = /^---\n([\s\S]*?)\n---\n/.exec(text);
  assert.ok(m, `${file}: missing frontmatter`);
  const out = {};
  for (const line of m[1].split('\n')) {
    const kv = /^([\w-]+):\s*(.*)$/.exec(line);
    if (kv) out[kv[1]] = kv[2];
  }
  return { meta: out, text };
}

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? walk(p) : [p];
  });
}

test('every skill has a matching name, a "use when" description and stays short', () => {
  const dir = path.join(ROOT, 'skills');
  for (const name of fs.readdirSync(dir)) {
    const { meta, text } = frontmatter(path.join(dir, name, 'SKILL.md'));
    assert.equal(meta.name, name, `skills/${name}: name mismatch`);
    assert.ok(meta.description && meta.description.length > 60, `skills/${name}: description too short`);
    assert.match(meta.description, /\bUse\b/, `skills/${name}: description should say when to use it`);
    assert.ok(text.split('\n').length < 500, `skills/${name}: SKILL.md over 500 lines`);
  }
});

test('the deploy skill only runs when invoked by a human', () => {
  const { meta } = frontmatter(path.join(ROOT, 'skills', 'deploy', 'SKILL.md'));
  assert.equal(meta['disable-model-invocation'], 'true');
});

test('every agent has name, description and a tools list; read-only agents cannot write', () => {
  for (const file of fs.readdirSync(path.join(ROOT, 'agents'))) {
    const { meta } = frontmatter(path.join(ROOT, 'agents', file));
    assert.equal(meta.name, file.replace(/\.md$/, ''));
    assert.ok(meta.description && meta.tools, `agents/${file}: description and tools required`);
    if (['reviewer', 'explorer', 'security-reviewer', 'planner'].includes(meta.name)) {
      assert.doesNotMatch(meta.tools, /\b(Write|Edit)\b/, `${meta.name} must be read-only`);
    }
  }
});

test('hooks.json is valid and every script it points to exists', () => {
  const hooks = JSON.parse(fs.readFileSync(path.join(ROOT, 'hooks', 'hooks.json'), 'utf8')).hooks;
  for (const groups of Object.values(hooks)) {
    for (const g of groups) {
      for (const h of g.hooks) {
        const m = /\/(scripts\/[\w/.-]+\.js)/.exec(h.command);
        assert.ok(m && fs.existsSync(path.join(ROOT, m[1])), `missing script for ${h.command}`);
      }
    }
  }
});

test('manifests parse and agree on the plugin name', () => {
  const plugin = JSON.parse(fs.readFileSync(path.join(ROOT, '.claude-plugin', 'plugin.json'), 'utf8'));
  const market = JSON.parse(fs.readFileSync(path.join(ROOT, '.claude-plugin', 'marketplace.json'), 'utf8'));
  assert.equal(market.plugins[0].name, plugin.name);
  assert.doesNotMatch(plugin.name, /^(claude|anthropic)-/);
});

test('every {{PLACEHOLDER}} in the templates is filled by init', () => {
  const known = new Set(Object.keys(vars(normalise({}))));
  for (const file of walk(path.join(ROOT, 'templates'))) {
    for (const [, key] of fs.readFileSync(file, 'utf8').matchAll(/\{\{([A-Z_]+)\}\}/g)) {
      assert.ok(known.has(key), `${path.relative(ROOT, file)}: unknown placeholder ${key}`);
    }
  }
});

test('the web smoke script parses and explains a missing Playwright', () => {
  const { spawnSync } = require('child_process');
  const script = path.join(ROOT, 'skills', 'webapp-testing', 'scripts', 'smoke.mjs');
  assert.equal(spawnSync('node', ['--check', script]).status, 0);
  const os = require('os');
  const r = spawnSync('node', [script, 'http://localhost:1'], { cwd: os.tmpdir(), encoding: 'utf8', env: { ...process.env, NODE_PATH: '' } });
  if (r.status === 2) assert.match(r.stderr, /Playwright not found/);
});

test('README lists every skill and agent; the stats quoted in docs/BENCHMARK.md match the repo', () => {
  const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
  const bench = fs.readFileSync(path.join(ROOT, 'docs', 'BENCHMARK.md'), 'utf8');
  const { measure } = require('../scripts/stats');
  const m = measure();
  assert.ok(bench.includes(`about ${(m.alwaysOnTokens / 1000).toFixed(1)}k tokens of skill and agent descriptions`), 'always-loaded number in docs/BENCHMARK.md is stale: run npm run stats and update it');
  assert.ok(bench.includes(`${Math.round((1 - m.coldStartWithIndex / m.coldStartReadEverything) * 100)}% cheaper`), 'cold start saving in docs/BENCHMARK.md is stale');
  for (const name of fs.readdirSync(path.join(ROOT, 'skills'))) assert.ok(readme.includes(`\`${name}\``), `README does not list skill ${name}`);
  for (const f of fs.readdirSync(path.join(ROOT, 'agents'))) assert.ok(readme.includes(`\`${f.replace(/\.md$/, '')}\``), `README does not list agent ${f}`);
});

test('nothing personal: no emails, home paths or private hostnames in tracked text', () => {
  const { execFileSync } = require('child_process');
  const files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { cwd: ROOT, encoding: 'utf8' }).split('\n').filter((f) => f && /\.(md|js|mjs|json|toml|mdc|yml|html|gitignore)$/.test(f) && fs.existsSync(path.join(ROOT, f)));
  const email = /[\w.+-]+@(?!example\.(com|org)|users\.noreply\.github\.com)[\w-]+\.[a-z]{2,}/i;
  // A home path starts a path (after a space, quote or similar) and has this exact casing, so a
  // project folder such as `app/dashboard/users/page.tsx` or `src/modules/users/` is not one.
  const home = /(^|[\s"'`(=:])(\/Users\/[A-Za-z]|\/home\/[a-z])|[A-Za-z]:\\Users\\/m;
  for (const f of files) {
    const text = fs.readFileSync(path.join(ROOT, f), 'utf8');
    assert.doesNotMatch(text, home, `${f}: home directory path`);
    const m = email.exec(text);
    assert.ok(!m || /noreply@|@anthropic|ci@|dev@|a@b\.c/.test(m[0]) || f === 'tests/lint.test.js', `${f}: email ${m && m[0]}`);
  }
});

test('relative links in tracked markdown point to files that exist', () => {
  const { execFileSync } = require('child_process');
  const files = execFileSync('git', ['ls-files', '*.md'], { cwd: ROOT, encoding: 'utf8' }).split('\n').filter(Boolean);
  for (const f of files) {
    const text = fs.readFileSync(path.join(ROOT, f), 'utf8');
    for (const [, link] of text.matchAll(/\]\(((?!https?:|#|mailto:)[^)\s]+)\)/g)) {
      const target = link.split('#')[0];
      if (!target) continue;
      assert.ok(fs.existsSync(path.join(ROOT, path.dirname(f), target)), `${f}: broken link ${link}`);
    }
  }
});

// Working first: what the user asked for is listed and never silently cut, slice 1 is the whole flow,
// questions are capped, and "done" needs a demo. A later edit that drops one of these fails here.
test('working-first rules stay in the templates, skills and starters', () => {
  const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
  const has = (f, re) => assert.match(read(f), re, `${f}: lost ${re}`);
  has('templates/project/.agents/PLAN.md', /## Requirements \(the user's words\)/);
  has('templates/project/.agents/PLAN.md', /## Demo/);
  has('templates/project/AGENTS.md', /at most three blocking questions/);
  has('templates/project/AGENTS.md', /Slice 1 runs the whole asked flow/);
  has('templates/project/AGENTS.md', /done except demo/);
  has('templates/presets/AGENTS.compact.md', /At most three blocking questions/);
  has('templates/project/docs/context/DEFINITION_OF_DONE.md', /Asked vs delivered/);
  has('templates/project/docs/context/DEFINITION_OF_DONE.md', /done except demo/);
  has('skills/discover/SKILL.md', /## 2\. List what was asked/);
  has('skills/discover/SKILL.md', /Never more than three open questions/);
  has('skills/closeout/SKILL.md', /asked vs delivered/);
  has('skills/closeout/SKILL.md', /Demo walkthrough/);
  for (const f of ['starters/app/backend/docs/HOW_WE_BUILD.md', 'starters/express/backend/docs/HOW_WE_BUILD.md', 'starters/express-lite/docs/HOW_WE_BUILD.md']) {
    has(f, /Slice 1 is the whole asked flow/);
    has(f, /done except demo/);
  }
  // The old rule asked for every blocking question at once; it must not come back next to the cap.
  for (const f of ['templates/project/AGENTS.md', 'templates/presets/AGENTS.compact.md', 'templates/project/.claude/rules/working-agreement.md']) {
    assert.doesNotMatch(read(f), /(every|all) blocking questions?/i, `${f}: old "ask every question" rule is back`);
  }
});

test('package.json and plugin.json share one version', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  const plugin = JSON.parse(fs.readFileSync(path.join(ROOT, '.claude-plugin', 'plugin.json'), 'utf8'));
  assert.equal(pkg.version, plugin.version);
});

test('workflow files: no unquoted "name" with a colon-space inside, which GitHub rejects as invalid YAML', () => {
  const dir = path.join(ROOT, '.github', 'workflows');
  for (const f of fs.readdirSync(dir)) {
    for (const [i, line] of fs.readFileSync(path.join(dir, f), 'utf8').split('\n').entries()) {
      const m = /^\s*-?\s*name:\s*(.*)$/.exec(line);
      if (m && !/^["']/.test(m[1])) assert.doesNotMatch(m[1], /: /, `${f}:${i + 1} quote this name or remove the colon`);
    }
  }
});
