// Guards the production build against webpack's default minimizer, which in
// webpack 5.114 drops an argument when it minifies plainText() and so breaks
// every data handler in the built main process. The test builds the real main
// config (its minimizer and mode) around a tiny entry that re-exports
// plainText, runs the built file, and compares it with the source function.
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import webpack from 'webpack';
import { plainText } from '../../src/shared/setup/wikitext.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const require = createRequire(import.meta.url);
const [mainConfig] = require(path.join(root, 'webpack.config.js'));

const tmp = mkdtempSync(path.join(os.tmpdir(), 'gs-minify-'));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

function build(config) {
  return new Promise((resolve, reject) => {
    webpack(config, (err, stats) => {
      if (err) return reject(err);
      if (stats.hasErrors()) return reject(new Error(stats.toString({ all: false, errors: true })));
      resolve();
    });
  });
}

describe('production main bundle', () => {
  it('keeps plainText identical to the source after minification', async () => {
    const entry = path.join(tmp, 'entry.js');
    const wikitext = path.join(root, 'src/shared/setup/wikitext.js');
    writeFileSync(entry, `export { plainText } from ${JSON.stringify(wikitext)};\n`);
    await build({
      ...mainConfig,
      mode: 'production',
      context: root,
      entry,
      devtool: false,
      plugins: [],
      module: { rules: [] },
      output: {
        path: path.join(tmp, 'out'),
        filename: 'bundle.js',
        library: { type: 'commonjs2' },
      },
    });
    const built = require(path.join(tmp, 'out/bundle.js'));
    const input = 'a <b>x</b> &amp; [[y]]';
    expect(built.plainText(input)).toBe(plainText(input));
  }, 180_000);
});
