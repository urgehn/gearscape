// Builds src/shared/data/boss-mechanics.json, GearScape's own boss-mechanics catalogue (the
// keystone of a later boss-to-boss similarity). This skeleton carries only fields that are
// derived from bundled in-repo data, never typed by hand:
//
//   node scripts/data/build-boss-mechanics.mjs
//
//   prayerStyles  the distinct prayer styles over the parts of the boss's row in boss-prayers.json
//   rewardGp      whether the boss's row in boss-keys.json lists any money-making guide
//
// It reads boss-keys.json and boss-prayers.json only (no saved wiki data, no network), writes
// one row per boss-keys row in the same order, and is deterministic: a re-run gives the same
// bytes. It copies no wiki prose: the `text` and `note` of boss-prayers.json are never read.
// The field `reviewed` is the human sign-off flag; it is not the consume-gate `validated`.

import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PRAYER_IDS } from '../../src/shared/bosses/prayers.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DATA = path.resolve(HERE, '../../src/shared/data');
const OUT_FILE = path.join(DATA, 'boss-mechanics.json');

const GENERATED_AT = '2026-12-17';
const ABOUT = "GearScape's own boss-mechanics catalogue for future boss-to-boss similarity. This skeleton carries only reliably-derived fields (prayerStyles from boss-prayers, rewardGp from boss-keys money-making). Authored/estimated mechanic fields (e.g. prayerSwitching, style, social, length, complexity, movement, positioning, specialAttacks, gearSwitching) are added in later batches and registered under estimate[] then. Derived from in-repo data; no wiki prose copied.";

const readJson = (file) => JSON.parse(readFileSync(path.join(DATA, file), 'utf8'));

export function buildBossMechanics() {
  const keys = readJson('boss-keys.json').rows;
  const prayers = new Map(readJson('boss-prayers.json').rows.map((row) => [row.key, row]));
  const rows = keys.map((boss) => {
    const parts = prayers.get(boss.key)?.parts ?? [];
    const styles = new Set(parts.flatMap((part) => part.pray));
    return {
      key: boss.key,
      prayerStyles: PRAYER_IDS.filter((style) => styles.has(style)),
      rewardGp: Array.isArray(boss.moneyMaking) && boss.moneyMaking.length > 0,
      source: boss.source, // a URL string, or a list of them where boss-keys.json has a list
      evidence: [...new Set(parts.map((part) => part.source))].map((page) => ({ page })),
      reviewed: false,
    };
  });
  return { generatedAt: GENERATED_AT, about: ABOUT, estimate: [], rows };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const out = buildBossMechanics();
  writeFileSync(OUT_FILE, `${JSON.stringify(out, null, 2)}\n`);
  console.log(`${out.rows.length} rows -> ${path.relative(process.cwd(), OUT_FILE)}`);
}
