#!/usr/bin/env node
'use strict';
/**
 * Lists what is still "looks done, but isn't" in this branch's changes (copied to
 * .agents/tools/leftovers.js by init). Run it before saying a piece of work is done.
 *
 *   leftovers.js                  lines added since the base branch (committed, uncommitted, new files)
 *   leftovers.js --base <ref>     lines added since <ref>, e.g. the first commit of an exercise
 *   leftovers.js --all            every line of every tracked file, not only the changes
 *   leftovers.js --json           the findings as JSON
 *
 * Finds secrets still in code, synchronous calls that freeze a Node.js server in request code, and
 * comments that put a fix off (TODO, "known issue", "fix later"). Rules: lib/leftovers.js.  (awk-allow-leftover)
 * Exit 1 when it finds something, 0 when clean, 2 when git cannot be read. Reads git only.
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { loadConfig } = require('./lib/config');
const { addedLinesFromDiff } = require('./lib/secrets');
const { findLeftovers } = require('./lib/leftovers');

const git = (cwd, args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64 * 1024 * 1024 });

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    if (!argv[i].startsWith('--')) continue;
    const next = argv[i + 1];
    if (next === undefined || next.startsWith('--')) out[argv[i].slice(2)] = true;
    else out[argv[i].slice(2)] = argv[++i];
  }
  return out;
}

/** All lines of the given files, as added lines. Binary and unreadable files are skipped. */
function wholeFiles(root, files) {
  const out = [];
  for (const file of files) {
    let text;
    try {
      text = fs.readFileSync(path.join(root, file), 'utf8');
    } catch (_) {
      continue;
    }
    if (text.includes('\u0000')) continue;
    text.split('\n').forEach((t, i) => out.push({ file, line: i + 1, text: t }));
  }
  return out;
}

/** Added lines since `base`: the diff of the working tree against the merge base, plus untracked files. */
function changedLines(root, base) {
  let from = base;
  try {
    from = git(root, ['merge-base', 'HEAD', base]).trim();
  } catch (_) {}
  const diff = git(root, ['diff', '-U0', '--no-color', '--no-ext-diff', from]);
  const untracked = git(root, ['ls-files', '--others', '--exclude-standard']).split('\n').filter(Boolean);
  return [...addedLinesFromDiff(diff), ...wholeFiles(root, untracked)];
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  const cwd = process.cwd();
  let root;
  let lines;
  try {
    root = git(cwd, ['rev-parse', '--show-toplevel']).trim();
    if (opts.all) lines = wholeFiles(root, git(root, ['ls-files']).split('\n').filter(Boolean));
    else lines = changedLines(root, opts.base && opts.base !== true ? opts.base : loadConfig(cwd).baseBranch || 'main');
  } catch (e) {
    process.stderr.write(`leftovers: cannot read git here (${e.message.split('\n')[0]}). Pass --base <ref> or --all.\n`);
    process.exit(2);
  }
  const found = findLeftovers(lines);
  if (opts.json) process.stdout.write(`${JSON.stringify(found, null, 2)}\n`);
  else if (!found.length) process.stdout.write('No leftovers: no secret in code, no blocking call in request code, no put-off markers.\n');
  else {
    const rows = found.map((f) => `  ${f.file}:${f.line}  ${f.kind}  ${f.name}\n      ${f.advice}`);
    process.stdout.write(`${found.length} leftover(s). Fix each, or write it down as deferred with the reason:\n${rows.join('\n')}\n`);
  }
  process.exit(found.length ? 1 : 0);
}

if (require.main === module) main();

module.exports = { changedLines, wholeFiles };
