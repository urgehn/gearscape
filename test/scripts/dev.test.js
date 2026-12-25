// The development launcher (scripts/dev.mjs), run as it is with stand-ins for Electron and webpack:
// which build it starts.
import { spawn } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, expect, it } from 'vitest';

let root;

beforeEach(() => {
  root = mkdtempSync(path.join(os.tmpdir(), 'gearscape-dev-test-'));
  const put = (file, text) => {
    mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    writeFileSync(path.join(root, file), text);
  };
  put('package.json', JSON.stringify({ name: 'stand-in', main: 'dist/main/index.js' }));
  // Electron's package exports the path of its program; Node starts the folder it is handed just as well.
  put('node_modules/electron/index.js', 'module.exports = process.execPath;');
  put('node_modules/webpack-cli/package.json', JSON.stringify({ name: 'webpack-cli' }));
  // A build that takes a while, and then goes on watching.
  put('node_modules/webpack-cli/bin/cli.js', `
    const fs = require('node:fs');
    setTimeout(() => {
      fs.mkdirSync('dist/main', { recursive: true });
      fs.writeFileSync('dist/main/index.js', "console.log('the new build')");
    }, 900);
    setInterval(() => {}, 1000);
  `);
  cpSync(fileURLToPath(new URL('../../scripts/dev.mjs', import.meta.url)), path.join(root, 'scripts', 'dev.mjs'));
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});

const launch = () => new Promise((resolve) => {
  const child = spawn(process.execPath, [path.join(root, 'scripts', 'dev.mjs')], { cwd: root, stdio: ['ignore', 'pipe', 'inherit'] });
  let output = '';
  child.stdout.on('data', (chunk) => {
    output += chunk;
  });
  child.on('close', () => resolve(output.trim()));
});

it('starts the build it made', async () => {
  expect(await launch()).toBe('the new build');
});

// A build from before a change knows nothing of it: one from before GEARSCAPE_USER_DATA_DIR would open
// the normal profile without a word.
it('does not start a build that was there before', async () => {
  mkdirSync(path.join(root, 'dist', 'main'), { recursive: true });
  writeFileSync(path.join(root, 'dist', 'main', 'index.js'), "console.log('an old build')");
  expect(await launch()).toBe('the new build');
});
