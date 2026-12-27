import { readFileSync } from 'node:fs';
import { mkdir, mkdtemp, readdir, rename, rm, stat, utimes, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { parseExporterSnapshot, readExporterSnapshots } from '../../../src/main/sync/exporter.js';
import { exporterDirs } from '../../../src/main/sync/runeliteDir.js';

// A fresh copy per call, so a test can change one field without touching the other tests.
function fixture(name) {
  return JSON.parse(readFileSync(new URL(`../../fixtures/${name}.json`, import.meta.url), 'utf8'));
}

const INVALID = { ok: false, error: 'invalid' };

describe('parseExporterSnapshot: envelope', () => {
  it('accepts a semver schema with major 1', () => {
    const result = parseExporterSnapshot(fixture('exporter-logged-in'));
    expect(result.ok).toBe(true);
    expect(result.rsn).toBe('Test Main');
    expect(result.loggedIn).toBe(true);
    expect(result.timestamp).toBe(1791828000000);
    expect(Object.keys(result).sort()).toEqual(['live', 'loggedIn', 'ok', 'partial', 'rsn', 'timestamp']);
  });

  // Review Focus 2: files written before the plugin moved to semver carry the integer 1.
  it('accepts the integer schema version 1', () => {
    const result = parseExporterSnapshot(fixture('exporter-int-schema'));
    expect(result.ok).toBe(true);
    expect(result.rsn).toBe('Test Main');
    expect(result.timestamp).toBe(1791741600000);
    expect(Object.keys(result.partial.sections)).toEqual(['skills']);
  });

  it.each(['1', '1.0.0', '1.12.4', '1.4.0-beta.1'])('accepts schema version %j', (schemaVersion) => {
    const result = parseExporterSnapshot({ ...fixture('exporter-int-schema'), schemaVersion });
    expect(result.ok).toBe(true);
  });

  // Review Focus 2: a breaking schema is refused before any other field is trusted. The fixture has
  // no top-level rsn at all, so reading it as version 1 would report "invalid" instead.
  it('refuses schema major 2 and reports the version', () => {
    expect(parseExporterSnapshot(fixture('exporter-schema-2'))).toEqual({
      ok: false,
      error: 'schema',
      schemaVersion: '2.0.0',
    });
  });

  it.each([2, 0, '0.9.0', '10.0.0', '3.1.0-rc.1'])('refuses schema version %j', (schemaVersion) => {
    const result = parseExporterSnapshot({ ...fixture('exporter-logged-in'), schemaVersion });
    expect(result).toEqual({ ok: false, error: 'schema', schemaVersion });
  });

  it.each([
    ['null', null],
    ['an array', []],
    ['a string', '{"schemaVersion":1}'],
    ['a number', 1],
    ['an empty object', {}],
  ])('reports %s as invalid', (_label, json) => {
    expect(parseExporterSnapshot(json)).toEqual(INVALID);
  });

  it.each([
    ['a missing schemaVersion', { schemaVersion: undefined }],
    ['a schemaVersion that is not a version', { schemaVersion: 'latest' }],
    ['a fractional schemaVersion number', { schemaVersion: 1.3 }],
    ['a missing rsn', { rsn: undefined }],
    ['an empty rsn', { rsn: '   ' }],
    ['an rsn that is not a string', { rsn: 12345 }],
    ['a missing timestamp', { timestamp: undefined }],
    ['a timestamp string', { timestamp: '2026-10-12T18:00:00.000Z' }],
    ['a zero timestamp', { timestamp: 0 }],
  ])('reports %s as invalid', (_label, patch) => {
    expect(parseExporterSnapshot({ ...fixture('exporter-logged-in'), ...patch })).toEqual(INVALID);
  });

  it('is logged in only when gameState is LOGGED_IN', () => {
    const base = fixture('exporter-logged-in');
    expect(parseExporterSnapshot({ ...base, gameState: 'LOGIN_SCREEN' }).loggedIn).toBe(false);
    expect(parseExporterSnapshot({ ...base, gameState: 'HOPPING' }).loggedIn).toBe(false);
    expect(parseExporterSnapshot({ ...base, gameState: undefined }).loggedIn).toBe(false);
  });

  // Review Focus 2: data belongs to the account named in the file, spelled exactly as the file has it.
  it('puts the rsn from the file into the partial exactly as written', () => {
    const other = parseExporterSnapshot(fixture('exporter-bank-unloaded'));
    expect(other.rsn).toBe('Iron Tester');
    expect(other.partial.rsn).toBe('Iron Tester');

    const nbsp = parseExporterSnapshot({ ...fixture('exporter-bank-unloaded'), rsn: 'Iron\u00a0Tester' });
    expect(nbsp.rsn).toBe('Iron\u00a0Tester');
    expect(nbsp.partial.rsn).toBe('Iron\u00a0Tester');
  });

  it('never claims an account hash, which the plugin does not export', () => {
    expect('accountHash' in parseExporterSnapshot(fixture('exporter-logged-in')).partial).toBe(false);
  });
});

describe('parseExporterSnapshot: account mode', () => {
  it.each([
    ['normal', 'main'],
    ['ironman', 'ironman'],
    ['hardcore_ironman', 'hardcore'],
    ['ultimate_ironman', 'ultimate'],
    ['group_ironman', 'group'],
    ['hardcore_group_ironman', 'group'],
    ['unranked_group_ironman', 'group'],
  ])('maps accountTypeName %s to mode %s', (accountTypeName, mode) => {
    const { partial } = parseExporterSnapshot({ ...fixture('exporter-logged-in'), accountTypeName });
    expect(partial.mode).toBe(mode);
    expect(partial.modeSource).toBe('exporter');
  });

  it.each([[''], ['seasonal'], ['constructor'], [undefined], [3]])(
    'sets no mode for accountTypeName %j',
    (accountTypeName) => {
      const { partial } = parseExporterSnapshot({ ...fixture('exporter-logged-in'), accountTypeName });
      expect('mode' in partial).toBe(false);
      expect('modeSource' in partial).toBe(false);
    },
  );
});

describe('parseExporterSnapshot: sections', () => {
  const TIMESTAMP = 1791828000000;
  const sectionsOf = (json) => parseExporterSnapshot(json).partial.sections;

  it('produces every section the file carries, all with source exporter', () => {
    const sections = sectionsOf(fixture('exporter-logged-in'));
    expect(Object.keys(sections).sort()).toEqual([
      'bank',
      'ca',
      'diaries',
      'equipment',
      'inventory',
      'questPoints',
      'quests',
      'skills',
      'slayer',
      'storage',
    ]);
    expect(Object.values(sections).every((section) => section.source === 'exporter')).toBe(true);
  });

  it('stamps everything except containers with the snapshot timestamp', () => {
    const sections = sectionsOf(fixture('exporter-logged-in'));
    for (const name of ['skills', 'quests', 'questPoints', 'diaries', 'ca', 'slayer']) {
      expect(sections[name].at, name).toBe(TIMESTAMP);
    }
  });

  it('reads skills under lower-case keys with xp and no rank', () => {
    const { value } = sectionsOf(fixture('exporter-logged-in')).skills;
    expect(Object.keys(value)).toHaveLength(24);
    expect(value.attack).toEqual({ level: 82, xp: 2514336, rank: null });
    expect(value.runecraft).toEqual({ level: 9, xp: 1012, rank: null });
    // Level 1 is a real level here: the game client told the plugin so.
    expect(value.sailing).toEqual({ level: 1, xp: 0, rank: null });
    expect('overall' in value).toBe(false);
    expect('boostedLevel' in value.prayer).toBe(false);
  });

  it('ignores a pseudo Overall entry and entries without a usable level', () => {
    const json = fixture('exporter-int-schema');
    json.skills.Overall = { level: 164, boostedLevel: 164, xp: 4900000 };
    json.skills.Magic = { level: 0, boostedLevel: 0, xp: 0 };
    json.skills.Prayer = { boostedLevel: 43 };
    json.skills.Ranged = 70;
    json.skills.Slayer = { level: 55, boostedLevel: 55 };
    expect(sectionsOf(json).skills.value).toEqual({
      attack: { level: 81, xp: 2200000, rank: null },
      hitpoints: { level: 83, xp: 2700000, rank: null },
      slayer: { level: 55, xp: null, rank: null },
    });
  });

  it('produces no skills section from an empty or malformed skills block', () => {
    const base = fixture('exporter-int-schema');
    expect('skills' in sectionsOf({ ...base, skills: {} })).toBe(false);
    expect('skills' in sectionsOf({ ...base, skills: [] })).toBe(false);
    expect('skills' in sectionsOf({ ...base, skills: 'none' })).toBe(false);
  });

  it('reads the bank as id and qty pairs captured at lastSeenTimestamp', () => {
    const { bank } = sectionsOf(fixture('exporter-logged-in'));
    expect(bank).toEqual({
      value: {
        items: [
          { id: 995, qty: 1250000 },
          { id: 13204, qty: 35 },
          { id: 4151, qty: 1 },
          { id: 11840, qty: 1 },
          { id: 385, qty: 200 },
          { id: 2434, qty: 40 },
        ],
      },
      at: 1791827958000,
      source: 'exporter',
    });
    expect(bank.at).not.toBe(TIMESTAMP);
  });

  it('merges stacks of the same item, which the inventory holds in separate slots', () => {
    const { inventory } = sectionsOf(fixture('exporter-logged-in'));
    expect(inventory.value).toEqual({
      items: [
        { id: 379, qty: 2 },
        { id: 772, qty: 1 },
        { id: 995, qty: 10502 },
      ],
    });
    expect(inventory.at).toBe(TIMESTAMP);
  });

  it('reads worn equipment', () => {
    const { equipment } = sectionsOf(fixture('exporter-logged-in'));
    expect(equipment.value.items.map((item) => item.id)).toEqual([10828, 1712, 4587, 1127, 12954, 1079, 7462]);
    expect(equipment.value.items.every((item) => item.qty === 1)).toBe(true);
  });

  it('skips item rows without a positive id and a positive quantity', () => {
    const json = fixture('exporter-logged-in');
    json.bank.items = [
      { slot: 0, id: 4151, name: 'Abyssal whip', quantity: 1 },
      { slot: 1, id: 0, quantity: 5 },
      { slot: 2, id: -1, quantity: 1 },
      { slot: 3, id: 4587, quantity: 0 },
      { slot: 4, id: 1127, quantity: -3 },
      { slot: 5, id: '995', quantity: 100 },
      { slot: 6, id: 995, quantity: '100' },
      { slot: 7, id: 385 },
      null,
      { slot: 9, id: 995, name: 'Coins', quantity: 77 },
    ];
    expect(sectionsOf(json).bank.value).toEqual({
      items: [
        { id: 4151, qty: 1 },
        { id: 995, qty: 77 },
      ],
    });
  });

  // Review Focus 2: until the bank is opened the plugin writes loaded: false with no items. That
  // must not become an empty bank, or it would wipe a bank known from Quest Helper.
  it('produces no bank section while the bank is not loaded', () => {
    const json = fixture('exporter-bank-unloaded');
    expect(json.bank).toMatchObject({ loaded: false, lastSeenTimestamp: 0, items: [] });

    const sections = sectionsOf(json);
    expect('bank' in sections).toBe(false);
    expect(Object.keys(sections).sort()).toEqual(['equipment', 'inventory', 'skills', 'slayer']);
  });

  it('dates a container served from the plugin cache by when it was last seen', () => {
    const { inventory, equipment } = sectionsOf(fixture('exporter-bank-unloaded'));
    expect(inventory.at).toBe(1791820800000);
    expect(inventory.value).toEqual({
      items: [
        { id: 1351, qty: 1 },
        { id: 995, qty: 1150 },
      ],
    });
    expect(equipment.at).toBe(1791824400000);
  });

  it.each([
    ['loaded is false although items are present', { loaded: false }],
    ['loaded is not the boolean true', { loaded: 'true' }],
    ['lastSeenTimestamp is 0', { lastSeenTimestamp: 0 }],
    ['lastSeenTimestamp is missing', { lastSeenTimestamp: undefined }],
    ['items is not a list', { items: { 995: 1250000 } }],
  ])('produces no bank section when %s', (_label, patch) => {
    const json = fixture('exporter-logged-in');
    json.bank = { ...json.bank, ...patch };
    const sections = sectionsOf(json);
    expect('bank' in sections).toBe(false);
    expect('inventory' in sections).toBe(true);
  });

  it('keeps a loaded container that is empty, because carrying nothing is a known state', () => {
    const json = fixture('exporter-logged-in');
    json.inventory = { ...json.inventory, items: [] };
    expect(sectionsOf(json).inventory.value).toEqual({ items: [] });
  });

  it('reads quest states by quest name and skips states it does not know', () => {
    expect(sectionsOf(fixture('exporter-logged-in')).quests.value).toEqual({
      "Cook's Assistant": 'FINISHED',
      'Dragon Slayer I': 'FINISHED',
      'Monkey Madness I': 'IN_PROGRESS',
      'Desert Treasure I': 'NOT_STARTED',
    });
  });

  it('produces no quests section when no entry has a known state', () => {
    const json = fixture('exporter-logged-in');
    json.quests.entries = json.quests.entries.map((entry) => ({ ...entry, state: 'UNKNOWN' }));
    expect('quests' in sectionsOf(json)).toBe(false);
  });

  // The stage 3b part 1 plan, D9: the game's own count of the account's quest points, where the
  // file carries one. The saved schema does not name the field; the fixture's file does.
  it('exporter: a whole quests.questPoints gives the section questPoints; anything else gives none', () => {
    expect(sectionsOf(fixture('exporter-logged-in')).questPoints).toEqual({ value: { points: 3 }, at: TIMESTAMP, source: 'exporter' });
    const withPoints = (questPoints) => {
      const json = fixture('exporter-logged-in');
      json.quests.questPoints = questPoints;
      return sectionsOf(json);
    };
    // 0 is a count the game gives (a new account), and a count above the quests listed is the game's.
    expect(withPoints(0).questPoints.value).toEqual({ points: 0 });
    expect(withPoints(300).questPoints.value).toEqual({ points: 300 });
    for (const questPoints of [-1, 2.5, '3', null, undefined, Number.NaN, Number.POSITIVE_INFINITY, true, { points: 3 }, [3]]) {
      const sections = withPoints(questPoints);
      expect('questPoints' in sections, JSON.stringify(questPoints)).toBe(false);
      // The quest states stand without it.
      expect('quests' in sections).toBe(true);
    }
    const json = fixture('exporter-logged-in');
    delete json.quests.questPoints;
    expect('questPoints' in sectionsOf(json)).toBe(false);
    // The count stands without a known state, which the quests section needs.
    const unknownStates = fixture('exporter-logged-in');
    unknownStates.quests.entries = unknownStates.quests.entries.map((entry) => ({ ...entry, state: 'UNKNOWN' }));
    expect(sectionsOf(unknownStates).questPoints.value).toEqual({ points: 3 });
    expect('questPoints' in sectionsOf({ ...fixture('exporter-logged-in'), quests: { questPoints: 3 } })).toBe(true);
    expect('questPoints' in sectionsOf({ ...fixture('exporter-logged-in'), quests: [3] })).toBe(false);
  });

  it('reads diary tiers as booleans per region name', () => {
    expect(sectionsOf(fixture('exporter-logged-in')).diaries.value).toEqual({
      Ardougne: { easy: true, medium: true, hard: false, elite: false },
      'Lumbridge & Draynor': { easy: true, medium: true, hard: true, elite: false },
      Wilderness: { easy: false, medium: false, hard: false, elite: false },
    });
  });

  it('skips a diary region that does not state all four tiers', () => {
    const json = fixture('exporter-logged-in');
    delete json.achievementDiaries.regions[0].elite;
    json.achievementDiaries.regions[1].hard = { value: 1 };
    expect(sectionsOf(json).diaries.value).toEqual({
      Wilderness: { easy: false, medium: false, hard: false, elite: false },
    });

    delete json.achievementDiaries.regions[2].easy;
    expect('diaries' in sectionsOf(json)).toBe(false);
  });

  it('reads combat achievement tier totals, with the task list of a tier that has one', () => {
    expect(sectionsOf(fixture('exporter-logged-in')).ca.value).toEqual({
      tiers: [
        {
          name: 'Easy',
          completed: 33,
          total: 41,
          tasks: [
            { id: 0, name: 'Noxious Foe', completed: true },
            { id: 24, name: 'Barrows Novice', completed: false },
          ],
        },
        { name: 'Medium', completed: 12, total: 60 },
        { name: 'Hard', completed: 3, total: 85 },
        { name: 'Elite', completed: 0, total: 162 },
        { name: 'Master', completed: 0, total: 168 },
        { name: 'Grandmaster', completed: 0, total: 121 },
      ],
    });
  });

  it('skips combat achievement tiers without a name and whole-number totals', () => {
    const json = fixture('exporter-logged-in');
    json.combatAchievements.tiers = [
      { name: 'Easy', completed: 33, total: 41 },
      { completed: 12, total: 60 },
      { name: 'Hard', completed: '3', total: 85 },
      { name: 'Elite', completed: 0 },
      null,
    ];
    expect(sectionsOf(json).ca.value).toEqual({ tiers: [{ name: 'Easy', completed: 33, total: 41 }] });

    json.combatAchievements.tiers = [{ name: 'Easy', completed: -1, total: 41 }];
    expect('ca' in sectionsOf(json)).toBe(false);
  });

  // The plugin writes the task lists only while its "Combat achievement task list" option is on.
  it('copies the task list of a tier and drops malformed tasks', () => {
    const json = fixture('exporter-logged-in');
    const [easy, medium] = json.combatAchievements.tiers;
    expect(easy.tasks).toHaveLength(2);
    easy.tasks.push(
      { id: 'x', name: 'Not So Great Olm', completed: true },
      { id: -1, name: 'A Slow Death', completed: false },
      { id: 1.5, name: 'Sit Rat', completed: false },
      { id: 31, name: '', completed: true },
      { id: 32, completed: true },
      { id: 33, name: 'Handyman', completed: 1 },
      { id: 34, name: 'Deft Touch' },
      null,
      'Master of Buckets',
      // Only the three fields the app uses are copied.
      { id: 35, name: 'Wintertodt Novice', completed: true, tier: 'Easy', points: 1 },
    );
    medium.tasks = [{ id: 'x' }];

    const { tiers } = sectionsOf(json).ca.value;

    expect(tiers[0]).toEqual({
      name: 'Easy',
      completed: 33,
      total: 41,
      tasks: [
        { id: 0, name: 'Noxious Foe', completed: true },
        { id: 24, name: 'Barrows Novice', completed: false },
        { id: 35, name: 'Wintertodt Novice', completed: true },
      ],
    });
    // A list without a single usable task is no list: the tier says nothing about its tasks.
    expect(tiers[1]).toEqual({ name: 'Medium', completed: 12, total: 60 });
    expect(tiers.slice(1).every((tier) => !('tasks' in tier))).toBe(true);
  });

  it.each([
    ['an empty list', []],
    ['an object', { 0: { id: 0, name: 'Noxious Foe', completed: true } }],
    ['null', null],
  ])('gives a tier no tasks key when its tasks are %s', (_label, tasks) => {
    const json = fixture('exporter-logged-in');
    json.combatAchievements.tiers[0].tasks = tasks;
    expect(sectionsOf(json).ca.value.tiers[0]).toEqual({ name: 'Easy', completed: 33, total: 41 });
  });

  it('reads the current slayer task', () => {
    expect(sectionsOf(fixture('exporter-logged-in')).slayer.value).toEqual({
      task: 'Abyssal demons',
      amount: 87,
      initialAmount: 150,
      location: 'Catacombs of Kourend',
      points: 221,
      streak: 154,
      bossName: null,
      master: 'Konar quo Maten',
      unlocks: { aviansies: true, redDragons: false },
      autoKill: { desertLizards: false, gargoyles: true, rockslugs: false, zygomites: true },
    });
  });

  // The plugin resolves the task name from the task id and the boss from an id of its own, so a
  // boss task arrives as the task "Boss" with the boss only in bossName.
  it('slayer carries bossName, master, unlocks and autoKill', () => {
    const json = fixture('exporter-logged-in');
    Object.assign(json.slayer.currentTask, { name: 'Boss', bossId: 9, bossName: 'Vorkath' });

    const { value } = sectionsOf(json).slayer;

    expect(value).toMatchObject({ task: 'Boss', bossName: 'Vorkath', master: 'Konar quo Maten' });
    expect(value.unlocks).toEqual({ aviansies: true, redDragons: false });
    expect(value.autoKill).toEqual({ desertLizards: false, gargoyles: true, rockslugs: false, zygomites: true });
  });

  it('a file without slayer.unlocks or slayer.autoKill gives null for them', () => {
    const json = fixture('exporter-logged-in');
    delete json.slayer.unlocks;
    delete json.slayer.autoKill;
    expect(sectionsOf(json).slayer.value).toMatchObject({ task: 'Abyssal demons', unlocks: null, autoKill: null });

    json.slayer.unlocks = ['aviansies'];
    json.slayer.autoKill = 1;
    expect(sectionsOf(json).slayer.value).toMatchObject({ unlocks: null, autoKill: null });
  });

  it('a finished task has no bossName and no master', () => {
    const json = fixture('exporter-logged-in');
    Object.assign(json.slayer.currentTask, { hasTask: false, amountRemaining: 0, bossId: 9, bossName: 'Vorkath' });

    expect(sectionsOf(json).slayer.value).toMatchObject({ task: null, bossName: null, master: null });
  });

  it.each([
    ['null', null],
    ['an empty string', ''],
    ['not a string', 9],
  ])('reads a bossName or master name that is %s as unknown', (_label, name) => {
    const json = fixture('exporter-logged-in');
    Object.assign(json.slayer.currentTask, { bossName: name, assignedMasterName: name });
    expect(sectionsOf(json).slayer.value).toMatchObject({ task: 'Abyssal demons', bossName: null, master: null });
  });

  it('reads an unlock as bought when its value is not zero, and skips values that are no numbers', () => {
    const json = fixture('exporter-logged-in');
    json.slayer.unlocks = { bosses: 1, slayerHelmet: 3, basilisks: 0, vampyres: '1', tzhaar: null, lizardmen: true };
    expect(sectionsOf(json).slayer.value.unlocks).toEqual({ bosses: true, slayerHelmet: true, basilisks: false });

    json.slayer.unlocks = {};
    expect(sectionsOf(json).slayer.value.unlocks).toEqual({});
  });

  it('keeps an unlock name that collides with an object property as plain data', () => {
    const json = fixture('exporter-logged-in');
    json.slayer.unlocks = JSON.parse('{ "__proto__": 1, "constructor": 0 }');

    const { unlocks } = sectionsOf(json).slayer.value;

    expect(Object.keys(unlocks).sort()).toEqual(['__proto__', 'constructor']);
    expect(Object.getPrototypeOf(unlocks)).toBe(Object.prototype);
  });

  it('gives the four auto-kill switches as booleans and ignores every other key', () => {
    const json = fixture('exporter-logged-in');
    json.slayer.autoKill = { desertLizards: 2, gargoyles: '1', zygomites: 0, kurasks: 1 };
    expect(sectionsOf(json).slayer.value.autoKill).toEqual({
      desertLizards: true,
      gargoyles: false,
      rockslugs: false,
      zygomites: false,
    });
  });

  // The plugin keeps the name of the finished task in the file; hasTask is what says it is over.
  it('reports no task when hasTask is false, keeping points and streak', () => {
    const json = fixture('exporter-bank-unloaded');
    expect(json.slayer.currentTask).toMatchObject({ hasTask: false, name: 'Trolls', initialAmount: 60 });
    expect(sectionsOf(json).slayer.value).toEqual({
      task: null,
      amount: null,
      initialAmount: null,
      location: null,
      points: 0,
      streak: 3,
      bossName: null,
      master: null,
      unlocks: null,
      autoKill: null,
    });
  });

  it('treats an absent or null area name as no location', () => {
    const json = fixture('exporter-logged-in');
    json.slayer.currentTask.areaName = null;
    expect(sectionsOf(json).slayer.value.location).toBeNull();
    delete json.slayer.currentTask.areaName;
    expect(sectionsOf(json).slayer.value).toMatchObject({ task: 'Abyssal demons', amount: 87, location: null });
  });

  it('produces no slayer section when the file does not say whether there is a task', () => {
    const json = fixture('exporter-logged-in');
    delete json.slayer.currentTask.hasTask;
    expect('slayer' in sectionsOf(json)).toBe(false);
    delete json.slayer.currentTask;
    expect('slayer' in sectionsOf(json)).toBe(false);
  });

  // The plugin omits the key of a section that is switched off in its settings.
  it.each([
    ['skills', 'skills'],
    ['inventory', 'inventory'],
    ['equipment', 'equipment'],
    ['bank', 'bank'],
    ['quests', 'quests'],
    ['achievementDiaries', 'diaries'],
    ['combatAchievements', 'ca'],
    ['slayer', 'slayer'],
  ])('produces no section when the file has no %s key', (key, section) => {
    const json = fixture('exporter-logged-in');
    delete json[key];
    const sections = sectionsOf(json);
    expect(section in sections).toBe(false);
    // Ten sections with the file's quest points, nine without the key; the quest points go with
    // the quests.
    expect(Object.keys(sections)).toHaveLength(key === 'quests' ? 8 : 9);
  });

  it('treats a null section like a missing one', () => {
    const json = { ...fixture('exporter-logged-in'), bank: null, quests: null, slayer: null, seedVault: null, seedBox: null };
    expect(Object.keys(sectionsOf(json)).sort()).toEqual(['ca', 'diaries', 'equipment', 'inventory', 'skills']);
  });
});

// Seed vault, looting bag, seed box, tackle box, forestry kit and huntsman's kit: six containers
// of the file, one section of the account.
describe('parseExporterSnapshot: storage', () => {
  const SEED_VAULT_AT = 1791741600000;
  const SEED_BOX_AT = 1791827400000;
  const sectionsOf = (json) => parseExporterSnapshot(json).partial.sections;
  const container = (lastSeenTimestamp, ...items) => ({ loaded: true, fromCache: false, lastSeenTimestamp, items });
  const stack = (id, quantity) => ({ slot: 0, id, quantity });

  it('merges the loaded containers', () => {
    const json = fixture('exporter-logged-in');
    expect(json.seedVault).toMatchObject({ loaded: true, lastSeenTimestamp: SEED_VAULT_AT, items: [{ id: 5295, quantity: 10 }] });
    expect(json.seedBox).toMatchObject({ loaded: true, lastSeenTimestamp: SEED_BOX_AT, items: [{ id: 5295, quantity: 5 }] });
    expect(json.lootingBag).toMatchObject({ loaded: false, lastSeenTimestamp: 0 });

    expect(sectionsOf(json).storage).toEqual({
      value: { items: [{ id: 5295, qty: 15 }] },
      at: SEED_BOX_AT, // the newer of the two
      source: 'exporter',
    });
  });

  it('reads all six containers and dates the section by the newest of them', () => {
    const json = fixture('exporter-logged-in');
    json.seedVault = container(SEED_VAULT_AT, stack(5295, 10));
    json.lootingBag = container(SEED_BOX_AT + 3000, stack(995, 40_000), stack(1127, 1));
    json.seedBox = container(SEED_BOX_AT, stack(5295, 5), stack(5300, 2));
    json.tackleBox = container(SEED_VAULT_AT + 1000, stack(13258, 1));
    json.forestryKit = container(SEED_VAULT_AT + 2000, stack(28173, 1), stack(5295, 1));
    json.huntsmansKit = container(SEED_VAULT_AT + 3000, stack(10008, 12));

    expect(sectionsOf(json).storage).toEqual({
      value: {
        items: [
          { id: 5295, qty: 16 },
          { id: 995, qty: 40_000 },
          { id: 1127, qty: 1 },
          { id: 5300, qty: 2 },
          { id: 13258, qty: 1 },
          { id: 28173, qty: 1 },
          { id: 10008, qty: 12 },
        ],
      },
      at: SEED_BOX_AT + 3000,
      source: 'exporter',
    });
  });

  it('no loaded storage container gives no storage section', () => {
    const json = fixture('exporter-logged-in');
    json.seedVault = { ...json.seedVault, loaded: false };
    json.seedBox = { ...json.seedBox, lastSeenTimestamp: 0 };
    expect('storage' in sectionsOf(json)).toBe(false);

    for (const name of ['seedVault', 'lootingBag', 'seedBox']) delete json[name];
    expect('storage' in sectionsOf(json)).toBe(false);
    expect('storage' in sectionsOf(fixture('exporter-bank-unloaded'))).toBe(false);
  });

  // Each container goes by the rule the bank goes by: one the plugin has not seen says nothing,
  // and neither its items nor its time reach the section.
  it('leaves out a container that is not loaded or has no item list, whatever else it holds', () => {
    const json = fixture('exporter-logged-in');
    json.seedBox = { loaded: false, lastSeenTimestamp: SEED_BOX_AT, items: [stack(5295, 5)] };
    json.tackleBox = { loaded: true, lastSeenTimestamp: SEED_BOX_AT + 9000, items: 'none' };

    expect(sectionsOf(json).storage).toEqual({
      value: { items: [{ id: 5295, qty: 10 }] },
      at: SEED_VAULT_AT,
      source: 'exporter',
    });
  });

  it('keeps storage that is loaded and empty, because holding nothing is a known state', () => {
    const json = fixture('exporter-logged-in');
    json.seedVault = container(SEED_VAULT_AT);
    delete json.seedBox;

    expect(sectionsOf(json).storage).toEqual({ value: { items: [] }, at: SEED_VAULT_AT, source: 'exporter' });
  });

  it('skips stacks without a positive id and a positive quantity', () => {
    const json = fixture('exporter-logged-in');
    json.seedBox = container(SEED_BOX_AT, stack(5295, 5), stack(0, 3), stack(5300, 0), stack('5304', 1), null);

    expect(sectionsOf(json).storage.value).toEqual({ items: [{ id: 5295, qty: 15 }] });
  });

  // A container that is not one of the six is not storage, even when it has the same shape.
  it('reads no other container of the file as storage', () => {
    const json = fixture('exporter-logged-in');
    json.bankTags = container(SEED_BOX_AT + 5000, stack(4151, 1));
    json.grandExchange = container(SEED_BOX_AT + 5000, stack(11832, 1));

    expect(sectionsOf(json).storage).toEqual({
      value: { items: [{ id: 5295, qty: 15 }] },
      at: SEED_BOX_AT,
      source: 'exporter',
    });
    // The bank, the inventory and the worn items stay sections of their own.
    expect(sectionsOf(json).bank.value.items.some((item) => item.id === 5295)).toBe(false);
  });
});

// What the snapshot says of this moment, which no account keeps as a section: whose save it is, the Grand
// Exchange, the fight, and what is on the player right now. Each part is null when the file does not say.
describe('parseExporterSnapshot: live', () => {
  const AT = 1791828000000; // of exporter-logged-in.json
  const liveOf = (patch = {}) => parseExporterSnapshot({ ...fixture('exporter-logged-in'), ...patch }).live;

  it('reads what the fixture holds, and says null of the blocks it does not', () => {
    expect(liveOf()).toEqual({
      xp: 29432116,
      skills: expect.objectContaining({ attack: 2514336, runecraft: 1012, sailing: 0 }),
      world: 302,
      outside: null,
      offers: null,
      fighting: null,
      worn: [10828, 1712, 4587, 1127, 12954, 1079, 7462],
      carried: [379, 772, 995],
      bankIsLive: true,
      setups: null,
      leftOut: ['combat'],
    });
  });

  it('is all null for a file that has none of it', () => {
    const { live } = parseExporterSnapshot({ schemaVersion: '1.0.0', rsn: 'Test Main', timestamp: AT });
    expect(live).toEqual({
      xp: null, skills: null, world: null, outside: null, offers: null, fighting: null, worn: null, carried: null, bankIsLive: false, setups: null,
      leftOut: ['inventory', 'equipment', 'combat'],
    });
  });

  // A block turned off in the plugin's settings is left out of the file. One that has nothing to say yet is there.
  it('names the blocks a day of use needs that the file does not have', () => {
    const combat = { inCombat: false };
    expect(liveOf({ combat }).leftOut).toEqual([]);
    expect(liveOf({ combat, inventory: undefined }).leftOut).toEqual(['inventory']);
    // The plugin never writes null, and says that it would mean the same.
    expect(liveOf({ combat: null, equipment: null }).leftOut).toEqual(['equipment', 'combat']);
    const notLoaded = { loaded: false, fromCache: false, lastSeenTimestamp: 0, items: [] };
    expect(liveOf({ combat: {}, inventory: notLoaded, equipment: notLoaded })).toMatchObject({ worn: null, carried: null, fighting: null, leftOut: [] });
    expect(liveOf({ combat, grandExchange: undefined, inventorySetups: undefined, bank: undefined }).leftOut).toEqual([]);
  });

  it('gives the experience in each skill by its name in small letters, of those the file says it of', () => {
    const skills = { Attack: { level: 82, xp: 2514336 }, Slayer: { level: 55 }, Magic: { level: 0, xp: 0 }, Overall: { level: 137, xp: 2514336 }, Sailing: { level: 1, xp: 0 } };
    expect(liveOf({ skills }).skills).toEqual({ attack: 2514336, sailing: 0 });
    expect(liveOf({ skills: [] }).skills).toBeNull();
  });

  // No account is without experience, so nothing at all means that the stats had not arrived yet.
  it.each([[undefined], [null], [0], [-1], [1.5], ['29432116']])('knows no experience from %j', (totalXp) => {
    expect(liveOf({ totalXp }).xp).toBeNull();
  });

  it.each([[undefined], [null], [0], [-1], [302.5], ['302']])('knows no world from %j', (world) => {
    expect(liveOf({ world }).world).toBeNull();
  });

  // Whether the player stands on the surface of the game's map, and nothing more of where. The plugin says it with "Character meta" on.
  it.each([
    ['the Grand Exchange', 12598, true], ['the north end of the map', 50 * 256 + 63, true], ['the first piece behind it', 50 * 256 + 64, false],
    ["Death's Office", 12633, false], ['a dungeon', 12441, false],
  ])('knows whether the player is outside: %s', (_place, regionId, outside) => {
    const live = liveOf({ location: { x: 3165, y: 3487, plane: 0, regionId } });
    expect(live.outside).toBe(outside);
    expect(JSON.stringify(live)).not.toMatch(new RegExp(`${regionId}|3165|3487`));
  });

  it.each([[undefined], [null], [[12598]], [{}], [{ regionId: 0 }], [{ regionId: -1 }], [{ regionId: '12598' }], [{ regionId: 1.5 }]])('does not know it from %j', (location) => {
    expect(liveOf({ location }).outside).toBeNull();
  });

  describe('worn and carried', () => {
    const container = (lastSeenTimestamp, ...ids) => ({
      loaded: true, fromCache: false, lastSeenTimestamp, items: ids.map((id, slot) => ({ slot, id, quantity: 1 })),
    });

    it('are null for the older copy the plugin serves of a container', () => {
      // The inventory of this fixture is an hour old, the worn gear is of now.
      const { live, partial } = parseExporterSnapshot(fixture('exporter-bank-unloaded'));
      expect(live.carried).toBeNull();
      expect(live.worn).toEqual([1333, 1195]);
      expect(partial.sections.inventory.value.items).toHaveLength(2);
    });

    it('may be a minute older than the snapshot and no more', () => {
      for (const [key, field] of [['equipment', 'worn'], ['inventory', 'carried']]) {
        expect(liveOf({ [key]: container(AT - 60_000, 4151) })[field]).toEqual([4151]);
        expect(liveOf({ [key]: container(AT - 60_001, 4151) })[field]).toBeNull();
      }
    });

    it('hold nothing, and that is known, for a player without gear', () => {
      expect(liveOf({ equipment: container(AT), inventory: container(AT) })).toMatchObject({ worn: [], carried: [] });
    });

    it.each([
      ['is missing', undefined],
      ['is null', null],
      ['was not loaded', { loaded: false, fromCache: false, lastSeenTimestamp: 0, items: [] }],
      ['has no list of items', { loaded: true, lastSeenTimestamp: AT, items: {} }],
      ['has no time', { loaded: true, items: [] }],
    ])('are null when the container %s', (_label, value) => {
      expect(liveOf({ equipment: value, inventory: value })).toMatchObject({ worn: null, carried: null });
    });
  });

  // The plugin goes on giving the bank it saw last, with the time it had then, until one is opened again. After a
  // League that is the League's.
  describe('bankIsLive', () => {
    const bank = (fields = {}) => ({ bank: { loaded: true, fromCache: false, lastSeenTimestamp: AT, items: [{ slot: 0, id: 4151, quantity: 1 }], ...fields } });

    it('is said of a bank the plugin does not call an older copy', () => {
      expect(liveOf(bank()).bankIsLive).toBe(true);
      expect(liveOf(bank({ items: [] })).bankIsLive).toBe(true);
      expect(liveOf(bank({ fromCache: true })).bankIsLive).toBe(false);
    });

    it.each([
      ['is missing', { bank: undefined }],
      ['is null', { bank: null }],
      ['was never opened', bank({ loaded: false, lastSeenTimestamp: 0, items: [] })],
      ['has no list of items', bank({ items: null })],
      ['does not say', bank({ fromCache: undefined })],
    ])('is not said of a bank that %s', (_label, patch) => {
      expect(liveOf(patch).bankIsLive).toBe(false);
    });

    it('leaves the items of an older copy in the account', () => {
      const { partial } = parseExporterSnapshot({ ...fixture('exporter-logged-in'), ...bank({ fromCache: true, lastSeenTimestamp: AT - 1000 }) });
      expect(partial.sections.bank).toEqual({ value: { items: [{ id: 4151, qty: 1 }] }, at: AT - 1000, source: 'exporter' });
    });
  });

  describe('offers', () => {
    // As the plugin's GrandExchangeBuilder writes a slot; one that is empty is not in the list.
    const offer = (fields = {}) => ({
      slot: 2, state: 'BUYING', itemId: 4151, itemName: 'Abyssal whip', listedPrice: 2_000_000, marketPrice: 1_950_000, totalQuantity: 10,
      completedQuantity: 3, remainingQuantity: 7, spent: 5_900_000, offerListed: 20_000_000, offerAccountValue: 19_850_000, ...fields,
    });
    const exchange = (offers, fields = {}) => ({ grandExchange: { loaded: true, activeCount: 1, offers, ...fields } });

    it('are the filled slots', () => {
      expect(liveOf(exchange([offer(), offer({ slot: 7, itemId: 560, completedQuantity: 0, spent: 0 })])).offers).toEqual([
        { slot: 2, side: 'buy', itemId: 4151, listed: 2_000_000, total: 10, done: 3, spent: 5_900_000, state: 'running' },
        { slot: 7, side: 'buy', itemId: 560, listed: 2_000_000, total: 10, done: 0, spent: 0, state: 'running' },
      ]);
    });

    it.each([
      ['BUYING', 'buy', 'running'],
      ['BOUGHT', 'buy', 'finished'],
      ['CANCELLED_BUY', 'buy', 'cancelled'],
      ['SELLING', 'sell', 'running'],
      ['SOLD', 'sell', 'finished'],
      ['CANCELLED_SELL', 'sell', 'cancelled'],
    ])('take %s for side %s, %s', (state, side, own) => {
      expect(liveOf(exchange([offer({ state })])).offers).toEqual([expect.objectContaining({ side, state: own })]);
    });

    it('are none, and that is known, when every slot is empty', () => {
      expect(liveOf(exchange([], { activeCount: 0 })).offers).toEqual([]);
    });

    // The slot is taken by something: left out, it would read as an empty one and end the offer known from it.
    it('keep a slot whose offer cannot be read, without what cannot be read', () => {
      const [unread] = liveOf(exchange([offer({ state: 'PAUSED', listedPrice: '2m', spent: -1 })])).offers;
      expect(unread).toEqual({ slot: 2, side: null, itemId: 4151, listed: null, total: 10, done: 3, spent: null, state: null });
      expect(liveOf(exchange([offer({ state: 'constructor' })])).offers[0]).toMatchObject({ side: null, state: null });
    });

    it.each([
      ['the block is missing', undefined],
      ['the block is null', null],
      ['the block is a list', []],
      ['it was not loaded', { loaded: false, activeCount: 0, offers: [] }],
      ['there is no list', { loaded: true, activeCount: 0 }],
      ['a slot has no number', { loaded: true, offers: [offer(), offer({ slot: undefined })] }],
      ['a slot is no object', { loaded: true, offers: [offer(), null] }],
    ])('are null when %s', (_label, grandExchange) => {
      expect(liveOf({ grandExchange }).offers).toBeNull();
    });
  });

  describe('fighting', () => {
    const combat = (inCombat, target) => ({ combat: { inCombat, target } });
    const npc = (healthPresent) => ({ type: 'npc', id: 415, name: 'Abyssal demon', combatLevel: 124, healthPercent: healthPresent ? 80 : null, healthPresent });

    it('is being in combat with something that can be hurt, or with a player', () => {
      expect(liveOf(combat(true, npc(true))).fighting).toBe(true);
      expect(liveOf(combat(true, { type: 'player' })).fighting).toBe(true);
    });

    // A hit within the last ten seconds is "in combat" for the plugin, also of poison while talking to a banker,
    // who shows no health.
    it('is not talking to someone, and not being out of combat', () => {
      expect(liveOf(combat(true, npc(false))).fighting).toBe(false);
      expect(liveOf(combat(true, null)).fighting).toBe(false);
      expect(liveOf(combat(false, null)).fighting).toBe(false);
      expect(liveOf(combat(false, npc(true))).fighting).toBe(false);
    });

    it.each([[undefined], [null], [[]], [{}], [{ inCombat: 'true' }]])('is null where the block is %j', (block) => {
      expect(liveOf({ combat: block }).fighting).toBeNull();
    });
  });

  describe('setups', () => {
    const items = (...ids) => ids.map((id, slot) => ({ slot, id, name: '', quantity: 1, fuzzy: false }));
    const setup = (name, fields = {}) => ({
      name, notes: null, favorite: false, iconItemId: 0, spellbook: 0, inventory: [], equipment: [], runePouch: [], boltPouch: [], quiver: [],
      additionalItemIds: [], ...fields,
    });
    const saved = (setups, available = true) => ({ inventorySetups: { available, setups } });

    it('are the names with every item saved in them, each once', () => {
      const vorkath = setup('Vorkath', {
        inventory: items(379, 379, 2434), equipment: items(21012, 11832), runePouch: items(560), boltPouch: items(21944), quiver: items(11212), additionalItemIds: [772, 21012],
      });
      expect(liveOf(saved([vorkath, setup('Empty')])).setups).toEqual([
        { name: 'Vorkath', ids: [379, 2434, 21012, 11832, 560, 21944, 11212, 772] },
        { name: 'Empty', ids: [] },
      ]);
    });

    it('are none, and that is known, when none is saved', () => {
      expect(liveOf(saved([], false)).setups).toEqual([]);
    });

    it('leave out what is no setup and what is no item', () => {
      const odd = setup('Odd', { inventory: [null, { slot: 1, id: -1 }, { slot: 2, id: '4151' }, { slot: 3, id: 4151 }], equipment: 'none', additionalItemIds: [0, 1.5, 11832] });
      delete odd.quiver;
      expect(liveOf(saved([odd, null, 'Vorkath', setup(''), setup(7)])).setups).toEqual([{ name: 'Odd', ids: [4151, 11832] }]);
    });

    it.each([[undefined], [null], [[]], [{ available: false }], [{ available: true, setups: {} }]])('are null where the block is %j', (inventorySetups) => {
      expect(liveOf({ inventorySetups }).setups).toBeNull();
    });
  });

  it('does not lose the rest of the file to a block that is malformed', () => {
    const whole = parseExporterSnapshot(fixture('exporter-logged-in'));
    const { live, ...rest } = parseExporterSnapshot({ ...fixture('exporter-logged-in'), grandExchange: 'x', combat: 7, inventorySetups: [], world: {}, totalXp: [] });
    expect(rest).toEqual({ ok: true, rsn: 'Test Main', loggedIn: true, timestamp: AT, partial: whole.partial });
    expect(live).toMatchObject({ xp: null, world: null, offers: null, fighting: null, setups: null, worn: whole.live.worn });
  });
});

describe('readExporterSnapshots', () => {
  let runeliteDir;
  let dir;
  let movedDir; // where RuneLite moves the folder of the plugin

  // The plugin writes minified JSON, so the files in the temp folder are minified too.
  const put = (name, json) => writeFile(path.join(dir, name), JSON.stringify(json));

  beforeEach(async () => {
    runeliteDir = await mkdtemp(path.join(os.tmpdir(), 'gearscape-exporter-'));
    [dir, movedDir] = exporterDirs(runeliteDir);
    await mkdir(dir);
  });

  afterEach(async () => {
    await rm(runeliteDir, { recursive: true, force: true });
  });

  it('returns nothing when the exporter folder does not exist', async () => {
    await rm(dir, { recursive: true });
    expect(await readExporterSnapshots(runeliteDir)).toEqual({ snapshots: [], schemaError: null, read: 0 });
    expect(await readExporterSnapshots(path.join(runeliteDir, 'missing'))).toEqual({
      snapshots: [],
      schemaError: null,
      read: 0,
    });
    expect(await readExporterSnapshots(null)).toEqual({ snapshots: [], schemaError: null, read: 0 });
  });

  it('returns nothing for an empty folder', async () => {
    expect(await readExporterSnapshots(runeliteDir)).toEqual({ snapshots: [], schemaError: null, read: 0 });
  });

  it('returns latest.json and its per-account copy as one snapshot', async () => {
    await put('latest.json', fixture('exporter-logged-in'));
    await put('Test Main.json', fixture('exporter-logged-in'));

    const { snapshots, schemaError } = await readExporterSnapshots(runeliteDir);
    expect(schemaError).toBeNull();
    expect(snapshots).toEqual([parseExporterSnapshot(fixture('exporter-logged-in'))]);
  });

  it('returns one snapshot per account, newest first', async () => {
    await put('Iron Tester.json', fixture('exporter-bank-unloaded'));
    await put('Test Main.json', fixture('exporter-logged-in'));
    await put('latest.json', fixture('exporter-logged-in'));

    const { snapshots } = await readExporterSnapshots(runeliteDir);
    expect(snapshots.map((snapshot) => [snapshot.rsn, snapshot.timestamp])).toEqual([
      ['Test Main', 1791828000000],
      ['Iron Tester', 1791824400000],
    ]);
  });

  it('keeps the newest snapshot of an account, whatever the files are called', async () => {
    await put('latest.json', fixture('exporter-int-schema'));
    await put('Test Main.json', fixture('exporter-logged-in'));
    let { snapshots } = await readExporterSnapshots(runeliteDir);
    expect(snapshots).toHaveLength(1);
    expect(snapshots[0].timestamp).toBe(1791828000000);
    expect(Object.keys(snapshots[0].partial.sections)).toContain('bank');

    await put('latest.json', fixture('exporter-logged-in'));
    await put('Test Main.json', fixture('exporter-int-schema'));
    ({ snapshots } = await readExporterSnapshots(runeliteDir));
    expect(snapshots).toHaveLength(1);
    expect(snapshots[0].timestamp).toBe(1791828000000);
  });

  it('treats different spellings of one name as the same account', async () => {
    // Three files, three spellings: a plain space, lower case with an underscore, and the
    // non-breaking space RuneLite uses (which the plugin turns into "_" in the file name).
    await put('Test Main.json', fixture('exporter-int-schema'));
    await put('renamed.json', { ...fixture('exporter-int-schema'), rsn: 'test_main', timestamp: 1791741500000 });
    await put('Test_Main.json', { ...fixture('exporter-logged-in'), rsn: 'Test\u00a0Main' });

    const { snapshots } = await readExporterSnapshots(runeliteDir);
    expect(snapshots).toHaveLength(1);
    expect(snapshots[0].rsn).toBe('Test\u00a0Main');
    expect(snapshots[0].timestamp).toBe(1791828000000);
  });

  // Review Focus 2: the account is the one named inside the file, never the one in the file name.
  it('takes the account from the file content, not from the file name', async () => {
    await put('Test Main.json', fixture('exporter-bank-unloaded'));

    const { snapshots } = await readExporterSnapshots(runeliteDir);
    expect(snapshots).toHaveLength(1);
    expect(snapshots[0].rsn).toBe('Iron Tester');
    expect(snapshots[0].partial.rsn).toBe('Iron Tester');
    expect(snapshots[0].partial.mode).toBe('ironman');
  });

  it('ignores a truncated JSON file and still returns the readable ones', async () => {
    const text = JSON.stringify(fixture('exporter-logged-in'));
    await writeFile(path.join(dir, 'latest.json'), text.slice(0, Math.floor(text.length / 2)));
    await put('Iron Tester.json', fixture('exporter-bank-unloaded'));

    const { snapshots, schemaError } = await readExporterSnapshots(runeliteDir);
    expect(schemaError).toBeNull();
    expect(snapshots.map((snapshot) => snapshot.rsn)).toEqual(['Iron Tester']);
  });

  it('ignores empty files and JSON that is not a snapshot', async () => {
    await writeFile(path.join(dir, 'latest.json'), '');
    await put('list.json', [1, 2, 3]);
    await put('other-tool.json', { version: 4, rsn: 'Test Main' });
    expect(await readExporterSnapshots(runeliteDir)).toEqual({ snapshots: [], schemaError: null, read: 3 });
  });

  it('reads only .json files and skips directories', async () => {
    const newer = { ...fixture('exporter-logged-in'), timestamp: 1791828999000 };
    await put('latest.json.tmp', newer);
    await put('notes.txt', newer);
    await mkdir(path.join(dir, 'backup.json'));
    await put('Test Main.json', fixture('exporter-logged-in'));
    await put('Iron Tester.JSON', fixture('exporter-bank-unloaded'));

    const { snapshots } = await readExporterSnapshots(runeliteDir);
    expect(snapshots.map((snapshot) => [snapshot.rsn, snapshot.timestamp])).toEqual([
      ['Test Main', 1791828000000],
      ['Iron Tester', 1791824400000],
    ]);
  });

  // Review Focus 2: schema major 2 disables the adapter with a message the UI can show.
  it('reports an unsupported schema and returns no data from that file', async () => {
    await put('latest.json', fixture('exporter-schema-2'));

    expect(await readExporterSnapshots(runeliteDir)).toEqual({
      snapshots: [],
      schemaError: 'Account Data Exporter schema 2.0.0 is not supported',
      read: 1,
    });
  });

  it('still returns older schema 1 files of other accounts next to the schema error', async () => {
    await put('latest.json', fixture('exporter-schema-2'));
    await put('Iron Tester.json', fixture('exporter-bank-unloaded'));

    const { snapshots, schemaError } = await readExporterSnapshots(runeliteDir);
    expect(schemaError).toBe('Account Data Exporter schema 2.0.0 is not supported');
    expect(snapshots.map((snapshot) => snapshot.rsn)).toEqual(['Iron Tester']);
  });

  // RuneLite asks its plugins to keep their files in plugin-data, and moves the whole folder of one that does. What an older
  // version of the plugin left behind stays in the old place.
  describe('in the two places the plugin may have its folder', () => {
    const putMoved = async (name, json) => {
      await mkdir(movedDir, { recursive: true });
      await writeFile(path.join(movedDir, name), JSON.stringify(json));
    };
    const read = async () => (await readExporterSnapshots(runeliteDir)).snapshots.map(({ rsn, timestamp }) => [rsn, timestamp]);
    const main = (timestamp) => ({ ...fixture('exporter-logged-in'), timestamp });

    it('reads the new one where there is no old one', async () => {
      await rm(dir, { recursive: true });
      await putMoved('Test Main.json', main(1791828000000));
      expect(await read()).toEqual([['Test Main', 1791828000000]]);
    });

    it.each([['old', 1791828003000, 1791828000000], ['new', 1791828000000, 1791828003000]])('takes the newest snapshot of an account, here from the %s one', async (_label, old, moved) => {
      await put('Test Main.json', main(old));
      await putMoved('Test Main.json', main(moved));
      expect(await read()).toEqual([['Test Main', 1791828003000]]);
    });

    it('still gives an account that was last played before the move', async () => {
      await put('Iron Tester.json', fixture('exporter-bank-unloaded'));
      await putMoved('Test Main.json', main(1791828000000));
      expect(await read()).toEqual([['Test Main', 1791828000000], ['Iron Tester', 1791824400000]]);
    });

    it('remembers files of one name in both, each by itself, and reads one that was moved again', async () => {
      const cache = new Map();
      await put('Test Main.json', main(1791828000000));
      await putMoved('Test Main.json', main(1791828003000));
      expect(await readExporterSnapshots(runeliteDir, { cache })).toMatchObject({ read: 2, snapshots: [{ timestamp: 1791828003000 }] });
      expect(await readExporterSnapshots(runeliteDir, { cache })).toMatchObject({ read: 0, snapshots: [{ timestamp: 1791828003000 }] });

      await rm(movedDir, { recursive: true });
      expect(await readExporterSnapshots(runeliteDir, { cache })).toMatchObject({ read: 0, snapshots: [{ timestamp: 1791828000000 }] });
      await rename(dir, movedDir);
      expect(await readExporterSnapshots(runeliteDir, { cache })).toMatchObject({ read: 1, snapshots: [{ timestamp: 1791828000000 }] });
      expect([...cache.keys()]).toEqual([path.join(movedDir, 'Test Main.json')]);

      await rm(movedDir, { recursive: true });
      expect(await readExporterSnapshots(runeliteDir, { cache })).toEqual({ snapshots: [], schemaError: null, read: 0 });
      expect(cache.size).toBe(0);
    });
  });

  // The five-second check looks at the folder far more often than the plugin writes to it. With
  // a cache the caller keeps, a file is read only when it changed.
  describe('with a cache', () => {
    const FIRST = Date.UTC(2026, 9, 14, 12, 0, 0);
    const fileOf = (name) => path.join(dir, name);
    // The modification time is set by hand: two writes within one tick of the file system's
    // clock would otherwise look like one.
    async function putAt(name, json, at, text = JSON.stringify(json)) {
      await writeFile(fileOf(name), text);
      await utimes(fileOf(name), new Date(at), new Date(at));
    }
    const logged = (more = {}) => ({ ...fixture('exporter-logged-in'), ...more });

    it('exporter: a file is read again only when its size or modification time changed', async () => {
      const cache = new Map();
      await putAt('Test Main.json', logged(), FIRST);

      const first = await readExporterSnapshots(runeliteDir, { cache });
      expect(first).toEqual({ snapshots: [parseExporterSnapshot(logged())], schemaError: null, read: 1 });
      const stamp = await stat(fileOf('Test Main.json'));
      expect([...cache]).toEqual([[fileOf('Test Main.json'), { mtimeMs: stamp.mtimeMs, size: stamp.size, parsed: parseExporterSnapshot(logged()) }]]);

      // Nothing changed: the snapshot is the one of the call before, and the file is left alone.
      const second = await readExporterSnapshots(runeliteDir, { cache });
      expect(second).toEqual({ ...first, read: 0 });

      // Proof that it is not read: other content under the same size and time stays unseen.
      const sameSize = logged({ timestamp: 1791828000001 });
      await putAt('Test Main.json', sameSize, FIRST);
      expect((await stat(fileOf('Test Main.json'))).size).toBe(stamp.size);
      expect(await readExporterSnapshots(runeliteDir, { cache })).toEqual({ ...first, read: 0 });

      // A newer modification time under the same size: read again.
      await putAt('Test Main.json', sameSize, FIRST + 3000);
      const third = await readExporterSnapshots(runeliteDir, { cache });
      expect(third.read).toBe(1);
      expect(third.snapshots.map((snapshot) => snapshot.timestamp)).toEqual([1791828000001]);
      expect(await readExporterSnapshots(runeliteDir, { cache })).toEqual({ ...third, read: 0 });

      // Another size under the same modification time: read again.
      await putAt('Test Main.json', logged({ timestamp: 1791828000002, world: 1302 }), FIRST + 3000);
      expect((await stat(fileOf('Test Main.json'))).size).not.toBe(stamp.size);
      const fourth = await readExporterSnapshots(runeliteDir, { cache });
      expect(fourth.read).toBe(1);
      expect(fourth.snapshots.map((snapshot) => snapshot.timestamp)).toEqual([1791828000002]);
      expect(cache.size).toBe(1);
    });

    it('exporter: only the file that changed is read, and the others still give their snapshot', async () => {
      const cache = new Map();
      await putAt('Test Main.json', logged(), FIRST);
      await putAt('latest.json', logged(), FIRST);
      await putAt('Iron Tester.json', fixture('exporter-bank-unloaded'), FIRST);
      expect((await readExporterSnapshots(runeliteDir, { cache })).read).toBe(3);

      await putAt('Iron Tester.json', { ...fixture('exporter-bank-unloaded'), timestamp: 1791828009000 }, FIRST + 9000);
      const next = await readExporterSnapshots(runeliteDir, { cache });

      expect(next.read).toBe(1);
      expect(next.snapshots.map((snapshot) => [snapshot.rsn, snapshot.timestamp])).toEqual([
        ['Iron Tester', 1791828009000],
        ['Test Main', 1791828000000],
      ]);
      expect([...cache.keys()].sort()).toEqual(['Iron Tester.json', 'Test Main.json', 'latest.json'].map(fileOf));
    });

    // The plugin replaces its files every few seconds. One that is read half written must not
    // count as seen, or the account would keep its old data until the next write.
    it('exporter: a file that could not be parsed is tried again on the next call', async () => {
      const cache = new Map();
      const text = JSON.stringify(logged());
      await putAt('Test Main.json', null, FIRST, text.slice(0, Math.floor(text.length / 2)));

      expect(await readExporterSnapshots(runeliteDir, { cache })).toEqual({ snapshots: [], schemaError: null, read: 1 });
      expect(cache.size).toBe(0);
      // Still half a file, under the same size and time: read again all the same.
      expect(await readExporterSnapshots(runeliteDir, { cache })).toEqual({ snapshots: [], schemaError: null, read: 1 });

      await putAt('Test Main.json', logged(), FIRST);
      const whole = await readExporterSnapshots(runeliteDir, { cache });
      expect(whole).toEqual({ snapshots: [parseExporterSnapshot(logged())], schemaError: null, read: 1 });
      expect(await readExporterSnapshots(runeliteDir, { cache })).toEqual({ ...whole, read: 0 });
    });

    it('exporter: a file that was read whole and is half written now is forgotten until it can be read again', async () => {
      const cache = new Map();
      await putAt('Test Main.json', logged(), FIRST);
      await readExporterSnapshots(runeliteDir, { cache });

      await putAt('Test Main.json', null, FIRST + 3000, '{"schemaVersion":"1.3.0","rsn":"Test Ma');
      expect(await readExporterSnapshots(runeliteDir, { cache })).toEqual({ snapshots: [], schemaError: null, read: 1 });
      expect(cache.size).toBe(0);

      // The write ends with the time and the size the first copy had: it is read, not remembered.
      await putAt('Test Main.json', logged({ timestamp: 1791828000003 }), FIRST);
      const { snapshots, read } = await readExporterSnapshots(runeliteDir, { cache });
      expect(read).toBe(1);
      expect(snapshots.map((snapshot) => snapshot.timestamp)).toEqual([1791828000003]);
    });

    it('exporter: an empty file and JSON that is not a snapshot are not remembered', async () => {
      const cache = new Map();
      await putAt('latest.json', null, FIRST, '');
      await putAt('other-tool.json', { version: 4, rsn: 'Test Main' }, FIRST);
      await mkdir(fileOf('backup.json'));

      for (const call of [1, 2]) {
        expect(await readExporterSnapshots(runeliteDir, { cache }), `call ${call}`).toEqual({ snapshots: [], schemaError: null, read: 2 });
        expect(cache.size).toBe(0);
      }
    });

    it('exporter: a file of an unsupported schema is reported on every call and read once', async () => {
      const cache = new Map();
      await putAt('latest.json', fixture('exporter-schema-2'), FIRST);
      await putAt('Iron Tester.json', fixture('exporter-bank-unloaded'), FIRST);
      const schemaError = 'Account Data Exporter schema 2.0.0 is not supported';

      const first = await readExporterSnapshots(runeliteDir, { cache });
      expect(first).toMatchObject({ schemaError, read: 2 });
      expect(first.snapshots.map((snapshot) => snapshot.rsn)).toEqual(['Iron Tester']);
      expect(await readExporterSnapshots(runeliteDir, { cache })).toEqual({ ...first, read: 0 });
    });

    it('exporter: a file that is gone is forgotten', async () => {
      const cache = new Map();
      await putAt('Test Main.json', logged(), FIRST);
      await putAt('Iron Tester.json', fixture('exporter-bank-unloaded'), FIRST);
      await readExporterSnapshots(runeliteDir, { cache });
      expect(cache.size).toBe(2);

      await rm(fileOf('Test Main.json'));
      const { snapshots, read } = await readExporterSnapshots(runeliteDir, { cache });
      expect(snapshots.map((snapshot) => snapshot.rsn)).toEqual(['Iron Tester']);
      expect(read).toBe(0);
      expect([...cache.keys()]).toEqual([fileOf('Iron Tester.json')]);

      // Written again with the time and the size it had: a new file, read as one.
      await putAt('Test Main.json', logged(), FIRST);
      expect((await readExporterSnapshots(runeliteDir, { cache })).read).toBe(1);

      // The folder itself is gone: nothing of it is remembered.
      await rm(dir, { recursive: true });
      expect(await readExporterSnapshots(runeliteDir, { cache })).toEqual({ snapshots: [], schemaError: null, read: 0 });
      expect(cache.size).toBe(0);
    });

    it('exporter: without a cache every file is read', async () => {
      await putAt('Test Main.json', logged(), FIRST);
      await putAt('latest.json', logged(), FIRST);
      await putAt('notes.txt', logged(), FIRST);

      for (const options of [undefined, {}, { cache: null }, { cache: undefined }, { cache: {} }]) {
        const first = await readExporterSnapshots(runeliteDir, options);
        const second = await readExporterSnapshots(runeliteDir, options);
        expect(first, JSON.stringify(options)).toEqual({ snapshots: [parseExporterSnapshot(logged())], schemaError: null, read: 2 });
        expect(second, JSON.stringify(options)).toEqual(first);
      }
    });

    it('exporter: a snapshot taken from the cache is the one that was parsed', async () => {
      const cache = new Map();
      await putAt('Test Main.json', logged(), FIRST);
      const first = await readExporterSnapshots(runeliteDir, { cache });
      const copy = structuredClone(first.snapshots);

      const second = await readExporterSnapshots(runeliteDir, { cache });

      expect(second.snapshots).toEqual(copy);
      expect(second.snapshots[0]).toBe(first.snapshots[0]);
    });
  });

  it('leaves the folder exactly as it found it', async () => {
    await put('latest.json', fixture('exporter-logged-in'));
    await put('Test Main.json', fixture('exporter-logged-in'));
    const before = await stat(path.join(dir, 'latest.json'));

    await readExporterSnapshots(runeliteDir);

    expect((await readdir(dir)).sort()).toEqual(['Test Main.json', 'latest.json']);
    const after = await stat(path.join(dir, 'latest.json'));
    expect(after.mtimeMs).toBe(before.mtimeMs);
    expect(after.size).toBe(before.size);
  });
});
