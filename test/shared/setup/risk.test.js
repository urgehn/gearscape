// What an item costs to lose in the Wilderness and what the game compares it by (the Wilderness
// spec's 5.2, the plan's 5.5 with D7, D8, D25 and D27), the risk profile of a call, and the items
// the game keeps. Every figure below is one of the death table, a value of the fixture's item rows
// or a fixture price, worked out next to the assertion.
import { describe, expect, it } from 'vitest';
import { buildWikiItemIndex } from '../../../src/shared/items/wikiIndex.js';
import { midPrice } from '../../../src/shared/prices.js';
import {
  BUY_NAMED,
  KEPT_SETTINGS,
  LIMIT_SETTINGS,
  ORDER_MARGIN,
  RISK_DEFAULTS,
  buildDeathIndex,
  isCheap,
  isWearable,
  keptOf,
  riskOf,
  riskProfile,
} from '../../../src/shared/setup/risk.js';
import {
  accountWith,
  activity,
  aliases,
  callFor,
  contextFor,
  deathIndex,
  deathItems,
  equipment,
  index,
  itemRows,
  mapping,
  prices,
  slayerEntry,
} from './data.js';

// Fixture ids (test/fixtures/setup/item-rows.json), each with its page and version.
const ID = {
  fireCape: 6570, // Fire cape, "Normal", value 65,007
  fireCapeLocked: 24223, // Fire cape (l), "Locked", value 65,006
  torso: 10551, // Fighter torso, "Normal", value 65,006
  torsoLocked: 24175, // Fighter torso (l), "Locked", value 65,005
  torsoOr: 28067, // Fighter torso (or), its own page, value 65,006; the alias map sends it to 10551
  torsoLockedOr: 28069, // Fighter torso (l)(or), "Locked" on the page "Fighter torso (or)"
  avernic: 22322, // Avernic defender, value 2,500,000
  avernicLocked: 24186, // Avernic defender (l), "Locked", value 2,500,000
  dragonDefenderT: 19722, // Dragon defender (t), its own page, value 68,007; sent to 12954
  barrowsGloves: 7462, // value 100,000
  salveEi: 12018, // Salve amulet(ei), Nightmare Zone, value 300
  salveE: 10588, // Salve amulet (e): no price, no row of the table, value 300
  slayerHelmetI: 11865, // Slayer helmet (i), Nightmare Zone, value 90,000
  blackSlayerHelmetI: 19641, // Black slayer helmet (i), its own page; sent to 11865
  blackMask: 8921, // Black mask, "Uncharged": the item the name "Black mask" names
  blowpipe: 12926, // Toxic blowpipe, "Charged", untradeable
  blowpipeEmpty: 12924, // Toxic blowpipe (empty), tradeable
  dharokAxe: 4718, // Dharok's greataxe, "Undamaged", tradeable
  dharokAxe0: 4890, // Dharok's greataxe 0, the broken version, tradeable
  ardougneCloak2: 13122,
  explorersRing2: 13126,
  radasBlessing4: 22947,
  ward: 27251, // Elidinis' ward (f), value 5,750,000
  ferociousGloves: 22981, // value 100,000
  ancientSceptre: 27624, // Ancient sceptre, value 211,000
  ancientSceptreLocked: 27626, // Ancient sceptre (l), "Locked"
  msbI: 12788, // Magic shortbow (i), untradeable
  msb: 861, // Magic shortbow
  msbScroll: 12786, // Magic shortbow scroll
  lootingBag: 11941,
  runePouchLocked: 24416, // Rune pouch (l)
  chainmace: 22545, // Viggora's chainmace, "Charged"
  masoriAssembler: 27374, // the alias map sends it to Ava's assembler; it has a row of its own
};

const price = (id) => midPrice(prices()[id]);
const ctx = () => contextFor(accountWith({}));
const risk = (id) => riskOf(ctx(), id);

describe('risk: constants', () => {
  it('holds the settings of the rulings and the constants of W§5.7', () => {
    expect(KEPT_SETTINGS).toEqual([3, 4, 1, 0]);
    expect(LIMIT_SETTINGS).toEqual([10000, 25000, 50000, 100000]);
    expect(RISK_DEFAULTS).toEqual({ kept: 3, limit: 25000 });
    expect(ORDER_MARGIN).toBe(1.25);
    expect(BUY_NAMED).toBe(3);
    for (const constant of [KEPT_SETTINGS, LIMIT_SETTINGS, RISK_DEFAULTS]) expect(Object.isFrozen(constant)).toBe(true);
  });
});

describe('risk: buildDeathIndex', () => {
  it('is null without a table, and answers by id for the names of the table and their families', () => {
    expect(buildDeathIndex(null, index())).toBeNull();
    const death = deathIndex();

    // A name's own ids and the ids of its family (D25), locked versions among them.
    for (const id of [ID.torso, ID.torsoLocked, ID.torsoOr, ID.torsoLockedOr]) {
      expect(death.rowOf(id), String(id)).toEqual({
        kind: 'broken', repair: 150000, plusPriceOf: null, plusName: null, aboveLevel20: 'lost', source: 'https://oldschool.runescape.wiki/w/(broken)',
      });
    }
    // A converted row names what the killer gets, as ids and as names.
    expect(death.rowOf(ID.msbI)).toEqual({
      kind: 'converted', to: [ID.msb], toNames: ['Magic shortbow'], plusPriceOf: ID.msbScroll, plusName: 'Magic shortbow scroll',
      source: 'https://oldschool.runescape.wiki/w/Magic_shortbow_(i)',
    });
    expect(death.rowOf(ID.blackSlayerHelmetI)).toMatchObject({ kind: 'converted', to: [ID.blackMask], toNames: ['Black mask'] });
    expect(death.rowOf(ID.barrowsGloves)).toMatchObject({ kind: 'rebuy', price: 130000 });
    expect(death.rowOf(ID.ardougneCloak2)).toMatchObject({ kind: 'perdu', price: 200 });
    expect(death.rowOf(ID.salveEi)).toMatchObject({ kind: 'kept' });
    // The Masori assembler, which the alias map sends to Ava's assembler, keeps a row of its own.
    expect(death.rowOf(ID.masoriAssembler)).toMatchObject({ kind: 'broken', repair: 240000, aboveLevel20: 'breaks' });
    // An item without a row; the entries of lockedMangled and alwaysLost are no rows.
    expect(death.rowOf(ID.ward)).toBeNull();
    expect(death.rowOf(ID.ancientSceptre)).toBeNull();
    expect(death.rowOf(ID.lootingBag)).toBeNull();

    // keepValues, keepByBroken, lockedMangled and alwaysLost.
    expect(death.keepValueOf(ID.avernic)).toBe(600000);
    expect(death.keepValueOf(ID.avernicLocked)).toBe(600000);
    expect(death.keepValueOf(ID.barrowsGloves)).toBe(74400);
    expect(death.keepValueOf(ID.fireCape)).toBeNull();
    expect(death.brokenOf(ID.dharokAxe)).toBe(ID.dharokAxe0);
    expect(death.brokenOf(ID.fireCape)).toBeNull();
    expect(death.lockedMangledOf(ID.ancientSceptreLocked)).toBe(true);
    expect(death.lockedMangledOf(ID.ancientSceptre)).toBe(true);
    expect(death.lockedMangledOf(ID.torsoLocked)).toBe(false);
    expect(death.alwaysLostOf(ID.lootingBag)).toBe('lootingBag');
    expect(death.alwaysLostOf(ID.runePouchLocked)).toBe('runePouch');
    expect(death.alwaysLostOf(ID.chainmace)).toBe('ether');
    expect(death.alwaysLostOf(ID.fireCape)).toBeNull();
    expect(death.mangledRepair).toBe(500000);
  });

  it('answers with a new object each time, the same on a second build', () => {
    const first = buildDeathIndex(deathItems(), index());
    const answer = first.rowOf(ID.msbI);
    answer.to.push(1);

    expect(first.rowOf(ID.msbI).to).toEqual([ID.msb]);
    expect(buildDeathIndex(deathItems(), index()).rowOf(ID.msbI)).toEqual(first.rowOf(ID.msbI));
  });
});

describe('risk: riskOf', () => {
  it('V1: a Fire cape costs its repair and is compared by its value', () => {
    expect(risk(ID.fireCape)).toEqual({
      loss: 150000, basis: 'repair', to: null, plus: null, keepValue: 65007, limitValue: 150000, locked: false, assumed: false, traded: false, alwaysLost: false,
    });
  });

  it('V2: the Fighter torso is gone and not wearable', () => {
    const torso = risk(ID.torso);

    expect(torso).toMatchObject({ loss: null, basis: 'gone', keepValue: 65006, locked: false });
    for (const limit of LIMIT_SETTINGS) expect(isWearable(torso, limit), String(limit)).toBe(false);
  });

  it('a Fire cape (l) is repaired at 150,000, an Avernic defender (l) at 600,000, and a Fighter torso (l) is mangled at 500,000', () => {
    // D7: a locked item the page "(l)" does not list behaves like its unlocked form (_l_.wiki.txt:12).
    expect(risk(ID.fireCapeLocked)).toMatchObject({ loss: 150000, basis: 'repair', keepValue: 65006, locked: true });
    expect(risk(ID.avernicLocked)).toMatchObject({ loss: 600000, basis: 'repair', keepValue: 600000, locked: true });
    // V3: a locked copy of an item lost for good above level 20 is mangled.
    expect(risk(ID.torsoLocked)).toMatchObject({ loss: 500000, basis: 'mangled', keepValue: 65005, limitValue: 500000, locked: true });
  });

  it('an Ancient sceptre (l) is mangled at 500,000; the unlocked sceptre has no rule', () => {
    expect(risk(ID.ancientSceptreLocked)).toMatchObject({ loss: 500000, basis: 'mangled', locked: true });
    expect(risk(ID.ancientSceptre)).toMatchObject({ loss: null, basis: 'unknown', keepValue: 211000, limitValue: 211000, locked: false });
  });

  it('V4 and V5: the table gives the Avernic defender and the Barrows gloves their keep values', () => {
    // Not the Avernic defender's value of 2,500,000.
    expect(risk(ID.avernic)).toMatchObject({ loss: 600000, basis: 'repair', keepValue: 600000 });
    expect(risk(ID.barrowsGloves)).toMatchObject({ loss: 130000, basis: 'rebuy', keepValue: 74400, limitValue: 130000 });
  });

  it('V6: the Salve amulet(ei) is always kept', () => {
    expect(risk(ID.salveEi)).toMatchObject({ loss: 0, basis: 'kept', keepValue: 300, limitValue: 0 });
    expect(isCheap(risk(ID.salveEi), 10000)).toBe(true);
  });

  it("V7: a Slayer helmet (i) converts to a Black mask, and the keep value is assumed", () => {
    // The Black mask (uncharged, 8921) at the fixture prices: 854,552.5.
    expect(price(ID.blackMask)).toBe(854552.5);
    expect(risk(ID.slayerHelmetI)).toEqual({
      loss: 854552.5, basis: 'converted', to: ['Black mask'], plus: null, keepValue: 854552.5, limitValue: 854552.5, locked: false, assumed: true, traded: false, alwaysLost: false,
    });
  });

  it('V8: a charged Toxic blowpipe costs the price of the empty one', () => {
    expect(price(ID.blowpipe)).toBeNull();
    expect(risk(ID.blowpipe)).toMatchObject({ loss: price(ID.blowpipeEmpty), basis: 'price', keepValue: price(ID.blowpipeEmpty) });
  });

  it("V9: an undamaged Dharok's greataxe costs its own price and is compared by its broken version's", () => {
    // 1,723,493.5 to lose, compared at the 1,632,588 of "Dharok's greataxe 0" (K9, D8).
    expect(risk(ID.dharokAxe)).toMatchObject({ loss: 1723493.5, basis: 'price', keepValue: 1632588, limitValue: 1723493.5 });
  });

  it("V10: Ardougne cloak 2, Explorer's ring 2 and Rada's blessing 4 are Perdu's, at 200", () => {
    // Perdu names each family once; the rows list its members, so these resolve (the trap of T8).
    for (const id of [ID.ardougneCloak2, ID.explorersRing2, ID.radasBlessing4]) {
      expect(risk(id), String(id)).toMatchObject({ loss: 200, basis: 'perdu', keepValue: 0, limitValue: 200 });
    }
  });

  it("V11: Elidinis' ward (f) and the Ferocious gloves are unknown", () => {
    const ward = risk(ID.ward);
    const gloves = risk(ID.ferociousGloves);

    expect(ward).toMatchObject({ loss: null, basis: 'unknown', keepValue: 5750000, limitValue: 5750000 });
    expect(gloves).toMatchObject({ loss: null, basis: 'unknown', keepValue: 100000, limitValue: 100000 });
    for (const limit of LIMIT_SETTINGS) expect(isWearable(ward, limit), String(limit)).toBe(false);
    for (const limit of [10000, 25000, 50000]) expect(isWearable(gloves, limit), String(limit)).toBe(false);
    expect(isWearable(gloves, 100000)).toBe(true);
    expect(isCheap(gloves, 100000)).toBe(true);
  });

  it('V12: an index without values makes an untradeable item without a row unknown and not wearable', () => {
    const bare = buildWikiItemIndex({
      itemRows: itemRows().map((row) => ({ ...row, value: null })),
      equipment: equipment(),
      aliases: aliases(),
      mapping: mapping(),
    });
    const noValues = contextFor(accountWith({}), { index: bare, deathIndex: buildDeathIndex(deathItems(), bare) });

    expect(riskOf(noValues, ID.ferociousGloves)).toMatchObject({ loss: null, basis: 'unknown', keepValue: null, limitValue: null });
    for (const limit of LIMIT_SETTINGS) expect(isWearable(riskOf(noValues, ID.ferociousGloves), limit)).toBe(false);
    // An item with a row is compared by its loss (W§5.6 "Missing values").
    expect(riskOf(noValues, ID.fireCape)).toMatchObject({ loss: 150000, basis: 'repair', keepValue: 150000 });
    // A tradeable item still has its price.
    expect(riskOf(noValues, ID.dharokAxe)).toMatchObject({ loss: 1723493.5, keepValue: 1632588 });
  });

  it('an item with no price and no row and a value of 300 is unknown and wearable at 25,000', () => {
    // W§10 row 7: a Salve amulet that is not (ei).
    const salve = risk(ID.salveE);

    expect(salve).toMatchObject({ loss: null, basis: 'unknown', keepValue: 300, limitValue: 300 });
    expect(isWearable(salve, 25000)).toBe(true);
    expect(isCheap(salve, 25000)).toBe(true);
  });

  it('a converted item has an assumed keep value; nothing else has', () => {
    expect(risk(ID.slayerHelmetI).assumed).toBe(true);
    expect(risk(ID.msbI).assumed).toBe(true);
    for (const id of [ID.fireCape, ID.torso, ID.barrowsGloves, ID.salveEi, ID.dharokAxe, ID.ward]) expect(risk(id).assumed, String(id)).toBe(false);
  });

  it('the family of a name', () => {
    // D25: a Fighter torso (or) is gone and a Fighter torso (l)(or) mangled.
    expect(risk(ID.torsoOr)).toMatchObject({ loss: null, basis: 'gone', keepValue: 65006, locked: false });
    expect(risk(ID.torsoLockedOr)).toMatchObject({ loss: 500000, basis: 'mangled', keepValue: 65006, locked: true });
    // A Dragon defender (t) costs the Dragon defender's repair and is compared by its own value.
    expect(risk(ID.dragonDefenderT)).toMatchObject({ loss: 240000, basis: 'repair', keepValue: 68007 });
    // A Black slayer helmet (i) converts as the Slayer helmet (i) does, priced as the Black mask.
    expect(risk(ID.blackSlayerHelmetI)).toMatchObject({ loss: 854552.5, basis: 'converted', to: ['Black mask'], keepValue: 854552.5 });
    for (const id of [ID.torsoOr, ID.torsoLockedOr, ID.dragonDefenderT, ID.blackSlayerHelmetI]) expect(risk(id).basis, String(id)).not.toBe('unknown');
  });

  it('a Magic shortbow (i) converts to a Magic shortbow, and its loss and its assumed keep value add the price of the Magic shortbow scroll', () => {
    // D27, at the fixture prices: the bow 749.5 and the scroll 49,853, so 50,602.5 in all.
    expect(price(ID.msb)).toBe(749.5);
    expect(price(ID.msbScroll)).toBe(49853);
    expect(risk(ID.msbI)).toEqual({
      loss: 50602.5, basis: 'converted', to: ['Magic shortbow'], plus: 'Magic shortbow scroll', keepValue: 50602.5, limitValue: 50602.5, locked: false, assumed: true, traded: false, alwaysLost: false,
    });
    // Over the default limit, under 100,000.
    expect(isCheap(risk(ID.msbI), 25000)).toBe(false);
    expect(isCheap(risk(ID.msbI), 100000)).toBe(true);
  });

  it('a converted item without a price for what it turns into has a loss not known', () => {
    const noBow = Object.fromEntries(Object.entries(prices()).filter(([id]) => Number(id) !== ID.msb));
    const without = contextFor(accountWith({}), { prices: noBow });

    expect(riskOf(without, ID.msbI)).toMatchObject({ loss: null, basis: 'converted', plus: 'Magic shortbow scroll', assumed: false });
    // Compared then by its own value, 1,600: never a figure of the scroll alone.
    expect(riskOf(without, ID.msbI).keepValue).toBe(1600);
  });

  it('without a death table every item is its price or not known', () => {
    const bare = contextFor(accountWith({}), { deathIndex: null });

    expect(riskOf(bare, ID.fireCape)).toMatchObject({ loss: null, basis: 'unknown', keepValue: 65007 });
    expect(riskOf(bare, ID.dharokAxe)).toMatchObject({ loss: 1723493.5, basis: 'price', keepValue: 1723493.5 });
  });

  it('an id the index does not know is not known', () => {
    expect(risk(999999)).toEqual({
      loss: null, basis: 'unknown', to: null, plus: null, keepValue: null, limitValue: null, locked: false, assumed: false, traded: false, alwaysLost: false,
    });
    expect(isWearable(risk(999999), 100000)).toBe(false);
  });

  it('gives a new plain object each time', () => {
    const first = risk(ID.slayerHelmetI);
    first.to.push('Coins');

    expect(risk(ID.slayerHelmetI).to).toEqual(['Black mask']);
    expect(JSON.parse(JSON.stringify(risk(ID.msbI)))).toEqual(risk(ID.msbI));
  });
});

describe('risk: isWearable and isCheap', () => {
  const item = (limitValue, more = {}) => ({ loss: limitValue, basis: 'price', to: null, plus: null, keepValue: limitValue, limitValue, locked: false, assumed: false, ...more });

  it('the limit value at the limit is cheap, one gp above is not', () => {
    expect(isCheap(item(25000), 25000)).toBe(true);
    expect(isCheap(item(25001), 25000)).toBe(false);
    // Over the limit, but wearable: a keeper.
    expect(isWearable(item(25001), 25000)).toBe(true);
  });

  it('a loss not known is wearable only with a keep value at most the limit', () => {
    const unknown = (keepValue) => item(keepValue, { loss: null, basis: 'unknown' });

    expect(isWearable(unknown(25000), 25000)).toBe(true);
    expect(isWearable(unknown(25001), 25000)).toBe(false);
    expect(isWearable(unknown(null), 25000)).toBe(false);
    expect(isCheap(unknown(null), 100000)).toBe(false);
    // Gone is never wearable, whatever its numbers.
    expect(isWearable(item(0, { basis: 'gone', loss: null }), 100000)).toBe(false);
    expect(isWearable(null, 25000)).toBe(false);
  });
});

describe('risk: riskProfile', () => {
  const vetion = { activity: { id: 'boss:vetion' }, zone: 'in' };

  it('null without a zone; the settings kept and limit; a value the settings cannot hold reads as the default; on unless the activity is in wildernessRiskOff', () => {
    expect(riskProfile({ activity: { id: 'boss:zulrah' }, zone: null }, {})).toBeNull();
    expect(riskProfile({ zone: 'deep' }, {})).toBeNull();
    expect(riskProfile(null, {})).toBeNull();

    expect(riskProfile(vetion, { wildernessKept: 4, wildernessLimit: 50000, wildernessRiskOff: [] })).toEqual({ zone: 'in', kept: 4, limit: 50000, on: true });
    expect(riskProfile(vetion, { wildernessKept: 0, wildernessLimit: 10000 })).toEqual({ zone: 'in', kept: 0, limit: 10000, on: true });
    // No settings, or values no setting holds: the defaults.
    expect(riskProfile(vetion, undefined)).toEqual({ zone: 'in', kept: 3, limit: 25000, on: true });
    for (const [kept, limit] of [[2, 30000], ['3', '25000'], [null, null], [5, 0]]) {
      expect(riskProfile(vetion, { wildernessKept: kept, wildernessLimit: limit }), `${kept} ${limit}`).toEqual({ zone: 'in', kept: 3, limit: 25000, on: true });
    }
    // The switch, per activity.
    expect(riskProfile(vetion, { wildernessRiskOff: ['boss:vetion'] }).on).toBe(false);
    expect(riskProfile(vetion, { wildernessRiskOff: ['boss:callisto'] }).on).toBe(true);
    expect(riskProfile({ activity: { id: 'boss:king-black-dragon' }, zone: 'approach' }, {})).toEqual({ zone: 'approach', kept: 3, limit: 25000, on: true });
  });

  it('a Krystilia task gets zone task only through callZone', () => {
    const demons = slayerEntry('Greater Demons').activity;

    expect(riskProfile(callFor(demons, null, { wildernessTask: true }), {})).toEqual({ zone: 'task', kept: 3, limit: 25000, on: true });
    // The same task from another master, or with no master: no zone, no profile.
    expect(riskProfile(callFor(demons, null, { wildernessTask: false }), {})).toBeNull();
    // A boss far from the Wilderness on a Krystilia task is a task's activity.
    expect(riskProfile(callFor(activity('Zulrah/Strategies'), null, { wildernessTask: true }), {}).zone).toBe('task');
  });
});

describe('risk: keptOf', () => {
  const entry = (name, keepValue, loss) => ({ name, keepValue, loss });

  it('the K highest keep values; a tie keeps the cheaper to lose; a keep value not known comes last; K 0 keeps nothing', () => {
    const whip = entry('whip', 1500000, 1500000);
    const defender = entry('defender', 68007, 240000);
    const cape = entry('cape', 65007, 150000);
    const ring = entry('ring', 3757500, 3757500);
    const unknown = entry('unknown', null, null);
    const entries = [unknown, whip, defender, cape, ring];

    expect(keptOf(entries, 3).map((kept) => kept.name)).toEqual(['ring', 'whip', 'defender']);
    expect(keptOf(entries, 1)).toEqual([ring]);
    expect(keptOf(entries, 0)).toEqual([]);
    expect(keptOf(entries, 9).map((kept) => kept.name)).toEqual(['ring', 'whip', 'defender', 'cape', 'unknown']);
    // A tie: the one that costs less to lose counts as kept, so the figure is never too low.
    const dear = entry('dear', 50000, 500000);
    const cheap = entry('cheap', 50000, 20000);
    expect(keptOf([dear, cheap], 1)).toEqual([cheap]);
    // A loss not known adds nothing to the figure: kept before a known one of the same keep value.
    const notKnown = entry('not known', 50000, null);
    expect(keptOf([dear, notKnown], 1)).toEqual([notKnown]);
    // Equal in both: the order given.
    const twin = entry('twin', 50000, 20000);
    expect(keptOf([cheap, twin], 1)).toEqual([cheap]);
    expect(keptOf([twin, cheap], 1)).toEqual([twin]);
  });

  it('gives a new array and changes no entry', () => {
    const entries = Object.freeze([Object.freeze(entry('a', 2, 2)), Object.freeze(entry('b', 1, 1))]);
    const kept = keptOf(entries, 2);

    expect(kept).not.toBe(entries);
    expect(kept).toEqual([entries[0], entries[1]]);
    expect(kept[0]).toBe(entries[0]);
    expect(keptOf(null, 3)).toEqual([]);
    expect(keptOf(entries, -1)).toEqual([]);
  });
});
