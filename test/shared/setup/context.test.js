// The setup context: what every setup function shares for one account and one state of the
// datasets, the requirement context that is made from it for one call, and the two readings of
// a wiki name that every view model shares.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { resolveName } from '../../../src/shared/items/wikiIndex.js';
import { buildActivity } from '../../../src/shared/setup/activity.js';
import { midPrice } from '../../../src/shared/prices.js';
import { callZone, createSetupContext, namedId, refView, reqContext, tradeOf, tradeOfId } from '../../../src/shared/setup/context.js';
import {
  accountWith,
  activity,
  activityEnv,
  bank,
  callFor,
  classIndex,
  conditionIndex,
  contextFor,
  deathIndex,
  groups,
  index,
  itemSets,
  monsterRows,
  prices,
  requiredIndex,
  skillIndex,
  slayerEntry,
  specialOrder,
  staffOrder,
  syntheticPage,
  tables,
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
    // Worked out once per activity, and shared: the same frozen answer each time (review of the
    // built work, finding 12, where the Wilderness rule asked it thousands of times a setup).
    const vorkath = activity('Vorkath/Strategies');
    expect(ctx.monstersOf(vorkath)).toBe(ctx.monstersOf(vorkath));
    expect(Object.isFrozen(ctx.monstersOf(vorkath))).toBe(true);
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
    expect(ctx.specialOrder).toBe(specialOrder());
    expect(ctx.staffOrder).toBe(staffOrder());
    expect(ctx.classIndex).toBe(classIndex());
    expect(ctx.requiredIndex).toBe(requiredIndex());
    expect(ctx.combatClasses).toBe(tables().slayerCombatClasses);
    expect(ctx.deathIndex).toBe(deathIndex());
    // What is not given is null: the orders, the classes, the rows of required items and the
    // death table too.
    const bare = createSetupContext({ account, index: index() });
    expect(bare.weaponOrder).toBeNull();
    expect(bare.gearOrder).toBeNull();
    expect(bare.specialOrder).toBeNull();
    expect(bare.staffOrder).toBeNull();
    expect(bare.classIndex).toBeNull();
    expect(bare.requiredIndex).toBeNull();
    expect(bare.combatClasses).toBeNull();
    expect(bare.deathIndex).toBeNull();
    // The progress catalogue's tables (the stage 3b part 1 plan, D8) are null until given.
    expect(bare).toMatchObject({ questPoints: null, caTiers: null, questParts: null });
    // So is what helps a skill (the stage 3b part 2 plan, task 2).
    expect(bare.skilling).toBeNull();
    expect(ctx.skilling).toBe(skillIndex());
    const questPoints = new Map([['cook\'s assistant', 1]]);
    const caTiers = { tiers: [] };
    const questParts = { 'test quest': ['Test Quest - Part One'] };
    const progress = createSetupContext({ account, index: index(), questPoints, caTiers, questParts });
    expect(progress.questPoints).toBe(questPoints);
    expect(progress.caTiers).toBe(caTiers);
    expect(progress.questParts).toBe(questParts);
    expect(Object.keys(ctx).sort()).toEqual([
      'account', 'caTiers', 'classIndex', 'combatClasses', 'conditionIndex', 'deathIndex', 'gearOrder', 'groups', 'index', 'monsters', 'monstersOf',
      'ownership', 'prices', 'questParts', 'questPoints', 'requiredIndex', 'sets', 'skilling', 'specialOrder', 'staffOrder', 'weaponOrder',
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
    expect(Object.keys(partial).sort()).toEqual(['account', 'caTiers', 'complete', 'counts', 'kcOf', 'onTaskFor', 'questParts', 'questPoints']);
    // The progress catalogue's tables come from the context, null where it has none (D8).
    expect(partial).toMatchObject({ questPoints: null, caTiers: null, questParts: null });
    const questPoints = new Map([['cook\'s assistant', 1]]);
    const caTiers = { tiers: [] };
    const questParts = { 'test quest': ['Test Quest - Part One'] };
    const withProgress = reqContext(contextFor(bankOnly, { questPoints, caTiers, questParts }), call);
    expect(withProgress.questPoints).toBe(questPoints);
    expect(withProgress.caTiers).toBe(caTiers);
    expect(withProgress.questParts).toBe(questParts);

    const ctx = contextFor(everything);
    expect(reqContext(ctx, call).complete).toBe(true);
    expect(reqContext(ctx, call).counts).toBe(ctx.ownership.counts);
    expect(reqContext(ctx, callFor(null, null, { onTask: 'unknown' })).onTaskFor([])).toBe('unknown');
    expect(reqContext(ctx, callFor(null, null)).onTaskFor([])).toBe(false);
    expect(reqContext(ctx, callFor(null, null)).kcOf('vorkath')).toBeNull();
    // A requirement speaks of the account: where the setup is for a task, its own task answers.
    for (const own of [false, 'unknown']) {
      expect(reqContext(ctx, { taskCtx: { onTask: true, taskName: 'Cerberus', category: null, own } }).onTaskFor(['Cerberus'])).toBe(own);
    }
    // A call that lacks a part says "not known", never "no".
    expect(reqContext(ctx, {}).onTaskFor([])).toBe('unknown');
    expect(reqContext(ctx, undefined).kcOf('vorkath')).toBeNull();
  });

  it('refView shows a wiki name by its page, namedId says which item the name itself names', () => {
    const read = (name, slot = null) => resolveName(index(), groups(), name, slot);

    // A dose is shown by the potion's page (the four-dose potion, 2434); the name names 139.
    const threeDose = read('Prayer potion(3)');
    expect(refView(index(), threeDose)).toEqual({ wikiName: 'Prayer potion(3)', kind: 'item', id: 2434, image: index().imageOf(2434) });
    expect(Object.keys(refView(index(), threeDose))).toEqual(['wikiName', 'kind', 'id', 'image']);
    expect(namedId(threeDose)).toBe(139);
    // The name of a page names the version the page is shown by.
    expect(namedId(read('Prayer potion'))).toBe(2434);
    expect(refView(index(), read('Prayer potion')).id).toBe(2434);
    // The wiki's "(ri)" is the imbued, charged ring 20657, on the page of the ring 19710.
    expect(refView(index(), read('Ring of suffering (ri)')).id).toBe(19710);
    expect(namedId(read('Ring of suffering (ri)'))).toBe(20657);
    // A group is shown by, and named as, its first member.
    const blessing = read('God blessing', 'ammo');
    expect(blessing.kind).toBe('group');
    expect(refView(index(), blessing)).toMatchObject({ wikiName: 'God blessing', kind: 'group', id: blessing.itemIds[0] });
    expect(namedId(blessing)).toBe(blessing.itemIds[0]);
    // A name that is no item has no id and no picture.
    expect(refView(index(), read('Gnome hat'))).toEqual({ wikiName: 'Gnome hat', kind: 'text', id: null, image: null });
    expect(namedId(read('Gnome hat'))).toBeNull();
    expect(namedId(null)).toBeNull();
  });

  it('tradeOfId: as tradeOf for the named id of a ref', () => {
    const ctx = contextFor(accountWith({}));
    const read = (name, slot = null) => resolveName(index(), groups(), name, slot);
    const mid = (id) => midPrice(prices()[id]);

    // Its own price first: the undamaged Dharok's greataxe (4718).
    expect(tradeOfId(ctx, 4718)).toEqual({ price: mid(4718), tradeable: true });
    // The charged blowpipe (12926) cannot be traded; its empty version (12924) can.
    expect(mid(12926)).toBeNull();
    expect(tradeOfId(ctx, 12926)).toEqual({ price: mid(12924), tradeable: true });
    // No version of the Fire cape's page can be traded; an id the index does not know is not known.
    expect(tradeOfId(ctx, 6570)).toEqual({ price: null, tradeable: false });
    expect(tradeOfId(ctx, 999999)).toEqual({ price: null, tradeable: null });
    expect(tradeOfId(ctx, null)).toEqual({ price: null, tradeable: null });
    // Without prices nothing has one.
    expect(tradeOfId(contextFor(accountWith({}), { prices: null }), 4718)).toEqual({ price: null, tradeable: true });

    // tradeOf asks it for the item a name itself names.
    for (const name of ['Toxic blowpipe', "Dharok's greataxe", 'Fire cape', 'Prayer potion(3)', 'Ring of suffering (ri)']) {
      const ref = read(name);
      expect(tradeOf(ctx, ref), name).toEqual(tradeOfId(ctx, namedId(ref)));
    }
    // A group has no one price and a name that is no item nothing.
    const blessing = read('God blessing', 'ammo');
    expect(tradeOf(ctx, blessing)).toEqual({ price: null, tradeable: index().isTradeable(namedId(blessing)) });
    expect(tradeOf(ctx, read('Gnome hat'))).toEqual({ price: null, tradeable: null });
  });

  it("callZone: Vet'ion in and wilderness; the King Black Dragon approach and not wilderness; Zulrah null; a Slayer activity of a Krystilia task task and wilderness; a boss with a zone keeps its zone on a Krystilia task", () => {
    // A boss's activity as the catalogue builds it: its row's zone travels with it. The fixtures
    // hold no page of the two, so one table written for the test stands in for theirs.
    const bossOf = (key) => buildActivity({
      id: `boss:${key}`,
      kind: 'boss',
      title: key,
      pages: [{ page: syntheticPage({ weapon: ['Abyssal whip'] }), role: 'strategy' }],
      monsters: [],
      slayer: null,
      wilderness: tables().bossKeys.rows.find((row) => row.key === key).wilderness,
    }, activityEnv());
    const vetion = bossOf('vetion');
    const kbd = bossOf('king-black-dragon');
    const zulrah = activity('Zulrah/Strategies');
    const demons = slayerEntry('Greater Demons').activity;

    expect(callZone(vetion, false)).toEqual({ zone: 'in', wilderness: true });
    // The lair lies outside the Wilderness: the rule of a Wilderness setup, no Wilderness weapon.
    expect(callZone(kbd, false)).toEqual({ zone: 'approach', wilderness: false });
    expect(callZone(zulrah, false)).toEqual({ zone: null, wilderness: false });
    expect(callZone(demons, true)).toEqual({ zone: 'task', wilderness: true });
    expect(callZone(demons, false)).toEqual({ zone: null, wilderness: false });
    // A boss the task counts for: its own zone where it has one, else the task's.
    expect(callZone(vetion, true)).toEqual({ zone: 'in', wilderness: true });
    expect(callZone(kbd, true)).toEqual({ zone: 'approach', wilderness: false });
    expect(callZone(zulrah, true)).toEqual({ zone: 'task', wilderness: true });
    // Only the word true is a task of Krystilia's; a zone that is none of the two is none.
    for (const given of ['yes', 1, null, undefined]) expect(callZone(demons, given), String(given)).toEqual({ zone: null, wilderness: false });
    expect(callZone({ ...zulrah, wilderness: { zone: 'deep' } }, false)).toEqual({ zone: null, wilderness: false });
    expect(callZone(null, false)).toEqual({ zone: null, wilderness: false });
    expect(callZone(undefined, true)).toEqual({ zone: 'task', wilderness: true });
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
