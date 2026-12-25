// Development launcher: build in watch mode, and start Electron on the main
// bundle once the first build has produced it. Electron is not restarted on a
// rebuild — reload the window (Ctrl+R) for renderer changes, relaunch for main.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const mainBundle = path.join(root, 'dist', 'main', 'index.js');
// The electron package exports the path to its executable when required outside the runtime.
const electronPath = require('electron');

const webpack = spawn(process.execPath, [require.resolve('webpack-cli/bin/cli.js'), '--mode', 'development', '--watch'], {
  cwd: root,
  stdio: 'inherit',
});

let electron = null;
const waitForBuild = setInterval(() => {
  if (electron !== null || !existsSync(mainBundle)) return;
  clearInterval(waitForBuild);
  // `electron .` reads the root package.json (main: dist/main/index.js), so the app is named
  // GearScape and uses the same userData folder as production, unless GEARSCAPE_USER_DATA_DIR
  // names another (src/main/devProfile.js). The environment is passed on as it is.
  electron = spawn(electronPath, ['.'], { cwd: root, stdio: 'inherit' });
  electron.on('exit', (code) => {
    webpack.kill();
    process.exit(code ?? 0);
  });
}, 300);

function stop() {
  clearInterval(waitForBuild);
  webpack.kill();
  electron?.kill();
  process.exit(0);
}
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
