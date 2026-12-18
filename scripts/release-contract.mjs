// Release contract: decides the GitHub release type for a version and rejects any combination
// of tag, package version and channel that disagree. Pure and dependency-free so it unit-tests
// cleanly; the CLI at the bottom runs only when this file is executed directly.
//
//   beta   (X.Y.Z-beta.N) -> GitHub prerelease  (never served by releases/latest)
//   stable (X.Y.Z)        -> normal release     (served by releases/latest)
import { readFileSync, appendFileSync, realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';

const VERSION_RE = /^\d+\.\d+\.\d+(?:-beta\.\d+)?$/;

export function intrinsicChannel(version) {
  if (typeof version !== 'string' || !VERSION_RE.test(version)) {
    throw new Error(`unsupported version '${version ?? ''}' - expected X.Y.Z or X.Y.Z-beta.N`);
  }
  return version.includes('-beta.') ? 'beta' : 'stable';
}

export function resolveReleaseContract({ tag, version, channel, eventName, refType, refName } = {}) {
  const intrinsic = intrinsicChannel(version);
  // A manual dispatch runs on whichever ref was picked in "Use workflow from", and inputs.tag is
  // only a string, so the tag input alone proves nothing. Require the run itself to be on that tag.
  if (eventName === 'workflow_dispatch') {
    if (refType !== 'tag') {
      throw new Error(`workflow_dispatch must be started from a tag ref, not '${refType ?? ''}'`);
    }
    if (refName !== tag) {
      throw new Error(`the selected ref '${refName ?? ''}' does not match the supplied tag '${tag ?? ''}'`);
    }
  }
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
    publishChannel: intrinsic === 'beta' ? 'beta' : 'latest',
  };
}

// True only when this module is the process entry point. Compares the real (symlink/junction-
// resolved) path on BOTH sides: otherwise import.meta.url resolves to the real path while
// process.argv[1] keeps the path as invoked, so a repo reached through a junction, subst or
// symlink would make the check false and the script would silently not run (fail open).
export function isEntryPoint(metaUrl) {
  if (!process.argv[1]) return false;
  try {
    return realpathSync(fileURLToPath(metaUrl)) === realpathSync(process.argv[1]);
  } catch {
    return false;
  }
}

function main() {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const tag = process.env.RELEASE_TAG || process.argv[2];
  const channel = process.env.RELEASE_CHANNEL || process.argv[3] || undefined;
  const eventName = process.env.RELEASE_EVENT;
  const refType = process.env.RELEASE_REF_TYPE;
  const refName = process.env.RELEASE_REF_NAME;
  try {
    const version = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version;
    const { releaseType, publishChannel } = resolveReleaseContract({
      tag, version, channel, eventName, refType, refName,
    });
    console.log(`releaseType=${releaseType}`);
    console.log(`publishChannel=${publishChannel}`);
    if (process.env.GITHUB_OUTPUT) {
      appendFileSync(process.env.GITHUB_OUTPUT, `releaseType=${releaseType}\npublishChannel=${publishChannel}\n`);
    }
  } catch (err) {
    console.error(err.message);
    process.exit(1);
  }
}

if (isEntryPoint(import.meta.url)) main();
