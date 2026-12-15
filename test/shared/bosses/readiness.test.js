// One row of the boss list (amendment 13.2 to 13.7): the state of a boss for an account and
// the four lists that explain it, the recommended levels, the gear of the variant the list
// judges by, kill count, Combat Achievements and the wiki guide's rate. Rows are built for the
// entries of the fixture catalogue and accounts made of the fixture banks.
import { describe, expect, it } from 'vitest';
import { buildCatalogue } from '../../../src/shared/bosses/catalogue.js';
import { buildReadiness, isThinGear, killCount, sortReadiness } from '../../../src/shared/bosses/readiness.js';
import { buildWikiItemIndex } from '../../../src/shared/items/wikiIndex.js';
import { buildSetup, summariseVariants } from '../../../src/shared/setup/buildSetup.js';
import { buildClassIndex } from '../../../src/shared/setup/inventory.js';
import { checkReason, reason, reasonSentence } from '../../../src/shared/setup/reasons.js';
import { xpForLevel } from '../../../src/shared/skills.js';
import {
  FIXTURE_NOW,
  accountWith,
  activityEnv,
  aliases,
  bank,
  catalogue,
  catalogueInput,
  contextFor,
  entry,
  equipment,
  mapping,
  readinessCall,
  readinessFor,
  slayerBoss,
  slayerBosses,
  syntheticActivity,
  tables,
  weaponListPage,
} from '../setup/data.js';

const GUIDE = 'Money making guide/';
const ABYSSAL_WHIP = 4151;
const DRAGON_SCIMITAR = 4587;
const HAMMER = 2347;
const PRAYER_POTION_4 = 2434;
const ROPE = 954;
const SHARK = 385;
const SPADE = 952;

const codes = (reasons) => reasons.map((one) => one.code);
// A skills section: the levels given, each with the xp its level starts at.
const levels = (given) => Object.fromEntries(Object.entries(given).map(([skill, level]) => [skill, { level, xp: xpForLevel(level), rank: null }]));
const finished = (...quests) => Object.fromEntries(quests.map((quest) => [quest, 'FINISHED']));
// A Slayer section with a task, and the boss of a boss task.
const slayer = (task, bossName = null) => ({ task, amount: 100, initialAmount: 150, location: null, points: 0, streak: 0, bossName, master: null, unlocks: null, autoKill: null });
const without = (items, ...ids) => items.filter((item) => !ids.includes(item.id));

const reqMet = (text) => reason('REQ_MET', { text });
const reqMissing = (text, have) => reason('REQ_MISSING', { text, have });
const reqNotFound = (text) => reason('REQ_NOT_FOUND', { text });
const reqUnknown = (text) => reason('REQ_UNKNOWN', { text });

// What Vorkath asks: the quest; and what the ladder recommends: Ranged 80 and Defence 75.
const VORKATH_READY = { quests: finished('Dragon Slayer II'), skills: levels({ ranged: 80, defence: 75 }) };
const vorkath = (more = {}) => readinessFor('vorkath', accountWith({ ...VORKATH_READY, ...more }));

// Every reason a row holds, wherever it stands.
const reasonsOf = (row) => [
  row.stateReason,
  ...row.hard.map((item) => item.reason),
  ...(row.gear?.gaps ?? []),
  ...row.supplies,
  row.experience.reason,
  ...(row.guide ? [row.guide.reason] : []),
  ...row.positives,
  ...row.blockers,
  ...row.cautions,
  ...row.unknowns,
];

describe('readiness', () => {
  it('ready needs every hard requirement met and no caution', () => {
    const row = vorkath({ bank: bank('mid') });

    expect(Object.keys(row)).toEqual([
      'bossKey', 'state', 'stateReason', 'tier', 'hard', 'soft', 'gear', 'supplies', 'experience', 'guide',
      'positives', 'blockers', 'cautions', 'unknowns',
    ]);
    expect(row).toMatchObject({ bossKey: 'vorkath', state: 'ready', tier: 'Elite', blockers: [], cautions: [], unknowns: [], supplies: [] });
    expect(row.hard).toEqual([{ req: entry('vorkath').hard[0], status: 'met', reason: reqMet('Dragon Slayer II') }]);
    expect(row.hard[0].req).toBe(entry('vorkath').hard[0]);
    // The quest, the two levels, and the gear (golden.test.js works out 9 of 11 and the crossbow of row 5).
    expect(row.positives).toEqual([
      reqMet('Dragon Slayer II'),
      reason('STAT_OK', { n: 2 }),
      reason('GEAR_OK', { filled: 9, listed: 11, weapon: 'Rune crossbow', row: 5 }),
    ]);
    // For a ready boss the first positive says why.
    expect(row.stateReason).toEqual(reqMet('Dragon Slayer II'));

    // One level short, and it is a caution.
    expect(vorkath({ bank: bank('mid'), skills: levels({ ranged: 79, defence: 75 }) }).state).toBe('caution');
    // The quest not done, and it is locked whatever else holds.
    expect(vorkath({ bank: bank('mid'), quests: { 'Dragon Slayer II': 'IN_PROGRESS' } }).state).toBe('locked');
  });

  it('Vorkath with the mid bank is judged by the table whose listed weapon was found, not by the fuller one', () => {
    // The mid bank holds a Salve amulet(ei), which counts as the Salve amulet (e) of row 1 of
    // the "Melee" neck list. With it "Melee" fills 10 of 11 slots (coverage 6.1625 of 12, see
    // golden.test.js) against 9 of 11 for "Ranged" (5.65 of 12). But "Melee" would be worn
    // with a whip the wiki does not list for it, and "Ranged" holds the Rune crossbow of its
    // own list: the table with a found listed weapon is the one shown first and judged by.
    const row = readinessFor('vorkath', accountWith({ ...VORKATH_READY, bank: bank('mid') }));

    expect(row.gear).toMatchObject({ variantId: 'Vorkath/Strategies#g0', variant: 'Ranged', filled: 9, listed: 11, weapon: { name: 'Rune crossbow', wikiRow: 5 } });
    expect(row.gear.coverage).toBeCloseTo(5.65 / 12, 10);
    expect(row.cautions).toEqual([]);
    expect(row.positives).toContainEqual(reason('GEAR_OK', { filled: 9, listed: 11, weapon: 'Rune crossbow', row: 5 }));
    expect(row.state).toBe('ready');
    // An account that chose "Melee" is judged by that: no listed weapon found, a caution.
    const chosen = readinessFor('vorkath', accountWith({ ...VORKATH_READY, manual: { variantChoice: { 'boss:vorkath': 'Vorkath/Strategies#g1' } }, bank: bank('mid') }));
    expect(chosen.gear).toMatchObject({ variant: 'Melee', weapon: { name: 'Abyssal whip', wikiRow: null } });
    expect(chosen.cautions).toEqual([reason('GEAR_GAP', { variant: 'Melee' })]);
    expect(chosen.state).toBe('caution');
  });

  it('readiness: a stored tab leaves the gear line as before', () => {
    // With the late bank Vorkath's Ranged table is offered a Void Knight and a crystal armour tab
    // (setTabs.test.js), and its Melee table is the one the list judges by. The list hands the
    // default no tabs (the set alternative plan, D32), so a stored tab, offered or not, of a base
    // that exists or not, is no choice: the row is the one without a choice, never the tab's base.
    const plain = readinessFor('vorkath', accountWith({ ...VORKATH_READY, bank: bank('late') }));
    expect(plain.gear).toMatchObject({ variantId: 'Vorkath/Strategies#g1', variant: 'Melee' });
    for (const stored of ['set:void@Vorkath/Strategies#g0', 'set:crystal@Vorkath/Strategies#g0', 'switches:void@Vorkath/Strategies#g0', 'set:void@Vorkath/Strategies#g9']) {
      const row = readinessFor('vorkath', accountWith({ ...VORKATH_READY, bank: bank('late'), manual: { variantChoice: { 'boss:vorkath': stored } } }));
      expect(row, stored).toEqual(plain);
    }
  });

  it('locked by a missing quest', () => {
    const row = vorkath({ quests: { 'Dragon Slayer II': 'NOT_STARTED' } });

    expect(row.state).toBe('locked');
    expect(row.stateReason).toEqual(reason('REQ_MISSING', { text: 'Dragon Slayer II' }));
    expect(row.blockers).toEqual([reason('REQ_MISSING', { text: 'Dragon Slayer II' })]);
    expect(row.hard).toEqual([{ req: entry('vorkath').hard[0], status: 'unmet', reason: reason('REQ_MISSING', { text: 'Dragon Slayer II' }) }]);
    expect(codes(row.positives)).not.toContain('REQ_MET');
    expect(reasonSentence(row.stateReason)).toBe('Missing: Dragon Slayer II.');
  });

  it('unknown when the quest section is missing', () => {
    const row = vorkath({ quests: null });

    expect(row.state).toBe('unknown');
    expect(row.stateReason).toEqual(reqUnknown('Dragon Slayer II'));
    expect(row.hard[0].status).toBe('unknown');
    expect(row.blockers).toEqual([]);
    // A quest list that does not name the quest says nothing about it either.
    expect(vorkath({ quests: finished('Cook\'s Assistant') }).state).toBe('unknown');
    // What the user entered by hand counts.
    expect(vorkath({ quests: null, manual: { quests: finished('Dragon Slayer II') } }).state).toBe('ready');
  });

  it("a level blocker names the account's level", () => {
    const row = readinessFor('kraken', accountWith({ skills: levels({ slayer: 80, magic: 50 }), slayer: slayer('Cave kraken') }));

    expect(row.state).toBe('locked');
    expect(row.blockers).toEqual([reqMissing('Slayer 87', 80)]);
    expect(row.stateReason).toEqual(reason('REQ_MISSING', { text: 'Slayer 87', have: 80 }));
    expect(reasonSentence(row.stateReason)).toBe('Missing: Slayer 87. You have 80.');
    expect(row.positives.slice(0, 2)).toEqual([reqMet('Magic 50'), reqMet('a Slayer task for Cave kraken or Kraken')]);
    // Without a skills section the two levels are not known, and nothing is missing.
    const noSkills = readinessFor('kraken', accountWith({ slayer: slayer('Cave kraken') }));
    expect(noSkills).toMatchObject({ state: 'unknown', blockers: [], unknowns: [reqUnknown('Slayer 87'), reqUnknown('Magic 50'), reason('BANK_UNKNOWN')] });
  });

  it('an active Slayer task is a blocker while the task does not match', () => {
    const skills = levels({ slayer: 87, magic: 75 });
    const task = 'a Slayer task for Cave kraken or Kraken';

    const offTask = readinessFor('kraken', accountWith({ skills, slayer: slayer('Abyssal demons') }));
    expect(offTask.state).toBe('locked');
    expect(offTask.blockers).toEqual([reqMissing(task)]);
    // No task at all is no matching task.
    expect(readinessFor('kraken', accountWith({ skills, slayer: slayer(null) })).blockers).toEqual([reqMissing(task)]);

    // A task for the category of the boss's rows, and the boss task itself.
    for (const section of [slayer('Cave kraken'), slayer('Boss', 'The Cave Kraken Boss')]) {
      const onTask = readinessFor('kraken', accountWith({ skills, slayer: section }));
      expect(onTask.blockers).toEqual([]);
      expect(onTask.positives).toContainEqual(reqMet(task));
      expect(onTask.state).toBe('ready');
    }

    // Without a Slayer section the task is not known.
    const noSection = readinessFor('kraken', accountWith({ skills }));
    expect(noSection.state).toBe('unknown');
    expect(noSection.stateReason).toEqual(reqUnknown(task));
  });

  it('an access item that is not found does not lock a boss while the inventory is unknown', () => {
    const skills = levels({ strength: 70, attack: 85 });
    const text = 'Hammer or Dragon warhammer or Elder maul';
    // The mid bank holds a Rock hammer, which is another item, and none of the three.
    const bankOnly = readinessFor('general-graardor', accountWith({ skills, bank: bank('mid') }));

    expect(bankOnly.hard.map((item) => item.status)).toEqual(['met', 'unknown']);
    expect(bankOnly.unknowns).toEqual([reqUnknown(text)]);
    expect(bankOnly.blockers).toEqual([]);
    expect(bankOnly.state).toBe('unknown');
    expect(reasonSentence(bankOnly.stateReason)).toBe(`Not known: ${text}.`);

    // Bank, inventory and worn items all known: now it is said, as what the app can say of an
    // item, that it was not found. "Missing" would claim more than a synced bank shows.
    const allKnown = readinessFor('general-graardor', accountWith({ skills, bank: bank('mid'), inventory: [], equipment: [] }));
    expect(allKnown.blockers).toEqual([reqNotFound(text)]);
    expect(allKnown.stateReason).toEqual(reqNotFound(text));
    expect(reasonSentence(allKnown.stateReason)).toBe('Hammer or Dragon warhammer or Elder maul: not found in your synced bank.');
    expect(allKnown.hard.map((item) => item.reason.code)).toEqual(['REQ_MET', 'REQ_NOT_FOUND']);
    expect(allKnown.state).toBe('locked');

    // Found is found, whatever else is known.
    const hammer = [...bank('mid'), { id: HAMMER, qty: 1 }];
    for (const account of [accountWith({ skills, bank: hammer }), accountWith({ skills, bank: hammer, inventory: [], equipment: [] })]) {
      const found = readinessFor('general-graardor', account);
      expect(found.positives.slice(0, 2)).toEqual([reqMet('Strength 70'), reqMet(text)]);
      expect(found.state).not.toBe('locked');
      expect(found.unknowns).toEqual([]);
    }
    // The late bank holds a Dragon warhammer; a hammer carried at logout counts too.
    expect(readinessFor('general-graardor', accountWith({ skills, bank: bank('late') })).positives).toContainEqual(reqMet(text));
    expect(readinessFor('general-graardor', accountWith({ skills, inventory: [{ id: HAMMER, qty: 1 }] })).positives).toContainEqual(reqMet(text));
  });

  it('a first-time item follows the same rule', () => {
    const skills = levels({ agility: 70, ranged: 85, defence: 70 });
    const text = '1 kill or Rope';

    // No kills recorded and no rope in the bank, which is all that is known.
    const bankOnly = readinessFor('commander-zilyana', accountWith({ skills, bank: bank('mid') }));
    expect(bankOnly.hard.map((item) => item.status)).toEqual(['met', 'unknown']);
    expect(bankOnly.unknowns).toEqual([reqUnknown(text)]);
    expect(bankOnly.state).toBe('unknown');

    // One kill, and the rope does not matter any more.
    const killed = readinessFor('commander-zilyana', accountWith({ skills, bank: bank('mid'), activities: { 'Commander Zilyana': 1 } }));
    expect(killed.positives).toContainEqual(reqMet(text));
    expect(killed.state).toBe('ready');
    // A rope that was found, without a kill. The early bank holds two.
    expect(bank('early').some((item) => item.id === ROPE)).toBe(true);
    expect(readinessFor('commander-zilyana', accountWith({ skills, bank: bank('early') })).positives).toContainEqual(reqMet(text));

    // Everything known, no rope: still not known while the kill count is not. A count of 0 settles it.
    const allKnown = { skills, bank: bank('mid'), inventory: [], equipment: [] };
    expect(readinessFor('commander-zilyana', accountWith(allKnown)).unknowns).toEqual([reqUnknown(text)]);
    // A kill is no item: a requirement that can be met another way than by an item is missing.
    const none = readinessFor('commander-zilyana', accountWith({ ...allKnown, rlKillcount: { 'commander zilyana': 0 } }));
    expect(none.blockers).toEqual([reqMissing(text)]);
    expect(reasonSentence(none.stateReason)).toBe('Missing: 1 kill or Rope.');
    expect(none.state).toBe('locked');
  });

  it('says "not found in your synced bank" of items and coins, and "Missing" of everything else', () => {
    const boss = entry('vorkath');
    const hard = [
      { t: 'item', anyOf: [HAMMER], names: ['Hammer'] },
      { t: 'gp', amount: 100000000 },
      { t: 'all', of: [{ t: 'item', anyOf: [HAMMER], names: ['Hammer'] }, { t: 'item', anyOf: [ROPE], names: ['Rope'] }] },
      { t: 'any', of: [{ t: 'item', anyOf: [HAMMER], names: ['Hammer'] }, { t: 'skill', skill: 'agility', level: 99 }] },
      { t: 'skill', skill: 'slayer', level: 99 },
    ];
    // Everything is known and the bank holds neither a hammer, a rope nor that many coins.
    const account = accountWith({ skills: levels({ slayer: 50, agility: 50 }), bank: [{ id: 4151, qty: 1 }], inventory: [], equipment: [] });
    const ctx = contextFor(account);
    const row = buildReadiness({ ...boss, hard }, ctx, readinessCall(boss, account), null);

    expect(row.blockers.map((entry) => reasonSentence(entry))).toEqual([
      'Hammer: not found in your synced bank.',
      '100M gp: not found in your synced bank.',
      'Hammer and Rope: not found in your synced bank.',
      'Missing: Hammer or Agility 99.',
      'Missing: Slayer 99. You have 50.',
    ]);
    expect(row.blockers.map((entry) => [entry.code, entry.severity, entry.provenance])).toEqual([
      ['REQ_NOT_FOUND', 'block', 'ACCOUNT'],
      ['REQ_NOT_FOUND', 'block', 'ACCOUNT'],
      ['REQ_NOT_FOUND', 'block', 'ACCOUNT'],
      ['REQ_MISSING', 'block', 'ACCOUNT'],
      ['REQ_MISSING', 'block', 'ACCOUNT'],
    ]);
    expect(row.state).toBe('locked');

    // With the bank alone nothing is said to be absent: not known, as before.
    const bankOnly = accountWith({ skills: levels({ slayer: 50, agility: 50 }), bank: [{ id: 4151, qty: 1 }] });
    const unsure = buildReadiness({ ...boss, hard: hard.slice(0, 3) }, contextFor(bankOnly), readinessCall(boss, bankOnly), null);
    expect(unsure.blockers).toEqual([]);
    expect(unsure.unknowns.map((entry) => entry.code)).toEqual(['REQ_UNKNOWN', 'REQ_UNKNOWN', 'REQ_UNKNOWN']);
  });

  it('caution for a short recommended level', () => {
    const row = vorkath({ skills: levels({ ranged: 75, defence: 70 }), bank: bank('mid') });

    expect(row.state).toBe('caution');
    expect(row.cautions).toEqual([
      reason('STAT_SHORT', { skill: 'Ranged', have: 75, recommended: 80 }),
      reason('STAT_SHORT', { skill: 'Defence', have: 70, recommended: 75 }),
    ]);
    expect(row.stateReason).toEqual(row.cautions[0]);
    expect(reasonSentence(row.stateReason)).toBe("Ranged 75; the wiki's ladder recommends 80.");
    expect(row.soft).toEqual([
      { skill: 'ranged', have: 75, recommended: 80, status: 'short', block: 0, alt: 0 },
      { skill: 'defence', have: 70, recommended: 75, status: 'short', block: 0, alt: 0 },
    ]);
    expect(codes(row.positives)).not.toContain('STAT_OK');

    // One of the two is met: one line.
    const one = vorkath({ skills: levels({ ranged: 99, defence: 74 }) });
    expect(one.cautions).toEqual([reason('STAT_SHORT', { skill: 'Defence', have: 74, recommended: 75 })]);
    expect(one.soft.map((item) => item.status)).toEqual(['met', 'short']);
  });

  it('an alternative that is met satisfies its block', () => {
    // The ladder recommends Attack 60 and Strength 60, or Magic 60.
    const mole = (skills) => readinessFor('giant-mole', accountWith({ skills: levels(skills), bank: [{ id: SPADE, qty: 1 }] }));
    const short = (row) => row.cautions.filter((one) => one.code === 'STAT_SHORT');

    const mage = mole({ magic: 60, attack: 40, strength: 40 });
    expect(short(mage)).toEqual([]);
    expect(mage.positives).toContainEqual(reason('STAT_OK', { n: 1 }));
    expect(mage.soft).toEqual([
      { skill: 'attack', have: 40, recommended: 60, status: 'short', block: 0, alt: 0 },
      { skill: 'strength', have: 40, recommended: 60, status: 'short', block: 0, alt: 0 },
      { skill: 'magic', have: 60, recommended: 60, status: 'met', block: 0, alt: 1 },
    ]);
    expect(mole({ magic: 1, attack: 60, strength: 60 }).positives).toContainEqual(reason('STAT_OK', { n: 2 }));

    // No alternative is met: the one with the fewest short levels is named.
    expect(short(mole({ magic: 55, attack: 40, strength: 40 }))).toEqual([reason('STAT_SHORT', { skill: 'Magic', have: 55, recommended: 60 })]);
    expect(short(mole({ magic: 1, attack: 40, strength: 40 }))).toEqual([reason('STAT_SHORT', { skill: 'Magic', have: 1, recommended: 60 })]);
    // One short level each: the first alternative.
    expect(short(mole({ magic: 55, attack: 60, strength: 59 }))).toEqual([reason('STAT_SHORT', { skill: 'Strength', have: 59, recommended: 60 })]);
  });

  it('STAT_OK counts the levels', () => {
    expect(vorkath().positives).toContainEqual(reason('STAT_OK', { n: 2 }));
    expect(reasonSentence(reason('STAT_OK', { n: 2 }))).toBe("All 2 levels the wiki's ladder recommends are met.");

    // Scurrius: Attack, Strength and Defence 40, or Ranged 40, or Magic 40; and Prayer 43.
    const scurrius = (skills) => readinessFor('scurrius', accountWith({ skills: levels(skills) }));
    const statOk = (row) => row.positives.filter((one) => one.code === 'STAT_OK');
    // The first alternative that is met counts: three levels and the prayer, or one and the prayer.
    expect(statOk(scurrius({ attack: 40, strength: 40, defence: 40, ranged: 40, magic: 1, prayer: 43 }))).toEqual([reason('STAT_OK', { n: 4 })]);
    expect(statOk(scurrius({ attack: 1, strength: 40, defence: 40, ranged: 40, magic: 1, prayer: 43 }))).toEqual([reason('STAT_OK', { n: 2 })]);
    // One block is not satisfied.
    const noPrayer = scurrius({ attack: 40, strength: 40, defence: 40, ranged: 1, magic: 1, prayer: 42 });
    expect(statOk(noPrayer)).toEqual([]);
    expect(noPrayer.cautions).toEqual([reason('STAT_SHORT', { skill: 'Prayer', have: 42, recommended: 43 })]);
    expect(noPrayer.soft.map((item) => [item.skill, item.block, item.alt])).toEqual([
      ['attack', 0, 0], ['strength', 0, 0], ['defence', 0, 0], ['ranged', 0, 1], ['magic', 0, 2], ['prayer', 1, 0],
    ]);

    // A boss the ladder recommends no level for has no such line.
    expect(entry('zalcano').soft).toEqual([]);
    expect(codes(readinessFor('zalcano', accountWith({ skills: levels({ attack: 99 }) })).positives)).not.toContain('STAT_OK');
  });

  it('a level that is not known is neither met nor short', () => {
    const row = vorkath({ skills: null });

    expect(row.soft).toEqual([
      { skill: 'ranged', have: null, recommended: 80, status: 'unknown', block: 0, alt: 0 },
      { skill: 'defence', have: null, recommended: 75, status: 'unknown', block: 0, alt: 0 },
    ]);
    expect(codes([...row.positives, ...row.cautions]).filter((code) => code.startsWith('STAT_'))).toEqual([]);
    // One level known and met, the other not known: nothing is said of the block.
    const half = vorkath({ skills: levels({ ranged: 90 }) });
    expect(half.soft.map((item) => item.status)).toEqual(['met', 'unknown']);
    expect(codes([...half.positives, ...half.cautions]).filter((code) => code.startsWith('STAT_'))).toEqual([]);
  });

  it('GEAR_OK names the weapon and its wiki row', () => {
    const row = vorkath({ bank: bank('mid') });

    expect(row.positives).toContainEqual(reason('GEAR_OK', { filled: 9, listed: 11, weapon: 'Rune crossbow', row: 5 }));
    // 5.65 of 12: worked out slot by slot in golden.test.js.
    expect(row.gear).toEqual({
      variantId: 'Vorkath/Strategies#g0',
      variant: 'Ranged',
      coverage: expect.closeTo(5.65 / 12, 10),
      filled: 9,
      higher: 0,
      listed: 11,
      // With the wiki file of its picture, which the boss list shows the weapon by.
      weapon: { name: 'Rune crossbow', wikiRow: 5, image: 'Rune crossbow.png' },
      gaps: [],
    });
    expect(reasonSentence(row.positives.at(-1))).toBe("9 of 11 slots filled from the wiki's list, including the weapon (Rune crossbow, wiki choice 5).");
  });

  it("GEAR_GAP when the default variant's weapon is a fill", () => {
    // K'ril Tsutsaroth asks for Hitpoints 70; the ladder recommends Attack and Strength 85.
    const account = accountWith({ bank: bank('mid'), skills: levels({ hitpoints: 70, attack: 85, strength: 85 }) });
    const row = readinessFor('kril-tsutsaroth', account);
    const gap = reason('GEAR_GAP', { variant: 'Melee' });

    // No tab lists a weapon the mid bank holds; the whip fills the slot of the tab that fits best.
    expect(row.gear).toMatchObject({
      variantId: "K'ril Tsutsaroth/Strategies#g3",
      variant: 'Melee',
      filled: 9,
      listed: 11,
      weapon: { name: 'Abyssal whip', wikiRow: null },
      gaps: [gap],
    });
    expect(row.cautions).toEqual([gap]);
    expect(row.state).toBe('caution');
    expect(row.stateReason).toEqual(gap);
    expect(codes(row.positives)).toEqual(['REQ_MET', 'STAT_OK']);
    expect(reasonSentence(gap)).toBe("None of the wiki's weapons for Melee was found in your synced bank.");

    // The list and the detail agree: the summary of that variant is what the row says.
    const ctx = contextFor(account);
    const summary = summariseVariants(ctx, readinessCall(entry('kril-tsutsaroth'), account)).find((one) => one.id === row.gear.variantId);
    expect(row.gear).toMatchObject({ coverage: summary.coverage, filled: summary.filled, listed: summary.listed, weapon: summary.weapon });
  });

  it('GEAR_GAP when no weapon at all is found', () => {
    const row = vorkath({ bank: [{ id: SHARK, qty: 100 }] });

    // Nothing fills any slot, so the first table of the wiki is the one judged.
    expect(row.gear).toMatchObject({ variantId: 'Vorkath/Strategies#g0', variant: 'Ranged', filled: 0, listed: 11, weapon: null });
    expect(row.gear.gaps).toEqual([reason('GEAR_GAP', { variant: 'Ranged' })]);
    expect(codes(row.positives)).not.toContain('GEAR_OK');
    expect(row.state).toBe('caution');
  });

  it('the gear line says how many slots hold something better than its list here', () => {
    // The list names the Amulet of fury; the bank holds a torture, which the order of the wiki's lists
    // places above it (better.js). The count stays, and the sentence tells the two apart.
    const anEntry = { ...entry('scurrius'), key: 'synthetic', activity: syntheticActivity({ weapon: ['Abyssal whip'], neck: ['Amulet of rancour', 'Amulet of fury'], head: ['Helm of Neitiznot'] }) };
    const account = accountWith({ bank: [ABYSSAL_WHIP, 6585, 19553, SHARK, PRAYER_POTION_4].map((id) => ({ id, qty: 1 })) });
    const gearOrder = { compare: (slot, a, b) => (slot === 'neck' && a === 19553 && b === 6585 ? { shared: 40, aAbove: 40, bAbove: 0 } : { shared: 0, aAbove: 0, bAbove: 0 }) };
    const row = buildReadiness(anEntry, contextFor(account, { gearOrder }), readinessCall(anEntry, account, [anEntry]));
    expect(row.gear).toMatchObject({ filled: 2, higher: 1, listed: 3 });
    expect(row.positives).toContainEqual(reason('GEAR_OK', { filled: 2, listed: 3, weapon: 'Abyssal whip', row: 1, higher: 1 }));
  });

  it('no gear line where a listed weapon was found and passed over', () => {
    // A boss with one gear table, written by hand. The account holds a whip and a scimitar,
    // and food and a prayer potion, so that nothing else is a caution.
    const boss = (weapon) => ({ ...entry('scurrius'), key: 'synthetic', activity: syntheticActivity({ weapon, head: ['Helm of Neitiznot'] }) });
    const held = [ABYSSAL_WHIP, DRAGON_SCIMITAR, SHARK, PRAYER_POTION_4].map((id) => ({ id, qty: 1 }));
    const gearOf = (weapon, manual = {}) => {
      const account = accountWith({ bank: held, manual });
      const anEntry = boss(weapon);
      return buildReadiness(anEntry, contextFor(account), readinessCall(anEntry, account, [anEntry]));
    };
    const lines = (row) => codes([...row.positives, ...row.cautions]).filter((code) => code.startsWith('GEAR_'));

    // The whip is the wiki's weapon and is picked.
    expect(gearOf(['Abyssal whip']).positives).toContainEqual(reason('GEAR_OK', { filled: 1, listed: 2, weapon: 'Abyssal whip', row: 1 }));

    // Marked "I can't use this", the whip is passed over and the scimitar fills the slot. The
    // whip was found all the same: "none of the wiki's weapons was found" would be false, and
    // "filled from the wiki's list, including the weapon" too. Nothing is said.
    const marked = gearOf(['Abyssal whip'], { unusable: [ABYSSAL_WHIP] });
    expect(marked.gear).toMatchObject({ variant: 'Setup 1', weapon: { name: 'Dragon scimitar', wikiRow: null }, gaps: [] });
    expect(lines(marked)).toEqual([]);
    expect(marked).toMatchObject({ state: 'ready', cautions: [] });

    // A weapon the wiki writes behind a "+" is one of the wiki's weapons for the setup: where
    // the rapier before it is not found, the whip is worn, and is said to be the wiki's.
    const switched = gearOf(['Ghrazi rapier + Abyssal whip']);
    expect(switched.gear).toMatchObject({ weapon: { name: 'Abyssal whip', wikiRow: 1 }, gaps: [] });
    expect(switched.positives).toContainEqual(reason('GEAR_OK', { filled: 1, listed: 2, weapon: 'Abyssal whip', row: 1 }));
    expect(lines(switched)).toEqual(['GEAR_OK']);
    // Marked "I can't use this" there, it was found all the same: no gap, as for a first part.
    const markedSwitch = gearOf(['Ghrazi rapier + Abyssal whip'], { unusable: [ABYSSAL_WHIP] });
    expect(markedSwitch.gear).toMatchObject({ weapon: { name: 'Dragon scimitar', wikiRow: null }, gaps: [] });
    expect(lines(markedSwitch)).toEqual([]);
    // Nothing of the list is found at all, in any part.
    expect(lines(gearOf(['Ghrazi rapier', "Osmumten's fang"]))).toEqual(['GEAR_GAP']);
    expect(lines(gearOf(["Ghrazi rapier + Osmumten's fang", 'Scythe of Vitur + Twisted bow']))).toEqual(['GEAR_GAP']);
  });

  it('says nothing of the weapon where the judged table lists none', () => {
    // A table of armour alone, like "Moons of Peril armour" at the Lunar Chests: the weapon is
    // a fill, and "none of the wiki's weapons was found" would speak of weapons the wiki does
    // not list there.
    const armour = { head: ['Helm of Neitiznot'], body: ['Fighter torso'], legs: ['Dragon platelegs'], hands: ['Barrows gloves'], feet: ['Dragon boots'], neck: ['Amulet of fury'] };
    const boss = { ...entry('scurrius'), key: 'synthetic', activity: syntheticActivity(armour) };
    const account = accountWith({ bank: [ABYSSAL_WHIP, 10828, SHARK, PRAYER_POTION_4].map((id) => ({ id, qty: 1 })) });
    const row = buildReadiness(boss, contextFor(account), readinessCall(boss, account, [boss]));

    expect(row.gear).toMatchObject({ filled: 1, listed: 6, weapon: { name: 'Abyssal whip', wikiRow: null }, gaps: [] });
    expect(codes([...row.positives, ...row.cautions]).filter((code) => code.startsWith('GEAR_'))).toEqual([]);
    // A special-attack list is no list of weapons to wear.
    const withSpecial = { ...boss, activity: syntheticActivity({ ...armour, special: ['Dragon claws'] }) };
    const special = buildReadiness(withSpecial, contextFor(account), readinessCall(withSpecial, account, [withSpecial]));
    expect(special.gear.gaps).toEqual([]);
  });

  it('the gear of a skilling boss is not judged', () => {
    // Wintertodt, with the weapon lists of its wiki table: "Infernal axe", then "Dragon axe /
    // Bruma torch / Imcando hammer". The early bank holds a Rune axe and a Rune scimitar, and
    // none of the four.
    const pages = (title) => (title === 'Wintertodt/Strategies' ? weaponListPage(title) : null);
    const table = { rows: tables().bossKeys.rows.filter((row) => row.key === 'wintertodt') };
    const [boss] = buildCatalogue({ ...catalogueInput(), bossKeys: table, pages }).bosses;
    expect(boss.activity).toMatchObject({ skilling: true });
    const rowFor = (anEntry, held) => {
      const account = accountWith({ bank: held, skills: levels({ firemaking: 50 }) });
      return buildReadiness(anEntry, contextFor(account), readinessCall(anEntry, account, [anEntry]));
    };
    const gearLines = (row) => codes([...row.positives, ...row.cautions]).filter((code) => code.startsWith('GEAR_') || code === 'SUPPLY_MISSING');

    // No estimate of a weapon, no "none of the wiki's weapons was found", no missing food.
    const early = rowFor(boss, bank('early'));
    expect(early.gear).toBeNull();
    expect(early.supplies).toEqual([]);
    expect(gearLines(early)).toEqual([]);
    expect(early.state).toBe('ready');
    // Neither with the Dragon axe of row 2 in the bank: the list says nothing of tools.
    expect(gearLines(rowFor(boss, [...bank('early'), { id: 6739, qty: 1 }]))).toEqual([]);

    // The same table under a boss that is fought is judged as before.
    const fought = { ...boss, activity: { ...boss.activity, skilling: false } };
    const judged = rowFor(fought, without(bank('early'), SHARK));
    expect(judged.gear).toMatchObject({ variant: 'Solo', weapon: { name: 'Rune scimitar', wikiRow: null }, gaps: [reason('GEAR_GAP', { variant: 'Solo' })] });
    expect(gearLines(judged)).toContain('GEAR_GAP');
  });

  it('Sol Heredit "Budget" — the blowpipe the wiki lists as a switch is no gap', () => {
    // Row 1 of the weapon list: "Osmumten's fang / Noxious halberd + Bow of Faerdhinen +
    // Sanguinesti staff / Trident of the Swamp + Venator bow / Toxic blowpipe". The mid bank
    // holds the blowpipe and none of the others.
    const colosseum = entry('sol-heredit');
    const budget = colosseum.activity.variants.find((variant) => variant.label === 'Budget');
    const account = accountWith({ bank: bank('mid'), manual: { variantChoice: { 'boss:sol-heredit': budget.id } } });
    const row = readinessFor('sol-heredit', account);

    expect(row.gear).toMatchObject({ variantId: budget.id, variant: 'Budget', weapon: { name: 'Toxic blowpipe', wikiRow: 1 }, gaps: [] });
    expect(codes(row.positives)).toContain('GEAR_OK');
    expect(codes(row.cautions)).not.toContain('GEAR_GAP');
  });

  it('a stored choice that is an example variant does not decide the gear', () => {
    const zulrah = (variantChoice) => {
      const account = accountWith({ bank: bank('mid'), manual: variantChoice ? { variantChoice } : {} });
      const ctx = contextFor(account);
      const call = readinessCall(entry('zulrah'), account);
      const summaries = summariseVariants(ctx, call);
      return { row: buildReadiness(entry('zulrah'), ctx, call, summaries), summaries };
    };
    // The table the mid bank fits best: 7 of 10 with the blowpipe of row 1 (golden.test.js).
    const byDefault = zulrah(null).row;
    expect(byDefault.gear).toMatchObject({ variantId: 'Zulrah/Strategies#g1', variant: 'Ranged', filled: 7, listed: 10, weapon: { name: 'Toxic blowpipe', wikiRow: 1 } });
    expect(byDefault.positives).toContainEqual(reason('GEAR_OK', { filled: 7, listed: 10, weapon: 'Toxic blowpipe', row: 1 }));

    // "Ranged Only" is an example loadout: it has no ranks to judge by.
    const example = zulrah({ 'boss:zulrah': 'Zulrah/Strategies#l3' }).row;
    expect(entry('zulrah').activity.variants.find((variant) => variant.id === 'Zulrah/Strategies#l3')).toMatchObject({ kind: 'example', label: 'Ranged Only' });
    expect(example.gear).toEqual(byDefault.gear);
    expect(example.positives).toEqual(byDefault.positives);
    expect(example.cautions).toEqual(byDefault.cautions);

    // A stored choice that is a special-purpose table does not decide it either, while the boss
    // has a whole table for everyone: "Magic (Diary kill)" is the table the mid bank fits best
    // (the trident of its row 3), and the list still judges by "Ranged" (R1).
    const { row: special, summaries } = zulrah({ 'boss:zulrah': 'Zulrah/Strategies#g3' });
    const diary = summaries.find((summary) => summary.id === 'Zulrah/Strategies#g3');
    expect(diary).toMatchObject({ label: 'Magic (Diary kill)', special: true, partial: false, weapon: { name: 'Trident of the Seas (full)', wikiRow: 3 } });
    expect(diary.coverage).toBeGreaterThan(byDefault.gear.coverage);
    expect(special.gear).toEqual(byDefault.gear);
    expect(special.positives).toEqual(byDefault.positives);
    // A chosen table for everyone does decide it. Its weapon is a fill: a gap, although another table has a wiki weapon.
    const magic = zulrah({ 'boss:zulrah': 'Zulrah/Strategies#g0' }).row;
    expect(magic.gear).toMatchObject({ variantId: 'Zulrah/Strategies#g0', variant: 'Magic', weapon: { wikiRow: null } });
    expect(magic.cautions).toContainEqual(reason('GEAR_GAP', { variant: 'Magic' }));

    // A choice the wiki no longer has, and one stored for another boss, change nothing.
    expect(zulrah({ 'boss:zulrah': 'Zulrah/Strategies#g99' }).row.gear).toEqual(byDefault.gear);
    expect(zulrah({ 'boss:vorkath': 'Zulrah/Strategies#g3' }).row.gear).toEqual(byDefault.gear);
  });

  it('GEAR_OK is never built from a one-slot table while a whole setup exists', () => {
    const raid = entry('chambers-of-xeric');
    const tables = raid.activity.variants.filter((variant) => variant.kind === 'table');
    const whole = tables.filter((variant) => Object.keys(variant.gear.slots).length > 2).map((variant) => variant.id);
    const tekton = tables.find((variant) => variant.label === 'Tekton');
    expect(whole).toHaveLength(3);
    expect(Object.keys(tekton.gear.slots)).toEqual(['weapon']);
    const rowFor = (bankName, manual = {}) => readinessFor('chambers-of-xeric', accountWith({ bank: bank(bankName), manual }));

    for (const bankName of ['early', 'mid', 'late']) {
      const row = rowFor(bankName);
      expect(whole, bankName).toContain(row.gear.variantId);
      expect(row.gear.listed, bankName).toBeGreaterThanOrEqual(10);
      for (const one of row.positives.filter((positive) => positive.code === 'GEAR_OK')) expect(one.params.listed, bankName).toBeGreaterThanOrEqual(10);
    }
    // The tables of golden.test.js: "Melee" with the whip of row 5, "Ranged" with the Twisted bow.
    expect(rowFor('mid').positives).toContainEqual(reason('GEAR_OK', { filled: 9, listed: 11, weapon: 'Abyssal whip', row: 5 }));
    expect(rowFor('late').positives).toContainEqual(reason('GEAR_OK', { filled: 10, listed: 10, weapon: 'Twisted bow', row: 1 }));
    // No listed weapon of a whole setup is found in the early bank: a gap, and no "1 of 1 slots".
    expect(rowFor('early').gear).toMatchObject({ variant: 'Ranged', weapon: { name: 'Magic shortbow', wikiRow: null }, gaps: [reason('GEAR_GAP', { variant: 'Ranged' })] });

    // A stored choice that is a one-weapon table opens that table in the panel, and says as
    // little about the gear for the raid as an example loadout does.
    const chosen = rowFor('late', { variantChoice: { 'boss:chambers-of-xeric': tekton.id } });
    expect(chosen.gear).toEqual(rowFor('late').gear);
    // A stored choice that is a whole setup still decides.
    const magic = rowFor('late', { variantChoice: { 'boss:chambers-of-xeric': whole[2] } });
    expect(magic.gear).toMatchObject({ variantId: whole[2], variant: 'Magic', weapon: { name: "Tumeken's shadow", wikiRow: 1 } });

    // Over the whole catalogue: wherever a boss has a whole setup, the judged table is one.
    let judged = 0;
    for (const boss of catalogue().bosses.filter((one) => one.activity !== null)) {
      const account = accountWith({ bank: bank('mid') });
      const summaries = summariseVariants(contextFor(account), readinessCall(boss, account));
      const row = readinessFor(boss.key, account);
      if (!summaries.some((summary) => summary.kind === 'table' && !summary.partial)) continue;
      expect(summaries.find((summary) => summary.id === row.gear.variantId), boss.key).toMatchObject({ kind: 'table', partial: false });
      judged += 1;
    }
    expect(judged).toBeGreaterThan(5);
  });

  it('SUPPLY_MISSING for food when none is found', () => {
    const food = reason('SUPPLY_MISSING', { clsText: 'any good food' });
    // The mid bank's only food of the class is its sharks.
    const row = vorkath({ bank: without(bank('mid'), SHARK) });

    expect(row.supplies).toEqual([food]);
    expect(row.cautions).toEqual([food]);
    expect(row.state).toBe('caution');
    expect(codes(row.positives)).toContain('GEAR_OK');
    expect(reasonSentence(food)).toBe("The wiki's inventory has any good food. None was found in your synced bank.");

    // A protection the wiki's inventory packs. Vorkath's hold an Extended super antifire and
    // an Extended anti-venom+; the early bank holds no antifire of any kind and only an
    // Antipoison, which does not stand in for venom protection. It has lobsters and a prayer potion.
    // Its Anti-dragon shield is locked in against dragonfire (row 28 of the required items) and
    // stands in the shield list of "Ranged", so that is the table the gear is judged by.
    const early = vorkath({ bank: bank('early') });
    const variant = entry('vorkath').activity.variants.find((candidate) => candidate.id === early.gear.variantId);
    expect(variant.label).toBe('Ranged');
    const packed = variant.inventories[0].cells.filter((cell) => cell !== null).map((cell) => cell.wikiName);
    expect(packed).toEqual(expect.arrayContaining(['Extended super antifire(2)', 'Extended anti-venom+']));
    expect(early.supplies).toEqual([
      reason('SUPPLY_MISSING', { clsText: 'dragonfire immunity' }),
      reason('SUPPLY_MISSING', { clsText: 'venom protection' }),
    ]);
    expect(early.cautions.slice(-2)).toEqual(early.supplies);
  });

  it('readiness: a missing required item is a caution, not a lock', () => {
    // The Alchemical Hydra is fought in the Karuulm Slayer Dungeon: boots against its heat are
    // needed (row 13 of the required items). The account meets what the boss asks: Slayer 95,
    // combat level 75 and a Hydras task.
    const boss = slayerBoss('alchemical-hydra');
    const able = {
      skills: levels({ slayer: 95, ranged: 90, attack: 80, strength: 80, defence: 80, hitpoints: 80, magic: 80, prayer: 70 }),
      slayer: slayer('Hydras'),
    };
    const rowOf = (more) => {
      const account = accountWith({ ...able, ...more });
      const ctx = contextFor(account);
      const call = readinessCall(boss, account, slayerBosses().bosses);
      const summaries = summariseVariants(ctx, call);
      return { row: buildReadiness(boss, ctx, call, summaries), ctx, call, summaries };
    };
    const boots = reason('MISSING_REQUIRED', {
      against: 'the heat of the Karuulm Slayer Dungeon',
      anyOf: ['Boots of Brimstone', 'Granite boots', 'Boots of stone'],
      strength: 'required',
      unless: 'Elite Kourend & Kebos Diary',
    });

    // The early bank has no such boots.
    const { row: early, ctx, call, summaries } = rowOf({ bank: bank('early') });
    expect(codes(early.blockers)).toEqual([]);
    expect(codes(early.unknowns)).toEqual([]);
    // After the gap in the gear, where there is one.
    expect(early.cautions).toEqual([reason('GEAR_GAP', { variant: early.gear.variant }), boots]);
    expect(early.state).toBe('caution');
    // In a setup the same reason blocks; in the list it is something to mind, and no lock.
    expect(boots.severity).toBe('block');
    expect(reasonSentence(boots)).toBe(
      'Needed against the heat of the Karuulm Slayer Dungeon: one of Boots of Brimstone, Granite boots, Boots of stone.'
      + ' None was found in your synced bank. Not needed with Elite Kourend & Kebos Diary.',
    );
    for (const one of reasonsOf(early)) expect(checkReason(one)).toEqual([]);
    // The list and the setup behind it name the same item: the blocker of the variant judged.
    const variant = boss.activity.variants.find((candidate) => candidate.id === early.gear.variantId);
    expect(buildSetup(ctx, { ...call, variant, summaries }, 'bank').blockers).toEqual([boots]);

    // The mid bank holds Boots of stone: nothing is missing, and the boss is ready.
    const { row: mid } = rowOf({ bank: bank('mid') });
    expect(codes(mid.cautions)).not.toContain('MISSING_REQUIRED');
    expect(mid.state).toBe('ready');
    // An account that is known to have the elite diary is asked for no boots.
    const { row: exempt } = rowOf({ bank: bank('early'), diaries: { 'Kourend & Kebos': { easy: true, medium: true, hard: true, elite: true } } });
    expect(exempt.cautions).toEqual([reason('GEAR_GAP', { variant: exempt.gear.variant })]);
    // With an unknown bank nothing is called missing.
    const { row: unknown } = rowOf({});
    expect(codes(unknown.cautions)).toEqual([]);
    expect(codes(unknown.unknowns)).toEqual(['BANK_UNKNOWN']);

    // A row that is recommended and missing is a caution like any other: the edge bank at
    // Vorkath has no protection from dragonfire.
    const edge = readinessFor('vorkath', accountWith({ ...VORKATH_READY, bank: bank('edge') }));
    const dragonfire = edge.cautions.find((one) => one.code === 'MISSING_REQUIRED');
    expect(dragonfire).toMatchObject({ severity: 'warn', params: { against: 'dragonfire', strength: 'recommended' } });
    expect(codes(edge.cautions).slice(0, 2)).toEqual(['GEAR_GAP', 'MISSING_REQUIRED']);
    expect(edge.state).toBe('caution');
    expect(codes(edge.blockers)).toEqual([]);
  });

  it('with a partial item index there is no supply caution', () => {
    // Without the item pages a potion's page cannot be matched to what the bank holds.
    const partial = buildWikiItemIndex({ itemRows: null, equipment: equipment(), aliases: aliases(), mapping: mapping() });
    expect(partial.partial).toBe(true);
    const { bosses: [boss] } = buildCatalogue({
      ...catalogueInput(),
      bossKeys: { generatedAt: '2026-10-13', rows: tables().bossKeys.rows.filter((row) => row.key === 'vorkath') },
      env: { ...activityEnv(), index: partial },
    });
    const account = accountWith({ ...VORKATH_READY, bank: without(bank('mid'), SHARK) });
    const ctx = contextFor(account, { index: partial, classIndex: buildClassIndex(tables().consumableClasses, partial) });
    const call = readinessCall(boss, account, [boss]);

    const row = buildReadiness(boss, ctx, call, summariseVariants(ctx, call));

    expect(row.supplies).toEqual([]);
    expect(codes(row.cautions)).not.toContain('SUPPLY_MISSING');
    // The gear is still judged: equipment needs no item page.
    expect(row.gear).toMatchObject({ variant: 'Ranged', weapon: { name: 'Rune crossbow', wikiRow: 5 } });
    expect(row.state).toBe('ready');
  });

  it('unknown bank gives gear null and no gear caution', () => {
    const row = vorkath();

    expect(row.gear).toBeNull();
    expect(row.supplies).toEqual([]);
    expect(row.unknowns).toEqual([reason('BANK_UNKNOWN')]);
    expect(codes(row.cautions)).toEqual([]);
    expect(codes(row.positives)).not.toContain('GEAR_OK');
    // What is not known of the bank does not change the state: nothing the boss asks hangs on it.
    expect(row.state).toBe('ready');
    expect(row.stateReason).toEqual(reqMet('Dragon Slayer II'));

    // Where a requirement is not known as well, it is the reason of the state, before the bank.
    const noQuests = vorkath({ quests: null });
    expect(noQuests.unknowns).toEqual([reqUnknown('Dragon Slayer II'), reason('BANK_UNKNOWN')]);
    expect(noQuests.stateReason).toEqual(reqUnknown('Dragon Slayer II'));

    // An inventory alone is no bank.
    expect(vorkath({ inventory: [{ id: SHARK, qty: 5 }] })).toMatchObject({ gear: null, supplies: [], unknowns: [reason('BANK_UNKNOWN')] });
  });

  it('a boss without a setup has no gear and no supply line', () => {
    // The wiki has no gear table for Obor; the Kraken's is not among the golden pages.
    for (const key of ['obor', 'kraken']) {
      const row = readinessFor(key, accountWith({ bank: [{ id: SPADE, qty: 1 }] }));
      expect(entry(key).activity, key).toBeNull();
      expect(row.gear, key).toBeNull();
      expect(row.supplies, key).toEqual([]);
      expect(codes([...row.cautions, ...row.unknowns]).filter((code) => ['GEAR_GAP', 'SUPPLY_MISSING', 'BANK_UNKNOWN'].includes(code)), key).toEqual([]);
    }
  });

  it('builds the summaries itself when it is given none', () => {
    const account = accountWith({ ...VORKATH_READY, bank: bank('mid') });
    const ctx = contextFor(account);
    const call = readinessCall(entry('vorkath'), account);

    expect(buildReadiness(entry('vorkath'), ctx, call, null)).toEqual(buildReadiness(entry('vorkath'), ctx, call, summariseVariants(ctx, call)));
    expect(buildReadiness(entry('vorkath'), ctx, call)).toEqual(readinessFor('vorkath', account));
  });

  it('takes the pair of 5.10', () => {
    const account = accountWith({ skills: levels({ slayer: 87, magic: 50 }) });
    const ctx = contextFor(account);
    const build = (key, call) => buildReadiness(entry(key), ctx, { activity: null, variant: null, wilderness: false, ...call }, null);

    // The kill count of a kc requirement is what call.kcOf answers for the key the requirement names.
    const asked = [];
    const kcOf = (key) => {
      asked.push(key);
      return 3;
    };
    const obor = build('obor', { kcOf, taskCtx: { onTask: false, taskName: null, category: null } });
    expect(asked).toEqual(['obor']);
    expect(obor.positives).toContainEqual(reqMet('1 kill or Giant key'));
    expect(obor.experience.kc).toBeNull();
    // Without the lookup the count is not known.
    expect(build('obor', { taskCtx: { onTask: false, taskName: null, category: null } }).unknowns).toContainEqual(reqUnknown('1 kill or Giant key'));

    // The task match is call.taskCtx, whatever the account's Slayer section says: it has none.
    const task = 'a Slayer task for Cave kraken or Kraken';
    expect(build('kraken', { kcOf, taskCtx: { onTask: true, taskName: 'Kraken', category: null } }).positives).toContainEqual(reqMet(task));
    expect(build('kraken', { kcOf, taskCtx: { onTask: false, taskName: null, category: null } }).blockers).toEqual([reqMissing(task)]);
    expect(build('kraken', { kcOf, taskCtx: { onTask: 'unknown', taskName: null, category: null } }).unknowns).toContainEqual(reqUnknown(task));
    expect(build('kraken', { kcOf }).unknowns).toContainEqual(reqUnknown(task));

    // killCount is the higher of the two sources.
    expect(killCount(entry('vorkath'), accountWith({ activities: { Vorkath: 127 }, rlKillcount: { vorkath: 130 } }))).toBe(130);
    expect(killCount(entry('vorkath'), accountWith({ activities: { Vorkath: 127 }, rlKillcount: { vorkath: 90 } }))).toBe(127);
  });

  it('kill count is the higher of the two sources; best time comes from RuneLite', () => {
    const row = vorkath({ activities: { Vorkath: 127, Zulrah: 312 }, rlKillcount: { vorkath: 130, zulrah: 12 }, rlPersonalBest: { vorkath: 71.4 } });

    expect(row.experience).toEqual({ kc: 130, pb: 71.4, ca: null, reason: reason('EXPERIENCE', { kc: 130, pb: 71.4 }) });
    expect(row.positives).toContainEqual(reason('EXPERIENCE', { kc: 130, pb: 71.4 }));
    expect(reasonSentence(row.experience.reason)).toBe('Kill count 130. Best time 1:11.4.');

    // One source alone; a count without a time.
    expect(vorkath({ activities: { Vorkath: 127 } }).experience).toEqual({ kc: 127, pb: null, ca: null, reason: reason('EXPERIENCE', { kc: 127 }) });
    expect(vorkath({ rlKillcount: { vorkath: 4 } }).experience.kc).toBe(4);
    // The hiscores name and the RuneLite key are the entry's own: the hiscores write "Kree'Arra".
    const kree = accountWith({ activities: { "Kree'Arra": 8 }, rlKillcount: { "kree'arra": 5 }, rlPersonalBest: { "kree'arra": 62 } });
    expect(killCount(entry('kreearra'), kree)).toBe(8);
    expect(readinessFor('kreearra', kree).experience).toMatchObject({ kc: 8, pb: 62 });
    // A name every object has is no kill count.
    expect(killCount({ hiscores: 'constructor', rlKey: 'toString' }, accountWith({ activities: { Vorkath: 1 }, rlKillcount: { vorkath: 1 } }))).toBeNull();
  });

  it('no kills recorded', () => {
    const none = vorkath();
    expect(none.experience).toEqual({ kc: null, pb: null, ca: null, reason: reason('EXPERIENCE_NONE') });
    expect(codes(none.positives)).not.toContain('EXPERIENCE');
    expect(killCount(entry('vorkath'), accountWith({}))).toBeNull();
    expect(killCount(entry('vorkath'), null)).toBeNull();

    // The hiscores list other bosses, not this one.
    expect(vorkath({ activities: { Zulrah: 312 } }).experience).toMatchObject({ kc: null, reason: reason('EXPERIENCE_NONE') });
    // A count of zero is no kill; the best time of an earlier account state is still shown.
    const zero = vorkath({ rlKillcount: { vorkath: 0 }, rlPersonalBest: { vorkath: 80 } });
    expect(zero.experience).toEqual({ kc: 0, pb: 80, ca: null, reason: reason('EXPERIENCE_NONE') });
    expect(codes(zero.positives)).not.toContain('EXPERIENCE');

    // A ready boss with nothing to say of it: the kill line is its reason.
    const scurrius = readinessFor('scurrius', accountWith({}));
    expect(entry('scurrius').hard).toEqual([]);
    expect(scurrius).toMatchObject({ state: 'ready', positives: [], stateReason: reason('EXPERIENCE_NONE') });
  });

  it('Combat Achievements are joined by name and tier', () => {
    const tier = (name, tasks) => ({ name, completed: 0, total: 100, tasks: tasks.map(([task, completed], id) => ({ id, name: task, completed })) });
    // Vorkath has 11 tasks: 3 Elite, 5 Master, 3 Grandmaster.
    expect(entry('vorkath').caTasks.map((task) => task.tier).sort()).toEqual([...Array(3).fill('Elite'), ...Array(3).fill('Grandmaster'), ...Array(5).fill('Master')]);
    const ca = {
      tiers: [
        tier('Easy', [['Noxious Foe', true]]),
        // Another case; a task that is not done; one that belongs to another boss.
        tier('elite', [['vorkath VETERAN', true], ['Zombie Destroyer', false], ["Stick 'em With the Pointy End", true], ['Zulrah Veteran', true]]),
        // "Vorkath Veteran" is an Elite task: under Master it is another task.
        tier('Master', [['Vorkath Master', true], ['Vorkath Veteran', true], ['The Walk', false]]),
        tier('Grandmaster', [['Faithless Encounter', false]]),
      ],
    };

    const row = vorkath({ ca });

    expect(row.experience.ca).toEqual({ done: 3, total: 11 });
    expect(row.positives).toContainEqual(reason('CA_PROGRESS', { done: 3, total: 11 }));
    expect(reasonSentence(reason('CA_PROGRESS', { done: 3, total: 11 }))).toBe('Combat Achievements here: 3 of 11.');

    // Nothing done: the count is shown, the line is not.
    const none = vorkath({ ca: { tiers: [tier('Elite', [['Vorkath Veteran', false]]), tier('Master', [['The Walk', false]]), tier('Grandmaster', [['Faithless Encounter', false]])] } });
    expect(none.experience.ca).toEqual({ done: 0, total: 11 });
    expect(codes(none.positives)).not.toContain('CA_PROGRESS');
  });

  it('Combat Achievements are null without the task list', () => {
    const counts = { tiers: ['Easy', 'Medium', 'Hard', 'Elite', 'Master', 'Grandmaster'].map((name) => ({ name, completed: 3, total: 60 })) };
    const listed = (name) => ({ name, completed: 1, total: 60, tasks: [{ id: 1, name: 'Vorkath Veteran', completed: true }] });

    // No section, and a section that only counts.
    expect(vorkath().experience.ca).toBeNull();
    expect(vorkath({ ca: counts }).experience.ca).toBeNull();
    expect(codes(vorkath({ ca: counts }).positives)).not.toContain('CA_PROGRESS');
    // The tasks of one tier only: what is done in the two others is not known, so no count is given.
    expect(vorkath({ ca: { tiers: [listed('Elite')] } }).experience.ca).toBeNull();
    expect(vorkath({ ca: { tiers: [listed('Elite'), listed('Master'), listed('Grandmaster')] } }).experience.ca).toEqual({ done: 1, total: 11 });
    // A boss the wiki has no task for.
    expect(entry('artio').caTasks).toEqual([]);
    expect(readinessFor('artio', accountWith({ ca: { tiers: [listed('Elite')] } })).experience.ca).toBeNull();
  });

  it("the guide rate is shown as the guide's and does not change the order", () => {
    const row = vorkath();
    const page = `${GUIDE}Killing Vorkath (Dragon hunter lance)`;

    expect(row.guide).toEqual({ gpPerHour: 4184510.7242117, page, reason: reason('GP_GUIDE', { gp: 4184510.7242117, page }) });
    expect(reasonSentence(row.guide.reason)).toBe("Wiki guide rate: 4.18M gp per hour with the guide's own setup.");
    // It is in none of the four lists and is not the reason of any state.
    expect(codes(reasonsOf(row).filter((one) => one !== row.guide.reason))).not.toContain('GP_GUIDE');
    expect(readinessFor('obor', accountWith({})).guide).toBeNull();

    // Two rows of one state and tier stay in the order of their names, whatever their rates.
    const rich = { bossKey: 'b', name: 'Beta', state: 'ready', tier: 'Elite', guide: { gpPerHour: 9e6 } };
    const poor = { bossKey: 'a', name: 'Alpha', state: 'ready', tier: 'Elite', guide: { gpPerHour: 1 } };
    const none = { bossKey: 'c', name: 'Gamma', state: 'ready', tier: 'Elite', guide: null };
    expect(sortReadiness([none, rich, poor])).toEqual([poor, rich, none]);
  });

  it('hard null gives unknown', () => {
    const { bosses } = buildCatalogue({ ...catalogueInput(), bossPage: null, ladder: null });
    const boss = bosses.find((candidate) => candidate.key === 'vorkath');
    const account = accountWith({ ...VORKATH_READY, bank: bank('mid') });
    const ctx = contextFor(account);
    const call = readinessCall(boss, account, bosses);
    const whole = reqUnknown("the wiki's requirements for this boss");

    const row = buildReadiness(boss, ctx, call, summariseVariants(ctx, call));

    expect(row).toMatchObject({ state: 'unknown', stateReason: whole, hard: [], tier: null, soft: [], blockers: [] });
    expect(row.unknowns).toEqual([whole]);
    expect(reasonSentence(whole)).toBe("Not known: the wiki's requirements for this boss.");
    // What the gear tables say is still said.
    expect(codes(row.positives)).toEqual(['GEAR_OK']);
  });

  it('the result is plain JSON and has no DPS or kill-time field', () => {
    const row = vorkath({
      bank: bank('mid'),
      activities: { Vorkath: 127 },
      rlPersonalBest: { vorkath: 71.4 },
      ca: { tiers: ['Elite', 'Master', 'Grandmaster'].map((name) => ({ name, completed: 0, total: 9, tasks: [{ id: 1, name: 'The Walk', completed: true }] })) },
    });

    expect(JSON.parse(JSON.stringify(row))).toEqual(row);
    const keys = new Set();
    const walk = (value) => {
      if (value === null || typeof value !== 'object') return;
      if (!Array.isArray(value)) Object.keys(value).forEach((key) => keys.add(key));
      Object.values(value).forEach(walk);
    };
    walk(row);
    expect([...keys].filter((key) => /dps|percent|killtime|ttk|seconds/i.test(key))).toEqual([]);
    // Built twice, it is the same.
    expect(vorkath({ bank: bank('mid') })).toEqual(vorkath({ bank: bank('mid') }));
  });

  it('every boss of the catalogue gets a sound row for every kind of account', () => {
    const accounts = {
      nothing: accountWith({}),
      'bank only': accountWith({ bank: bank('early') }),
      mid: accountWith({
        bank: bank('mid'),
        inventory: [],
        equipment: [],
        skills: levels({ attack: 75, strength: 80, defence: 75, ranged: 82, magic: 80, prayer: 70, hitpoints: 82, slayer: 80, agility: 70 }),
        quests: finished('Dragon Slayer II', 'Priest in Peril'),
        slayer: slayer('Blue dragons'),
        activities: { Vorkath: 127 },
      }),
      late: accountWith({
        bank: bank('late'),
        skills: levels({ attack: 99, strength: 99, defence: 99, ranged: 99, magic: 99, prayer: 99, hitpoints: 99, slayer: 99, agility: 99, farming: 99, fishing: 99, firemaking: 99, woodcutting: 99 }),
        slayer: slayer('Boss', 'Zulrah'),
      }),
    };
    const states = new Set();

    for (const [name, account] of Object.entries(accounts)) {
      for (const boss of catalogue().bosses) {
        const row = readinessFor(boss.key, account);
        const where = `${boss.key}, ${name}`;
        states.add(row.state);

        expect(row.bossKey, where).toBe(boss.key);
        expect(row.tier, where).toBe(boss.tier);
        for (const one of reasonsOf(row)) {
          expect(checkReason(one), `${where}: ${one.code}`).toEqual([]);
          expect(reasonSentence(one, { now: FIXTURE_NOW }), where).not.toMatch(/you (?:do not|don't) own/i);
        }
        // The state follows from the hard requirements and the cautions, and its reason is one of the row's.
        const statuses = row.hard.map((item) => item.status);
        const expected = statuses.includes('unmet') ? 'locked' : statuses.includes('unknown') ? 'unknown' : row.cautions.length > 0 ? 'caution' : 'ready';
        expect(row.state, where).toBe(expected);
        expect(row.blockers.length, where).toBe(statuses.filter((status) => status === 'unmet').length);
        expect(row.unknowns.filter((one) => one.code === 'REQ_UNKNOWN').length, where).toBe(statuses.filter((status) => status === 'unknown').length);
        const from = { locked: row.blockers, unknown: row.unknowns, caution: row.cautions, ready: [...row.positives, row.experience.reason] }[row.state];
        expect(from, where).toContainEqual(row.stateReason);
        // Gear only with a known bank and a gear table. The weapon is said to be the wiki's
        // exactly when it has a row of the wiki's list; a gap is a caution, and only without one.
        if (row.gear !== null) {
          const fromWiki = Number.isInteger(row.gear.weapon?.wikiRow);
          expect(boss.activity, where).not.toBeNull();
          expect(codes(row.positives).includes('GEAR_OK'), where).toBe(fromWiki);
          expect(codes(row.cautions).includes('GEAR_GAP'), where).toBe(row.gear.gaps.length === 1);
          expect(fromWiki && row.gear.gaps.length > 0, where).toBe(false);
        } else {
          expect(codes([...row.positives, ...row.cautions]).some((code) => code.startsWith('GEAR_') || code === 'SUPPLY_MISSING'), where).toBe(false);
        }
      }
    }
    expect([...states].sort()).toEqual(['caution', 'locked', 'ready', 'unknown']);
  });
});

describe('sortReadiness', () => {
  const row = (name, state, tier) => ({ bossKey: name.toLowerCase(), name, state, tier });

  it('state, then tier, then name', () => {
    const rows = [
      row('Zulrah', 'locked', 'Elite'),
      row('Obor', 'ready', 'Easy'),
      row('Vorkath', 'ready', 'Elite'),
      row('Nex', 'unknown', 'Elite'),
      row('Kraken', 'caution', 'Medium'),
      row('Mimic', 'ready', null),
      row('Bryophyta', 'ready', 'Easy'),
      row('Yama', 'ready', 'Grandmaster'),
      row('Scurrius', 'caution', 'Easy'),
      row('Sarachnis', 'ready', 'Medium'),
      row('Cerberus', 'ready', 'Hard'),
      row('Sol Heredit', 'ready', 'Master'),
    ];

    const sorted = sortReadiness(rows);

    expect(sorted.map((one) => one.name)).toEqual([
      // ready: Easy, Medium, Hard, Elite, Master, Grandmaster, then the boss without a tier
      'Bryophyta', 'Obor', 'Sarachnis', 'Cerberus', 'Vorkath', 'Sol Heredit', 'Yama', 'Mimic',
      'Scurrius', 'Kraken',
      'Nex',
      'Zulrah',
    ]);
    // A new list of the same rows; the one given is left as it was.
    expect(sorted).not.toBe(rows);
    expect(sorted[0]).toBe(rows[6]);
    expect(rows[0].name).toBe('Zulrah');
  });

  it('names are compared without regard to case, and a row without a name by its key', () => {
    const rows = [row('the Whisperer', 'ready', 'Elite'), row('Vardorvis', 'ready', 'Elite'), { bossKey: 'duke-sucellus', state: 'ready', tier: 'Elite' }];

    expect(sortReadiness(rows).map((one) => one.name ?? one.bossKey)).toEqual(['duke-sucellus', 'the Whisperer', 'Vardorvis']);
    expect(sortReadiness([])).toEqual([]);
    expect(sortReadiness(null)).toEqual([]);
    // A state or a tier that is none of the known ones comes last in its place.
    const odd = [row('B', 'broken', 'Elite'), row('A', 'locked', 'Legendary'), row('C', 'locked', 'Elite')];
    expect(sortReadiness(odd).map((one) => one.name)).toEqual(['C', 'A', 'B']);
  });

  it('orders the rows of the fixture catalogue', () => {
    const account = accountWith({ bank: bank('mid'), quests: finished('Dragon Slayer II') });
    const rows = catalogue().bosses.map((boss) => ({ ...readinessFor(boss.key, account), name: boss.name }));
    const order = ['ready', 'caution', 'unknown', 'locked'];

    const sorted = sortReadiness(rows);

    expect(sorted).toHaveLength(71);
    expect(sorted.map((one) => order.indexOf(one.state))).toEqual(sorted.map((one) => order.indexOf(one.state)).sort((a, b) => a - b));
  });
});

describe('isThinGear', () => {
  it('is true below half coverage, false at or above, false for null', () => {
    expect(isThinGear({ filled: 3, listed: 11 })).toBe(true);
    expect(isThinGear({ filled: 5, listed: 11 })).toBe(true);
    expect(isThinGear({ filled: 6, listed: 11 })).toBe(false);
    expect(isThinGear(null)).toBe(false);
    expect(isThinGear({ filled: 0, listed: 0 })).toBe(false);
    expect(isThinGear({ filled: 1.5, listed: 11 })).toBe(false);
  });
});
