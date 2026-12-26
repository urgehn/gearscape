// Gives the sources the number of an old version, so that the app built from them finds an update: the
// newest public version. The code stays that of the commit (built.mjs says what this is for).
//
//   node scripts/update-check/old-version.mjs        only in the workflow update-check-build (docs/RELEASING.md)
//
// It writes package.json and src/shared/releases.json anew, so it refuses to start anywhere but on a machine
// of GitHub's (guard.mjs).
//
// Taken from the environment:
//   RELEASES_FILE   the public releases, as GitHub's API lists them
//   GITHUB_OUTPUT   where version, releaseType and publishChannel go, for the step that packs the app
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isEntryPoint, resolveReleaseContract } from '../release-contract.mjs';
import { notThrowaway } from './guard.mjs';
import { chooseVersions, compareVersions } from './versions.mjs';

// releases: the answer of GitHub's API. pkg: package.json. news: releases.json, whose first entry is the
// version the app shows. today: the day for an entry that has to be made, 'YYYY-MM-DD'.
// → { pkg, news, outputs }: both files with the number an update check would start from, and what it means for packing.
export function numbered({ releases, pkg, news, today }) {
  const { version } = chooseVersions({ releases }).from;
  const own = news.find((entry) => entry.version === version) ?? { version, date: today, changes: ['Maintenance update.'] };
  const { releaseType, publishChannel } = resolveReleaseContract({ tag: `v${version}`, version });
  return {
    pkg: { ...pkg, version },
    news: [own, ...news.filter((entry) => compareVersions(entry.version, version) < 0)],
    outputs: { version, releaseType, publishChannel },
  };
}

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

// → the exit code. root: the folder of the sources; a test has its own.
export function main({ env = process.env, platform = process.platform, root = ROOT, say = console.log } = {}) {
  const reasons = notThrowaway(env, platform);
  if (reasons.length > 0) {
    say(`This refuses to run: ${reasons.join('; ')}. It writes over the version in the sources, so it runs only in the workflow update-check-build.`);
    return 2;
  }
  const read = (file) => JSON.parse(readFileSync(file, 'utf8'));
  const write = (file, value) => writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
  const files = { pkg: path.join(root, 'package.json'), news: path.join(root, 'src', 'shared', 'releases.json') };
  const was = read(files.pkg);
  const { pkg, news, outputs } = numbered({ releases: read(env.RELEASES_FILE), pkg: was, news: read(files.news), today: new Date().toISOString().slice(0, 10) });
  write(files.pkg, pkg);
  write(files.news, news);
  appendFileSync(env.GITHUB_OUTPUT, Object.entries(outputs).map(([name, value]) => `${name}=${value}\n`).join(''));
  say(`These sources are of ${was.version}. The app built from them now carries the number ${outputs.version}, on the channel ${outputs.publishChannel}.`);
  return 0;
}

if (isEntryPoint(import.meta.url)) process.exit(main());
