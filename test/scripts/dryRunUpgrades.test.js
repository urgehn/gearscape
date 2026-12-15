// The Upgrades pass of the dry run (scripts/dry-run-upgrades.mjs; stage 3b part 2 plan, sections 6 to 8).
// The pass goes over the saved wiki data when it is run, which no test reads. Here it goes over a cache
// seeded from the fixtures, with the engines of the app as the judge of every claim; the golden cases and
// the verdict are held to lists doctored in one place. Every bank is invented.
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { datasetValues, writeDatasetCache } from '../../scripts/data/seed-cache.mjs';
import {
  UPGRADE_BANKS, UPGRADE_FAULTS, UPGRADE_GOLDEN, appProblem, firstLines, goldenProblems, measureUpgrades, pageLines, stepsOf, upgradesAccount, upgradesArgs, upgradesFor, upgradesReport, upgradesVerdict,
  upgradesWorld,
} from '../../scripts/dry-run-upgrades.mjs';
import { fixtureRaw } from '../../scripts/smoke-profile.mjs';
import { reason } from '../../src/shared/setup/reasons.js';
import * as fx from '../shared/setup/data.js';

const LINE = /^[A-Za-z][A-Za-z0-9 ._()-]*: -?\d+(\.\d+)?$/;
const itemsOf = (account) => account.sections.bank.value.items;

describe('dry run, upgrades: the arguments, the report and the verdict', () => {
  it('dryRunUpgrades: one bank or all eight, and no folder of RuneLite', () => {
    expect(() => upgradesArgs([])).toThrow(/--saved is required/);
    expect(() => upgradesArgs(['--saved', 'x', '--bank', 'mine'])).toThrow(/--bank is one of early, mid/);
    expect(() => upgradesArgs(['--saved', 'x', '--cache', 'C:/Users/someone/.runelite/x'])).toThrow(/refused: --cache/);
    expect(() => upgradesArgs(['--saved', 'x', '--account', 'y'])).toThrow(/unknown argument: --account/);
    expect(() => upgradesArgs(['--saved', '--read'])).toThrow(/--saved needs a value/);
    expect(upgradesArgs(['--saved', os.tmpdir(), '--cache', 'c', '--read'])).toMatchObject({ cache: 'c', banks: [...UPGRADE_BANKS], read: true });
    expect(upgradesArgs(['--saved', os.tmpdir(), '--bank', 'late'])).toMatchObject({ banks: ['late'], read: false });
  });

  it('dryRunUpgrades: a report of numbers, and a verdict that names every kind of fault, a slow list and a run that checked nothing', () => {
    const stats = (faults = {}, more = {}) => ({ places: 40, entries: 20, claims: 123, hidden: 11, faults: { ...Object.fromEntries(UPGRADE_FAULTS.map((fault) => [fault, 0])), ...faults }, ms: { slowestList: 300, longestStretch: 20, checks: 3000 }, ...more });
    expect(upgradesVerdict(stats())).toEqual([]);
    const lines = upgradesReport(stats());
    expect(new Set(lines).size).toBe(lines.length);
    for (const line of lines) expect(line).toMatch(LINE);
    for (const fault of UPGRADE_FAULTS) {
      expect(upgradesVerdict(stats({ [fault]: 1 })), fault).toEqual([expect.stringMatching(/^upgrades: 1 \S/)]);
      expect(upgradesVerdict(stats({ [fault]: 2 })), fault).toEqual([expect.stringMatching(/^upgrades: 2 \S/)]);
    }
    expect(upgradesVerdict(stats({}, { claims: 0 }))).toEqual(['upgrades: no claims were checked']);
    expect(upgradesVerdict(stats({}, { ms: { slowestList: 300, longestStretch: 80, checks: 1 } }))).toEqual(['upgrades: longestStretch took 80 ms, over 50']);
  });

  it('dryRunUpgrades: the accounts of a bank: its coins count as coins, an item is taken out or put in, and each is an account of its own', () => {
    const mid = upgradesAccount('mid', fx.FIXTURE_NOW);
    expect(itemsOf(mid).find(({ id }) => id === 995)).toMatchObject({ qty: 12_000_000 });
    expect(itemsOf(mid).some(({ id }) => id === 617)).toBe(false);
    const without = upgradesAccount('mid', fx.FIXTURE_NOW, { less: [4151] });
    expect(itemsOf(mid).some(({ id }) => id === 4151)).toBe(true);
    expect(itemsOf(without).some(({ id }) => id === 4151)).toBe(false);
    const more = upgradesAccount('mid', fx.FIXTURE_NOW, { more: [20997] });
    expect(itemsOf(more).at(-1)).toEqual({ id: 20997, qty: 1 });
    const iron = upgradesAccount('mid', fx.FIXTURE_NOW, { mode: 'ironman' });
    expect([mid.mode, iron.mode]).toEqual(['main', 'ironman']);
    expect(new Set([mid.id, without.id, more.id, iron.id]).size).toBe(4);
  });
});

describe('dry run, upgrades: the golden cases', () => {
  const entry = (name, more = {}) => ({ name, slot: 'weapon', price: 5e5, score: 1, bosses: 9, slayer: false, goalId: null, at: [], ...more });
  const model = (...groups) => ({ groups: groups.map(([key, ...entries]) => ({ key, heading: key, shown: 10, entries })) });
  const problems = (label, shown) => goldenProblems(UPGRADE_GOLDEN.find((golden) => golden.label.startsWith(label)), shown);

  it('dryRunUpgrades: the whip is among the first three of its price and at five bosses, whatever else the cash buys', () => {
    const whip = entry('Abyssal whip', { score: 3 });
    const dear = ['A', 'B', 'C', 'D'].map((name) => entry(name, { price: 5e6, score: 9 }));
    expect(problems('mid', model(['buy', ...dear, entry('E', { score: 5 }), entry('F', { score: 4 }), whip]))).toEqual([]);
    expect(problems('mid', model(['buy', ...['E', 'F', 'G'].map((name) => entry(name, { score: 5 })), whip]))).toEqual(['golden: mid without its whip: Abyssal whip is number 4 of its price, not among the first 3']);
    expect(problems('mid', model(['buy', { ...whip, bosses: 4 }]))).toEqual(['golden: mid without its whip: Abyssal whip is better at 4 bosses, not at 5 or more']);
    expect(problems('mid', model(['buy', ...dear]))).toEqual(['golden: mid without its whip: Abyssal whip is not offered']);
  });

  it('dryRunUpgrades: the late bank is offered nothing it has outgrown, and the Amulet of rancour first up to 100M', () => {
    const rancour = entry('Amulet of rancour', { price: 51e6, score: 7 });
    expect(problems('late', model(['buy', rancour, entry('A', { price: 5e8, score: 9 })]))).toEqual([]);
    expect(problems('late', model(['buy', entry('B', { price: 6e7, score: 8 }), rancour]))).toEqual(['golden: late: B is the first up to 100000000, not Amulet of rancour']);
    expect(problems('late', model(['buy', rancour, entry('Dragon scimitar')], ['earn', entry('Helm of Neitiznot', { price: null })]))).toEqual(['golden: late: Helm of Neitiznot is offered', 'golden: late: Dragon scimitar is offered']);
  });

  it('dryRunUpgrades: the early ironman has his gloves and his cape to earn', () => {
    const gloves = entry('Barrows gloves', { price: null, goalId: 'unlock:barrows-gloves' });
    expect(problems('early', model(['all', entry('A')], ['earn', gloves, entry('Fire cape')]))).toEqual([]);
    expect(problems('early', model(['all', entry('A'), entry('Fire cape')], ['earn', gloves]))).toEqual(['golden: early as an ironman: Fire cape is not under "To earn"']);
  });

  it('dryRunUpgrades: the first fifteen entries stand under what the page puts over them, and what is to earn is never cut away', () => {
    const many = Array.from({ length: 14 }, (_, i) => entry(`Item ${i}`, { price: 1500, score: 20 - i }));
    const shown = model(['buy', ...many], ['earn', ...Array.from({ length: 7 }, (_, i) => entry(`Goal ${i}`, { price: null, goalId: 'x', bosses: 1, slayer: true }))]);
    shown.groups.splice(1, 0, { key: 'save', heading: 'Worth saving for', upTo: 1e6, shown: 5, entries: [entry('Dear', { price: 2.5e5 }), entry('Dearer', { price: 9e5 })] });
    shown.groups[2].shown = 5;

    const lines = firstLines(shown);
    expect(lines.filter((line) => line.endsWith(':'))).toEqual(['buy:', 'Worth saving for, up to 1M:', 'earn:']);
    expect(lines).toContain('  Item 0 | weapon | 1.5K | 9 bosses | score 20');
    expect(lines).toContain('  Dear | weapon | 250K | 9 bosses | score 1');
    expect(lines).not.toContain('  Dearer | weapon | 900K | 9 bosses | score 1');
    expect(lines.slice(-5)).toEqual(Array.from({ length: 5 }, (_, i) => `  Goal ${i} | weapon | to earn | 1 boss and Slayer | score 1`));
    expect(firstLines({ groups: [], none: reason('UPGRADE_NONE') })).toEqual(['Nothing was found that the wiki lists above your gear and that you can wear now.']);
  });

  it('dryRunUpgrades: the items to earn are put in the order of Next steps as the app shows it, as the engines put them', () => {
    const view = {
      pinned: { id: 'unlock:b', group: 'almost' },
      groups: [{ id: 'now', goals: [{ id: 'unlock:a', group: 'now' }] }, { id: 'almost', goals: [] }, { id: 'later', goals: [{ id: 'unlock:c', group: 'later' }] }, { id: 'unknown', goals: [{ id: 'unlock:e', group: 'unknown' }] }],
    };
    expect(['unlock:a', 'unlock:b', 'unlock:c', 'unlock:e', 'unlock:d'].map(stepsOf(view))).toEqual(['now', 'almost', 'later', 'unknown', null]);
    // Without Next steps, no goal stands anywhere.
    expect(stepsOf(null)('unlock:a')).toBeNull();
  });

  it('dryRunUpgrades: the list the app shows is the one made here, entry by entry and claim by claim', () => {
    const at = (activityId, row) => ({ activityId, variantId: `${activityId}#g0`, row });
    const made = () => model(['buy', entry('A', { at: [at('boss:zulrah', 1), at('boss:vorkath', 2)] }), entry('B', { at: [at('boss:zulrah', 3)] })], ['earn', entry('C', { price: null, goalId: 'unlock:c' })]);
    expect(appProblem(made(), made())).toBeNull();
    // The app's view carries more than the model; only the list is compared.
    expect(appProblem(made(), { ...made(), accountId: 'x', places: 40 })).toBeNull();

    const without = made();
    without.groups[0].entries.pop();
    expect(appProblem(made(), without)).toBe('the app shows buy: A, and this list A, B');
    expect(appProblem(made(), { groups: made().groups.slice(1) })).toBe('the app shows the groups earn, and this list buy, earn');
    expect(appProblem(made(), { groups: [] })).toBe('the app shows the groups none, and this list buy, earn');
    const moved = made();
    moved.groups[0].entries[0].at[1].row = 1;
    expect(appProblem(made(), moved)).toBe('the app claims A at boss:zulrah boss:zulrah#g0 choice 1, boss:vorkath boss:vorkath#g0 choice 1, and this list A at boss:zulrah boss:zulrah#g0 choice 1, boss:vorkath boss:vorkath#g0 choice 2');
    const dearer = made();
    dearer.groups[0].entries[1].price = 6e5;
    expect(appProblem(made(), dearer)).toBe('the app prices B at 600000, and this list at 500000');
    expect(appProblem(made(), null)).toBe('the app shows no list');
  });
});

describe('dry run, upgrades: the pass over the fixtures', () => {
  let dir = null;
  let world = null;
  beforeAll(async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), 'gearscape-upgrades-'));
    await writeDatasetCache(dir, await datasetValues(fixtureRaw(), { slices: true }), Date.now());
    world = await upgradesWorld({ cache: dir, tables: fx.tables() });
  }, 60_000);
  afterAll(async () => {
    if (dir !== null) await rm(dir, { recursive: true, force: true });
  });

  it('dryRunUpgrades: the app wears what the list of the late bank claims, its boss list agrees on what is open, and nothing is asked of a server', async () => {
    const { stats, problems, model } = await measureUpgrades(world, 'late', { now: fx.FIXTURE_NOW });

    // The golden order is that of all forty places, of which the fixtures hold a dozen.
    expect(problems.filter((problem) => !problem.includes('golden'))).toEqual([]);
    expect(stats.entries).toBeGreaterThan(0);
    expect(stats.claims).toBeGreaterThan(stats.entries);
    expect(stats.places).toBeGreaterThan(8);
    expect(model.groups[0].entries.map(({ name }) => name)).not.toContain('Dragon scimitar');
    expect(pageLines(model).join('\n')).toMatch(/^Ordered by .*\n\n## You can buy now \(\d+\)\n/);
  }, 120_000);

  it('dryRunUpgrades: a claim the app does not keep is named with its boss and its setup', async () => {
    // Engines that pass over every amulet the bank of the list did not have.
    const own = new Set(itemsOf(upgradesAccount('late', fx.FIXTURE_NOW)).map(({ id }) => id));
    const setup = async (...asked) => {
      const view = structuredClone(await world.engines.setup(...asked));
      if (view.result?.slots.neck.pick && !own.has(view.result.slots.neck.pick.ownedId)) view.result.slots.neck.pick = null;
      return view;
    };
    const { stats, problems, model } = await measureUpgrades({ ...world, engines: { ...world.engines, setup } }, 'late', { now: fx.FIXTURE_NOW });
    const rancour = model.groups.flatMap((group) => group.entries).find(({ name }) => name === 'Amulet of rancour');

    expect(rancour.at.length).toBeGreaterThan(2);
    const said = problems.filter((problem) => problem.startsWith('late: its own cash: U7: Amulet of rancour'));
    expect(said).toEqual(rancour.at.map(({ name, setup: label }) => `late: its own cash: U7: Amulet of rancour at ${name}, ${label} is not worn with it in the bank: nothing is`));
    // Engine timing (the slowestList/longestStretch budgets) is measured on the wall clock and
    // flakes under full parallel test load; the standalone `npm run dry-run-upgrades` enforces it
    // on a quiet machine. This test is about claim correctness, so drop any timing fault first.
    const verdict = upgradesVerdict(stats).filter((reason) => !/ took \d+ ms, over \d+$/.test(reason));
    expect(verdict).toEqual([expect.stringMatching(/^upgrades: \d+ claims? that the app does not keep in its setup$/)].concat(stats.faults.golden > 0 ? [expect.stringMatching(/golden/)] : []));
  }, 120_000);

  it('dryRunUpgrades: a list of the app that is not the one made here is a fault of its own', async () => {
    // Engines whose page leaves out the first entry of every list.
    const upgrades = async (...asked) => {
      const view = structuredClone(await world.engines.upgrades(...asked));
      if (view?.groups?.length > 0) view.groups[0].entries.shift();
      return view;
    };
    const { stats, problems } = await measureUpgrades({ ...world, engines: { ...world.engines, upgrades } }, 'late', { now: fx.FIXTURE_NOW });

    expect(stats.faults.app).toBe(2);
    expect(problems.filter((problem) => problem.includes(': app: '))).toEqual([
      expect.stringMatching(/^late: its own cash: app: the app shows buy: /),
      expect.stringMatching(/^late: an ironman: app: the app shows all: /),
    ]);
    expect(upgradesVerdict(stats)).toContain('upgrades: 2 lists of the app differ from the ones made here');
  }, 120_000);

  it('dryRunUpgrades: an ironman reads no price, and the page of a bank nobody synced has no list', async () => {
    const iron = (await upgradesFor(world, upgradesAccount('early', fx.FIXTURE_NOW, { mode: 'ironman' }))).model;
    expect(iron.ironman).toBe(true);
    expect(pageLines(iron).join('\n')).not.toMatch(/\bbuy\b|\d(\.\d)?[KM]\b/);
    const account = upgradesAccount('early', fx.FIXTURE_NOW);
    const { model } = await upgradesFor(world, { ...account, sections: { ...account.sections, bank: null } });
    expect(model.state).toBe('noBank');
  }, 60_000);
});
