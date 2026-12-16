// Splits the verbatim wiki prose out of the shipped curated tables (licensing remediation "2A").
// Reads each prose-bearing file of src/shared/data, cuts out every quote, the wear requirements'
// sentence and their wiki note, writes the file back without them, and writes the removed text to
// the evidence sidecar (outside the bundle, gitignored). Run it once to do the split, and again at
// any time: a file already stripped is left alone as long as the sidecar still holds its prose.
//
//   node scripts/data/split-evidence.mjs            # report what would change
//   node scripts/data/split-evidence.mjs --write    # do it
//
// Nothing is fetched and no saved wiki data is read: the split works from the files as they stand.
// The build scripts that regenerate a table (build-wear-requirements.mjs) emit the stripped file and
// update the sidecar themselves, so a regeneration never puts the prose back into the bundle.

import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  applyEvidence, attachManifest, DATA_DIR, PROSE_FILES, STRIP_KEYS, readSidecar, sidecarPath, stripText, writeSidecar,
} from './evidence.mjs';

// Whether the text still holds any of a file's prose keys as a member.
function hasProse(file, text) {
  return (STRIP_KEYS[file] ?? []).some((key) => new RegExp(`"${key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"[ \\t]*:`).test(text));
}

function main(argv) {
  const write = argv.includes('--write');
  const at = sidecarPath();
  let sidecar = {};
  try {
    sidecar = readSidecar(at);
  } catch {
    sidecar = {};
  }

  const nextSidecar = { ...sidecar };
  const toWrite = [];
  for (const file of PROSE_FILES) {
    const full = path.join(DATA_DIR, file);
    const raw = readFileSync(full, 'utf8');
    if (!hasProse(file, raw)) {
      if (!Array.isArray(sidecar[file])) {
        throw new Error(`${file} is already stripped but the sidecar at ${at} has no records for it; its prose would be lost`);
      }
      // Confirm the stripped file and the sidecar still rebuild a whole table. applyEvidence, not
      // withEvidence: the manifest is about to be rewritten here, so its check must not gate the regen.
      applyEvidence(file, JSON.parse(raw), sidecar[file]);
      console.log(`${file}: already stripped (${sidecar[file].length} records in the sidecar)`);
      continue;
    }
    const { text, entries } = stripText(file, raw);
    nextSidecar[file] = entries;
    toWrite.push({ full, text, file, count: entries.length });
    console.log(`${file}: ${entries.length} fields ${write ? 'stripped' : 'to strip'}`);
  }

  if (!write) {
    console.log(`\ndry run; pass --write to strip the files and write ${at}`);
    return;
  }
  for (const { full, text } of toWrite) writeFileSync(full, text);
  // Bind the sidecar to the bytes just written with a SHA-256 revision manifest.
  writeSidecar(attachManifest(nextSidecar, { builtAt: new Date().toISOString().slice(0, 10) }), at);
  console.log(`\nwrote ${toWrite.length} stripped files and the sidecar (with its revision manifest) → ${at}`);
}

if (process.argv[1] && path.resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase()) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
