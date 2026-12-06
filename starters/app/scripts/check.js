#!/usr/bin/env node
'use strict';
/** Runs every fast check: backend always, frontend when the project has one. Stops at the first failure. */
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const root = path.resolve(__dirname, '..');
const run = (cmd) => {
  console.log(`\n> ${cmd}`);
  execSync(cmd, { cwd: root, stdio: 'inherit' });
};

run('npm --prefix backend run check');
if (fs.existsSync(path.join(root, 'frontend', 'package.json'))) {
  run('npm --prefix frontend run api:check'); // frontend types still match the backend?
  run('npm --prefix frontend run check');
}
