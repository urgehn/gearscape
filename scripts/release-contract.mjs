// Release contract: decides the GitHub release type for a version and rejects any combination
// of tag, package version and channel that disagree. Pure and dependency-free so it unit-tests
// cleanly; the CLI at the bottom runs only when this file is executed directly.
//
//   beta   (X.Y.Z-beta.N) -> GitHub prerelease  (never served by releases/latest)
//   stable (X.Y.Z)        -> normal release     (served by releases/latest)
import { readFileSync, appendFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';

const VERSION_RE = /^\d+\.\d+\.\d+(?:-beta\.\d+)?$/;

export function resolveReleaseContract({ tag, version, channel } = {}) {
  if (typeof version !== 'string' || !VERSION_RE.test(version)) {
    throw new Error(`unsupported version '${version ?? ''}' - expected X.Y.Z or X.Y.Z-beta.N`);
  }
  const intrinsic = version.includes('-beta.') ? 'beta' : 'stable';
  if (tag !== `v${version}`) {
    throw new Error(
      `tag '${tag ?? ''}' does not match package version '${version}' (expected 'v${version}')`,
    );
  }
  if (channel !== undefined && channel !== null && channel !== '' && channel !== intrinsic) {
    throw new Error(
      `version '${version}' is a ${intrinsic} release but channel '${channel}' was selected`,
    );
  }
  return {
    channel: intrinsic,
    releaseType: intrinsic === 'beta' ? 'prerelease' : 'release',
  };
}

function main() {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const tag = process.env.RELEASE_TAG || process.argv[2];
  const channel = process.env.RELEASE_CHANNEL || process.argv[3] || undefined;
  try {
    const version = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version;
    const { releaseType } = resolveReleaseContract({ tag, version, channel });
    console.log(`releaseType=${releaseType}`);
    if (process.env.GITHUB_OUTPUT) {
      appendFileSync(process.env.GITHUB_OUTPUT, `releaseType=${releaseType}\n`);
    }
  } catch (err) {
    console.error(err.message);
    process.exit(1);
  }
}

const entry = process.argv[1] ? resolve(process.argv[1]) : '';
if (entry && resolve(fileURLToPath(import.meta.url)) === entry) main();
