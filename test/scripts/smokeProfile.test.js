// The seeded smoke profile (scripts/smoke-profile.mjs) and the cache seeding it shares with the
// dry run (scripts/data/seed-cache.mjs). Both are run here on the test fixtures and into temp
// folders; the saved wiki data, which the dry run seeds from, is read by no test.
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { datasetValues, writeDatasetCache } from '../../scripts/data/seed-cache.mjs';
import { buildSmokeProfile, fixtureRaw, testAccount } from '../../scripts/smoke-profile.mjs';
import { passVerdict, smokeSummary } from '../../scripts/smoke.mjs';
import { createCache } from '../../src/main/cache.js';
import { createEngines } from '../../src/main/engines.js';
import { createHttp } from '../../src/main/http.js';
import { createSettings } from '../../src/main/settings.js';
import { createAccountStore } from '../../src/main/sync/accountStore.js';
import { DATASETS, createDatasets } from '../../src/main/wiki/index.js';
import { sectionValue } from '../../src/shared/account.js';
import { SKILL_KEYS } from '../../src/shared/skills.js';
import * as fx from '../shared/setup/data.js';

const TEN = Object.keys(DATASETS);
const FETCHED_AT = fx.FIXTURE_NOW;

let dir;

beforeEach(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), 'gearscape-seed-test-'));
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

const readJsonFile = async (...parts) => JSON.parse(await readFile(path.join(dir, ...parts), 'utf8'));

describe('seed cache', () => {
  it('builds the ten dataset values from the fixtures', async () => {
    const values = await datasetValues(fixtureRaw(), { slices: true, now: FETCHED_AT });

    expect(Object.keys(values)).toEqual(TEN);
    expect(TEN).toHaveLength(10);

    // Each value is what the app holds after a download of the same answers.
    expect(values.equipment).toEqual(fx.equipment());
    expect(values.aliases).toEqual(fx.aliases());
    expect(values.mapping).toEqual(fx.mapping());
    expect(values.prices).toEqual(fx.prices());
    expect(values['item-index'].rows).toEqual(fx.itemRows());
    expect(values['item-index'].stats.raw).toBe(fx.rawItemRows().length);
    expect(values.monsters).toEqual({ rows: fx.monsterRows(), categories: fx.slayerCategories(), attributesFrom: 'bucket' });
    expect(values['boss-pages'].boss.content).toBe(fx.bossWikitext());
    expect(values['boss-pages'].ladder.content).toBe(fx.ladderWikitext());
    expect(values['money-making']).toEqual(Object.fromEntries(fx.rawMoneyMaking().map((row) => [row.page_name, Number(row.value)])));
    expect(values['combat-achievements']).toEqual({ tasks: fx.rawCombatAchievements().map(({ name, tier, monster }) => ({ name, tier, monster })) });

    // The gear pages are pairs that line up, checked at the time given.
    const gear = values['gear-tables'];
    expect(gear.order).toEqual([...new Set(fx.rawBucketRows().map((row) => row.page_name))]);
    expect([...gear.order].sort()).toEqual([...fx.GOLDEN].sort());
    for (const title of fx.GOLDEN) {
      expect(gear.pages[title], title).toEqual({ ...fx.pageEntry(title), checkedAt: FETCHED_AT });
      expect(gear.pages[title].aligned, title).toBe(true);
    }
  });

  it('writes one { fetchedAt, value } file per dataset', async () => {
    const values = await datasetValues(fixtureRaw(), { slices: true, now: FETCHED_AT });

    expect(await writeDatasetCache(dir, values, FETCHED_AT)).toEqual(TEN);

    expect((await readdir(dir)).sort()).toEqual(TEN.map((name) => `${name}.json`).sort());
    for (const name of TEN) {
      const file = await readJsonFile(`${name}.json`);
      expect(Object.keys(file).sort(), name).toEqual(['fetchedAt', 'value']);
      expect(file.fetchedAt, name).toBe(FETCHED_AT);
      // What the app's cache reads back is the value that went in.
      expect((await createCache(dir).get(name)).value, name).toEqual(JSON.parse(JSON.stringify(values[name])));
    }
  });

  it('applies the limits of the loaders unless the data are slices', async () => {
    // The mapping is the first dataset of the registry, and the slice is far below its minimum.
    await expect(datasetValues(fixtureRaw())).rejects.toThrow(/^item mapping: \d+ usable rows, expected at least 3000$/);
  });

  it('refuses slices a loader cannot read, with the message of the loader', async () => {
    // Without a minimum count the item index still needs the three items it knows by id.
    const raw = { ...fixtureRaw(), itemRows: fx.rawItemRows().filter((row) => row.item_name !== 'Shark') };

    await expect(datasetValues(raw, { slices: true })).rejects.toThrow('oldschool.runescape.wiki sent item rows without Shark as item 385');
  });

  it('fails for a dataset the data hold nothing of', async () => {
    const raw = { ...fixtureRaw(), moneyMaking: undefined };

    await expect(datasetValues(raw, { slices: true })).rejects.toThrow('the saved data has no rows of the bucket asked for (money_making_guide)');
  });

  it('takes the attributes of the monsters from the calculator rows when the bucket rows have none', async () => {
    const monsterRows = fx.rawMonsterRows().map(({ attribute, ...row }) => row);
    const dpsMonsters = [{ name: 'Vorkath', version: 'Post-quest', attributes: ['dragon', 'undead'] }];

    const withCalculator = (await datasetValues({ ...fixtureRaw(), monsterRows, dpsMonsters }, { slices: true })).monsters;
    expect(withCalculator.attributesFrom).toBe('dpsCalc');
    expect(withCalculator.rows.find((row) => row.sub === 'Vorkath#Post-quest').attributes).toEqual(['dragon', 'undead']);
    expect(withCalculator.rows.find((row) => row.page === 'Zulrah').attributes).toBeNull();

    // Without the calculator's file nothing is known, and nothing is asked for in its place.
    const without = (await datasetValues({ ...fixtureRaw(), monsterRows }, { slices: true })).monsters;
    expect(without.attributesFrom).toBeNull();
    expect(without.rows.every((row) => row.attributes === null)).toBe(true);
  });

  it('touches no network', async () => {
    const network = vi.spyOn(globalThis, 'fetch');

    await datasetValues(fixtureRaw(), { slices: true });

    expect(network).not.toHaveBeenCalled();
    network.mockRestore();
  });
});

describe('testAccount', () => {
  it('is "Test Main" with the bank asked for, its levels, the quests and no Slayer task', () => {
    const partial = testAccount('mid', FETCHED_AT);

    expect(partial).toMatchObject({ rsn: 'Test Main', mode: 'main', modeSource: 'exporter' });
    expect(Object.keys(partial.sections).sort()).toEqual(['bank', 'quests', 'skills', 'slayer']);
    for (const section of Object.values(partial.sections)) expect(section).toMatchObject({ at: FETCHED_AT, source: 'exporter' });

    expect(partial.sections.bank.value.items).toEqual(fx.bank('mid'));
    expect(Object.keys(partial.sections.skills.value)).toEqual([...SKILL_KEYS]);
    // "80 melee stats, 85 Ranged, 80 Magic, 70 Prayer, 80 Slayer" (banks.json, mid).
    expect(partial.sections.skills.value).toMatchObject({
      attack: { level: 80 }, strength: { level: 80 }, defence: { level: 80 }, ranged: { level: 85 }, magic: { level: 80 }, prayer: { level: 70 }, slayer: { level: 80 },
    });
    expect(partial.sections.skills.value.ranged).toEqual({ level: 85, xp: 3258594, rank: null });

    const quests = partial.sections.quests.value;
    // The list of the fixtures names one page eleven times; a quest stands once.
    expect(Object.keys(quests)).toEqual([...new Set(fx.questNames())]);
    expect(Object.values(quests).filter((state) => state !== 'FINISHED')).toEqual(['NOT_STARTED']);
    expect(quests['Desert Treasure II - The Fallen Empire']).toBe('NOT_STARTED');
    expect(partial.sections.slayer.value).toMatchObject({ task: null, bossName: null });
  });

  it('knows the four banks and no other', () => {
    expect(testAccount('early', 1).sections.skills.value.slayer.level).toBe(30);
    expect(testAccount('late', 1).sections.skills.value.slayer.level).toBe(99);
    expect(testAccount('edge', 1).sections.bank.value.items).toEqual(fx.bank('edge'));
    expect(() => testAccount('rich', 1)).toThrow('no bank "rich"');
  });
});

describe('smoke profile', () => {
  it('writes the ten datasets, one account and the settings', async () => {
    const before = Date.now();
    const made = await buildSmokeProfile(dir);

    expect(made).toEqual({ accountId: 'rsn:test main', datasets: TEN });
    expect((await readdir(dir)).sort()).toEqual(['accounts', 'settings.json', 'wiki-cache']);

    expect((await readdir(path.join(dir, 'wiki-cache'))).sort()).toEqual(TEN.map((name) => `${name}.json`).sort());
    for (const name of TEN) {
      const file = await readJsonFile('wiki-cache', `${name}.json`);
      expect(Object.keys(file).sort(), name).toEqual(['fetchedAt', 'value']);
      expect(file.fetchedAt, name).toBeGreaterThanOrEqual(before);
    }

    // One account file, which the app's own store reads back.
    expect(await readdir(path.join(dir, 'accounts'))).toHaveLength(1);
    const store = createAccountStore(path.join(dir, 'accounts'));
    await store.load();
    const [account] = store.list();
    expect(store.list()).toHaveLength(1);
    expect(account).toMatchObject({ id: 'rsn:test main', rsn: 'Test Main', mode: 'main' });
    expect(sectionValue(account, 'bank').items).toEqual(fx.bank('mid'));
    expect(Object.keys(account.sections).sort()).toEqual(['bank', 'quests', 'skills', 'slayer']);

    // The settings select it, and are settings the app accepts as they are.
    const settings = createSettings(path.join(dir, 'settings.json'));
    expect((await settings.load()).selectedAccountId).toBe('rsn:test main');
    expect(await readJsonFile('settings.json')).toEqual(settings.get());
  });

  it('the engines find a boss with a setup in it', async () => {
    const { accountId } = await buildSmokeProfile(dir);

    // The app's own stores over the written folder, and a network that is not there.
    const fetchImpl = vi.fn(async () => {
      throw new Error('the network is switched off');
    });
    const datasets = createDatasets({
      http: createHttp({ fetchImpl, userAgent: 'GearScape/test' }),
      cache: createCache(path.join(dir, 'wiki-cache')),
    });
    const store = createAccountStore(path.join(dir, 'accounts'));
    await store.load();
    const settings = createSettings(path.join(dir, 'settings.json'));
    await settings.load();
    const engines = createEngines({ datasets, store, settings, tables: fx.tables() });

    const list = await engines.bosses(accountId);
    expect(list.rows).toHaveLength(71);
    expect(list.errors).toBe(0);
    expect(list.missing).toEqual([]);
    expect(list.bank).toMatchObject({ known: true, source: 'exporter' });
    expect(list.rows.some((row) => row.hasSetup)).toBe(true);
    // The open quest locks a boss, so the list of the smoke run shows every kind of row.
    expect(new Set(list.rows.map((row) => row.state))).toEqual(new Set(['ready', 'caution', 'unknown', 'locked']));

    expect(await engines.selfCheck(accountId)).toEqual([]);
    // Every dataset was fresh in the cache: nothing was asked for.
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

// How scripts/smoke.mjs reads the output of a pass and sums the two passes up.
describe('smoke script', () => {
  it('finds the verdict line of the app in its output', () => {
    expect(passVerdict('SMOKE OK (images 12, outbound 0)')).toBe('SMOKE OK (images 12, outbound 0)');
    expect(passVerdict('  SMOKE OK (images 0, outbound 0)  ')).toBe('SMOKE OK (images 0, outbound 0)');
    expect(passVerdict('SMOKE OK')).toBe('SMOKE OK');
    expect(passVerdict('SMOKE FAIL: no item icon was asked for')).toBe('SMOKE FAIL: no item icon was asked for');
    expect(passVerdict('App threw an error during load')).toBe('SMOKE FAIL: the main process threw while loading');
  });

  it('takes no other line for a verdict', () => {
    expect(passVerdict('webpack compiled successfully')).toBeNull();
    expect(passVerdict('SMOKE OKAY')).toBeNull();
    expect(passVerdict('the run printed SMOKE OK (images 1, outbound 0)')).toBeNull();
    expect(passVerdict('[fresh] SMOKE OK (images 0, outbound 0)')).toBeNull();
    expect(passVerdict('')).toBeNull();
  });

  it('is SMOKE OK only when both passes are', () => {
    const fresh = { name: 'fresh', verdict: 'SMOKE OK (images 0, outbound 0)' };
    const seeded = { name: 'seeded', verdict: 'SMOKE OK (images 31, outbound 0)' };
    const failed = { name: 'seeded', verdict: 'SMOKE FAIL: no item icon was asked for' };

    expect(smokeSummary([fresh, seeded])).toBe('SMOKE OK');
    expect(smokeSummary([fresh, failed])).toBe('SMOKE FAIL: [seeded] no item icon was asked for');
    expect(smokeSummary([{ name: 'fresh', verdict: 'SMOKE FAIL: console error: x' }, failed])).toBe(
      'SMOKE FAIL: [fresh] console error: x; [seeded] no item icon was asked for',
    );
    // Without a pass nothing was proven.
    expect(smokeSummary([])).toBe('SMOKE FAIL: no pass was run');
  });
});
