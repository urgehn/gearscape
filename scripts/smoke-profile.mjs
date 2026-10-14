// Builds the profile of the seeded smoke pass (scripts/smoke.mjs): a userData folder that
// holds a dataset cache, one account and settings that select it, all made from the test
// fixtures. Started on a copy of it, the app shows a bank, a boss list, a Slayer task and
// setups without asking anyone for anything. No real account is involved: the account is
// "Test Main" with one of the synthetic banks of the fixtures and an invented Slayer task.
//
//   node scripts/smoke-profile.mjs <dir>     writes the profile into <dir>
//
// The datasets are written by the functions the dry run seeds its cache with
// (scripts/data/seed-cache.mjs), the account by the app's account store and the settings by
// its settings store, so every file has the shape the app itself would have left.

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createSettings } from '../src/main/settings.js';
import { createAccountStore } from '../src/main/sync/accountStore.js';
import { SECTION_SOURCES } from '../src/shared/account.js';
import { SKILL_KEYS, xpForLevel } from '../src/shared/skills.js';
import * as fx from '../test/shared/setup/data.js';
import { datasetValues, writeDatasetCache } from './data/seed-cache.mjs';

// The levels each bank was put together for, as its description in banks.json states them.
// `base` is every skill the description does not name. The bank `edge` is a set of edge cases
// and no account; it gets the levels of the mid bank.
const MID_LEVELS = { base: 70, attack: 80, strength: 80, defence: 80, hitpoints: 80, ranged: 85, magic: 80, prayer: 70, slayer: 80 };
const LEVELS = {
  early: { base: 50, attack: 60, strength: 60, defence: 60, hitpoints: 60, ranged: 60, magic: 55, prayer: 43, slayer: 30 },
  mid: MID_LEVELS,
  late: { base: 99 },
  edge: MID_LEVELS,
};

// One quest is left open, so that the boss list has rows a requirement locks.
const OPEN_QUEST = 'Desert Treasure II - The Fallen Empire';

// The Slayer task the seeded account is on, as the exporter writes a task that is on: its own
// name for the task, 87 of 130 left, no master and no place. Blue dragons is a T2 task with a row
// of the required items (the one against dragonfire): the real app then draws the general
// tables with their badge, Vorkath to choose, a locked shield, a required line and the default
// list of what to bring, which are the paths of most tasks. The two steps of the seeded smoke
// run go on from here to a Banshees and a Trolls task (src/main/smoke.js).
export const SMOKE_SLAYER_TASK = Object.freeze({
  task: 'Blue Dragons', amount: 87, initialAmount: 130, location: null, points: 0, streak: 0, bossName: null, master: null, unlocks: {}, autoKill: {},
});

// The fixtures in the shape scripts/data/saved.mjs hands the saved data over in: what
// datasetValues() takes. The gear pages are the twelve golden pages and the five gear pages of
// the Slayer fixtures, the wiki's general Slayer setup ("Slayer training") among them. The
// fixtures hold no file of the calculator's monsters. Of the 85 Slayer task pages the wiki lists
// they hold eight whole, and two more among the gear pages (Trolls and Kurasks).
export function fixtureRaw() {
  return {
    pages: new Map([...fx.GOLDEN.map((title) => [title, fx.rawPage(title)]), ...fx.SLAYER_GOLDEN.map((title) => [title, fx.slayerRawPage(title)])]),
    taskTitles: fx.taskList(),
    taskPages: new Map(fx.taskPages().map((page) => [page.title, page])),
    bucketRows: [...fx.rawBucketRows(), ...fx.slayerBucketRows()],
    itemRows: fx.rawItemRows(),
    monsterRows: fx.rawMonsterRows(),
    equipment: fx.equipment(),
    aliases: fx.aliases(),
    mapping: fx.rawMapping(),
    latest: fx.rawLatest(),
    dpsMonsters: null,
    bossWikitext: fx.bossWikitext(),
    ladderWikitext: fx.ladderWikitext(),
    moneyMaking: fx.rawMoneyMaking(),
    combatAchievements: fx.rawCombatAchievements(),
  };
}

// → what one sync of the Account Data Exporter would hand the account store for the account
// "Test Main": the bank 'early', 'mid', 'late' or 'edge', the levels that bank stands for,
// every quest of the fixtures finished but one, and a Slayer section without a task. Every
// section is dated `at`.
// The third argument is what a run of the dry run varies (scripts/dry-run.mjs); without it the
// account is the one above.
//   slayer: the value of the Slayer section; null for the section without a task.
//   slayerSource: where that section came from: 'exporter', or 'runelite' for a task as the
//     RuneLite config holds one.
//   diaries: the value of a diaries section; undefined for an account without one.
//   openQuests: quests to leave open besides the one above; a name the fixtures do not list is
//     added to the quests.
export function testAccount(bankName, at, { slayer = null, slayerSource = 'exporter', diaries = undefined, openQuests = [] } = {}) {
  const { base, ...named } = LEVELS[bankName] ?? {};
  if (base === undefined) throw new Error(`no bank "${bankName}"; the banks are ${Object.keys(LEVELS).join(', ')}`);
  if (!SECTION_SOURCES.slayer.includes(slayerSource)) throw new Error(`the Slayer section cannot come from "${slayerSource}"`);

  const levelOf = (skill) => named[skill] ?? base;
  const open = new Set([OPEN_QUEST, ...openQuests]);
  const values = {
    bank: { items: fx.bank(bankName).map(({ id, qty }) => ({ id, qty })) },
    skills: Object.fromEntries(SKILL_KEYS.map((skill) => [skill, { level: levelOf(skill), xp: xpForLevel(levelOf(skill)), rank: null }])),
    quests: Object.fromEntries([...fx.questNames(), ...openQuests].map((name) => [name, open.has(name) ? 'NOT_STARTED' : 'FINISHED'])),
    slayer: slayer ?? {
      task: null, amount: null, initialAmount: null, location: null, points: 0, streak: 0, bossName: null, master: null, unlocks: {}, autoKill: {},
    },
    ...(diaries === undefined ? {} : { diaries }),
  };
  const sourceOf = (name) => (name === 'slayer' ? slayerSource : 'exporter');
  return {
    rsn: 'Test Main',
    mode: 'main',
    modeSource: 'exporter',
    sections: Object.fromEntries(Object.entries(values).map(([name, value]) => [name, { value, at, source: sourceOf(name) }])),
  };
}

// Writes the profile into `dir`: wiki-cache/<name>.json for the eleven datasets, fetched now;
// accounts/<id>.json for "Test Main" with the mid bank on the Slayer task above, from the
// exporter; settings.json with that account selected. → { accountId, datasets: [name] }
export async function buildSmokeProfile(dir) {
  const now = Date.now();
  const values = await datasetValues(fixtureRaw(), { slices: true, now });
  const datasets = await writeDatasetCache(path.join(dir, 'wiki-cache'), values, now);

  // A copy, so that the store holds no object of this module.
  const slayer = structuredClone(SMOKE_SLAYER_TASK);
  const { account } = await createAccountStore(path.join(dir, 'accounts')).apply(testAccount('mid', now, { slayer }));
  await createSettings(path.join(dir, 'settings.json')).set({ selectedAccountId: account.id });
  return { accountId: account.id, datasets };
}

async function main([dir]) {
  if (typeof dir !== 'string' || dir === '' || dir.startsWith('--')) throw new Error('usage: node scripts/smoke-profile.mjs <dir>');
  const { datasets } = await buildSmokeProfile(dir);
  console.log(`smoke profile written to ${dir}: ${datasets.length} datasets, one account, settings`);
}

// Only when run as a script: scripts/smoke.mjs, the dry run and the tests import the functions above.
if (process.argv[1] && path.resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase()) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
