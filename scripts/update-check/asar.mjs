// Reads one file out of the archive the installed app runs from. The version of the installed app
// is the one in there: an installer that replaced the program but not the archive would show.
import { closeSync, openSync, readSync } from 'node:fs';

function read(fd, length, position) {
  const bytes = Buffer.alloc(length);
  if (readSync(fd, bytes, 0, length, position) !== length) throw new Error('the archive ends too early');
  return bytes;
}

// An archive starts with four numbers of four bytes: the second is the length of the header with
// its own two lengths in front, the fourth the length of the header's JSON, which follows at 16.
// The files stand behind the header, each at the offset the JSON names. name: with its folders, as
// in 'dist/main/index.js'.
export function readAsarFile(archive, name) {
  const fd = openSync(archive, 'r');
  try {
    const sizes = read(fd, 16, 0);
    const header = JSON.parse(read(fd, sizes.readUInt32LE(12), 16).toString('utf8'));
    const { size, offset } = name.split('/').reduce(({ files }, part) => files[part], header);
    return read(fd, size, 8 + sizes.readUInt32LE(4) + Number(offset));
  } finally {
    closeSync(fd);
  }
}

// → the version of the app in `archive`, or null while there is none that can be read: during an
// update the file is gone, locked or half written.
export function versionInAsar(archive) {
  try {
    return JSON.parse(readAsarFile(archive, 'package.json').toString('utf8')).version ?? null;
  } catch {
    return null;
  }
}
