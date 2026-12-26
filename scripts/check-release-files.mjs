// Holds the built files of a release against the rules by which the app itself decides whether a release is
// complete (src/main/releases.js). An app refuses one that does not fit them, so this runs before anything is
// published:
//
//   node scripts/check-release-files.mjs out
//
// The version is the one of package.json. Whether the sha512 of the installer is right is a step of its own.

import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { blockMapFits, readUpdateFile, updateFileName } from '../src/main/releases.js';

// → what an app would refuse the files in `folder` for, as sentences; [] when it would take them.
export function releaseProblems(folder, version) {
  const name = updateFileName(version);
  if (!existsSync(path.join(folder, name))) return [`${name} is not there`];
  const file = readUpdateFile(readFileSync(path.join(folder, name), 'utf8'), version);
  if (file === null) return [`${name} is not the update file of ${version}, or lacks a name, a sha512 or a size`];
  return file.installers.flatMap((installer) => {
    const at = path.join(folder, installer.name);
    if (!existsSync(at)) return [`${installer.name} is not there`];
    const { size } = statSync(at);
    if (size !== installer.size) return [`${installer.name} has ${size} bytes, and ${name} says ${installer.size}`];
    if (!existsSync(`${at}.blockmap`)) return [`${installer.name}.blockmap is not there`];
    return blockMapFits(readFileSync(`${at}.blockmap`), size) ? [] : [`${installer.name}.blockmap does not fit ${installer.name}`];
  });
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const folder = process.argv[2] ?? 'out';
  const { version } = JSON.parse(readFileSync(fileURLToPath(new URL('../package.json', import.meta.url)), 'utf8'));
  const problems = releaseProblems(folder, version);
  for (const problem of problems) console.error(problem);
  if (problems.length > 0) process.exitCode = 1;
  else console.log(`The app would take the files of ${version} in ${folder} as a complete release.`);
}
