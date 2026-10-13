// The setup context: what every setup function shares for one account and one state of the
// datasets, and the requirement context that is made from it for one call.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { createSetupContext, reqContext } from '../../../src/shared/setup/context.js';
import {
  accountWith,
  activity,
  bank,
  callFor,
  conditionIndex,
  contextFor,
  groups,
  index,
  itemSets,
  monsterRows,
  prices,
  staffOrder,
  weaponOrder,
} from './data.js';

const SETUP_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../src/shared/setup');

describe('context', () => {
  it('createSetupContext adds ownership and monstersOf', () => {
    const account = accountWith({ bank: bank('mid') });
    const ctx = contextFor(account);

    expect(ctx.ownership.bankKnown).toBe(true);
    // The mid bank holds an Abyssal whip.
    expect(ctx.ownership.qty(4151)).toBe(1);

    // Vorkath has two rows: the fight of Dragon Slayer II and the one after the quest.
    const rows = ctx.monstersOf(activity('Vorkath/Strategies'));
    expect(rows.map((row) => row.sub)).toEqual(['Vorkath#Dragon Slayer II', 'Vorkath#Post-quest']);
    expect(rows).toEqual(monsterRows().filter((row) => row.page === 'Vorkath'));
    for (const row of rows) expect(row.attributes).toEqual(['dragon', 'undead', 'fiery']);
    // An activity that is about no monster, and no activity at all.
    expect(activity('One-defence pure').monsters).toEqual([]);
    expect(ctx.monstersOf(activity('One-defence pure'))).toEqual([]);
    expect(ctx.monstersOf(null)).toEqual([]);
    expect(ctx.monstersOf({})).toEqual([]);
  });

  it('keeps what it is given', () => {
    const account = accountWith({ bank: bank('mid') });
    const ctx = contextFor(account);

    expect(ctx.account).toBe(account);
    expect(ctx.index).toBe(index());
    expect(ctx.groups).toBe(groups());
    expect(ctx.conditionIndex).toBe(conditionIndex());
    expect(ctx.sets).toBe(itemSets());
    expect(ctx.prices).toBe(prices());
    expect(ctx.monsters).toBe(monsterRows());
    expect(ctx.weaponOrder).toBe(weaponOrder());
    expect(ctx.staffOrder).toBe(staffOrder());
    // Not built before the inventory advice.
    expect(ctx.classIndex).toBeNull();
    // What is not given is null: the orders too.
    const bare = createSetupContext({ account, index: index() });
    expect(bare.weaponOrder).toBeNull();
    expect(bare.staffOrder).toBeNull();
    expect(Object.keys(ctx).sort()).toEqual([
      'account', 'classIndex', 'conditionIndex', 'groups', 'index', 'monsters', 'monstersOf', 'ownership',
      'prices', 'sets', 'staffOrder', 'weaponOrder',
    ]);
  });

  it('counts a Grand Exchange set as its pieces', () => {
    // 12877 is Dharok's armour set; 4716 its helm.
    const ctx = contextFor(accountWith({ bank: [{ id: 12877, qty: 1 }] }));

    expect(ctx.ownership.qty(4716)).toBe(1);
    expect(ctx.ownership.counts.get(4716)).toBe(1);
  });

  it('works without an account, without sets and without monsters', () => {
    const ctx = createSetupContext({ account: null, index: index(), groups: null, conditionIndex: conditionIndex() });

    expect(ctx.account).toBeNull();
    expect(ctx.ownership.bankKnown).toBe(false);
    expect(ctx.ownership.poolComplete).toBe(false);
    expect(ctx.sets).toBeNull();
    expect(ctx.prices).toBeNull();
    expect(ctx.monsters).toEqual([]);
    expect(ctx.monstersOf(activity('Vorkath/Strategies'))).toEqual([]);
  });

  it('monstersOf tells a monster from its copy on another page', () => {
    // The wiki has the King Black Dragon twice under one name and version.
    const row = (page) => ({ page, sub: page, name: 'King Black Dragon', attributes: ['dragon'] });
    const monsters = [row('King Black Dragon'), row('King Black Dragon (PvM Arena)'), { page: 'Zulrah', sub: 'Zulrah#Magma', name: 'Zulrah', attributes: [] }];
    const ctx = contextFor(accountWith({}), { monsters });
    const of = (...named) => ctx.monstersOf({ monsters: named }).map((found) => found.sub);

    expect(of({ name: 'King Black Dragon', version: '', page: 'King Black Dragon' })).toEqual(['King Black Dragon']);
    // Without a page the name and the version are all there is.
    expect(of({ name: 'King Black Dragon', version: '' })).toEqual(['King Black Dragon', 'King Black Dragon (PvM Arena)']);
    expect(of({ name: 'Zulrah', version: 'Magma', page: 'Zulrah' })).toEqual(['Zulrah#Magma']);
    expect(of({ name: 'Zulrah', version: 'Serpentine', page: 'Zulrah' })).toEqual([]);
    // No version asks for every version; each row is answered once, in the order of the dataset.
    expect(of({ name: 'Zulrah' }, { name: 'King Black Dragon', page: 'King Black Dragon' }, { name: 'Zulrah', version: 'Magma' }))
      .toEqual(['King Black Dragon', 'Zulrah#Magma']);
  });

  it("reqContext hands on the pool's completeness and the call's lookups", () => {
    const bankOnly = accountWith({ bank: bank('mid') });
    const everything = accountWith({ bank: bank('mid'), inventory: [], equipment: [] });
    const call = { ...callFor(activity('Vorkath/Strategies'), null, { onTask: true }), kcOf: (key) => (key === 'vorkath' ? 50 : null) };

    const partial = reqContext(contextFor(bankOnly), call);
    expect(partial.complete).toBe(false);
    expect(partial.account).toBe(bankOnly);
    expect(partial.counts.get(4151)).toBe(1);
    expect(partial.kcOf).toBe(call.kcOf);
    expect(partial.kcOf('vorkath')).toBe(50);
    expect(partial.onTaskFor(['Vorkath'])).toBe(true);
    expect(Object.keys(partial).sort()).toEqual(['account', 'complete', 'counts', 'kcOf', 'onTaskFor']);

    const ctx = contextFor(everything);
    expect(reqContext(ctx, call).complete).toBe(true);
    expect(reqContext(ctx, call).counts).toBe(ctx.ownership.counts);
    expect(reqContext(ctx, callFor(null, null, { onTask: 'unknown' })).onTaskFor([])).toBe('unknown');
    expect(reqContext(ctx, callFor(null, null)).onTaskFor([])).toBe(false);
    expect(reqContext(ctx, callFor(null, null)).kcOf('vorkath')).toBeNull();
    // A call that lacks a part says "not known", never "no".
    expect(reqContext(ctx, {}).onTaskFor([])).toBe('unknown');
    expect(reqContext(ctx, undefined).kcOf('vorkath')).toBeNull();
  });

  it('imports nothing from buildSetup.js or select.js', () => {
    // buildSetup.js and select.js import these two; an import back would be a circle.
    for (const file of ['context.js', 'conditions.js']) {
      const source = readFileSync(path.join(SETUP_DIR, file), 'utf8');
      const imports = [...source.matchAll(/^\s*(?:import|export)\b[^;]*?\bfrom\s*['"]([^'"]+)['"]/gm)].map((match) => match[1]);

      expect(imports.length, file).toBeGreaterThan(0);
      for (const name of imports) expect(name, file).not.toMatch(/buildSetup|select/);
    }
  });
});
