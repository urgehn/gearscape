// Builds src/shared/data/boss-mechanics.json, GearScape's own boss-mechanics catalogue (the
// keystone of a later boss-to-boss similarity). This skeleton carries only fields that are
// derived from bundled in-repo data, never typed by hand:
//
//   node scripts/data/build-boss-mechanics.mjs
//
//   prayerStyles  the distinct prayer styles over the parts of the boss's row in boss-prayers.json
//   rewardGp      whether the boss's row in boss-keys.json lists any money-making guide
//
//   wilderness    DERIVED context: boss-keys wilderness != null (an object for wilderness bosses, null otherwise)
//   slayerTask    DERIVED context: boss-keys slayerTaskName is a non-empty string (only the boolean is stored,
//                 never the task name). Both are exhaustive over the 71 rows, so always a known true/false.
//                 They are not estimates and are not listed in estimate[].
//
//   prayerSwitching, style, social, length, rewardExtra, complexity, movement, positioning, specialAttacks,
//   gearSwitching  the hand-authored estimates in boss-mechanics-authored.json, merged in only where a value
//                 is set there (never written as null or an empty list; false is a real claim and is written)
//
// It reads boss-keys.json, boss-prayers.json and boss-mechanics-authored.json only (no saved wiki
// data, no network), writes one row per boss-keys row in the same order, and is deterministic: a
// re-run gives the same bytes. It copies no wiki prose: the `text` and `note` of boss-prayers.json
// are never read.
// The field `reviewed` is a per-field human sign-off LIST (e.g. ["gearSwitching"]) read from the authored
// file; it is not the consume-gate `validated`. Every entry must be an authored estimate field that is
// present on that row; a derived field, a null/absent estimate or a duplicate makes the build throw. An
// empty list means no authored value on the row has been signed off. The build also throws if a boss-keys
// row lacks `wilderness` or `slayerTaskName` (uncurated derived source); there is no unknown state.

import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PRAYER_IDS } from '../../src/shared/bosses/prayers.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DATA = path.resolve(HERE, '../../src/shared/data');
const OUT_FILE = path.join(DATA, 'boss-mechanics.json');

const GENERATED_AT = '2026-12-17';
const ABOUT = "GearScape's own boss-mechanics catalogue for future boss-to-boss similarity. Derived fields (prayerStyles from boss-prayers, rewardGp from boss-keys money-making, wilderness from boss-keys wilderness, slayerTask from boss-keys slayerTaskName) come from in-repo data; wilderness and slayerTask are contextual booleans, not estimates. The estimate[] fields (prayerSwitching, style, social, length, rewardExtra, complexity, movement, positioning, specialAttacks, gearSwitching) are GearScape's hand-authored judgements merged in from boss-mechanics-authored.json; a missing field means no claim. reviewed is a per-field list of signed-off estimate fields; [] means none signed off. length is a combat-encounter duration estimate and rewardExtra the non-gp reward profile (uniques, pet, progression); both are player-motivation metadata, not core-mechanic similarity. complexity, movement and positioning are low/medium/high levels; specialAttacks and gearSwitching are booleans. No wiki prose copied.";
const ESTIMATE = [
  'prayerSwitching', 'style', 'social', 'length', 'rewardExtra',
  'complexity', 'movement', 'positioning', 'specialAttacks', 'gearSwitching',
];

const readJson = (file) => JSON.parse(readFileSync(path.join(DATA, file), 'utf8'));

export function buildBossMechanics(input = {}) {
  const keys = input.keys ?? readJson('boss-keys.json').rows;
  const authored = input.authored ?? readJson('boss-mechanics-authored.json').rows;
  const prayers = new Map((input.prayers ?? readJson('boss-prayers.json').rows).map((row) => [row.key, row]));
  const rows = keys.map((boss) => {
    for (const field of ['wilderness', 'slayerTaskName']) {
      if (boss[field] === undefined) throw new Error(`boss-keys row "${boss.key}" has no ${field}; derived context must be curated`);
    }
    const parts = prayers.get(boss.key)?.parts ?? [];
    const styles = new Set(parts.flatMap((part) => part.pray));
    const mine = authored[boss.key] ?? {};
    const estimates = {};
    for (const field of ESTIMATE) {
      const value = mine[field];
      if (value != null && !(Array.isArray(value) && value.length === 0)) estimates[field] = value;
    }
    const listed = mine.reviewed ?? [];
    if (!Array.isArray(listed)) throw new Error(`${boss.key}: reviewed must be a list`);
    const seen = new Set();
    for (const field of listed) {
      if (typeof field !== 'string') throw new Error(`${boss.key}: reviewed entry ${JSON.stringify(field)} is not a string`);
      if (!ESTIMATE.includes(field)) throw new Error(`${boss.key}: reviewed field "${field}" is not an authored estimate field`);
      if (!Object.hasOwn(estimates, field)) throw new Error(`${boss.key}: reviewed field "${field}" has no authored value`);
      if (seen.has(field)) throw new Error(`${boss.key}: reviewed field "${field}" is listed twice`);
      seen.add(field);
    }
    return {
      key: boss.key,
      prayerStyles: PRAYER_IDS.filter((style) => styles.has(style)),
      rewardGp: Array.isArray(boss.moneyMaking) && boss.moneyMaking.length > 0,
      wilderness: boss.wilderness != null,
      slayerTask: typeof boss.slayerTaskName === 'string' && boss.slayerTaskName.length > 0,
      ...estimates,
      source: boss.source, // a URL string, or a list of them where boss-keys.json has a list
      evidence: [...new Set(parts.map((part) => part.source))].map((page) => ({ page })),
      reviewed: ESTIMATE.filter((field) => seen.has(field)),
    };
  });
  return { generatedAt: GENERATED_AT, about: ABOUT, estimate: [...ESTIMATE], rows };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const out = buildBossMechanics();
  writeFileSync(OUT_FILE, `${JSON.stringify(out, null, 2)}\n`);
  console.log(`${out.rows.length} rows -> ${path.relative(process.cwd(), OUT_FILE)}`);
}
