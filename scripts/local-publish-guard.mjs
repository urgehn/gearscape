// Local publishing guard. Beta releases must go through the validated `release` GitHub Actions
// workflow (which flags them as GitHub prereleases), never the local `npm run publish` path. This
// runs first in the `publish` script and exits non-zero for a beta version, so the build and
// electron-builder never start. Stable versions are allowed (electron-builder still produces a
// draft by default). Beta detection is the release contract's, imported so the two cannot diverge.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import { intrinsicChannel, isEntryPoint } from './release-contract.mjs';

export function assertLocalPublishAllowed(version) {
  // Throws on an unsupported version (fail safe: a malformed version blocks local publishing).
  const channel = intrinsicChannel(version);
  if (channel === 'beta') {
    throw new Error(
      `Local publishing is blocked for beta version '${version}'.\n` +
        `Beta releases must be published through the validated "release" GitHub Actions workflow, ` +
        `which flags them as GitHub prereleases so releases/latest never serves a beta.\n` +
        `Publish it from the Actions tab (run the "release" workflow with tag v${version} and ` +
        `channel beta) or by pushing the tag v${version}.\n` +
        `See docs/RELEASING.md.`,
    );
  }
}

function main() {
  // Optional root dir as argv[2] so tests can point at a temp package.json; defaults to the repo
  // root. The production `npm run publish` script passes no argument, so it reads the real version.
  const root = process.argv[2]
    ? resolve(process.argv[2])
    : resolve(dirname(fileURLToPath(import.meta.url)), '..');
  try {
    const version = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version;
    assertLocalPublishAllowed(version);
  } catch (err) {
    console.error(err.message);
    process.exit(1);
  }
}

if (isEntryPoint(import.meta.url)) main();
