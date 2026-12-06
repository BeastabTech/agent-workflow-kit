#!/usr/bin/env node
'use strict';
/**
 * First-time setup, safe to run again: env files, database and Redis in Docker, dependencies,
 * migrations, demo users. Each step prints what it runs. Works the same on macOS, Linux and Windows.
 */
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const root = path.resolve(__dirname, '..');
const run = (cmd, cwd = root) => {
  console.log(`\n> ${cmd}${cwd === root ? '' : `   (in ${path.relative(root, cwd)})`}`);
  execSync(cmd, { cwd, stdio: 'inherit' });
};
const copyEnv = (dir) => {
  const to = path.join(root, dir, '.env');
  if (fs.existsSync(to)) return console.log(`${dir}/.env exists, left as it is`);
  fs.copyFileSync(path.join(root, dir, '.env.example'), to);
  console.log(`${dir}/.env created from .env.example`);
};

copyEnv('backend');
run('docker compose up -d --wait'); // --wait returns when Postgres and Redis report healthy
run('npm install', path.join(root, 'backend'));
run('npm run db:setup', path.join(root, 'backend'));
if (fs.existsSync(path.join(root, 'frontend', 'package.json'))) {
  copyEnv('frontend');
  run('npm install', path.join(root, 'frontend'));
}
console.log('\nReady. Start the API with: npm run dev:backend   then open http://localhost:3000/docs');
