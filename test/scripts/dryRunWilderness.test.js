// The Wilderness pass of the dry run (scripts/dry-run-wilderness.mjs; the Wilderness plan, task 9):
// its own check of a setup, the golden table, its runs and its report. The pass itself goes over
// the saved wiki data, which no test reads; here the setups are built from the fixtures by the
// app's own buildSetup(), as the engines build them, the check is given the same fixture data, and
// each fault is shown to fail on a setup doctored in one place. The engines are the app's over a
// seeded fixture cache in one test, and stand-ins in the others.
import { readFileSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { datasetValues, writeDatasetCache } from '../../scripts/data/seed-cache.mjs';
import { BUDGETS_MS, STAFF_PAIRS, dryRunReport, dryRunVerdict, krystiliaCategoriesOf, measureWilderness } from '../../scripts/dry-run.mjs';
import {
  WILDERNESS_BUDGETS_MS,
  WILDERNESS_DEFAULTS,
  WILDERNESS_FAULTS,
  WILDERNESS_GOLDEN,
  WILDERNESS_KEPT,
  WILDERNESS_LIMITS,
  WILDERNESS_ORDER_MARGIN,
  WILDERNESS_SETTINGS,
  fightOf,
  goldenProblems,
  measureWildernessPass,
  wildernessAccount,
  wildernessCheck,
  wildernessCheckData,
  wildernessReportLines,
  wildernessRuns,
  wildernessVerdict,
} from '../../scripts/dry-run-wilderness.mjs';
import { fixtureRaw, withWildernessPages } from '../../scripts/smoke-profile.mjs';
import { sectionValue } from '../../src/shared/account.js';
import { midPrice } from '../../src/shared/prices.js';
import { buildSetup, otherInventories, summariseVariants } from '../../src/shared/setup/buildSetup.js';
import { reason } from '../../src/shared/setup/reasons.js';
import { KEPT_SETTINGS, LIMIT_SETTINGS, ORDER_MARGIN, RISK_DEFAULTS, riskProfile } from '../../src/shared/setup/risk.js';
import * as fx from '../shared/setup/data.js';

const SCRIPT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../scripts/dry-run-wilderness.mjs');
const LINE = /^[A-Za-z][A-Za-z0-9 ._()-]*: -?\d+(\.\d+)?$/;

// The datasets of the fixtures as the dry run's seeded cache holds them, for the check's own reading:
// with the gear pages whose lists it reads (the six of the Wilderness and the wiki's general Slayer
// page of Krystilia's tasks).
const VALUES = {
  'item-index': { rows: fx.itemRows() },
  equipment: fx.equipment(),
  aliases: fx.aliases(),
  prices: fx.prices(),
  mapping: fx.mapping(),
  monsters: { rows: fx.monsterRows() },
  'gear-tables': {
    pages: Object.fromEntries([
      ...fx.WILDERNESS_GOLDEN.map((title) => [title, fx.wildernessPageEntry(title)]),
      ['Slayer training', fx.slayerPageEntry('Slayer training')],
      ['Vorkath/Strategies', fx.pageEntry('Vorkath/Strategies')],
    ]),
  },
};
const DATA = wildernessCheckData(fx.tables(), VALUES);
const price = (id) => midPrice(fx.prices()[id]);

// Items of the fixture slices.
const ANTI_DRAGON_SHIELD = 1540;
const AVERNIC_DEFENDER_L = 24186;
const BARROWS_GLOVES = 7462;
const BLACK_DHIDE_BODY = 2503;
const DRAGON_DEFENDER_T = 19722;
const DRAGONFIRE_SHIELD = 11283;
const FEROCIOUS_GLOVES = 22981;
const FIGHTER_TORSO = 10551;
const FIGHTER_TORSO_L = 24175;
const FIGHTER_TORSO_OR = 28067;
const FIRE_CAPE = 6570;
const FIRE_CAPE_L = 24223;
const HELM_OF_NEITIZNOT = 10828;
const MAGIC_SHORTBOW = 861;
const MAGIC_SHORTBOW_I = 12788;
const MAGIC_SHORTBOW_SCROLL = 12786;
const DIAMOND_DRAGON_BOLTS_E = 21946;
const DRAGON_MACE = 1434;
const LEAF_BLADED_BATTLEAXE = 20727;
const URSINE_CHAINMACE = 27660;
const ZAMORAKIAN_HASTA = 11889;
const ABYSSAL_WHIP = 4151;
const DRAGON_SCIMITAR = 4587;
const DRAGON_DAGGER_P = 1231;
const DRAGON_DAGGER_PPP = 5698;
const MYSTIC_AIR_STAFF = 1405;
const RUNE_SCIMITAR = 1333;
const MASORI_BODY = 27229;
const MYSTIC_ROBE_BOTTOM = 4093;
const MYSTIC_ROBE_TOP = 4091;
const RED_DHIDE_CHAPS = 2495;
const RUBY_BOLTS_E = 9242;
const RUNE_CROSSBOW = 9185;
const TRIDENT_OF_THE_SEAS = 11907;

const VETION = "Vet'ion/Strategies";
const CALLISTO = 'Callisto/Strategies';
const CALVARION = "Calvar'ion/Strategies";
const KBD = 'King Black Dragon/Strategies';

// What settings.get() answers for the three Wilderness settings.
const settingsOf = ({ kept = 3, limit = 25000, on = true } = {}, activityId = null) => ({
  setupMode: 'bank', wildernessKept: kept, wildernessLimit: limit, wildernessRiskOff: on ? [] : [activityId],
});

// The SetupView of one activity as the engines answer it (withProfile() of engines.js): the call
// with the profile of the settings, its summaries under the rule while its switch is on, the
// result and the inventories below it. → { view, settings, account }
function built(activity, call, account, { variant = null, mode = 'bank', kept, limit, on } = {}) {
  const settings = settingsOf({ kept, limit, on }, activity.id);
  const ctx = fx.contextFor(account);
  const profile = riskProfile(call, settings);
  const risked = profile === null ? call : { ...call, risk: profile };
  const summaries = summariseVariants(ctx, profile?.on === true ? risked : call);
  const chosen = variant === null ? activity.variants.find((entry) => entry.id === summaries.find((summary) => summary.isDefault).id) : fx.variantNamed(activity, variant);
  const result = buildSetup(ctx, { ...risked, variant: chosen, summaries }, mode);
  const view = {
    accountId: account.id,
    activity: { id: activity.id, kind: activity.kind, title: activity.title, pages: [] },
    mode,
    variants: summaries,
    chosen: { variantId: chosen.id, by: 'asked' },
    result,
    // As the engines build them: without what the setup carries, which its figure counts.
    extras: otherInventories(ctx, { ...risked, variant: chosen }, mode, { carried: profile !== null && mode === 'bank' ? result.special : [] }),
  };
  return { view: structuredClone(view), settings, account };
}
const bankOf = (name, out = [], add = []) => [...fx.bank(name).filter((item) => !out.includes(item.id)), ...add.map((id) => ({ id, qty: 1 }))];
const holding = (items) => fx.accountWith({ bank: items });
// A boss of the Wilderness fixtures, for an account that holds `items`.
const boss = (title, items, options) => {
  const activity = fx.wildernessActivity(title);
  return built(activity, fx.callFor(activity, null), holding(items), options);
};
// A Slayer task from Krystilia, through the exporter, its own activity.
const krystilia = (category, items, options) => {
  const activity = fx.slayerEntry(category).activity;
  const task = { task: category, amount: 87, initialAmount: 130, location: null, points: 0, streak: 0, bossName: null, master: 'Krystilia', unlocks: {}, autoKill: {} };
  return built(activity, fx.taskCall(activity, null, { master: 'Krystilia' }), fx.accountWith({ bank: items, slayer: task }), options);
};
const checked = ({ view, settings, account }, zone = 'in') => wildernessCheck(view, settings, DATA, { zone, account });
const none = () => Object.fromEntries(WILDERNESS_FAULTS.map((fault) => [fault, 0]));

describe('dry run: the Wilderness check', () => {
  it('dry run: the Wilderness check finds nothing in sound setups', () => {
    const sound = [
      [boss(VETION, bankOf('mid'), { variant: 'Melee' }), 'in'],
      [boss(VETION, bankOf('mid'), { variant: 'Melee', on: false }), 'in'],
      [boss(VETION, bankOf('mid'), { variant: 'Melee', kept: 0 }), 'in'],
      [boss(VETION, bankOf('mid'), { variant: 'Melee', kept: 4, limit: 100000 }), 'in'],
      [boss(VETION, bankOf('mid'), { variant: 'Melee', mode: 'recommended' }), 'in'],
      [boss(VETION, bankOf('edge'), { variant: 'Melee', limit: 100000 }), 'in'],
      [boss(CALLISTO, bankOf('mid'), { variant: 'Magic' }), 'in'],
      [boss(CALLISTO, bankOf('late'), { variant: 'Ranged', kept: 1 }), 'in'],
      [boss(CALVARION, bankOf('late'), { variant: 'Melee' }), 'in'],
      [boss('Chaos Elemental/Strategies', bankOf('late'), { variant: 'Melee' }), 'in'],
      [boss('Crazy archaeologist/Strategies', bankOf('late'), { variant: 'Magic' }), 'in'],
      [boss(KBD, bankOf('mid')), 'approach'],
      [krystilia('Dust Devils', bankOf('mid'), { kept: 0 }), 'task'],
      [krystilia('Green Dragons', bankOf('mid', [ANTI_DRAGON_SHIELD], [DRAGONFIRE_SHIELD]), { kept: 1 }), 'task'],
      // The stage 3b part 1 plan, 5.1: the weapon with nothing kept, and dear bolts beside cheap ones.
      [boss(VETION, bankOf('mid', [], [URSINE_CHAINMACE, DRAGON_MACE]), { variant: 'Melee', kept: 0, limit: 50000 }), 'in'],
      [boss(VETION, bankOf('mid', [], [ZAMORAKIAN_HASTA, LEAF_BLADED_BATTLEAXE]), { variant: 'Melee', kept: 0 }), 'in'],
      [boss('Crazy archaeologist/Strategies', bankOf('mid'), { variant: 'Magic', kept: 0 }), 'in'],
      [boss(KBD, bankOf('mid', [], [DIAMOND_DRAGON_BOLTS_E]), { variant: 'Crossbow & shield' }), 'approach'],
      [boss(KBD, bankOf('mid', [], [DIAMOND_DRAGON_BOLTS_E]), { variant: 'Crossbow & shield', limit: 10000 }), 'approach'],
      // Vorkath as a choice of a Wilderness task: the style "Ranged (crossbow)" asks for a crossbow, so
      // the late bank's Toxic blowpipe of row 2 is no weapon of it, and the Dragon hunter crossbow is.
      [built(fx.activity('Vorkath/Strategies'), fx.callFor(fx.activity('Vorkath/Strategies'), null, { zone: 'task', wilderness: true, wildernessTask: true }), holding(bankOf('late')), { variant: 'Ranged', kept: 0 }), 'task'],
    ];
    for (const [setup, zone] of sound) {
      const where = `${setup.view.activity.id} ${setup.view.result.variantId} ${setup.view.mode} ${JSON.stringify(setup.settings)}`;
      const { faults, problems } = checked(setup, zone);
      expect(problems, where).toEqual([]);
      expect(faults, where).toEqual(none());
    }
  });

  it('dry run: weaponOverLimit reads the lists without the labels where no weapon they ask for is found', () => {
    // The set alternative plan's void bank holds no crossbow, so at Vorkath's "Ranged (crossbow)" the
    // app walks the lists without the label and wears the Toxic blowpipe of row 2, the listed weapon
    // of least loss (role cheapest): no fill, so the rule of the fill of least loss says nothing.
    const vorkath = fx.activity('Vorkath/Strategies');
    const setup = built(vorkath, fx.callFor(vorkath, null, { zone: 'task', wilderness: true, wildernessTask: true }), holding(bankOf('void')), { variant: 'Ranged', kept: 0, limit: 10000 });
    expect(setup.view.result.slots.weapon.pick.name).toBe('Toxic blowpipe');
    expect(setup.view.result.notes.find((entry) => entry.code === 'RISK_WEAPON_UNKEPT')?.params).toMatchObject({ item: 'Toxic blowpipe', role: 'cheapest' });
    const { faults, problems } = checked(setup, 'task');
    expect(problems).toEqual([]);
    expect(faults).toEqual(none());
  });

  it('dry run: the kind of fighting of a staff is magic only where its magic attack is at least a quarter of its best melee attack (§8.5)', () => {
    const fightOfId = (id) => fightOf(fx.equipment().find((row) => row.id === id));
    // Ahrim's staff: magic 15 against crush 65, under a quarter (16.25): melee, as the app's
    // weaponFacts() reads it. The Staff of the Dead (17 against 70) and the Ivandis flail (8 against
    // 62) the same. The Ancient staff (15 against 40), the Mystic air staff (14 against 40), the
    // Trident of the Seas and the Kodai wand (no melee attack): magic.
    expect([4710, 11791, 22398].map(fightOfId)).toEqual(['melee', 'melee', 'melee']);
    expect([4675, 1405, 11905, 21006].map(fightOfId)).toEqual(['magic', 'magic', 'magic', 'magic']);
    expect([ABYSSAL_WHIP, RUNE_CROSSBOW, 12926].map(fightOfId)).toEqual(['melee', 'ranged', 'ranged']);
  });

  it('dry run: the Wilderness check finds nothing in the sound setups of the banks void and sets', () => {
    const sound = [
      [boss(VETION, bankOf('void'), { variant: 'Melee', kept: 0 }), 'in'],
      [boss(CALLISTO, bankOf('void'), { variant: 'Magic', kept: 0, limit: 10000 }), 'in'],
      [boss(CALLISTO, bankOf('sets'), { variant: 'Ranged', kept: 0 }), 'in'],
      [krystilia('Dust Devils', bankOf('void'), { kept: 0, limit: 10000 }), 'task'],
    ];
    for (const [setup, zone] of sound) {
      const where = `${setup.view.activity.id} ${setup.view.result.variantId} ${setup.view.mode} ${JSON.stringify(setup.settings)}`;
      const { faults, problems } = checked(setup, zone);
      expect(problems, where).toEqual([]);
      expect(faults, where).toEqual(none());
    }
  });

  it('dry run: the Wilderness check fails on each of its faults', () => {
    // Vet'ion "Melee" with the mid bank (S1): the whip, the Dragon defender (68,007) and the
    // Barrows gloves (74,400) are kept and designated; everything else costs 25,000 gp or less.
    const vetion = () => boss(VETION, bankOf('mid'), { variant: 'Melee' });
    const faultsOf = (setup, zone = 'in') => checked(setup, zone).faults;
    const swapPick = (setup, slot, ownedId) => {
      setup.view.result.slots[slot].pick = { ...setup.view.result.slots[slot].pick, ownedId, name: DATA.nameOf(ownedId), risk: { ...setup.view.result.slots[slot].pick.risk, designated: false } };
      return setup;
    };
    expect(checked(vetion()).faults).toEqual(none());

    // A designated keeper worth less than an item that is not kept: the body (7,385) is said to be
    // kept and meant to be, the gloves (74,400) neither.
    const lowKeeper = vetion();
    const { slots, risk } = lowKeeper.view.result;
    slots.hands.pick.risk.designated = false;
    slots.body.pick.risk.designated = true;
    risk.keptItems = risk.keptItems.map((entry) => (entry.place === 'hands' ? { ...entry, place: 'body', ownedId: BLACK_DHIDE_BODY, designated: true } : entry));
    expect(faultsOf(lowKeeper).unprotectedAbove).toBeGreaterThan(0);

    // A Fire cape in the cape slot, not kept: its keep value of 65,007 is more than 80% of the
    // defender's 68,007, the cheapest keeper (65,007 × 1.25 = 81,258.75).
    expect(faultsOf(swapPick(vetion(), 'cape', FIRE_CAPE)).withinMargin).toBeGreaterThan(0);

    // A fourth item over the limit at kept 3: the Helm of Neitiznot in the head slot.
    expect(faultsOf(swapPick(vetion(), 'head', HELM_OF_NEITIZNOT)).keptBeyondSetting).toBeGreaterThan(0);

    // A Dragonfire shield over the limit and not kept at kept 1, where the bank holds an Anti-dragon
    // shield, which costs less than the limit and does what the row asks: no exemption (D26), even
    // with RISK_WEAPON_UNKEPT naming it.
    const greens = krystilia('Green Dragons', bankOf('mid', [], [DRAGONFIRE_SHIELD]), { kept: 1, variant: 'Melee' });
    expect(greens.view.result.slots.shield.pick.ownedId).toBe(ANTI_DRAGON_SHIELD);
    expect(checked(greens, 'task').faults).toEqual(none());
    swapPick(greens, 'shield', DRAGONFIRE_SHIELD);
    greens.view.result.notes.push(reason('RISK_WEAPON_UNKEPT', { item: 'Dragonfire shield', gp: price(11284), role: 'required', limit: 25000 }));
    expect(checked(greens, 'task').faults.keptBeyondSetting).toBeGreaterThan(0);
    // With the Anti-dragon shield not in the bank the app wears the Dragonfire shield itself: at
    // kept 1 the game keeps it (3,440,797 against the whip's 786,126.5), at kept 0 it is worn
    // unkept with RISK_WEAPON_UNKEPT, as the whip is, and the exemption holds for both.
    for (const kept of [1, 0]) {
      const onlyDragonfire = krystilia('Green Dragons', bankOf('mid', [ANTI_DRAGON_SHIELD], [DRAGONFIRE_SHIELD]), { kept, variant: 'Melee' });
      expect(onlyDragonfire.view.result.slots.shield.pick.ownedId, kept).toBe(DRAGONFIRE_SHIELD);
      expect(onlyDragonfire.view.result.risk.requiredUnkept.map((entry) => entry.name), kept).toEqual(kept === 0 ? ['Dragonfire shield'] : []);
      expect(checked(onlyDragonfire, 'task').faults, kept).toEqual(none());
    }

    // The kept items are not the three the game keeps: the sallet in the place of the gloves.
    const notByOrder = vetion();
    notByOrder.view.result.risk.keptItems = notByOrder.view.result.risk.keptItems.map((entry) => (entry.place === 'hands' ? { ...entry, place: 'head', ownedId: notByOrder.view.result.slots.head.pick.ownedId, designated: false } : entry));
    expect(faultsOf(notByOrder).keptNotByOrder).toBeGreaterThan(0);

    // With the switch off Vet'ion wears the normal setup (T9): the game keeps the Berserker ring,
    // the whip and the Dragon boots, so the Barrows gloves are lost, 130,000 to buy again. A figure
    // that leaves those out.
    const off = boss(VETION, bankOf('mid'), { variant: 'Melee', on: false });
    expect(off.view.result.risk.lost.map((entry) => entry.ownedId)).toContain(BARROWS_GLOVES);
    expect(checked(off).faults).toEqual(none());
    const short = structuredClone(off);
    short.view.result.risk.total -= 130000;
    short.view.result.notes.find((entry) => entry.code === 'RISK_TOTAL').params.gp -= 130000;
    expect(faultsOf(short).figureLeavesOut).toBeGreaterThan(0);
    // The Fighter torso it wears, lost for good, not named in RISK_GONE_WORN.
    const unnamed = structuredClone(off);
    unnamed.view.result.notes = unnamed.view.result.notes.filter((entry) => entry.code !== 'RISK_GONE_WORN');
    expect(checked(unnamed).problems).toContain('figureLeavesOut: body: Fighter torso is lost for good, and RISK_GONE_WORN does not name it');

    // An item without a known loss, worn at a limit of 100,000 and not named in RISK_NOT_COUNTED.
    const unknown = swapPick(boss(VETION, bankOf('mid'), { variant: 'Melee', limit: 100000 }), 'hands', FEROCIOUS_GLOVES);
    expect(checked(unknown).problems).toContain('figureLeavesOut: hands: Ferocious gloves has no known loss, and RISK_NOT_COUNTED does not name it');

    // An inventory total that leaves out what stands in for a cell (review, finding 1): Vet'ion's
    // first inventory draws a Super combat potion and eight Super restore(4) (four the full trip packs),
    // 96,327 in all, and a Shark in each of its other 19 slots (953 each).
    const potions = vetion();
    const [first] = potions.view.result.inventories;
    expect(first.risk.notes[0]).toEqual(reason('RISK_INV_TOTAL', { gp: 96327 + 19 * 953 }));
    first.risk.notes[0] = reason('RISK_INV_TOTAL', { gp: 0 });
    expect(checked(potions).problems).toContain('figureLeavesOut: the inventory "Inventory" draws items worth 114434, and RISK_INV_TOTAL says 0');
    // And a total said of an inventory that draws nothing with a price.
    const empty = vetion();
    for (const cell of empty.view.result.inventories[0].cells) if (cell) cell.held = 0;
    expect(checked(empty).problems).toContain('figureLeavesOut: the inventory "Inventory" draws nothing with a price, and RISK_INV_TOTAL stands');

    // A Fighter torso worn with the switch on, and its ornamented copy (the family, D25).
    expect(checked(swapPick(vetion(), 'body', FIGHTER_TORSO)).problems).toContain('neverWornWorn: body: Fighter torso is worn, and the wiki says it is lost for good');
    expect(checked(swapPick(vetion(), 'body', FIGHTER_TORSO_OR)).problems).toContain('neverWornWorn: body: Fighter torso (or) is worn, and the wiki says it is lost for good');

    // A risk code at Zulrah, a boss outside the Wilderness.
    const zulrah = built(fx.entry('zulrah').activity, fx.callFor(fx.entry('zulrah').activity, null), holding(bankOf('mid')));
    expect(zulrah.view.result.risk).toBeNull();
    expect(checked(zulrah, null).faults).toEqual(none());
    zulrah.view.result.notes.push(reason('RISK_EXCLUDES'));
    expect(checked(zulrah, null).problems).toEqual(['riskWhereNone: RISK_EXCLUDES stands in the setup of boss:zulrah']);

    // A Krystilia task whose setup has no risk (finding 7), and a boss's of another zone.
    const devils = krystilia('Dust Devils', bankOf('mid'));
    expect(checked(devils, 'task').faults).toEqual(none());
    devils.view.result.risk = null;
    expect(checked(devils, 'task').problems).toEqual(['riskMissing: the setup of slayer:dust devils has no risk']);
    expect(faultsOf(boss(KBD, bankOf('mid')), 'in').riskMissing).toBe(1);
    // A setup built for other settings than the pass asked for.
    const stale = vetion();
    expect(wildernessCheck(stale.view, settingsOf({ kept: 4 }), DATA, { zone: 'in' }).faults.riskMissing).toBe(1);
  });

  it('dry run: weaponOverLimit and ammoOverLimit fail on a doctored view each', () => {
    // The stage 3b part 1 plan, 5.1. Vet'ion "Melee" at kept 0 and 50,000 with the mid bank, the
    // Ursine chainmace (4,315,789.5) and the Dragon mace (29,350): the mace is worn. The chainmace in
    // its place, named as the weapon not kept, is a weapon over the limit where a listed one is within it.
    const swapWeapon = (setup, ownedId, role = null) => {
      const { result } = setup.view;
      result.slots.weapon.pick = { ...result.slots.weapon.pick, ownedId, itemId: ownedId, name: DATA.nameOf(ownedId) };
      result.notes.push(reason('RISK_WEAPON_UNKEPT', { item: DATA.nameOf(ownedId), gp: DATA.riskOf(ownedId).loss, ...(role === null ? {} : { role, limit: setup.settings.wildernessLimit }) }));
      return setup;
    };
    const maces = () => boss(VETION, bankOf('mid', [], [URSINE_CHAINMACE, DRAGON_MACE]), { variant: 'Melee', kept: 0, limit: 50000 });
    expect(maces().view.result.slots.weapon.pick.ownedId).toBe(DRAGON_MACE);
    expect(checked(maces()).faults).toEqual(none());
    const dear = checked(swapWeapon(maces(), URSINE_CHAINMACE, 'cheapest'));
    expect(dear.faults.weaponOverLimit).toBe(1);
    expect(dear.problems).toContain('weaponOverLimit: weapon: Ursine chainmace costs 4315789.5 gp to lose with nothing kept, and Dragon mace of the lists found costs 50000 gp or less');

    // Two listed weapons both over 25,000: the battleaxe (60,006.5) is worn, the dearer hasta
    // (1,300,514) in its place is a fault.
    const two = () => boss(VETION, bankOf('mid', [], [ZAMORAKIAN_HASTA, LEAF_BLADED_BATTLEAXE]), { variant: 'Melee', kept: 0 });
    expect(two().view.result.slots.weapon.pick.ownedId).toBe(LEAF_BLADED_BATTLEAXE);
    const hasta = swapWeapon(two(), ZAMORAKIAN_HASTA, 'cheapest');
    hasta.view.result.notes = hasta.view.result.notes.filter((entry) => !(entry.code === 'RISK_WEAPON_UNKEPT' && entry.params.item === 'Leaf-bladed battleaxe'));
    const dearer = checked(hasta);
    expect(dearer.faults.weaponOverLimit).toBe(1);
    expect(dearer.problems).toContain('weaponOverLimit: weapon: Zamorakian hasta costs 1300514 gp to lose with nothing kept, and Leaf-bladed battleaxe of the lists found costs less');

    // No weapon of the lists found and no fill under the limit (the review of the built work, finding
    // 1): Vet'ion "Melee" at kept 0 with the mid bank without its cheap weapons wears the Dragon
    // scimitar, the fill of least loss, with RISK_WEAPON_UNKEPT of the role cheapestFill. The whip in
    // its place costs more for the same fighting; the scimitar without its note is unsaid.
    const fills = () => boss(VETION, bankOf('mid', [DRAGON_DAGGER_PPP, DRAGON_DAGGER_P, RUNE_SCIMITAR, MYSTIC_AIR_STAFF]), { variant: 'Melee', kept: 0 });
    expect(fills().view.result.slots.weapon.pick.ownedId).toBe(DRAGON_SCIMITAR);
    expect(checked(fills()).problems).toEqual([]);
    const whip = checked(swapWeapon(fills(), ABYSSAL_WHIP, 'cheapestFill'));
    // (The figure is the scimitar's, so it does not hold for the whip either.)
    expect(whip.faults.weaponOverLimit).toBe(1);
    expect(whip.problems).toContain(`weaponOverLimit: weapon: Abyssal whip costs ${DATA.riskOf(ABYSSAL_WHIP).loss} gp to lose with nothing kept and no weapon of the lists found, and Dragon scimitar, Granite maul found for the same fighting costs less`);
    const unsaid = fills();
    unsaid.view.result.notes = unsaid.view.result.notes.filter((entry) => entry.code !== 'RISK_WEAPON_UNKEPT');
    expect(checked(unsaid).problems).toContain('weaponOverLimit: weapon: Dragon scimitar is worn over the limit with nothing kept and no weapon of the lists found, and no RISK_WEAPON_UNKEPT of the role cheapestFill names it');

    // The King Black Dragon's crossbow table with the mid bank and Diamond dragon bolts (e) added: the
    // Diamond bolts (e) are brought (100 cost 12,700). The dragon bolts (273,400 for 100) in their
    // place are ammunition over the limit.
    const bolts = boss(KBD, bankOf('mid', [], [DIAMOND_DRAGON_BOLTS_E]), { variant: 'Crossbow & shield' });
    expect(checked(bolts, 'approach').faults).toEqual(none());
    const { ammo } = bolts.view.result.slots;
    ammo.pick = { ...ammo.pick, ownedId: DIAMOND_DRAGON_BOLTS_E, itemId: DIAMOND_DRAGON_BOLTS_E, name: 'Diamond dragon bolts (e)' };
    ammo.warnings = [reason('RISK_AMMO', { item: 'Diamond dragon bolts (e)', gp: 2734, stack: 100, stackGp: 273400, limit: 25000, over: true })];
    const over = checked(bolts, 'approach');
    expect(over.faults).toEqual({ ...none(), ammoOverLimit: 1 });
    expect(over.problems).toEqual(['ammoOverLimit: ammo: 100 of Diamond dragon bolts (e) cost 273400 gp, more than 25000 gp, and Diamond bolts (e) of the list found costs 25000 gp or less for 100']);
  });

  it('dryRunWilderness: standInOverLimit on a doctored view', () => {
    // The set alternative plan, D7 and task 3. Callisto "Magic" with a bank of Ranged gear: its
    // inventory carries a Black d'hide body and chaps, which the Ranged table lists. Under the rule the
    // Ranged walk keeps the Masori body, over the limit, and wears the Red d'hide chaps (2,426 gp): the
    // chaps stand in, the body cell stays empty (task 1).
    const held = [[MASORI_BODY], [RED_DHIDE_CHAPS], [RUNE_CROSSBOW], [TRIDENT_OF_THE_SEAS], [RUBY_BOLTS_E, 200], [MYSTIC_ROBE_TOP], [MYSTIC_ROBE_BOTTOM]].map(([id, qty = 1]) => ({ id, qty }));
    const magic = (on) => boss(CALLISTO, held, { variant: 'Magic', on });
    const cellOf = (setup, name) => setup.view.result.inventories[0].cells.find((cell) => cell?.ref?.wikiName === name);
    const sound = magic(true);
    expect(cellOf(sound, "Black d'hide chaps").standIn).toMatchObject({ ownedId: RED_DHIDE_CHAPS, kind: 'listed' });
    expect(cellOf(sound, "Black d'hide body").status).toBe('missing');
    expect(checked(sound).faults).toEqual(none());

    // The Masori body standing in for the body with the switch on: it costs more than the limit to lose.
    const over = magic(true);
    const chaps = cellOf(over, "Black d'hide chaps");
    Object.assign(cellOf(over, "Black d'hide body"), {
      status: 'substitute', held: 1, chosen: { wikiName: 'Masori body', kind: 'item', id: MASORI_BODY, image: null },
      standIn: { ...chaps.standIn, slot: 'body', ownedId: MASORI_BODY },
    });
    const faulted = checked(over);
    // (The inventory's total, which the doctoring left as it was, no longer says what it draws.)
    expect(faulted.faults).toEqual({ ...none(), standInOverLimit: 1, figureLeavesOut: 1 });
    expect(faulted.problems).toContain(`standInOverLimit: the inventory "Magic": Black d'hide body is stood in by Masori body, which costs ${DATA.riskOf(MASORI_BODY).limitValue} gp to lose, more than the limit of 25000 gp`);
    expect(DATA.riskOf(MASORI_BODY).limitValue).toBeGreaterThan(25000);
    // With the switch off a stand-in is chosen as anywhere: the Masori body stands in, and is no fault.
    const off = magic(false);
    expect(cellOf(off, "Black d'hide body").standIn).toMatchObject({ ownedId: MASORI_BODY });
    expect(checked(off).faults).toEqual(none());
  });

  it("dry run: the check's own numbers", () => {
    const own = (id) => {
      const { loss, basis, keepValue } = DATA.riskOf(id);
      return { loss, basis, keepValue };
    };
    // D7: a locked copy of an item that breaks costs its repair; one of an item lost for good is
    // mangled at 500,000. The keep values are the wiki's values of the copies (24223: 65,006;
    // 24175: 65,005), the Avernic defender's the 600,000 the wiki states (K10).
    expect(own(FIRE_CAPE_L)).toEqual({ loss: 150000, basis: 'repair', keepValue: 65006 });
    expect(own(AVERNIC_DEFENDER_L)).toEqual({ loss: 600000, basis: 'repair', keepValue: 600000 });
    expect(own(FIGHTER_TORSO_L)).toEqual({ loss: 500000, basis: 'mangled', keepValue: 65005 });
    // D25: the families. An ornamented torso is lost for good, an ornamented defender breaks.
    expect(own(FIGHTER_TORSO_OR)).toEqual({ loss: null, basis: 'gone', keepValue: 65006 });
    expect(own(FIGHTER_TORSO)).toEqual({ loss: null, basis: 'gone', keepValue: 65006 });
    expect(own(DRAGON_DEFENDER_T)).toEqual({ loss: 240000, basis: 'repair', keepValue: 68007 });
    // D27: the bow and the scroll, 750 + 49,853 at the fixture prices, each worked out here.
    const sum = price(MAGIC_SHORTBOW) + price(MAGIC_SHORTBOW_SCROLL);
    expect(own(MAGIC_SHORTBOW_I)).toEqual({ loss: sum, basis: 'converted', keepValue: sum });
    expect(sum).toBeGreaterThan(50000);
    // V5, V1, V11: Barrows gloves bought again, compared by the wiki's 74,400; the Fire cape
    // repaired; the Ferocious gloves of no rule, compared by their value.
    expect(own(BARROWS_GLOVES)).toEqual({ loss: 130000, basis: 'rebuy', keepValue: 74400 });
    expect(own(FIRE_CAPE)).toEqual({ loss: 150000, basis: 'repair', keepValue: 65007 });
    expect(own(FEROCIOUS_GLOVES)).toEqual({ loss: null, basis: 'unknown', keepValue: 100000 });
    // A traded item costs its price.
    expect(own(HELM_OF_NEITIZNOT)).toEqual({ loss: price(HELM_OF_NEITIZNOT), basis: 'price', keepValue: price(HELM_OF_NEITIZNOT) });
  });

  it('dry run: the Wilderness check imports nothing of src/shared/setup/risk.js or select.js', () => {
    const imports = readFileSync(SCRIPT, 'utf8').replaceAll('\r\n', '\n').split('\n').filter((line) => /^\s*import\b|\bfrom\s+'/.test(line) || /import\(/.test(line));
    expect(imports.length).toBeGreaterThan(0);
    for (const line of imports) {
      expect(line, line).not.toMatch(/setup\/(risk|select)\.js/);
      expect(line, line).not.toMatch(/src\/main\//);
    }
    // What the check reads of the app: the account model, the page reader by which a gear page is
    // data (the stage 3b part 1 plan, 5.1), and the dry run's own modules.
    expect(imports.filter((line) => line.includes('src/'))).toEqual([
      "import { applyPartial, emptyAccount, sectionValue } from '../src/shared/account.js';",
      "import { parsePage } from '../src/shared/setup/page.js';",
    ]);
  });

  it('dry run: the golden lines hold on the fixture pages, and fail when a pick or a keeper differs', () => {
    const titles = { 'boss:vetion': VETION, 'boss:callisto': CALLISTO, 'boss:calvarion': CALVARION };
    expect(WILDERNESS_GOLDEN.map((line) => line.name)).toEqual(["Vet'ion, mid bank, Melee", 'Callisto, mid bank, Magic', "Calvar'ion, late bank, Melee"]);
    for (const line of WILDERNESS_GOLDEN) {
      // The fixture slices hold the saved prices of every item the three pages name, so the
      // setups are those of the saved data.
      const { view } = boss(titles[line.activityId], bankOf(line.bank), { variant: line.variant });
      expect(goldenProblems(line, view), line.name).toEqual([]);

      const otherPick = structuredClone(view);
      otherPick.result.slots.feet.pick = { ...otherPick.result.slots.feet.pick, name: 'Climbing boots', risk: null };
      expect(goldenProblems(line, otherPick), line.name).toEqual([`golden: ${line.name}: feet holds Climbing boots, the table ${line.picks.feet ?? 'nothing'}`]);
      const otherKeeper = structuredClone(view);
      otherKeeper.result.slots.weapon.pick.risk.designated = false;
      expect(goldenProblems(line, otherKeeper), line.name).toEqual([`golden: ${line.name}: ${line.keepers.slice(1).join(', ')} is meant to be kept, the table ${line.keepers.join(', ')}`]);
    }
    expect(goldenProblems(WILDERNESS_GOLDEN[0], null)).toEqual(["golden: Vet'ion, mid bank, Melee: no setup in bank mode"]);
    const recommended = boss(VETION, bankOf('mid'), { variant: 'Melee', mode: 'recommended' }).view;
    expect(goldenProblems(WILDERNESS_GOLDEN[0], recommended)).toEqual(["golden: Vet'ion, mid bank, Melee: no setup in bank mode"]);
  });

  it("dry run: the check's constants are the rulings' and the app's", () => {
    expect(WILDERNESS_KEPT).toEqual(KEPT_SETTINGS);
    expect(WILDERNESS_LIMITS).toEqual(LIMIT_SETTINGS);
    expect(WILDERNESS_DEFAULTS).toEqual(RISK_DEFAULTS);
    expect(WILDERNESS_ORDER_MARGIN).toBe(ORDER_MARGIN);
    expect(WILDERNESS_BUDGETS_MS.slowestSetup).toBe(BUDGETS_MS.slowestSetup);
    // The default, the default with the switch off, and the 15 other pairs; the default once.
    expect(WILDERNESS_SETTINGS).toHaveLength(17);
    expect(WILDERNESS_SETTINGS.slice(0, 2)).toEqual([{ kept: 3, limit: 25000, on: true }, { kept: 3, limit: 25000, on: false }]);
    const pairs = WILDERNESS_SETTINGS.filter((entry) => entry.on).map(({ kept, limit }) => `${kept}/${limit}`);
    expect(new Set(pairs).size).toBe(16);
    expect(pairs.sort()).toEqual(KEPT_SETTINGS.flatMap((kept) => LIMIT_SETTINGS.map((limit) => `${kept}/${limit}`)).sort());
  });
});

describe('dry run: the runs of the Wilderness pass', () => {
  it('dry run: one run per boss with a zone and one per category Krystilia assigns, each with the zone it expects', () => {
    const bosses = fx.tables().bossKeys.rows;
    const runs = wildernessRuns({ bosses, krystiliaCategories: ['Dust Devils', 'Green Dragons', 'Dust Devils', ''] });
    // The ten bosses fought in the Wilderness and the King Black Dragon, reached through it.
    expect(runs.filter((run) => run.kind === 'boss').map((run) => [run.activityId, run.zone])).toEqual(
      bosses.filter((row) => row.wilderness !== null).map((row) => [`boss:${row.key}`, row.wilderness.zone]),
    );
    expect(runs.filter((run) => run.kind === 'boss')).toHaveLength(11);
    expect(runs.find((run) => run.activityId === 'boss:king-black-dragon').zone).toBe('approach');
    // Each category once, as a task from Krystilia.
    expect(runs.filter((run) => run.kind === 'task')).toEqual([
      { kind: 'task', label: 'Dust Devils', category: 'Dust Devils', zone: 'task' },
      { kind: 'task', label: 'Green Dragons', category: 'Green Dragons', zone: 'task' },
    ]);
    // The categories of the fixtures' monster rows that have a monster she assigns.
    expect(krystiliaCategoriesOf(fx.monsterRows())).toHaveLength(7);
  });

  it('dry run: a task run is a task from Krystilia through the exporter, a boss run no task, each a new account', () => {
    const task = wildernessAccount('mid', fx.FIXTURE_NOW, { kind: 'task', category: 'Dust Devils' });
    expect(sectionValue(task, 'slayer')).toMatchObject({ task: 'Dust Devils', master: 'Krystilia', bossName: null });
    expect(task.sections.slayer.source).toBe('exporter');
    expect(sectionValue(task, 'bank').items).toEqual(fx.bank('mid'));
    const plain = wildernessAccount('late', fx.FIXTURE_NOW, { kind: 'boss' });
    expect(sectionValue(plain, 'slayer').task).toBeNull();
    expect(sectionValue(plain, 'bank').items).toEqual(fx.bank('late'));
    expect(wildernessAccount('mid', fx.FIXTURE_NOW, { kind: 'boss' })).not.toBe(wildernessAccount('mid', fx.FIXTURE_NOW, { kind: 'boss' }));
  });
});

describe('dry run: the Wilderness pass', () => {
  let dir = null;

  afterEach(async () => {
    if (dir !== null) await rm(dir, { recursive: true, force: true });
    dir = null;
  });

  it('dry run: the settings of the pass reach the engines', async () => {
    // Engines that build Vet'ion's setup from the settings they read when it is asked for, as the
    // app's do: a fake settings store, two pairs, two different results.
    const held = { setupMode: 'bank' };
    const settings = { get: () => ({ ...held }), set: (patch) => Object.assign(held, patch) };
    const activity = fx.wildernessActivity(VETION);
    const account = holding(bankOf('mid'));
    const asked = [];
    const answers = [];
    const engines = {
      async setup(accountId, { activityId, variantId }) {
        const current = settings.get();
        asked.push({ activityId, variantId, kept: current.wildernessKept, limit: current.wildernessLimit, off: current.wildernessRiskOff, mode: current.setupMode });
        const on = !current.wildernessRiskOff.includes(activityId);
        const variant = variantId === null ? 'Melee' : activity.variants.find((entry) => entry.id === variantId).label;
        const { view } = built(activity, fx.callFor(activity, null), account, { variant, mode: current.setupMode, kept: current.wildernessKept, limit: current.wildernessLimit, on });
        answers.push(view);
        return view;
      },
    };
    const store = { set: () => {} };
    const runs = [{ kind: 'boss', label: "Vet'ion", activityId: 'boss:vetion', zone: 'in' }];
    const pairs = [{ kept: 3, limit: 25000, on: true }, { kept: 0, limit: 100000, on: true }];

    const { stats, problems } = await measureWildernessPass(engines, store, settings, { runs, data: DATA, bankName: 'mid', at: fx.FIXTURE_NOW, pairs, golden: false });

    expect(problems).toEqual([]);
    expect(stats.faults).toEqual(none());
    // Every variant at the default with the switch on and off, and in Recommended.
    const variants = activity.variants.map((variant) => variant.id);
    const perVariant = asked.slice(1, 1 + 3 * variants.length);
    expect(perVariant.map(({ variantId, mode, off }) => [variantId, mode, off.length])).toEqual(variants.flatMap((id) => [[id, 'bank', 0], [id, 'bank', 1], [id, 'recommended', 0]]));
    // The default variant at each pair, each built for its pair: three designated items at kept 3,
    // none at kept 0, and two different figures.
    expect(asked.slice(-2).map(({ kept, limit, variantId, mode }) => [kept, limit, variantId, mode])).toEqual([[3, 25000, null, 'bank'], [0, 100000, null, 'bank']]);
    const [three, zero] = answers.slice(-2).map((view) => view.result.risk);
    expect([three.kept, three.limit, zero.kept, zero.limit]).toEqual([3, 25000, 0, 100000]);
    expect(three.keptItems.filter((entry) => entry.designated)).toHaveLength(3);
    expect(zero.keptItems).toEqual([]);
    expect(three.total).not.toBe(zero.total);
    // The pass leaves the defaults behind.
    expect(settings.get()).toMatchObject({ setupMode: 'bank', wildernessKept: 3, wildernessLimit: 25000, wildernessRiskOff: [] });
    expect(stats.setups).toBe(1 + 3 * variants.length + 2);
  });

  it('dry run: the Wilderness pass prints counts and no name', async () => {
    // The app's engines over a cache seeded from the fixtures, with the six Wilderness pages among
    // the gear pages, as the seeded smoke profile holds them.
    dir = await mkdtemp(path.join(os.tmpdir(), 'gearscape-dry-run-test-'));
    const values = await datasetValues(withWildernessPages(fixtureRaw()), { slices: true });
    await writeDatasetCache(dir, values, Date.now());

    const { stats, problems } = await measureWilderness({ cache: dir, tables: fx.tables(), bankName: 'mid' });

    // The eleven bosses with a zone and the seven categories of the fixtures Krystilia assigns.
    expect(stats.runs).toBe(11 + 7);
    expect(stats).toMatchObject({ requests: 0, golden: { checked: 3 } });
    expect(stats.faults).toEqual(none());
    // The five bosses with a zone the fixtures hold no page of have no setup.
    expect(stats.noSetup).toBe(5);
    expect(problems.filter((line) => !/^boss "[^"]+": no setup$/.test(line))).toEqual([]);
    expect(stats.underRule).toBeGreaterThan(0);
    expect(stats.switchOff).toBeGreaterThan(0);
    expect(stats.outside).toBeGreaterThan(0);
    expect(Object.keys(stats.ms)).toEqual(['slowestSetup', 'pass']);

    const lines = [];
    wildernessReportLines(stats, (label, value) => lines.push(`${label}: ${value}`));
    const report = dryRunReport({ ...cleanStats(), wilderness: stats }).filter((line) => line.startsWith('wilderness '));
    expect(report).toHaveLength(lines.length);
    for (const line of report) expect(line).toMatch(LINE);
    expect(report.join('\n')).not.toMatch(/Test Main|rsn:|Vet|Callisto|Krystilia|whip|torso/i);
    expect(report).toContain(`wilderness runs: ${stats.runs}`);
    expect(report).toContain('wilderness requests attempted: 0');
    expect(report).toContain('wilderness golden lines checked: 3');
    // Some hundreds of setups through the app's engines: about two seconds alone, more beside the
    // other test files.
  }, 60000);
});

describe('dry run: the report and the verdict of the Wilderness pass', () => {
  const cleanWilderness = () => ({
    runs: 48,
    noSetup: 0,
    setups: 2256,
    outside: 112,
    underRule: 1516,
    switchOff: 348,
    designated: 3304,
    emptyForLimit: 116,
    leftOut: 48,
    faults: none(),
    golden: { checked: 3 },
    requests: 0,
    ms: { slowestSetup: 54.9, pass: 7134.6 },
  });

  it('dry run: the Wilderness pass prints one line per figure, each beginning "wilderness"', () => {
    const lines = dryRunReport({ ...cleanStats(), wilderness: cleanWilderness() });
    const own = lines.filter((line) => line.startsWith('wilderness '));
    // Behind every line of the passes before it.
    expect(lines.slice(-own.length)).toEqual(own);
    expect(own).toEqual([
      'wilderness runs: 48',
      'wilderness runs without a setup: 0',
      'wilderness setups checked: 2256',
      'wilderness setups under the rule: 1516',
      'wilderness setups with the switch off: 348',
      'wilderness setups outside the Wilderness checked: 112',
      'wilderness designated keepers: 3304',
      'wilderness slots empty for the limit: 116',
      'wilderness special weapons left out: 48',
      'wilderness calls into the engines that threw: 0',
      'wilderness setups without their risk: 0',
      'wilderness unprotected items worth more than a protected one: 0',
      'wilderness unprotected items within the margin of a protected one: 0',
      'wilderness kept items beyond the setting: 0',
      'wilderness kept items not in the order of the game: 0',
      'wilderness figures that leave something out: 0',
      'wilderness never-worn items worn: 0',
      'wilderness weapons over the limit: 0',
      'wilderness ammunition over the limit: 0',
      'wilderness stand-ins over the limit: 0',
      'wilderness risk codes outside the Wilderness: 0',
      'wilderness golden lines that differ: 0',
      'wilderness golden lines checked: 3',
      'wilderness requests attempted: 0',
      'wilderness ms slowest setup: 54.9',
      'wilderness ms the pass: 7134.6',
    ]);
    // Without the pass (an account file) the report has no line of it.
    expect(dryRunReport(cleanStats()).filter((line) => line.startsWith('wilderness'))).toEqual([]);
  });

  it('dry run: the Wilderness verdict fails on each of its conditions', () => {
    expect(wildernessVerdict(cleanWilderness())).toEqual([]);
    expect(dryRunVerdict({ ...cleanStats(), wilderness: cleanWilderness() })).toEqual([]);
    const failing = (change) => {
      const stats = cleanWilderness();
      change(stats);
      return wildernessVerdict(stats);
    };
    expect(failing((stats) => { stats.faults.neverWornWorn = 2; })).toEqual(['the Wilderness pass: 2 never-worn items are worn']);
    expect(failing((stats) => { stats.faults.riskMissing = 1; })).toEqual(['the Wilderness pass: 1 setup is without its risk']);
    expect(failing((stats) => { stats.faults.figureLeavesOut = 3; })).toEqual(['the Wilderness pass: 3 figures leave something out']);
    expect(failing((stats) => { stats.faults.golden = 1; })).toEqual(['the Wilderness pass: 1 golden line differs']);
    expect(failing((stats) => { stats.faults.weaponOverLimit = 1; })).toEqual(['the Wilderness pass: 1 weapon is worn over the limit where a listed one would do']);
    expect(failing((stats) => { stats.faults.ammoOverLimit = 2; })).toEqual(['the Wilderness pass: 2 stacks of ammunition are brought over the limit where a listed one would do']);
    expect(failing((stats) => { stats.faults.standInOverLimit = 1; })).toEqual(['the Wilderness pass: 1 stand-in of an inventory costs more than the limit to lose']);
    for (const fault of WILDERNESS_FAULTS) expect(failing((stats) => { stats.faults[fault] = 1; }), fault).toHaveLength(1);
    expect(failing((stats) => { stats.golden.checked = 0; })).toEqual(['the Wilderness pass: no golden line was checked']);
    expect(failing((stats) => { stats.requests = 1; })).toEqual(['the Wilderness pass: 1 request was attempted']);
    expect(failing((stats) => { stats.noSetup = 2; })).toEqual(['the Wilderness pass: 2 runs have no setup']);
    expect(failing((stats) => { stats.ms.slowestSetup = 100.5; })).toEqual(['the Wilderness pass: the slowest setup took 100.5 ms, the budget is 100']);
    expect(failing((stats) => { stats.ms.slowestSetup = null; })).toEqual(['the Wilderness pass: the slowest setup was not measured']);
    // The run fails with it.
    expect(dryRunVerdict({ ...cleanStats(), wilderness: { ...cleanWilderness(), requests: 2 } })).toEqual(['the Wilderness pass: 2 requests were attempted']);
  });
});

// The figures of the boss pass of a run that passes, for the report around the Wilderness lines.
function cleanStats() {
  return {
    datasets: { mapping: 4500 },
    pages: { aligned: 155, stale: 0, bucketOnly: 0 },
    bosses: { catalogue: 71, problems: 0, rows: 71, withSetup: 67, errors: 0 },
    states: { ready: 20, caution: 21, unknown: 18, locked: 12 },
    variants: 320,
    setups: { built: 640, threw: 0 },
    inventories: { annotated: 500, notAnnotated: 0 },
    reasons: {},
    textNames: 0,
    staff: STAFF_PAIRS.map(({ above, below }) => ({ above, below })),
    violations: 0,
    required: { applied: 0, missing: 0, notReported: 0, notJudged: 0 },
    requests: 0,
    ms: { datasetBuild: 1, coldList: 1, warmList: 1, resyncList: 1, slowestSetup: 1, longestStretch: 1 },
  };
}
