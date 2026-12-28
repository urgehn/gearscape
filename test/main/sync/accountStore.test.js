import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readJson, writeJsonAtomic } from '../../../src/main/jsonFile.js';
import { emptyPlaystyle } from '../../../src/shared/playstyle/model.js';
import { emptyTrading } from '../../../src/shared/trading/model.js';
import { createAccountStore } from '../../../src/main/sync/accountStore.js';

// The store's file functions are wrapped in spies so tests can count, delay or fail disk
// access. Unless a test says otherwise they are the real functions working in a temp folder.
vi.mock('../../../src/main/jsonFile.js', async (importOriginal) => {
  const real = await importOriginal();
  return { ...real, readJson: vi.fn(real.readJson), writeJsonAtomic: vi.fn(real.writeJsonAtomic) };
});

const HOUR = 60 * 60 * 1000;
const T0 = Date.UTC(2026, 9, 12, 12, 0, 0);
const HASH = '4821973650127784531';
const NEGATIVE_HASH = '-7719305526684410289';

const section = (source, at, value) => ({ value, at, source });
const skills = (attack) => ({ attack: { level: attack, xp: null, rank: null } });
const items = (...ids) => ({ items: ids.map((id) => ({ id, qty: 1 })) });
// The manual fields of the Setup Advisor, as an account has them before the user chose anything.
const NO_CHOICES = { unusable: [], variantChoice: {}, slayerVariant: {}, focus: null, playstyle: emptyPlaystyle(), trading: emptyTrading() };

let dir;
let clock;
let store;

const newStore = (options = {}) => createAccountStore(dir, { now: () => clock, ...options });
const readAccountFile = async (name) => JSON.parse(await readFile(path.join(dir, name), 'utf8'));
const jsonFiles = async () => (await readdir(dir)).filter((name) => name.endsWith('.json')).sort();

beforeEach(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), 'gearscape-accounts-'));
  clock = T0;
  store = newStore();
  await store.load();
});

afterEach(async () => {
  // back to the pass-through implementations given to vi.fn above
  vi.mocked(readJson).mockReset();
  vi.mocked(writeJsonAtomic).mockReset();
  vi.restoreAllMocks();
  await rm(dir, { recursive: true, force: true });
});

describe('load', () => {
  it('starts empty when the folder does not exist yet', async () => {
    const missing = createAccountStore(path.join(dir, 'not-created-yet'));
    await expect(missing.load()).resolves.toBeUndefined();
    expect(missing.list()).toEqual([]);
  });

  it('skips corrupt files and files that do not hold an account', async () => {
    await store.apply({ rsn: 'Test Main', sections: { skills: section('hiscores', T0, skills(70)) } });
    await writeFile(path.join(dir, 'rsn_truncated.json'), '{"id":"rsn:truncated","rsn":"Trunc');
    await writeFile(path.join(dir, 'rsn_empty.json'), '');
    await writeFile(path.join(dir, 'list.json'), '[1,2,3]');
    await writeFile(path.join(dir, 'no-id.json'), '{"rsn":"Nobody","sections":{}}');
    await writeFile(path.join(dir, 'notes.txt'), 'not json at all');
    await mkdir(path.join(dir, 'folder.json'));

    const second = newStore();
    await second.load();

    expect(second.list().map((account) => account.id)).toEqual(['rsn:test main']);
  });

  it('skips a file that cannot be read and still loads the others', async () => {
    await store.apply({ rsn: 'Test Main', sections: { skills: section('hiscores', T0, skills(70)) } });
    await store.apply({ rsn: 'Iron Tester', sections: { skills: section('hiscores', T0, skills(40)) } });
    const { readJson: realRead } = await vi.importActual('../../../src/main/jsonFile.js');
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(readJson).mockImplementation(async (file) => {
      if (path.basename(file) === 'rsn_iron_tester.json') {
        throw Object.assign(new Error('resource busy or locked'), { code: 'EBUSY' });
      }
      return realRead(file);
    });

    const second = newStore();
    await second.load();

    expect(second.list().map((account) => account.id)).toEqual(['rsn:test main']);
    expect(logged).toHaveBeenCalledTimes(1);
    // the log names the fault, not the file content
    expect(logged.mock.calls[0]).toEqual(['Could not read an account file:', 'EBUSY']);
  });

  it('builds the map from the id stored in each file, not from the file name', async () => {
    const stored = {
      id: HASH,
      rsn: 'Test Main',
      mode: 'ironman',
      modeSource: 'exporter',
      sections: { bank: section('exporter', T0, items(4151)) },
      manual: { owned: [11802], unlocks: {}, quests: {}, ...NO_CHOICES },
      revision: 7,
      updatedAt: T0,
    };
    await writeFile(path.join(dir, 'renamed-by-hand.json'), JSON.stringify(stored));

    const second = newStore();
    await second.load();

    expect(second.get(HASH)).toEqual(stored);
    expect(second.get('renamed-by-hand')).toBeNull();
  });

  // Stage 1 wrote accounts with three manual fields. Such a file must load as it is, with what it
  // holds kept and the fields it does not know added.
  it('an account file from stage 1 is revived with the new fields', async () => {
    const stageOne = {
      id: HASH,
      rsn: 'Test Main',
      mode: 'main',
      modeSource: 'exporter',
      sections: {
        bank: section('exporter', T0, items(4151)),
        slayer: section('exporter', T0, { task: 'Abyssal demons', amount: 87, initialAmount: 150, location: null, points: 221, streak: 154 }),
      },
      manual: { owned: [11802], unlocks: { piety: true }, quests: { 'Dragon Slayer I': 'FINISHED' } },
      revision: 12,
      updatedAt: T0,
    };
    await writeFile(path.join(dir, `${HASH}.json`), JSON.stringify(stageOne));

    const second = newStore();
    await second.load();

    expect(second.get(HASH)).toEqual({
      ...stageOne,
      manual: { ...stageOne.manual, unusable: [], variantChoice: {}, slayerVariant: {}, focus: null, playstyle: emptyPlaystyle(), trading: emptyTrading() },
    });
    // The next change of a manual field leaves the other new fields in place.
    const changed = await second.setManual(HASH, { unusable: [4151] });
    expect(changed.manual).toEqual({ ...stageOne.manual, unusable: [4151], variantChoice: {}, slayerVariant: {}, focus: null, playstyle: emptyPlaystyle(), trading: emptyTrading() });
  });

  it('revives the new manual fields a file holds and drops what is malformed in them', async () => {
    const stored = {
      id: HASH,
      rsn: 'Test Main',
      sections: {},
      manual: {
        owned: [],
        unlocks: {},
        quests: {},
        unusable: [11865, 'x', 4151],
        variantChoice: { 'boss:vorkath': 'Vorkath/Ranged', 'boss:zulrah': 7 },
        slayerVariant: 'generic',
      },
      revision: 2,
      updatedAt: T0,
    };
    await writeFile(path.join(dir, `${HASH}.json`), JSON.stringify(stored));

    const second = newStore();
    await second.load();

    expect(second.get(HASH).manual).toEqual({
      owned: [],
      unlocks: {},
      quests: {},
      unusable: [4151, 11865],
      variantChoice: { 'boss:vorkath': 'Vorkath/Ranged' },
      slayerVariant: {},
      focus: null,
      playstyle: emptyPlaystyle(),
      trading: emptyTrading(),
    });
  });

  it('fills in what an incomplete account file lacks', async () => {
    await writeFile(
      path.join(dir, 'old.json'),
      JSON.stringify({ id: 'rsn:iron tester', rsn: 'Iron Tester', sections: { bank: { value: null }, skills: 7 } }),
    );

    const second = newStore();
    await second.load();

    expect(second.get('rsn:iron tester')).toEqual({
      id: 'rsn:iron tester',
      rsn: 'Iron Tester',
      mode: 'unknown',
      modeSource: null,
      sections: {},
      manual: { owned: [], unlocks: {}, quests: {}, ...NO_CHOICES },
      revision: 0,
      updatedAt: 0,
    });
  });

  it('keeps the higher revision when two files hold the same id', async () => {
    const base = { id: HASH, rsn: 'Test Main', sections: {}, manual: { owned: [], unlocks: {}, quests: {} } };
    await writeFile(path.join(dir, 'a-copy.json'), JSON.stringify({ ...base, revision: 9, updatedAt: T0 }));
    await writeFile(path.join(dir, `${HASH}.json`), JSON.stringify({ ...base, revision: 4, updatedAt: T0 - HOUR }));
    await writeFile(path.join(dir, 'z-copy.json'), JSON.stringify({ ...base, revision: 2, updatedAt: T0 - 2 * HOUR }));

    const second = newStore();
    await second.load();

    expect(second.list()).toHaveLength(1);
    expect(second.get(HASH).revision).toBe(9);
  });
});

describe('resolveId', () => {
  it('returns the accountHash, whether that account exists or not', async () => {
    await store.apply({ accountHash: HASH, rsn: 'Test Main', sections: {} });

    expect(store.resolveId({ accountHash: HASH, rsn: 'Renamed Since' })).toBe(HASH);
    expect(store.resolveId({ accountHash: NEGATIVE_HASH, rsn: 'Test Main' })).toBe(NEGATIVE_HASH);
    expect(store.resolveId({ accountHash: NEGATIVE_HASH })).toBe(NEGATIVE_HASH);
  });

  it('finds an existing account by name when no hash is given', async () => {
    await store.apply({ accountHash: HASH, rsn: 'Test Main', sections: {} });

    expect(store.resolveId({ rsn: 'test_main' })).toBe(HASH);
    expect(store.resolveId({ accountHash: null, rsn: 'TEST-MAIN' })).toBe(HASH);
  });

  it('makes an rsn: id from the normalised name for an unknown player', () => {
    expect(store.resolveId({ rsn: 'Iron_Tester' })).toBe('rsn:iron tester');
  });

  it('throws a TypeError when neither a hash nor a name identifies the account', () => {
    expect(() => store.resolveId({})).toThrow(TypeError);
    expect(() => store.resolveId({ accountHash: '', rsn: '  ' })).toThrow(TypeError);
    expect(() => store.resolveId({ accountHash: 4821973650127784531 })).toThrow(TypeError);
  });
});

describe('apply', () => {
  it('rejects with a TypeError when the partial names no account', async () => {
    await expect(store.apply({ sections: { skills: section('hiscores', T0, skills(70)) } })).rejects.toThrow(TypeError);
    await expect(store.apply(undefined)).rejects.toThrow(TypeError);
    expect(store.list()).toEqual([]);
    expect(await jsonFiles()).toEqual([]);
  });

  it('creates an account for a new name and writes it under an encoded file name', async () => {
    const result = await store.apply({
      rsn: 'Test Main',
      sections: { skills: section('hiscores', T0 - 5, skills(70)) },
    });

    expect(result).toEqual({
      changed: true,
      account: {
        id: 'rsn:test main',
        rsn: 'Test Main',
        mode: 'unknown',
        modeSource: null,
        sections: { skills: section('hiscores', T0 - 5, skills(70)) },
        manual: { owned: [], unlocks: {}, quests: {}, ...NO_CHOICES },
        revision: 1,
        updatedAt: T0,
      },
    });
    expect(store.get('rsn:test main')).toEqual(result.account);
    expect(await jsonFiles()).toEqual(['rsn_test_main.json']);
    expect(await readAccountFile('rsn_test_main.json')).toEqual(result.account);
  });

  it('uses the accountHash as id and file name, including a leading minus', async () => {
    const result = await store.apply({ accountHash: NEGATIVE_HASH, rsn: 'Iron Tester', sections: {} });

    expect(result.account.id).toBe(NEGATIVE_HASH);
    expect(result.account.rsn).toBe('Iron Tester');
    expect(await jsonFiles()).toEqual([`${NEGATIVE_HASH}.json`]);
  });

  it('counts creating an account as a change even when the partial carries no data', async () => {
    const result = await store.apply({ accountHash: HASH, sections: {} });

    expect(result.changed).toBe(true);
    expect(result.account.revision).toBe(1);
    expect(result.account.rsn).toBe('');
    expect(await jsonFiles()).toEqual([`${HASH}.json`]);
  });

  it('review focus 4: five spellings from three sources end up in one account', async () => {
    const spellings = ['Test_Main', 'test main', 'TEST-MAIN', 'Test\u00a0Main', '  test   main '];

    // hiscores lookup typed with an underscore, Quest Helper data read without an account
    // hash, and the exporter reporting the in-game name with a non-breaking space
    await store.apply({ rsn: spellings[0], sections: { skills: section('hiscores', T0, skills(70)) } });
    await store.apply({ rsn: spellings[1], sections: { bank: section('questhelper', T0, items(4151)) } });
    await store.apply({
      rsn: spellings[3],
      mode: 'main',
      modeSource: 'exporter',
      sections: { equipment: section('exporter', T0, items(1215)) },
    });

    expect(store.list()).toHaveLength(1);
    const [account] = store.list();
    expect(account.id).toBe('rsn:test main');
    expect(account.rsn).toBe('Test Main');
    expect(Object.keys(account.sections).sort()).toEqual(['bank', 'equipment', 'skills']);
    for (const spelling of spellings) {
      expect(store.resolveId({ rsn: spelling })).toBe('rsn:test main');
      expect(store.findByRsn(spelling)).toBe(account);
    }
    expect(await jsonFiles()).toEqual(['rsn_test_main.json']);
  });

  it('review focus 4: the spellings still meet once RuneLite supplies the account hash', async () => {
    await store.apply({ rsn: 'Test_Main', sections: { skills: section('hiscores', T0, skills(70)) } });
    await store.apply({
      accountHash: HASH,
      rsn: 'Test Main',
      sections: { bank: section('questhelper', T0, items(4151)) },
    });
    await store.apply({ rsn: 'Test\u00a0Main', sections: { equipment: section('exporter', T0, items(1215)) } });
    await store.apply({ rsn: 'TEST-MAIN', sections: { activities: section('hiscores', T0, { Zulrah: 12 }) } });

    expect(store.list()).toHaveLength(1);
    expect(store.list()[0].id).toBe(HASH);
    expect(Object.keys(store.get(HASH).sections).sort()).toEqual(['activities', 'bank', 'equipment', 'skills']);
    expect(await jsonFiles()).toEqual([`${HASH}.json`]);
  });

  it('review focus 2: an exporter snapshot with an unloaded bank leaves the known bank alone', async () => {
    await store.apply({ rsn: 'Test Main', sections: { bank: section('exporter', T0 - HOUR, items(4151, 11802)) } });

    // loaded: false makes the exporter adapter leave the bank section out of its partial
    const result = await store.apply({
      rsn: 'Test Main',
      mode: 'main',
      modeSource: 'exporter',
      sections: { skills: section('exporter', T0, skills(80)), inventory: section('exporter', T0, items(385)) },
    });

    expect(result.changed).toBe(true);
    expect(result.account.sections.bank).toEqual(section('exporter', T0 - HOUR, items(4151, 11802)));
    expect((await readAccountFile('rsn_test_main.json')).sections.bank).toEqual(
      section('exporter', T0 - HOUR, items(4151, 11802)),
    );
  });

  it('review focus 2: data lands on the account named in the partial', async () => {
    await store.apply({
      accountHash: HASH,
      rsn: 'Test Main',
      sections: { bank: section('exporter', T0, items(4151)) },
    });
    await store.apply({ rsn: 'Iron Tester', sections: { skills: section('hiscores', T0, skills(40)) } });
    const mainBefore = store.get(HASH);

    await store.apply({ rsn: 'Iron Tester', sections: { bank: section('exporter', T0, items(1215)) } });

    expect(store.get(HASH)).toBe(mainBefore);
    expect(store.get('rsn:iron tester').sections.bank.value).toEqual(items(1215));
  });

  it('applies the section preference rules of the shared merge', async () => {
    await store.apply({ rsn: 'Test Main', sections: { skills: section('exporter', T0 - HOUR, skills(75)) } });

    const result = await store.apply({ rsn: 'Test Main', sections: { skills: section('hiscores', T0, skills(74)) } });

    expect(result.changed).toBe(false);
    expect(store.get('rsn:test main').sections.skills.source).toBe('exporter');
  });

  it('does not write or raise the revision when nothing changed', async () => {
    const partial = { rsn: 'Test Main', sections: { skills: section('hiscores', T0, skills(70)) } };
    const first = await store.apply(partial);
    const writes = vi.mocked(writeJsonAtomic).mock.calls.length;
    clock = T0 + HOUR;

    const second = await store.apply(structuredClone(partial));

    expect(second.changed).toBe(false);
    expect(second.account).toBe(first.account);
    expect(second.account.revision).toBe(1);
    expect(vi.mocked(writeJsonAtomic).mock.calls.length).toBe(writes);
  });

  it('raises the revision by one for every change', async () => {
    await store.apply({ rsn: 'Test Main', sections: { skills: section('hiscores', T0, skills(70)) } });
    clock = T0 + HOUR;
    const result = await store.apply({
      rsn: 'Test Main',
      sections: { skills: section('hiscores', clock, skills(71)) },
    });

    expect(result.account.revision).toBe(2);
    expect(result.account.updatedAt).toBe(T0 + HOUR);
  });
});

describe('merging an rsn: account into its hash account', () => {
  async function seedRsnAccount() {
    await store.apply({
      rsn: 'Test_Main',
      mode: 'ironman',
      modeSource: 'hiscores',
      sections: {
        skills: section('hiscores', T0 - HOUR, skills(70)),
        activities: section('hiscores', T0 - HOUR, { Zulrah: 12 }),
      },
    });
    await store.setManual('rsn:test main', {
      owned: [4151, 11802],
      quests: { 'Dragon Slayer I': 'FINISHED', 'Monkey Madness I': 'IN_PROGRESS' },
    });
    // The marks of "I have this" go in through setUnlock alone.
    await store.setUnlock('rsn:test main', 'travel:poh:jewellery-box', true);
    await store.setUnlock('rsn:test main', 'travel:mountain-guide', true);
  }

  it('moves sections, mode and manual entries to a new hash account and deletes the rsn: file', async () => {
    await seedRsnAccount();
    expect(await jsonFiles()).toEqual(['rsn_test_main.json']);
    clock = T0 + 1000;

    const result = await store.apply({
      accountHash: HASH,
      rsn: 'Test Main',
      sections: { bank: section('questhelper', T0, items(4151)) },
    });

    expect(result.changed).toBe(true);
    expect(result.absorbedId).toBe('rsn:test main');
    expect(result.account).toEqual({
      id: HASH,
      rsn: 'Test Main',
      mode: 'ironman',
      modeSource: 'hiscores',
      sections: {
        skills: section('hiscores', T0 - HOUR, skills(70)),
        activities: section('hiscores', T0 - HOUR, { Zulrah: 12 }),
        bank: section('questhelper', T0, items(4151)),
      },
      manual: {
        owned: [4151, 11802],
        unlocks: { 'travel:poh:jewellery-box': true, 'travel:mountain-guide': true },
        quests: { 'Dragon Slayer I': 'FINISHED', 'Monkey Madness I': 'IN_PROGRESS' },
        ...NO_CHOICES,
      },
      revision: 1,
      updatedAt: T0 + 1000,
    });
    expect(store.get('rsn:test main')).toBeNull();
    expect(store.list().map((account) => account.id)).toEqual([HASH]);
    expect(await jsonFiles()).toEqual([`${HASH}.json`]);
    expect(await readAccountFile(`${HASH}.json`)).toEqual(result.account);
  });

  it('folds into an existing hash account by section preference, with the hash account winning ties', async () => {
    await store.apply({
      accountHash: HASH,
      mode: 'main',
      modeSource: 'exporter',
      sections: { skills: section('exporter', T0 - 2 * HOUR, skills(75)) },
    });
    await store.setManual(HASH, {
      owned: [11802, 6570],
      quests: { 'Dragon Slayer I': 'IN_PROGRESS' },
    });
    await store.setUnlock(HASH, 'travel:poh:jewellery-box', true);
    await store.setUnlock(HASH, 'travel:poh:portal@barrows', true);
    await seedRsnAccount();
    expect(store.list()).toHaveLength(2);

    const result = await store.apply({ accountHash: HASH, rsn: 'Test Main', sections: {} });
    const merged = result.account;

    // fresh exporter skills beat the newer hiscores skills of the rsn: account
    expect(merged.sections.skills).toEqual(section('exporter', T0 - 2 * HOUR, skills(75)));
    expect(merged.sections.activities).toEqual(section('hiscores', T0 - HOUR, { Zulrah: 12 }));
    expect(merged.mode).toBe('main');
    expect(merged.modeSource).toBe('exporter');
    // The marks of both, each once; a mark is true wherever it stands.
    expect(merged.manual).toEqual({
      owned: [4151, 6570, 11802],
      unlocks: { 'travel:mountain-guide': true, 'travel:poh:jewellery-box': true, 'travel:poh:portal@barrows': true },
      quests: { 'Dragon Slayer I': 'IN_PROGRESS', 'Monkey Madness I': 'IN_PROGRESS' },
      ...NO_CHOICES,
    });
    // The hash account's own revision 4 (its apply, its setManual and two marks) and the merge.
    expect(merged.revision).toBe(5);
    expect(store.list().map((account) => account.id)).toEqual([HASH]);
    expect(await jsonFiles()).toEqual([`${HASH}.json`]);
  });

  it('unions unusable and keeps the hash account\'s variant choices', async () => {
    await store.apply({ accountHash: HASH, sections: { skills: section('exporter', T0 - 2 * HOUR, skills(75)) } });
    await store.setManual(HASH, {
      unusable: [11865, 4151],
      variantChoice: { 'boss:vorkath': 'Vorkath/Ranged', 'boss:zulrah': 'Zulrah/Magic' },
      slayerVariant: { 'abyssal demons': 'generic' },
    });
    await seedRsnAccount();
    await store.setManual('rsn:test main', {
      unusable: [4151, 12006],
      variantChoice: { 'boss:vorkath': 'Vorkath/Melee', 'boss:kraken': 'Kraken/Magic' },
      slayerVariant: { 'abyssal demons': 'Abyssal demon/Melee', gargoyles: 'generic' },
    });

    const { account: merged } = await store.apply({ accountHash: HASH, rsn: 'Test Main', sections: {} });

    expect(merged.manual.unusable).toEqual([4151, 11865, 12006]);
    expect(merged.manual.variantChoice).toEqual({
      'boss:vorkath': 'Vorkath/Ranged',
      'boss:zulrah': 'Zulrah/Magic',
      'boss:kraken': 'Kraken/Magic',
    });
    expect(merged.manual.slayerVariant).toEqual({ 'abyssal demons': 'generic', gargoyles: 'generic' });
    // What was written is what a later start reads.
    const second = newStore();
    await second.load();
    expect(second.get(HASH).manual).toEqual(merged.manual);
  });

  // A map of more than 500 entries is refused when the file is read. Merging two full maps must
  // not write one, or the next start would lose every choice.
  it('keeps the hash account\'s map alone when the merged one would be over the limit', async () => {
    const choices = (prefix, count) => Object.fromEntries(Array.from({ length: count }, (_, i) => [`${prefix}:${i}`, 'v']));
    await store.apply({ accountHash: HASH, sections: { skills: section('exporter', T0 - 2 * HOUR, skills(75)) } });
    await store.setManual(HASH, { variantChoice: choices('boss', 300), slayerVariant: { gargoyles: 'generic' } });
    await seedRsnAccount();
    await store.setManual('rsn:test main', { variantChoice: choices('slayer', 300), slayerVariant: { kurask: 'generic' } });

    const { account: merged } = await store.apply({ accountHash: HASH, rsn: 'Test Main', sections: {} });

    expect(merged.manual.variantChoice).toEqual(choices('boss', 300));
    expect(merged.manual.slayerVariant).toEqual({ gargoyles: 'generic', kurask: 'generic' });
    const second = newStore();
    await second.load();
    expect(Object.keys(second.get(HASH).manual.variantChoice)).toHaveLength(300);
  });

  // The state a crash leaves behind when it hits after the merged account was written
  // and before the rsn: file was deleted: both files exist.
  async function storeLoadedWithLeftover() {
    await seedRsnAccount();
    await writeFile(
      path.join(dir, `${HASH}.json`),
      JSON.stringify({ id: HASH, rsn: 'Test Main', sections: {}, revision: 3, updatedAt: T0 }),
    );
    const second = newStore();
    await second.load();
    expect(second.list()).toHaveLength(2);
    return second;
  }

  it('survives a crash between the two files: the next hash sync merges the leftover', async () => {
    const second = await storeLoadedWithLeftover();
    // with both on file, a name lookup prefers the account that has a stable id
    expect(second.findByRsn('test main').id).toBe(HASH);

    await second.apply({ accountHash: HASH, rsn: 'Test Main', sections: {} });

    expect(second.list().map((account) => account.id)).toEqual([HASH]);
    expect(second.get(HASH).manual.owned).toEqual([4151, 11802]);
    expect(await jsonFiles()).toEqual([`${HASH}.json`]);
  });

  it('also merges the leftover when a name-only partial reaches the hash account', async () => {
    const second = await storeLoadedWithLeftover();

    const result = await second.apply({ rsn: 'test_main', sections: { skills: section('hiscores', T0, skills(71)) } });

    expect(result.account.id).toBe(HASH);
    expect(result.absorbedId).toBe('rsn:test main');
    expect(result.account.sections.skills.value).toEqual(skills(71));
    expect(result.account.sections.activities.value).toEqual({ Zulrah: 12 });
    expect(second.list().map((account) => account.id)).toEqual([HASH]);
    expect(await jsonFiles()).toEqual([`${HASH}.json`]);
  });

  it('does not merge accounts whose names differ', async () => {
    await store.apply({ rsn: 'Iron Tester', sections: { skills: section('hiscores', T0, skills(40)) } });

    const result = await store.apply({ accountHash: HASH, rsn: 'Test Main', sections: {} });

    expect(result.absorbedId).toBeUndefined();
    expect(store.list().map((account) => account.id).sort()).toEqual([HASH, 'rsn:iron tester'].sort());
  });

  it('deletes the rsn: file only after a write of it that was still in flight', async () => {
    const { writeJsonAtomic: realWrite } = await vi.importActual('../../../src/main/jsonFile.js');
    vi.mocked(writeJsonAtomic).mockImplementation(async (file, value) => {
      // make the rsn: write slow so the merge is queued while it is still running
      if (path.basename(file).startsWith('rsn_')) await new Promise((resolve) => setTimeout(resolve, 30));
      await realWrite(file, value);
    });

    await Promise.all([
      store.apply({ rsn: 'Test Main', sections: { skills: section('hiscores', T0, skills(70)) } }),
      store.apply({ accountHash: HASH, rsn: 'Test Main', sections: { bank: section('questhelper', T0, items(4151)) } }),
    ]);

    expect(await jsonFiles()).toEqual([`${HASH}.json`]);
    expect(Object.keys(store.get(HASH).sections).sort()).toEqual(['bank', 'skills']);
  });

  // The same courses as above, where the account by name alone was somebody else, such as the former owner of the name.
  describe('where the two are different characters', () => {
    const NAMED_ID = 'rsn:test main';
    const NAMED_FILE = 'rsn_test_main.json';
    const bytesOf = (name) => readFile(path.join(dir, name), 'utf8');
    let may;
    let mayJoin;

    beforeEach(async () => {
      may = false;
      mayJoin = vi.fn(() => may);
      store = newStore({ mayJoin });
      await store.load();
    });

    it('the spellings go to the numbered one from then on, and the other keeps what it had', async () => {
      await store.apply({ rsn: 'Test_Main', sections: { skills: section('hiscores', T0, skills(70)) } });
      const named = store.get(NAMED_ID);
      await store.apply({ accountHash: HASH, rsn: 'Test Main', sections: { bank: section('questhelper', T0, items(4151)) } });
      await store.apply({ rsn: 'Test\u00a0Main', sections: { equipment: section('exporter', T0, items(1215)) } });
      await store.apply({ rsn: 'TEST-MAIN', sections: { activities: section('hiscores', T0, { Zulrah: 12 }) } });

      expect(store.list().map(({ id }) => id).sort()).toEqual([HASH, NAMED_ID]);
      expect(Object.keys(store.get(HASH).sections).sort()).toEqual(['activities', 'bank', 'equipment']);
      expect(store.get(NAMED_ID)).toBe(named);
      expect(store.findByRsn('test main').id).toBe(HASH);
      expect(await jsonFiles()).toEqual([`${HASH}.json`, NAMED_FILE]);
    });

    it('a new numbered one gets nothing of the other, whose file stays byte for byte', async () => {
      await seedRsnAccount();
      const named = store.get(NAMED_ID);
      const before = await bytesOf(NAMED_FILE);
      clock = T0 + 1000;

      const result = await store.apply({ accountHash: HASH, rsn: 'Test Main', sections: { bank: section('questhelper', T0, items(4151)) } });

      expect(mayJoin.mock.calls).toEqual([[HASH, NAMED_ID]]);
      expect(result).toEqual({
        changed: true,
        account: {
          id: HASH,
          rsn: 'Test Main',
          mode: 'unknown',
          modeSource: null,
          sections: { bank: section('questhelper', T0, items(4151)) },
          manual: { owned: [], unlocks: {}, quests: {}, ...NO_CHOICES },
          revision: 1,
          updatedAt: T0 + 1000,
        },
      });
      expect(result).not.toHaveProperty('absorbedId');
      expect(store.get(NAMED_ID)).toBe(named);
      expect(await bytesOf(NAMED_FILE)).toBe(before);
      expect(await readAccountFile(`${HASH}.json`)).toEqual(result.account);
    });

    // What the player chose for the character that is known by name alone, beside a numbered one of that name.
    async function seedRsnAccountBeside() {
      await store.apply({ accountId: NAMED_ID, rsn: 'Test Main', mode: 'ironman', modeSource: 'hiscores', sections: { activities: section('hiscores', T0 - HOUR, { Zulrah: 12 }) } });
      await store.setManual(NAMED_ID, {
        owned: [4151, 11802],
        unusable: [4151, 12006],
        quests: { 'Dragon Slayer I': 'FINISHED', 'Monkey Madness I': 'IN_PROGRESS' },
        variantChoice: { 'boss:vorkath': 'Vorkath/Melee', 'boss:kraken': 'Kraken/Magic' },
        slayerVariant: { gargoyles: 'generic' },
      });
      await store.setUnlock(NAMED_ID, 'travel:mountain-guide', true);
    }

    it('one that is there already keeps its own sections, mode, marks and choices, and is not written anew', async () => {
      await store.apply({ accountHash: HASH, mode: 'main', modeSource: 'exporter', sections: { skills: section('exporter', T0 - 2 * HOUR, skills(75)) } });
      await store.apply({ accountHash: HASH, rsn: 'Test Main' });
      await store.setManual(HASH, {
        owned: [11802, 6570],
        unusable: [11865, 4151],
        quests: { 'Dragon Slayer I': 'IN_PROGRESS' },
        variantChoice: { 'boss:vorkath': 'Vorkath/Ranged' },
        slayerVariant: { 'abyssal demons': 'generic' },
      });
      await store.setUnlock(HASH, 'travel:poh:portal@barrows', true);
      await store.apply({ accountId: NAMED_ID, rsn: 'Test Main' });
      await seedRsnAccountBeside();
      const [own, named] = [store.get(HASH), store.get(NAMED_ID)];
      const before = await Promise.all((await jsonFiles()).map(bytesOf));
      const heard = [];
      store.onChange(({ id }) => heard.push(id));

      expect(await store.apply({ accountHash: HASH, rsn: 'Test Main', sections: {} })).toEqual({ account: own, changed: false });

      expect(mayJoin).toHaveBeenLastCalledWith(HASH, NAMED_ID);
      expect([store.get(HASH), store.get(NAMED_ID)]).toEqual([own, named]);
      expect(store.get(HASH)).toBe(own);
      expect(own.manual).toMatchObject({
        owned: [6570, 11802],
        unlocks: { 'travel:poh:portal@barrows': true },
        quests: { 'Dragon Slayer I': 'IN_PROGRESS' },
        unusable: [4151, 11865],
        variantChoice: { 'boss:vorkath': 'Vorkath/Ranged' },
        slayerVariant: { 'abyssal demons': 'generic' },
      });
      expect(Object.keys(own.sections)).toEqual(['skills']);
      expect(await Promise.all((await jsonFiles()).map(bytesOf))).toEqual(before);
      expect(heard).toEqual([]);
    });

    it('two maps of choices that are too long for one both stay whole', async () => {
      const choices = (prefix, count) => Object.fromEntries(Array.from({ length: count }, (_, i) => [`${prefix}:${i}`, 'v']));
      await seedRsnAccount();
      await store.setManual(NAMED_ID, { variantChoice: choices('slayer', 300) });
      await store.apply({ accountHash: HASH, rsn: 'Test Main', sections: {} });
      await store.setManual(HASH, { variantChoice: choices('boss', 300) });
      await store.apply({ accountHash: HASH, rsn: 'Test Main', sections: { skills: section('exporter', T0, skills(75)) } });

      const second = newStore({ mayJoin });
      await second.load();
      expect(second.get(HASH).manual.variantChoice).toEqual(choices('boss', 300));
      expect(second.get(NAMED_ID).manual.variantChoice).toEqual(choices('slayer', 300));
    });

    it('two files that are there at a start stay two, by the number and by the name alone', async () => {
      await storeLoadedWithLeftover();
      const second = newStore({ mayJoin });
      await second.load();
      const named = second.get(NAMED_ID);
      const before = await bytesOf(NAMED_FILE);
      expect(second.findByRsn('test main').id).toBe(HASH);

      await second.apply({ accountHash: HASH, rsn: 'Test Main', sections: {} });
      const result = await second.apply({ rsn: 'test_main', sections: { skills: section('hiscores', T0, skills(71)) } });

      expect(result.account.id).toBe(HASH);
      expect(result).not.toHaveProperty('absorbedId');
      expect(result.account.sections).toEqual({ skills: section('hiscores', T0, skills(71)) });
      expect(result.account.manual.owned).toEqual([]);
      expect(second.get(NAMED_ID)).toBe(named);
      expect(await bytesOf(NAMED_FILE)).toBe(before);
    });

    // It can be a no for the moment only, as while the settings of RuneLite were not read yet.
    it('the answer is asked for with all that comes, and a no that became a yes joins them though nothing else is new', async () => {
      await seedRsnAccount();
      const partial = { accountHash: HASH, rsn: 'Test Main', sections: {} };
      for (let time = 0; time < 3; time += 1) await store.apply(partial);
      expect(mayJoin).toHaveBeenCalledTimes(3);
      expect(store.list()).toHaveLength(2);
      expect(store.get(HASH).revision).toBe(1);

      may = true;
      const result = await store.apply(partial);
      expect(result).toMatchObject({ changed: true, absorbedId: NAMED_ID, account: { id: HASH, mode: 'ironman', revision: 2 } });
      expect(result.account.manual.owned).toEqual([4151, 11802]);
      expect(await jsonFiles()).toEqual([`${HASH}.json`]);

      // Nothing is left to ask about, until somebody has that name again.
      may = false;
      await store.apply(partial);
      expect(mayJoin).toHaveBeenCalledTimes(4);
      await store.apply({ accountId: NAMED_ID, rsn: 'Test Main' });
      expect(mayJoin).toHaveBeenCalledTimes(4);
      await store.apply(partial);
      expect(mayJoin).toHaveBeenCalledTimes(5);
      expect(store.list()).toHaveLength(2);
    });

    it('anything but a plain yes is a no', async () => {
      await seedRsnAccount();
      for (const said of [async () => true, () => 'yes', () => 1, () => undefined, () => null]) {
        const second = newStore({ mayJoin: said });
        await second.load();
        await second.apply({ accountHash: HASH, rsn: 'Test Main', sections: {} });
        expect(second.get(NAMED_ID)).not.toBeNull();
        expect(second.get(HASH).manual.owned).toEqual([]);
      }
    });

    it('is no store without somebody to ask', () => {
      for (const mistake of [null, true, 'yes']) expect(() => createAccountStore(dir, { mayJoin: mistake })).toThrow(TypeError);
    });
  });
});

describe('persistence', () => {
  it('round-trips accounts through a second store instance', async () => {
    await store.apply({
      accountHash: HASH,
      rsn: 'Test Main',
      mode: 'ironman',
      modeSource: 'exporter',
      sections: {
        skills: section('exporter', T0, skills(80)),
        bank: section('exporter', T0 - HOUR, items(4151, 11802)),
        slayer: section('runelite', T0, {
          task: 'Abyssal demons',
          amount: 120,
          initialAmount: 150,
          location: null,
          points: 480,
          streak: 31,
        }),
      },
    });
    await store.setManual(HASH, { owned: [6570], quests: { 'Dragon Slayer I': 'FINISHED' } });
    await store.setUnlock(HASH, 'travel:poh:portal@barrows', true);
    clock = T0 + HOUR;
    await store.apply({ rsn: 'Iron Tester', sections: { skills: section('hiscores', clock, skills(40)) } });

    const second = newStore();
    expect(second.list()).toEqual([]);
    await second.load();

    expect(second.get(HASH)).toEqual(store.get(HASH));
    expect(second.get('rsn:iron tester')).toEqual(store.get('rsn:iron tester'));
    expect(second.list()).toEqual(store.list());
    expect(second.resolveId({ rsn: 'test_main' })).toBe(HASH);
  });

  it('lists accounts by most recent change first', async () => {
    await store.apply({ rsn: 'Test Main', sections: {} });
    clock = T0 + 2 * HOUR;
    await store.apply({ rsn: 'Iron Tester', sections: {} });
    clock = T0 + HOUR;
    await store.apply({ accountHash: NEGATIVE_HASH, rsn: 'Third Tester', sections: {} });

    expect(store.list().map((account) => account.rsn)).toEqual(['Iron Tester', 'Third Tester', 'Test Main']);
  });

  it('returns null for an account it does not know', () => {
    expect(store.get('rsn:nobody')).toBeNull();
    expect(store.findByRsn('Nobody')).toBeNull();
    expect(store.findByRsn('')).toBeNull();
  });

  it('serialises writes of one account so quick apply() calls cannot interleave', async () => {
    const { writeJsonAtomic: realWrite } = await vi.importActual('../../../src/main/jsonFile.js');
    const inFlight = new Set();
    const written = [];
    let overlaps = 0;
    vi.mocked(writeJsonAtomic).mockImplementation(async (file, value) => {
      if (inFlight.has(file)) overlaps += 1;
      inFlight.add(file);
      // the first write is the slowest, so unordered writes would finish in the wrong order
      await new Promise((resolve) => setTimeout(resolve, 20 - 5 * value.revision));
      await realWrite(file, value);
      written.push(value.revision);
      inFlight.delete(file);
    });

    const levelUp = (step) => ({
      accountHash: HASH,
      rsn: 'Test Main',
      sections: { skills: section('hiscores', T0 + step, skills(69 + step)) },
    });
    const results = await Promise.all([store.apply(levelUp(1)), store.apply(levelUp(2)), store.apply(levelUp(3))]);

    expect(overlaps).toBe(0);
    expect(written).toEqual([1, 2, 3]);
    expect(results.map((result) => result.account.revision)).toEqual([1, 2, 3]);
    expect((await readAccountFile(`${HASH}.json`)).sections.skills.value).toEqual(skills(72));
    expect(await readdir(dir)).toEqual([`${HASH}.json`]);
  });

  it('keeps the change in memory when a write fails, and the next write goes through', async () => {
    const seen = [];
    store.onChange((account) => seen.push(account.revision));
    vi.mocked(writeJsonAtomic).mockRejectedValueOnce(Object.assign(new Error('disk full'), { code: 'ENOSPC' }));

    await expect(
      store.apply({ rsn: 'Test Main', sections: { skills: section('hiscores', T0, skills(70)) } }),
    ).rejects.toThrow('disk full');

    expect(store.get('rsn:test main').sections.skills.value).toEqual(skills(70));
    expect(seen).toEqual([1]);
    expect(await jsonFiles()).toEqual([]);

    await store.apply({ rsn: 'Test Main', sections: { bank: section('questhelper', T0, items(4151)) } });

    const onDisk = await readAccountFile('rsn_test_main.json');
    expect(onDisk.revision).toBe(2);
    expect(Object.keys(onDisk.sections).sort()).toEqual(['bank', 'skills']);
  });
});

describe('onChange', () => {
  it('fires with the saved account only when something changed', async () => {
    const seen = [];
    store.onChange((account) => seen.push(account));
    const partial = { rsn: 'Test Main', sections: { skills: section('hiscores', T0, skills(70)) } };

    const first = await store.apply(partial);
    await store.apply(structuredClone(partial));
    await store.apply({ rsn: 'Test Main', sections: { skills: section('hiscores', T0 - HOUR, skills(60)) } });

    expect(seen).toEqual([first.account]);
    expect(await readAccountFile('rsn_test_main.json')).toEqual(seen[0]);
  });

  it('stops calling a listener after it unsubscribes', async () => {
    const listener = vi.fn();
    const unsubscribe = store.onChange(listener);
    await store.apply({ rsn: 'Test Main', sections: {} });
    unsubscribe();
    await store.apply({ rsn: 'Test Main', sections: { skills: section('hiscores', T0, skills(70)) } });

    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('keeps going when a listener throws', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    const second = vi.fn();
    store.onChange(() => {
      throw new Error('listener bug');
    });
    store.onChange(second);

    const result = await store.apply({ rsn: 'Test Main', sections: {} });

    expect(result.changed).toBe(true);
    expect(second).toHaveBeenCalledWith(result.account);
    expect(logged.mock.calls).toEqual([['Account change listener failed:', 'listener bug']]);
  });
});

describe('setManual', () => {
  beforeEach(async () => {
    await store.apply({
      accountHash: HASH,
      rsn: 'Test Main',
      sections: { skills: section('hiscores', T0, skills(70)) },
    });
  });

  it('returns null for an unknown account', async () => {
    await expect(store.setManual('rsn:nobody', { owned: [4151] })).resolves.toBeNull();
  });

  it('stores valid entries, bumps the revision, persists and notifies', async () => {
    const listener = vi.fn();
    store.onChange(listener);
    clock = T0 + HOUR;

    const account = await store.setManual(HASH, {
      owned: [11802, 4151],
      quests: { 'Dragon Slayer I': 'FINISHED' },
    });

    expect(account.manual).toEqual({
      owned: [4151, 11802],
      unlocks: {},
      quests: { 'Dragon Slayer I': 'FINISHED' },
      ...NO_CHOICES,
    });
    expect(account.revision).toBe(2);
    expect(account.updatedAt).toBe(T0 + HOUR);
    expect(account.sections.skills.value).toEqual(skills(70));
    expect(store.get(HASH)).toBe(account);
    expect(await readAccountFile(`${HASH}.json`)).toEqual(account);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenCalledWith(account);
  });

  it('drops invalid entries', async () => {
    const account = await store.setManual(HASH, {
      owned: [4151, 4151, '11802', -1, 0, 1.5, null, Number.NaN, 6570],
      quests: {
        'Dragon Slayer I': 'FINISHED',
        'Monkey Madness I': 'IN_PROGRESS',
        'Cook\'s Assistant': 'NOT_STARTED',
        'Desert Treasure I': 'finished',
        'Lost City': true,
      },
      notes: 'ignored',
    });

    expect(account.manual).toEqual({
      owned: [4151, 6570],
      unlocks: {},
      quests: {
        'Dragon Slayer I': 'FINISHED',
        'Monkey Madness I': 'IN_PROGRESS',
        'Cook\'s Assistant': 'NOT_STARTED',
      },
      ...NO_CHOICES,
    });
    expect(Object.keys(account.manual).sort()).toEqual(['focus', 'owned', 'playstyle', 'quests', 'slayerVariant', 'trading', 'unlocks', 'unusable', 'variantChoice']);
  });

  it('replaces only the keys the patch contains', async () => {
    await store.setManual(HASH, { owned: [4151], quests: { 'Dragon Slayer I': 'FINISHED' } });
    await store.setUnlock(HASH, 'travel:poh:jewellery-box', true);

    const account = await store.setManual(HASH, { owned: [11802] });

    expect(account.manual).toEqual({
      owned: [11802],
      unlocks: { 'travel:poh:jewellery-box': true },
      quests: { 'Dragon Slayer I': 'FINISHED' },
      ...NO_CHOICES,
    });
    expect(account.revision).toBe(4);
  });

  it('can clear a key with an empty value', async () => {
    await store.setManual(HASH, { owned: [4151], unusable: [4151], variantChoice: { 'boss:vorkath': 'Vorkath/Ranged' } });

    const account = await store.setManual(HASH, { owned: [], unusable: [], variantChoice: {} });

    expect(account.manual).toEqual({ owned: [], unlocks: {}, quests: {}, ...NO_CHOICES });
  });

  // Getting there, plan 5.1: manual.unlocks changes through setUnlock alone. Stage 2a's patch
  // took any key, false and a map of any size, and replaced the whole map.
  it('accountStore: setManual leaves manual.unlocks as it is', async () => {
    await store.setUnlock(HASH, 'travel:poh:jewellery-box', true);
    const marked = store.get(HASH);

    // A patch of unlocks alone is a patch without a usable key: nothing is stored.
    for (const unlocks of [{}, { 'travel:poh:jewellery-box': false }, { piety: true }, { 'travel:mountain-guide': true }]) {
      expect(await store.setManual(HASH, { unlocks })).toBe(marked);
    }
    // Beside another field, the other field is stored and the marks stay what they were.
    const account = await store.setManual(HASH, { unlocks: {}, unusable: [4151] });
    expect(account.manual.unusable).toEqual([4151]);
    expect(account.manual.unlocks).toEqual({ 'travel:poh:jewellery-box': true });
    expect((await readAccountFile(`${HASH}.json`)).manual.unlocks).toEqual({ 'travel:poh:jewellery-box': true });
  });

  describe('the Setup Advisor fields', () => {
    const IRON = 'rsn:iron tester';
    const entries = (count, value = 'v') => Object.fromEntries(Array.from({ length: count }, (_, i) => [`activity:${i}`, value]));

    beforeEach(async () => {
      await store.apply({ rsn: 'Iron Tester', sections: { skills: section('hiscores', T0, skills(40)) } });
    });

    it('stores unusable sorted and unique', async () => {
      const account = await store.setManual(HASH, { unusable: [4151, 4151, 11865] });

      expect(account.manual.unusable).toEqual([4151, 11865]);
      expect((await store.setManual(HASH, { unusable: [22325, 11865, 4151] })).manual.unusable).toEqual([4151, 11865, 22325]);
      expect((await readAccountFile(`${HASH}.json`)).manual.unusable).toEqual([4151, 11865, 22325]);
    });

    // Review Focus R20: a choice belongs to the account it was made for.
    it('keeps variantChoice per account', async () => {
      await store.setManual(HASH, { variantChoice: { 'boss:vorkath': 'Vorkath/Ranged' }, unusable: [4151] });

      expect(store.get(HASH).manual.variantChoice).toEqual({ 'boss:vorkath': 'Vorkath/Ranged' });
      expect(store.get(IRON).manual.variantChoice).toEqual({});
      expect(store.get(IRON).manual.unusable).toEqual([]);

      await store.setManual(IRON, { variantChoice: { 'boss:vorkath': 'Vorkath/Melee' } });

      expect(store.get(HASH).manual.variantChoice).toEqual({ 'boss:vorkath': 'Vorkath/Ranged' });
      expect(store.get(IRON).manual.variantChoice).toEqual({ 'boss:vorkath': 'Vorkath/Melee' });
      // Each account's file holds its own choice, so the next start keeps them apart too.
      const second = newStore();
      await second.load();
      expect(second.get(HASH).manual.variantChoice).toEqual({ 'boss:vorkath': 'Vorkath/Ranged' });
      expect(second.get(IRON).manual.variantChoice).toEqual({ 'boss:vorkath': 'Vorkath/Melee' });
    });

    it('drops malformed entries', async () => {
      const account = await store.setManual(HASH, {
        unusable: ['x', -1],
        variantChoice: { a: 5 },
        slayerVariant: { gargoyles: null },
      });

      expect(account.manual).toMatchObject({ unusable: [], variantChoice: {}, slayerVariant: {} });

      const mixed = await store.setManual(HASH, {
        unusable: [4151, '11865', 0, 1.5, Number.MAX_SAFE_INTEGER + 1, null, 12006],
        variantChoice: {
          'boss:vorkath': 'Vorkath/Ranged',
          'boss:zulrah': '',
          '': 'Zulrah/Magic',
          [`boss:${'x'.repeat(160)}`]: 'Kraken/Magic', // a key of 165 characters
          'boss:kraken': 'x'.repeat(201),
          'boss:hespori': ['Hespori/Melee'],
          ['k'.repeat(160)]: 'v'.repeat(200), // both exactly at the limit
        },
        slayerVariant: { 'abyssal demons': 'generic', gargoyles: 'Gargoyle/Melee', kurask: true },
      });

      expect(mixed.manual.unusable).toEqual([4151, 12006]);
      expect(mixed.manual.variantChoice).toEqual({ 'boss:vorkath': 'Vorkath/Ranged', ['k'.repeat(160)]: 'v'.repeat(200) });
      expect(mixed.manual.slayerVariant).toEqual({ 'abyssal demons': 'generic', gargoyles: 'Gargoyle/Melee' });
    });

    it('refuses a map of more than 500 entries as a whole and leaves what is stored alone', async () => {
      await store.setManual(HASH, { variantChoice: { 'boss:vorkath': 'Vorkath/Ranged' }, slayerVariant: { gargoyles: 'generic' } });
      const before = store.get(HASH);

      // Nothing else in the patch: nothing is stored and the account is the same object.
      expect(await store.setManual(HASH, { variantChoice: entries(501) })).toBe(before);
      expect(await store.setManual(HASH, { slayerVariant: entries(501, 'generic') })).toBe(before);

      // The rest of a patch is applied; the refused field stays what it was.
      const account = await store.setManual(HASH, { variantChoice: entries(501), unusable: [4151] });
      expect(account.manual.unusable).toEqual([4151]);
      expect(account.manual.variantChoice).toEqual({ 'boss:vorkath': 'Vorkath/Ranged' });

      const full = await store.setManual(HASH, { variantChoice: entries(500) });
      expect(Object.keys(full.manual.variantChoice)).toHaveLength(500);
    });

    it('replaces a whole field, as it does for the stage 1 fields', async () => {
      await store.setManual(HASH, { variantChoice: { 'boss:vorkath': 'Vorkath/Ranged', 'boss:zulrah': 'Zulrah/Magic' }, unusable: [4151] });

      const account = await store.setManual(HASH, { variantChoice: { 'boss:kraken': 'Kraken/Magic' } });

      expect(account.manual.variantChoice).toEqual({ 'boss:kraken': 'Kraken/Magic' });
      expect(account.manual.unusable).toEqual([4151]);
    });

    it('keeps an activity id that collides with an object property as plain data', async () => {
      const patch = JSON.parse('{ "variantChoice": { "__proto__": "Vorkath/Ranged", "constructor": "Zulrah/Magic" } }');

      const account = await store.setManual(HASH, patch);

      expect(Object.keys(account.manual.variantChoice).sort()).toEqual(['__proto__', 'constructor']);
      expect(Object.getPrototypeOf(account.manual.variantChoice)).toBe(Object.prototype);
      expect({}.polluted).toBeUndefined();
      expect((await readAccountFile(`${HASH}.json`)).manual.variantChoice.constructor).toBe('Zulrah/Magic');
    });

    it('changes nothing when a new field has the wrong type', async () => {
      const before = store.get(HASH);

      for (const patch of [{ unusable: '4151' }, { unusable: { 0: 4151 } }, { variantChoice: ['Vorkath/Ranged'] }, { slayerVariant: 'generic' }, { variantChoice: null }]) {
        expect(await store.setManual(HASH, patch)).toBe(before);
      }
    });
  });

  it('changes nothing when the patch has no usable key', async () => {
    const listener = vi.fn();
    store.onChange(listener);
    const before = store.get(HASH);

    // unlocks change through setUnlock alone, so a patch of them has no usable key either.
    const useless = [{}, null, 'owned', [4151], { owned: '4151', unlocks: [], quests: 'FINISHED' }, { notes: 'x' }, { unlocks: { 'travel:poh:jewellery-box': true } }];
    for (const patch of useless) {
      expect(await store.setManual(HASH, patch)).toBe(before);
    }

    expect(store.get(HASH).revision).toBe(1);
    expect(listener).not.toHaveBeenCalled();
  });

  it('is kept when sync data arrives afterwards', async () => {
    await store.setManual(HASH, { owned: [4151] });

    const result = await store.apply({
      accountHash: HASH,
      rsn: 'Test Main',
      sections: { bank: section('questhelper', T0, items(1215)) },
    });

    expect(result.account.manual.owned).toEqual([4151]);
    expect(result.account.revision).toBe(3);
  });
});

// "I have this" of Getting there (plan 5.1, D12): one mark at a time, true or removed, under an
// id of the form UNLOCK_ID, at most 500 of them.
describe('setUnlock', () => {
  const PORTAL = 'travel:poh:portal@barrows';
  const BOX = 'travel:poh:jewellery-box';
  const marks = (count) => Array.from({ length: count }, (_, i) => `travel:spirit-tree:patch ${i}`);

  beforeEach(async () => {
    await store.apply({ accountHash: HASH, rsn: 'Test Main', sections: { skills: section('hiscores', T0, skills(70)) } });
  });

  it('accountStore: setUnlock merges one key, null removes it, a 501st key is refused', async () => {
    const first = await store.setUnlock(HASH, PORTAL, true);
    expect(first.manual.unlocks).toEqual({ [PORTAL]: true });
    // One key at a time, next to what is there.
    const second = await store.setUnlock(HASH, BOX, true);
    expect(second.manual.unlocks).toEqual({ [PORTAL]: true, [BOX]: true });
    // null removes the key: the mark is "not known" again, never a stored false.
    const removed = await store.setUnlock(HASH, PORTAL, null);
    expect(removed.manual.unlocks).toEqual({ [BOX]: true });
    expect(Object.hasOwn(removed.manual.unlocks, PORTAL)).toBe(false);
    expect((await readAccountFile(`${HASH}.json`)).manual.unlocks).toEqual({ [BOX]: true });
    // The other manual fields stay as they are.
    expect(removed.manual).toEqual({ owned: [], unlocks: { [BOX]: true }, quests: {}, ...NO_CHOICES });

    // Ten more one at a time, then an account file that holds 500 marks, as 499 more calls leave it
    // (written here: 499 atomic writes take longer than a test may): the map may hold 500, and a
    // 501st key is refused, with nothing changed.
    for (const id of marks(10)) await store.setUnlock(HASH, id, true);
    expect(Object.keys(store.get(HASH).manual.unlocks)).toHaveLength(11);
    const account = store.get(HASH);
    const unlocks = Object.fromEntries([BOX, ...marks(499)].map((id) => [id, true]));
    await writeFile(path.join(dir, `${HASH}.json`), JSON.stringify({ ...account, manual: { ...account.manual, unlocks } }));
    const reread = newStore();
    await reread.load();
    const full = reread.get(HASH);
    expect(Object.keys(full.manual.unlocks)).toHaveLength(500);
    vi.mocked(writeJsonAtomic).mockClear();
    await expect(reread.setUnlock(HASH, PORTAL, true)).rejects.toThrow(TypeError);
    expect(reread.get(HASH)).toBe(full);
    expect(writeJsonAtomic).not.toHaveBeenCalled();
    // A key that is there may still be marked again or removed, and then a new one fits.
    expect(await reread.setUnlock(HASH, BOX, true)).toBe(full);
    expect(Object.keys((await reread.setUnlock(HASH, BOX, null)).manual.unlocks)).toHaveLength(499);
    expect((await reread.setUnlock(HASH, PORTAL, true)).manual.unlocks[PORTAL]).toBe(true);
    expect(Object.keys(reread.get(HASH).manual.unlocks)).toHaveLength(500);
  });

  it('accountStore: setUnlock raises the revision and tells the listeners', async () => {
    const listener = vi.fn();
    store.onChange(listener);
    clock = T0 + HOUR;
    const before = store.get(HASH);

    const account = await store.setUnlock(HASH, PORTAL, true);

    expect(account.revision).toBe(before.revision + 1);
    expect(account.updatedAt).toBe(T0 + HOUR);
    expect(store.get(HASH)).toBe(account);
    expect(listener.mock.calls).toEqual([[account]]);
    // One atomic write of the account's file.
    expect(vi.mocked(writeJsonAtomic).mock.calls.at(-1)).toEqual([path.join(dir, `${HASH}.json`), account]);
    expect(await readAccountFile(`${HASH}.json`)).toEqual(account);

    // What changes nothing writes nothing, raises nothing and tells nobody: a mark that is there,
    // and a key that is not there removed.
    listener.mockClear();
    vi.mocked(writeJsonAtomic).mockClear();
    expect(await store.setUnlock(HASH, PORTAL, true)).toBe(account);
    expect(await store.setUnlock(HASH, BOX, null)).toBe(account);
    expect(listener).not.toHaveBeenCalled();
    expect(writeJsonAtomic).not.toHaveBeenCalled();

    // A file of stage 2a may hold false: marking it again is a change.
    await writeFile(path.join(dir, `${HASH}.json`), JSON.stringify({ ...account, manual: { ...account.manual, unlocks: { [BOX]: false } } }));
    const reread = newStore();
    await reread.load();
    expect((await reread.setUnlock(HASH, BOX, true)).manual.unlocks).toEqual({ [BOX]: true });
  });

  it('accountStore: setUnlock refuses an id that is no UNLOCK_ID and a have that is not true or null, and is null for an account it does not hold', async () => {
    const before = store.get(HASH);
    const refused = [
      'piety', 'manual:piety', 'travel:', 'travel:Poh:portal', 'TRAVEL:poh', 'travel:poh:portal@Barrows', 'travel:a@b@c', 'travel:poh\n',
      'travel:poh/portal', 'travel:<b>', ` ${BOX}`, `travel:${'a'.repeat(194)}`, '', 7, null, undefined, { id: BOX }, [BOX],
    ];
    for (const id of refused) {
      await expect(store.setUnlock(HASH, id, true), String(id)).rejects.toThrow(TypeError);
    }
    for (const have of [false, 'yes', 1, undefined, {}]) {
      await expect(store.setUnlock(HASH, BOX, have), String(have)).rejects.toThrow(TypeError);
    }
    expect(store.get(HASH)).toBe(before);

    // The forms D12 names, and an id of exactly 200 characters.
    const taken = [
      'travel:partial:fairytale-ii-cure-a-queen', 'travel:ring-of-shadows:stranglewood', 'travel:poh:house@label-wilderness-level-31-35-near-vet-ion',
      "travel:drakan's medallion (slepe), a & b.", `travel:${'a'.repeat(193)}`,
    ];
    for (const id of taken) expect((await store.setUnlock(HASH, id, true)).manual.unlocks[id], id).toBe(true);
    expect(`travel:${'a'.repeat(193)}`).toHaveLength(200);

    await expect(store.setUnlock('rsn:nobody', BOX, true)).resolves.toBeNull();
    // An argument that is malformed is refused before the account is looked up.
    await expect(store.setUnlock('rsn:nobody', 'piety', true)).rejects.toThrow(TypeError);
  });
});

// A quest's state set by hand (the stage 3b part 1 plan, D10, 5.9): one quest at a time.
describe('setQuest', () => {
  const COOK = "Cook's Assistant";
  const DRAGON = 'Dragon Slayer I';
  const names = (count) => Array.from({ length: count }, (_, i) => `Test Quest ${i}`);

  beforeEach(async () => {
    await store.apply({ accountHash: HASH, rsn: 'Test Main', sections: { skills: section('hiscores', T0, skills(70)) } });
  });

  it('accountStore: setQuest stores, takes back, refuses the 401st entry and a name with a control character', async () => {
    const listener = vi.fn();
    store.onChange(listener);
    clock = T0 + HOUR;
    const before = store.get(HASH);

    const first = await store.setQuest(HASH, COOK, 'FINISHED');
    expect(first.manual.quests).toEqual({ [COOK]: 'FINISHED' });
    expect(first.revision).toBe(before.revision + 1);
    expect(first.updatedAt).toBe(T0 + HOUR);
    expect(store.get(HASH)).toBe(first);
    expect(listener.mock.calls).toEqual([[first]]);
    expect((await readAccountFile(`${HASH}.json`)).manual.quests).toEqual({ [COOK]: 'FINISHED' });
    // One quest at a time, next to what is there; another state replaces the one stored.
    const second = await store.setQuest(HASH, DRAGON, 'IN_PROGRESS');
    expect(second.manual.quests).toEqual({ [COOK]: 'FINISHED', [DRAGON]: 'IN_PROGRESS' });
    const changed = await store.setQuest(HASH, DRAGON, 'NOT_STARTED');
    expect(changed.manual.quests).toEqual({ [COOK]: 'FINISHED', [DRAGON]: 'NOT_STARTED' });
    // null takes the state back: the quest is "not known" again.
    const taken = await store.setQuest(HASH, COOK, null);
    expect(taken.manual.quests).toEqual({ [DRAGON]: 'NOT_STARTED' });
    expect(Object.hasOwn(taken.manual.quests, COOK)).toBe(false);
    // The other manual fields stay as they are.
    expect(taken.manual).toEqual({ owned: [], unlocks: {}, quests: { [DRAGON]: 'NOT_STARTED' }, ...NO_CHOICES });
    expect(await readAccountFile(`${HASH}.json`)).toEqual(taken);

    // What changes nothing writes nothing, raises nothing and tells nobody: the state that is
    // stored, and a quest that is not there taken back.
    listener.mockClear();
    vi.mocked(writeJsonAtomic).mockClear();
    expect(await store.setQuest(HASH, DRAGON, 'NOT_STARTED')).toBe(taken);
    expect(await store.setQuest(HASH, COOK, null)).toBe(taken);
    expect(listener).not.toHaveBeenCalled();
    expect(writeJsonAtomic).not.toHaveBeenCalled();

    // An account file that holds 400 states (written here, as 400 calls would leave it): the map
    // may hold 400, and a 401st quest is refused with nothing changed; a quest that is there may
    // still change or be taken back, and then a new one fits.
    const quests = Object.fromEntries([DRAGON, ...names(399)].map((name) => [name, 'FINISHED']));
    await writeFile(path.join(dir, `${HASH}.json`), JSON.stringify({ ...taken, manual: { ...taken.manual, quests } }));
    const reread = newStore();
    await reread.load();
    const full = reread.get(HASH);
    expect(Object.keys(full.manual.quests)).toHaveLength(400);
    vi.mocked(writeJsonAtomic).mockClear();
    await expect(reread.setQuest(HASH, COOK, 'FINISHED')).rejects.toThrow(TypeError);
    expect(reread.get(HASH)).toBe(full);
    expect(writeJsonAtomic).not.toHaveBeenCalled();
    expect((await reread.setQuest(HASH, DRAGON, 'IN_PROGRESS')).manual.quests[DRAGON]).toBe('IN_PROGRESS');
    expect(Object.keys((await reread.setQuest(HASH, DRAGON, null)).manual.quests)).toHaveLength(399);
    expect((await reread.setQuest(HASH, COOK, 'FINISHED')).manual.quests[COOK]).toBe('FINISHED');
    expect(Object.keys(reread.get(HASH).manual.quests)).toHaveLength(400);
  });

  it('accountStore: setQuest refuses a name and a state of another form, and is null for an account it does not hold', async () => {
    const before = store.get(HASH);
    const refused = ['', 'a'.repeat(121), 'Cook\u0000s Assistant', 'Cook\ns Assistant', 'Cook\ts Assistant', 'Cook\u007fs Assistant', 'Cook\u0085s', 7, null, undefined, { name: COOK }, [COOK]];
    for (const name of refused) {
      await expect(store.setQuest(HASH, name, 'FINISHED'), JSON.stringify(name)).rejects.toThrow(TypeError);
    }
    for (const state of ['finished', 'DONE', '', false, true, 1, undefined, {}, ['FINISHED']]) {
      await expect(store.setQuest(HASH, COOK, state), JSON.stringify(state)).rejects.toThrow(TypeError);
    }
    expect(store.get(HASH)).toBe(before);

    // A name of exactly 120 characters, and the punctuation of the game's names, are taken.
    const longest = 'a'.repeat(120);
    expect((await store.setQuest(HASH, longest, 'FINISHED')).manual.quests[longest]).toBe('FINISHED');
    const rfd = "Recipe for Disaster - Another Cook's Quest";
    expect((await store.setQuest(HASH, rfd, 'IN_PROGRESS')).manual.quests[rfd]).toBe('IN_PROGRESS');

    await expect(store.setQuest('rsn:nobody', COOK, 'FINISHED')).resolves.toBeNull();
    // An argument that is malformed is refused before the account is looked up.
    await expect(store.setQuest('rsn:nobody', '', 'FINISHED')).rejects.toThrow(TypeError);
  });
});

// "Remove from GearScape" (sync/index.js): the snapshot of an account goes, from the disk and from
// memory. That the account does not come back is the sync's business, which hides it first.
describe('remove', () => {
  beforeEach(async () => {
    await store.apply({ accountHash: HASH, rsn: 'Test Main', sections: { skills: section('exporter', T0, skills(80)) } });
    await store.apply({ rsn: 'Iron Tester', sections: { skills: section('hiscores', T0, skills(40)) } });
  });

  it('deletes the file of the account and drops it from memory', async () => {
    expect(await store.remove(HASH)).toBe(true);

    expect(store.get(HASH)).toBeNull();
    expect(store.list().map((account) => account.id)).toEqual(['rsn:iron tester']);
    expect(store.findByRsn('Test Main')).toBeNull();
    expect(await jsonFiles()).toEqual(['rsn_iron_tester.json']);
    // The next start does not know it either.
    const second = newStore();
    await second.load();
    expect(second.list().map((account) => account.id)).toEqual(['rsn:iron tester']);
  });

  it('removes an account known by name only', async () => {
    expect(await store.remove('rsn:iron tester')).toBe(true);

    expect(store.get('rsn:iron tester')).toBeNull();
    expect(await jsonFiles()).toEqual([`${HASH}.json`]);
  });

  it('answers false for an account it does not know, and deletes nothing', async () => {
    for (const id of ['rsn:nobody', '', null, undefined, 42]) expect(await store.remove(id)).toBe(false);

    expect(store.list()).toHaveLength(2);
    expect(await jsonFiles()).toEqual([`${HASH}.json`, 'rsn_iron_tester.json']);
  });

  it('tells no listener: the sync announces what follows from it', async () => {
    const listener = vi.fn();
    store.onChange(listener);

    await store.remove(HASH);

    expect(listener).not.toHaveBeenCalled();
  });

  it('deletes the file only after a write of it that was still in flight', async () => {
    const { writeJsonAtomic: realWrite } = await vi.importActual('../../../src/main/jsonFile.js');
    vi.mocked(writeJsonAtomic).mockImplementation(async (file, value) => {
      await new Promise((resolve) => setTimeout(resolve, 30));
      await realWrite(file, value);
    });

    await Promise.all([
      store.apply({ accountHash: HASH, rsn: 'Test Main', sections: { bank: section('exporter', T0, items(4151)) } }),
      store.remove(HASH),
    ]);

    expect(store.get(HASH)).toBeNull();
    expect(await jsonFiles()).toEqual(['rsn_iron_tester.json']);
  });

  it('lets data that arrives afterwards make the account anew, from nothing', async () => {
    await store.remove(HASH);

    const { account } = await store.apply({ accountHash: HASH, rsn: 'Test Main', sections: {} });

    expect(account.revision).toBe(1);
    expect(account.sections).toEqual({});
  });

  it('rejects when the file cannot be deleted, with the account gone from memory all the same', async () => {
    // A folder in the place of the file: deleting it without `recursive` fails.
    await rm(path.join(dir, `${HASH}.json`));
    await mkdir(path.join(dir, `${HASH}.json`));

    await expect(store.remove(HASH)).rejects.toThrow();

    expect(store.get(HASH)).toBeNull();
  });
});

describe('manual.focus', () => {
  const FOCUS = { v: 1, target: { kind: 'boss', key: 'vorkath' }, setAt: T0 };
  const reloadWithFocus = async (focus) => {
    await writeFile(
      path.join(dir, `${HASH}.json`),
      JSON.stringify({ id: HASH, rsn: 'Test Main', sections: {}, manual: { owned: [], focus }, revision: 1, updatedAt: T0 }),
    );
    const second = newStore();
    await second.load();
    return second.get(HASH).manual.focus;
  };

  it('cleanManual keeps a well-formed focus and drops a malformed one', async () => {
    expect(await reloadWithFocus(FOCUS)).toEqual(FOCUS);
    const goal = { v: 1, target: { kind: 'goal', goalId: 'g1' }, setAt: T0 };
    expect(await reloadWithFocus(goal)).toEqual(goal);
    expect(await reloadWithFocus({ ...FOCUS, v: 2 })).toBeNull();
    expect(await reloadWithFocus({ target: { kind: 'goal' } })).toBeNull();
    expect(await reloadWithFocus('nope')).toBeNull();
    expect(await reloadWithFocus({ ...FOCUS, setAt: Number.NaN })).toBeNull();
    expect(await reloadWithFocus({ ...FOCUS, target: { kind: 'boss', key: '' } })).toBeNull();
  });

  it('emptyAccount starts with focus null', async () => {
    const { account } = await newStore().apply({ rsn: 'Fresh Account' });
    expect(account.manual.focus).toBeNull();
  });

  it('setManual never writes focus', async () => {
    await writeFile(
      path.join(dir, `${HASH}.json`),
      JSON.stringify({ id: HASH, rsn: 'Test Main', sections: {}, manual: {}, revision: 1, updatedAt: T0 }),
    );
    const second = newStore();
    await second.load();
    const account = await second.setManual(HASH, { focus: FOCUS, owned: [1] });
    expect(account.manual.focus).toBeNull();
    expect(account.manual.owned).toContain(1);
  });
});

describe('setFocus', () => {
  const VORKATH = { kind: 'boss', key: 'vorkath' };
  const ZULRAH = { kind: 'boss', key: 'zulrah' };

  it('stores and clears a boss focus', async () => {
    await store.apply({ accountHash: HASH, rsn: 'X' });
    const before = store.get(HASH).revision;
    const set = await store.setFocus(HASH, VORKATH);
    expect(set.manual.focus).toEqual({ v: 1, target: VORKATH, setAt: T0 });
    expect(set.revision).toBe(before + 1);
    expect((await readAccountFile(`${HASH}.json`)).manual.focus).toEqual({ v: 1, target: VORKATH, setAt: T0 });

    const cleared = await store.setFocus(HASH, null);
    expect(cleared.manual.focus).toBeNull();
    expect((await readAccountFile(`${HASH}.json`)).manual.focus).toBeNull();
  });

  it('no-ops when the same target is set again, even at a later time', async () => {
    await store.apply({ accountHash: HASH, rsn: 'X' });
    const first = await store.setFocus(HASH, VORKATH);
    clock = T0 + HOUR;
    const again = await store.setFocus(HASH, { ...VORKATH });
    expect(again).toBe(first);
    expect(again.revision).toBe(first.revision);
    expect(again.manual.focus.setAt).toBe(T0);

    const other = await store.setFocus(HASH, ZULRAH);
    expect(other.revision).toBe(first.revision + 1);
    expect(other.manual.focus.setAt).toBe(T0 + HOUR);
  });

  it('no-ops when clearing a focus that is not set', async () => {
    const account = (await store.apply({ accountHash: HASH, rsn: 'X' })).account;
    expect(await store.setFocus(HASH, null)).toBe(account);
  });

  it('throws on a malformed target and stores nothing', async () => {
    await store.apply({ accountHash: HASH, rsn: 'X' });
    const before = store.get(HASH);
    await expect(store.setFocus(HASH, { kind: 'boss' })).rejects.toThrow(TypeError);
    await expect(store.setFocus(HASH, { kind: 'goal', goalId: '' })).rejects.toThrow(TypeError);
    await expect(store.setFocus(HASH, 'vorkath')).rejects.toThrow(TypeError);
    expect(store.get(HASH)).toBe(before);
    expect(store.get(HASH).manual.focus).toBeNull();
  });

  it('returns null for an unknown account', async () => {
    expect(await store.setFocus('rsn:nobody', null)).toBeNull();
  });
});

describe('absorbing an rsn: account carries its focus', () => {
  const BOSS_A = { v: 1, target: { kind: 'boss', key: 'vorkath' }, setAt: T0 };
  const BOSS_B = { v: 1, target: { kind: 'boss', key: 'zulrah' }, setAt: T0 + 5 };

  async function mergeWith(hashFocus, rsnFocus) {
    const base = { rsn: 'Test Main', sections: {}, revision: 1, updatedAt: T0 };
    const manual = (focus) => ({ owned: [], unlocks: {}, quests: {}, focus });
    await writeFile(path.join(dir, `${HASH}.json`), JSON.stringify({ ...base, id: HASH, manual: manual(hashFocus) }));
    await writeFile(path.join(dir, 'rsn_test_main.json'), JSON.stringify({ ...base, id: 'rsn:test main', manual: manual(rsnFocus) }));
    const second = newStore();
    await second.load();
    const result = await second.apply({ accountHash: HASH, rsn: 'Test Main' });
    expect(result.absorbedId).toBe('rsn:test main');
    return result.account.manual.focus;
  }

  it('keeps the hash account focus when both have one', async () => {
    expect(await mergeWith(BOSS_A, BOSS_B)).toEqual(BOSS_A);
  });

  it('carries the rsn: focus when the hash account has none', async () => {
    expect(await mergeWith(null, BOSS_B)).toEqual(BOSS_B);
  });

  it('stays null when neither has one', async () => {
    expect(await mergeWith(null, null)).toBeNull();
  });

  it.each([['both have one', BOSS_A], ['the hash account has none', null]])('leaves each its own where the two are different characters and %s', async (_label, own) => {
    const base = { rsn: 'Test Main', sections: {}, revision: 1, updatedAt: T0 };
    const file = (id, focus) => JSON.stringify({ ...base, id, manual: { focus } });
    await writeFile(path.join(dir, `${HASH}.json`), file(HASH, own));
    await writeFile(path.join(dir, 'rsn_test_main.json'), file('rsn:test main', BOSS_B));
    const second = newStore({ mayJoin: () => false });
    await second.load();
    await second.apply({ accountHash: HASH, rsn: 'Test Main' });
    expect(second.get(HASH).manual.focus).toEqual(own);
    expect(second.get('rsn:test main').manual.focus).toEqual(BOSS_B);
  });
});

describe('manual.trading', () => {
  const RSN_ID = 'rsn:test main';
  const seed = () => store.apply({ accountHash: HASH, rsn: 'Test Main', sections: {} });

  it('is empty on a fresh account and on a legacy file without it', async () => {
    await seed();
    expect(store.get(HASH).manual.trading).toEqual(emptyTrading());

    const legacy = { id: RSN_ID, rsn: 'Old', sections: {}, manual: { owned: [] }, revision: 1, updatedAt: T0 };
    await writeFile(path.join(dir, 'rsn_test_main.json'), JSON.stringify(legacy));
    const second = newStore();
    await second.load();
    expect(second.get(RSN_ID).manual.trading).toEqual(emptyTrading());
  });

  it('adds a watched item, stamps it and persists it', async () => {
    await seed();
    const before = store.get(HASH).revision;
    const account = await store.setTradeWatch(HASH, 4151, { note: 'flip', targetBuy: 1000, targetSell: 1200 });
    const expected = { watchlist: [{ id: 4151, addedAt: T0, note: 'flip', targetBuy: 1000, targetSell: 1200 }] };
    expect(account.manual.trading).toEqual(expected);
    expect(account.revision).toBe(before + 1);
    const second = newStore();
    await second.load();
    expect(second.get(HASH).manual.trading).toEqual(expected);
  });

  it('is a no-op, without a new revision, when nothing would change', async () => {
    await seed();
    const added = await store.setTradeWatch(HASH, 4151, { note: 'flip' });
    vi.mocked(writeJsonAtomic).mockClear();
    clock = T0 + HOUR;
    expect(await store.setTradeWatch(HASH, 4151, { note: 'flip' })).toBe(added);
    expect(await store.setTradeWatch(HASH, 4151)).toBe(added);
    expect(await store.setTradeWatch(HASH, 4151, { note: 5 })).toBe(added);
    expect(await store.setTradeWatch(HASH, -1)).toBe(added);
    expect(await store.removeTradeWatch(HASH, 11802)).toBe(added);
    expect(writeJsonAtomic).not.toHaveBeenCalled();
  });

  it('updates an entry in place: addedAt and unnamed fields stay, null clears a field', async () => {
    await seed();
    await store.setTradeWatch(HASH, 4151, { note: 'flip', targetBuy: 1000 });
    await store.setTradeWatch(HASH, 11802);
    clock = T0 + HOUR;
    const account = await store.setTradeWatch(HASH, 4151, { targetSell: 1200, note: null });
    expect(account.manual.trading.watchlist).toEqual([
      { id: 4151, addedAt: T0, targetBuy: 1000, targetSell: 1200 },
      { id: 11802, addedAt: T0 },
    ]);
  });

  it('removes a watched item by its id', async () => {
    await seed();
    await store.setTradeWatch(HASH, 4151);
    await store.setTradeWatch(HASH, 11802);
    const before = store.get(HASH).revision;
    const account = await store.removeTradeWatch(HASH, 4151);
    expect(account.manual.trading.watchlist.map((e) => e.id)).toEqual([11802]);
    expect(account.revision).toBe(before + 1);
  });

  it('returns null for an unknown account', async () => {
    expect(await store.setTradeWatch('rsn:nobody', 4151)).toBeNull();
    expect(await store.removeTradeWatch('rsn:nobody', 4151)).toBeNull();
  });

  it('is not written by setManual', async () => {
    await seed();
    const before = store.get(HASH);
    expect(await store.setManual(HASH, { trading: { watchlist: [{ id: 4151, addedAt: T0 }] } })).toBe(before);
    const account = await store.setManual(HASH, { owned: [4151], trading: { watchlist: [{ id: 4151, addedAt: T0 }] } });
    expect(account.manual.trading).toEqual(emptyTrading());
  });

  it('is merged without duplicates when an rsn: account is absorbed', async () => {
    const base = { rsn: 'Test Main', sections: {}, revision: 1, updatedAt: T0 };
    const file = (id, watchlist) => JSON.stringify({ ...base, id, manual: { trading: { watchlist } } });
    await writeFile(path.join(dir, `${HASH}.json`), file(HASH, [{ id: 1, addedAt: T0, note: 'hash' }]));
    await writeFile(path.join(dir, 'rsn_test_main.json'), file(RSN_ID, [{ id: 1, addedAt: T0 + 1 }, { id: 2, addedAt: T0 }]));
    const second = newStore();
    await second.load();
    const result = await second.apply({ accountHash: HASH, rsn: 'Test Main' });
    expect(result.absorbedId).toBe(RSN_ID);
    const { watchlist } = result.account.manual.trading;
    expect(watchlist).toHaveLength(2);
    expect(watchlist).toEqual(expect.arrayContaining([{ id: 1, addedAt: T0, note: 'hash' }, { id: 2, addedAt: T0 }]));
  });

  it('is of each its own where the two are different characters', async () => {
    const base = { rsn: 'Test Main', sections: {}, revision: 1, updatedAt: T0 };
    const lists = { [HASH]: [{ id: 1, addedAt: T0, note: 'hash' }], [RSN_ID]: [{ id: 1, addedAt: T0 + 1 }, { id: 2, addedAt: T0 }] };
    const file = (id) => JSON.stringify({ ...base, id, manual: { trading: { watchlist: lists[id] } } });
    await writeFile(path.join(dir, `${HASH}.json`), file(HASH));
    await writeFile(path.join(dir, 'rsn_test_main.json'), file(RSN_ID));
    const second = newStore({ mayJoin: () => false });
    await second.load();
    await second.apply({ accountHash: HASH, rsn: 'Test Main' });
    for (const id of [HASH, RSN_ID]) expect(second.get(id).manual.trading.watchlist, id).toEqual(lists[id]);
  });
});

// Two characters can carry one name: an account known by its number, and one known by name alone that turned out to be somebody
// else, such as the former owner of the name. A name alone reaches the numbered one. So whoever knows which account is meant
// names it outright.
describe('an account named by its address', () => {
  const NAMED_ID = 'rsn:test main';
  const fromHiscores = (attack) => ({ skills: section('hiscores', clock, skills(attack)) });

  // The numbered account and the one by name alone, both called Test Main.
  async function twoOfOneName() {
    await store.apply({ accountHash: HASH, rsn: 'Test Main', sections: { skills: section('exporter', T0, skills(90)) } });
    await store.apply({ accountId: NAMED_ID, rsn: 'Test Main' });
    clock += HOUR;
  }

  it('makes the account by name alone beside a numbered one of that name', async () => {
    await twoOfOneName();
    expect(store.list().map((account) => account.id).sort()).toEqual([HASH, NAMED_ID].sort());
    expect(await jsonFiles()).toEqual([`${HASH}.json`, 'rsn_test_main.json']);
    expect(store.get(NAMED_ID)).toMatchObject({ id: NAMED_ID, rsn: 'Test Main', sections: {} });
  });

  it('the name alone never reaches the numbered one where the account is named', async () => {
    await twoOfOneName();
    const numbered = store.get(HASH);

    const { account, changed, absorbedId } = await store.apply({ accountId: NAMED_ID, rsn: 'Test Main', sections: fromHiscores(40) });

    expect({ id: account.id, changed, absorbedId }).toEqual({ id: NAMED_ID, changed: true, absorbedId: undefined });
    expect(store.get(NAMED_ID).sections.skills).toEqual(section('hiscores', clock, skills(40)));
    expect(store.get(HASH)).toBe(numbered);
    expect((await readAccountFile(`${HASH}.json`)).sections.skills.value).toEqual(skills(90));
  });

  it('a name without an address still goes to the numbered one, as a name the player typed does', async () => {
    await twoOfOneName();
    const named = store.get(NAMED_ID);
    expect(store.resolveId({ rsn: 'test_main' })).toBe(HASH);
    expect(store.resolveId({ accountId: undefined, rsn: 'test_main' })).toBe(HASH);
    expect(store.findByRsn('Test Main').id).toBe(HASH);
    expect(store.get(NAMED_ID)).toBe(named);
  });

  it('data named for the number lands on the number, whatever name comes with it', async () => {
    await store.apply({ accountHash: HASH, rsn: 'Test Main' });
    await store.apply({ accountId: 'rsn:renamed since', rsn: 'Renamed Since' });
    const other = store.get('rsn:renamed since');
    clock += HOUR;

    const { account } = await store.apply({ accountId: HASH, rsn: 'Test Main', sections: fromHiscores(55) });

    expect(account.id).toBe(HASH);
    expect(store.get(HASH).sections.skills.value).toEqual(skills(55));
    expect(store.get('rsn:renamed since')).toBe(other);
    expect(store.resolveId({ accountId: NEGATIVE_HASH })).toBe(NEGATIVE_HASH);
    expect(store.resolveId({ accountId: HASH, accountHash: HASH, rsn: 'Any Name' })).toBe(HASH);
  });

  it('a mode that was looked up for the account by name alone lands on it', async () => {
    await twoOfOneName();
    await store.apply({ accountId: NAMED_ID, rsn: 'Test Main', mode: 'ironman', modeSource: 'hiscores', sections: {} });
    expect(store.get(NAMED_ID)).toMatchObject({ mode: 'ironman', modeSource: 'hiscores' });
    expect(store.get(HASH)).toMatchObject({ mode: 'unknown', modeSource: null });
  });

  it('an address that is neither a number nor the name is refused, and nothing is stored', async () => {
    await twoOfOneName();
    const before = store.list();
    const refused = [
      { accountId: 'rsn:somebody else', rsn: 'Test Main' }, // the name of another
      { accountId: 'rsn:Test Main', rsn: 'Test Main' }, // not as the store spells an id
      { accountId: 'rsn:', rsn: '' },
      { accountId: NAMED_ID }, // no name to hold it against
      { accountId: '', rsn: 'Test Main' },
      { accountId: '../x', rsn: 'Test Main' },
      { accountId: ' 12 ', rsn: 'Test Main' },
      { accountId: '12.5', rsn: 'Test Main' },
      { accountId: 12, rsn: 'Test Main' },
      { accountId: null, rsn: 'Test Main' },
      { accountId: NEGATIVE_HASH, accountHash: HASH, rsn: 'Test Main' }, // two numbers that differ
      { accountId: NAMED_ID, accountHash: HASH, rsn: 'Test Main' }, // by name alone, and a number
    ];
    for (const partial of refused) {
      expect(() => store.resolveId(partial), JSON.stringify(partial)).toThrow(TypeError);
      await expect(store.apply({ ...partial, sections: fromHiscores(1) }), JSON.stringify(partial)).rejects.toThrow(TypeError);
    }
    expect(store.list()).toEqual(before);
    expect(await jsonFiles()).toHaveLength(2);
  });

  it('an account that is stored under an id of another shape can still be named by it', async () => {
    await store.apply({ accountHash: 'hash-9', rsn: 'Odd One' });
    expect(store.resolveId({ accountId: 'hash-9', rsn: 'Odd One' })).toBe('hash-9');
    expect(() => store.resolveId({ accountId: 'hash-10', rsn: 'Odd One' })).toThrow(TypeError);
  });
});

describe('dropSource', () => {
  const stored = async () => {
    await store.apply({
      accountHash: HASH,
      rsn: 'Test Main',
      mode: 'ironman',
      modeSource: 'hiscores',
      sections: {
        skills: section('hiscores', T0, skills(70)),
        activities: section('hiscores', T0, { zulrah: 12 }),
        bank: section('exporter', T0, items(4151)),
      },
    });
    clock += HOUR;
    return store.get(HASH);
  };

  it('takes the sections of that source alone', async () => {
    const before = await stored();
    const heard = [];
    store.onChange((account) => heard.push(account.revision));

    const after = await store.dropSource(HASH, 'hiscores');

    expect(Object.keys(after.sections)).toEqual(['bank']);
    expect(after.sections.bank).toBe(before.sections.bank);
    // The mode is no section: what the hiscores said of it stays.
    expect(after).toMatchObject({ mode: 'ironman', modeSource: 'hiscores', rsn: 'Test Main', revision: before.revision + 1, updatedAt: clock });
    expect(after.manual).toBe(before.manual);
    expect(store.get(HASH)).toBe(after);
    expect(await readAccountFile(`${HASH}.json`)).toEqual(JSON.parse(JSON.stringify(after)));
    expect(heard).toEqual([after.revision]);
  });

  it('a second time changes nothing and writes nothing', async () => {
    await stored();
    const after = await store.dropSource(HASH, 'hiscores');
    const writes = vi.mocked(writeJsonAtomic).mock.calls.length;
    const heard = [];
    store.onChange((account) => heard.push(account.revision));

    expect(await store.dropSource(HASH, 'hiscores')).toBe(after);
    expect(await store.dropSource(HASH, 'questhelper')).toBe(after);

    expect(vi.mocked(writeJsonAtomic).mock.calls).toHaveLength(writes);
    expect(heard).toEqual([]);
  });

  it('is there after a restart', async () => {
    await stored();
    await store.dropSource(HASH, 'hiscores');
    const second = newStore();
    await second.load();
    expect(Object.keys(second.get(HASH).sections)).toEqual(['bank']);
  });

  it('answers null for an account the store does not hold, and refuses what is no source', async () => {
    await stored();
    expect(await store.dropSource('rsn:nobody', 'hiscores')).toBeNull();
    for (const source of ['', null, undefined, 7]) await expect(store.dropSource(HASH, source)).rejects.toThrow(TypeError);
    expect(Object.keys(store.get(HASH).sections).sort()).toEqual(['activities', 'bank', 'skills']);
  });
});
