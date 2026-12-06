#!/usr/bin/env node
'use strict';
/**
 * Fails when lib/types/api.generated.ts no longer matches the backend. It rebuilds the API
 * description from the backend code, generates the types into a temporary file and compares.
 * Fix a failure with: npm run api:types
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execSync } = require('child_process');

const frontend = path.resolve(__dirname, '..');
const committed = path.join(frontend, 'lib', 'types', 'api.generated.ts');
const fresh = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'api-types-')), 'api.generated.ts');

try {
  execSync('npm --prefix ../backend run openapi', { cwd: frontend, stdio: 'pipe' });
  execSync(`npx openapi-typescript ../backend/openapi.json -o "${fresh}"`, { cwd: frontend, stdio: 'pipe' });
} catch (error) {
  // Usually the backend does not compile. Show its output: that is the thing to fix first.
  console.error('Could not build the API description from the backend:\n' + String(error.stdout || '') + String(error.stderr || ''));
  process.exit(1);
}

const same = fs.existsSync(committed) && fs.readFileSync(committed, 'utf8') === fs.readFileSync(fresh, 'utf8');
if (!same) {
  console.error('Frontend types are out of date with the backend. Run: npm --prefix frontend run api:types');
  process.exit(1);
}
console.log('Frontend types match the backend.');
