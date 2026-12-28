// Protection from the followers of the gods in the God Wars Dungeon (src/shared/setup/aggression.js), at all five bosses. The gear tables
// and the banks are invented; the items, their bonuses and their prices are those of the slices.
import { describe, expect, it } from 'vitest';
import { MOST_LOST, MOST_LOST_LISTED } from '../../../src/shared/setup/aggression.js';
import { buildSetup, checkSetup } from '../../../src/shared/setup/buildSetup.js';
import { godsAt, isOfGod } from '../../../src/shared/setup/gods.js';
import { selectSlots } from '../../../src/shared/setup/select.js';
import { accountWith, callFor, contextFor, index, syntheticTables } from './data.js';

const id = (name, version) => index().equipmentIdsOfName(name).find((each) => version === undefined || index().equipmentRow(each).version === version);
const RANGED = {
  weapon: ['Twisted bow', 'Toxic blowpipe', 'Armadyl crossbow'], ammo: ['Dragon arrow'], head: ['Masori mask (f)', 'Armadyl helmet'], neck: ['Necklace of anguish', 'Amulet of fury'], cape: ["Ava's assembler"],
  body: ['Masori body (f)', 'Armadyl chestplate'], legs: ['Masori chaps (f)', 'Armadyl chainskirt'], hands: ['Zaryte vambraces', 'Barrows gloves', 'Ancient bracers'], feet: ['Pegasian boots'], ring: ['Venator ring'],
};
const MELEE = {
  weapon: ["Osmumten's fang", 'Saradomin sword'], shield: ['Avernic defender', 'Dragon defender'], head: ['Torva full helm', 'Oathplate helm', 'Neitiznot faceguard'], neck: ['Amulet of torture', 'Amulet of fury'], cape: ['Infernal cape', 'Fire cape'],
  body: ['Torva platebody', 'Bandos chestplate'], legs: ['Torva platelegs', 'Bandos tassets'], hands: ['Ferocious gloves', 'Barrows gloves'], feet: ['Primordial boots'], ring: ['Berserker ring (i)'],
};
const BANK = {
  ranged: [id('Twisted bow'), id('Dragon arrow', 'Unpoisoned'), id('Masori mask (f)'), id('Necklace of anguish'), id("Ava's assembler", 'Normal'), id('Masori body (f)'), id('Masori chaps (f)'), id('Barrows gloves'), id('Pegasian boots'), id('Venator ring')],
  melee: [id("Osmumten's fang"), id('Avernic defender', 'Normal'), id('Neitiznot faceguard'), id('Amulet of torture'), id('Infernal cape', 'Normal'), id('Fighter torso'), id('Obsidian platelegs'), id('Ferocious gloves'), id('Primordial boots'), id('Berserker ring (i)', '')],
};
const BOSSES = [['kreearra', RANGED, 'Ranged', 'ranged', ['Armadyl', 'Zamorak']], ['general-graardor', MELEE, 'Melee', 'melee', ['Bandos', 'Zamorak']], ['commander-zilyana', RANGED, 'Ranged', 'ranged', ['Saradomin', 'Zamorak']], ['kril-tsutsaroth', MELEE, 'Melee', 'melee', ['Zamorak']], ['nex', RANGED, 'Ranged', 'ranged', ['Zaros']]];

// The setup of a boss with a bank. held: item ids, null for a bank that is not known. → { result, faults, of(god), picks }
function setupOf(key, slots, label, held, { mode = 'bank', account = {}, more = {}, call: changes = {}, manual } = {}) {
  const made = syntheticTables([{ label, slots }]);
  const activity = { ...made, id: `boss:${key}` };
  const given = accountWith({ ...(held === null ? {} : { bank: held.map((each) => ({ id: each, qty: each === id('Dragon arrow', 'Unpoisoned') ? 5000 : 1 })) }), ...(manual ? { manual } : {}) });
  const ctx = contextFor({ ...given, ...account }, more);
  const call = { ...callFor(activity, activity.variants[0]), ...changes };
  const result = buildSetup(ctx, call, mode);
  const picks = Object.fromEntries(Object.entries(result.slots).map(([slot, { pick }]) => [slot, pick?.name ?? null]));
  return { ctx, call, result, picks, faults: checkSetup(result, ctx, call), of: (god) => result.protection.find((entry) => entry.god === god) };
}
const nex = (held, more) => setupOf('nex', RANGED, 'Ranged', held, more);

describe('at each of the five bosses', () => {
  it.each(BOSSES)('%s names the gods whose followers are there', (key, slots, label, bank, gods) => {
    const { result, faults } = setupOf(key, slots, label, BANK[bank]);
    expect(result.protection.map(({ god }) => god)).toEqual(gods);
    expect(faults).toEqual([]);
  });

  it.each(BOSSES)('%s puts on one held item for each god, and changes nothing else', (key, slots, label, bank, gods) => {
    const bracers = gods.map((god) => id(`${god === 'Zaros' ? 'Ancient' : god} bracers`));
    const coifs = gods.map((god) => id(`${god === 'Zaros' ? 'Ancient' : god} coif`));
    const blessings = { Armadyl: 'Honourable blessing', Bandos: 'War blessing', Saradomin: 'Holy blessing', Zamorak: 'Unholy blessing', Zaros: 'Ancient blessing' };
    const boots = gods.map((god) => id(`${god === 'Zaros' ? 'Ancient' : god} d'hide boots`));
    const held = [...BANK[bank], ...bracers, ...coifs, ...boots, ...gods.map((god) => id(blessings[god]))];
    const before = setupOf('synthetic', slots, label, held);
    const { result, picks, faults, of } = setupOf(key, slots, label, held);
    expect(faults).toEqual([]);
    for (const god of gods) {
      expect(of(god).covered.length, god).toBeGreaterThan(0);
      // Beside an item that is worn one to buy is named only where it costs less of the damage.
      const cost = ({ loss, defenceLost }) => loss + defenceLost / 4;
      if (of(god).buy) expect(cost(of(god).buy)).toBeLessThan(cost(of(god).swap));
      if (of(god).swap) expect(of(god).swap.loss).toBeLessThanOrEqual(MOST_LOST_LISTED);
    }
    const changed = Object.keys(picks).filter((slot) => picks[slot] !== before.picks[slot]);
    expect(changed.toSorted()).toEqual(result.protection.filter(({ swap }) => swap).map(({ swap }) => swap.slot).toSorted());
    expect(picks.weapon).toBe(before.picks.weapon);
  });

  it.each(BOSSES)('%s has a cheap item to buy for a god the bank has nothing for', (key, slots, label, bank, gods) => {
    const { result, faults } = setupOf(key, slots, label, BANK[bank]);
    expect(faults).toEqual([]);
    for (const entry of result.protection.filter(({ covered }) => covered.length === 0)) {
      expect(entry.buy, entry.god).toMatchObject({ name: expect.any(String), price: expect.any(Number) });
      expect(entry.buy.price).toBeLessThanOrEqual(1_000_000);
      expect(isOfGod(entry.god === 'Zaros' ? 'Ancient' : entry.god, entry.buy.name), entry.buy.name).toBe(true);
    }
    expect(gods.length).toBe(result.protection.length);
  });
});

describe('at Nex', () => {
  const [BARROWS, BRACERS, ZARYTE] = ['Barrows gloves', 'Ancient bracers', 'Zaryte vambraces'].map((name) => id(name));

  it('wears the Ancient bracers of the bank in the place of Barrows gloves, and says why and at what cost', () => {
    expect(nex(BANK.ranged).picks.hands).toBe('Barrows gloves');
    const { picks, of, result, faults } = nex([...BANK.ranged, BRACERS]);
    expect(faults).toEqual([]);
    expect(picks.hands).toBe('Ancient bracers');
    expect(of('Zaros')).toMatchObject({ covered: [{ slot: 'hands', name: 'Ancient bracers' }], swap: { slot: 'hands', name: 'Ancient bracers', instead: 'Barrows gloves' }, use: null, buy: null });
    expect(of('Zaros').swap.loss).toBeGreaterThan(0);
    expect(of('Zaros').swap.loss).toBeLessThan(0.01);
    expect(result.slots.hands.reason).toMatchObject({ code: 'REQUIRED', params: { against: 'the followers of Zaros around the boss' } });
  });

  it('wears the Zaryte vambraces where they are held, as the best gloves there are, with nothing put on for it', () => {
    const { picks, of, faults } = nex([...BANK.ranged, BRACERS, ZARYTE]);
    expect(faults).toEqual([]);
    expect(picks.hands).toBe('Zaryte vambraces');
    expect(of('Zaros')).toMatchObject({ covered: [{ name: 'Zaryte vambraces' }], swap: null, others: ['Ancient bracers'], buy: null });
  });

  it('names what else the bank has for it', () => {
    const { of } = nex([...BANK.ranged, BRACERS, id('Ancient coif'), id('Ancient stole')]);
    expect(of('Zaros').covered.map(({ name }) => name)).toEqual(['Ancient bracers']);
    expect(of('Zaros').others).toEqual(['Ancient coif', 'Ancient stole']);
  });

  it('gives the slot back where the item is marked as one the account cannot use', () => {
    const { picks, of, faults } = nex([...BANK.ranged, BRACERS], { manual: { unusable: [BRACERS] } });
    expect(faults).toEqual([]);
    expect(picks.hands).toBe('Barrows gloves');
    expect(of('Zaros').covered).toEqual([]);
  });

  it('does not put on what costs too much damage, and says that it is held', () => {
    const { picks, of, faults } = nex([...BANK.ranged, id('Ancient stole')]);
    expect(faults).toEqual([]);
    expect(picks.neck).toBe('Necklace of anguish');
    expect(of('Zaros')).toMatchObject({ covered: [], swap: null, use: { name: 'Ancient stole', owned: true }, buy: { slot: expect.any(String) } });
    expect(of('Zaros').use.loss).toBeGreaterThan(MOST_LOST);
  });

  it('puts on an item the wiki lists for the boss that costs more, up to a bound, and names the cheaper way', () => {
    // The melee table of Nex names no gloves of Zaros. The ranged one does, below the Barrows gloves.
    const made = syntheticTables([{ label: 'Hybrid', slots: MELEE }, { label: 'Ranged', slots: RANGED }]);
    const at = (tables) => ({ activity: { ...tables, id: 'boss:nex' } });
    const held = [...BANK.melee, BRACERS];
    const own = syntheticTables([{ label: 'Hybrid', slots: MELEE }]);
    const alone = setupOf('nex', MELEE, 'Hybrid', held, { call: { ...at(own), variant: own.variants[0] } });
    expect(alone.picks.hands).toBe('Ferocious gloves');
    expect(alone.of('Zaros')).toMatchObject({ covered: [], use: { name: 'Ancient bracers', owned: true } });
    const listed = setupOf('nex', MELEE, 'Hybrid', held, { call: { ...at(made), variant: made.variants[0] } });
    expect(listed.faults).toEqual([]);
    expect(listed.picks.hands).toBe('Ancient bracers');
    const { swap, buy } = listed.of('Zaros');
    expect(swap).toMatchObject({ instead: 'Ferocious gloves' });
    expect(swap.loss).toBeGreaterThan(MOST_LOST);
    expect(swap.loss).toBeLessThanOrEqual(MOST_LOST_LISTED);
    expect(buy).toMatchObject({ name: 'Ancient blessing', loss: 0 });
  });

  it('leaves off what the wiki lists where it costs more than that bound', () => {
    const slots = { ...RANGED, body: ['Masori body (f)', 'Ancient platebody'] };
    const { picks, of } = setupOf('nex', slots, 'Ranged', [...BANK.ranged, id('Ancient platebody')]);
    expect(picks.body).toBe('Masori body (f)');
    expect(of('Zaros').use).toMatchObject({ name: 'Ancient platebody', owned: true });
    expect(of('Zaros').use.loss).toBeGreaterThan(MOST_LOST_LISTED);
  });

  it('takes no weapon for it: a held Ancient godsword stays in the bank', () => {
    const { picks, of } = nex([...BANK.ranged, id('Ancient godsword')]);
    expect(picks.weapon).toBe('Twisted bow');
    expect(of('Zaros').covered).toEqual([]);
  });

  it('counts a weapon that is worn anyway', () => {
    const { of } = setupOf('nex', { ...RANGED, weapon: ['Zaryte crossbow'], ammo: ['Dragonstone dragon bolts (e)'] }, 'Ranged', [...BANK.ranged.slice(2), id('Zaryte crossbow')]);
    expect(of('Zaros')).toMatchObject({ covered: [{ slot: 'weapon', name: 'Zaryte crossbow' }], swap: null });
  });

  it('keeps a set that is worn whole', () => {
    const void_ = ['Void ranger helm', 'Elite void top', 'Elite void robe', 'Void knight gloves'].map((name) => id(name));
    const slots = { ...RANGED, head: ['Void ranger helm'], body: ['Elite void top'], legs: ['Elite void robe'], hands: ['Void knight gloves'] };
    const { picks, of, faults } = setupOf('nex', slots, 'Ranged', [...BANK.ranged.filter((each) => each !== BARROWS), ...void_, BRACERS, id("Ancient d'hide boots")]);
    expect(faults).toEqual([]);
    expect(picks).toMatchObject({ head: 'Void ranger helm', hands: 'Void knight gloves', feet: "Ancient d'hide boots" });
    expect(of('Zaros').swap).toMatchObject({ slot: 'feet', instead: 'Pegasian boots' });
  });

  it('says in Recommended what of the list protects, whether it is held, and what it costs', () => {
    const { of, faults } = nex([...BANK.ranged, BRACERS], { mode: 'recommended' });
    expect(faults).toEqual([]);
    // The first gloves of the list protect, and are not in the bank: the held bracers do as well.
    expect(of('Zaros')).toMatchObject({ covered: [{ name: 'Zaryte vambraces', owned: false }], swap: null, use: { name: 'Ancient bracers', owned: true }, buy: null });
    expect(nex(BANK.ranged, { mode: 'recommended' }).of('Zaros')).toMatchObject({ covered: [{ owned: false }], use: null, buy: { price: expect.any(Number) } });
    expect(nex([...BANK.ranged, ZARYTE], { mode: 'recommended' }).of('Zaros')).toMatchObject({ covered: [{ owned: true }], use: null, buy: null });
    const without = setupOf('nex', { ...RANGED, hands: ['Barrows gloves', 'Ancient bracers'] }, 'Ranged', [...BANK.ranged, BRACERS], { mode: 'recommended' });
    expect(without.of('Zaros')).toMatchObject({ covered: [], use: { name: 'Ancient bracers', owned: true }, buy: null });
    const poor = setupOf('nex', { ...RANGED, hands: ['Barrows gloves', 'Ancient bracers'] }, 'Ranged', BANK.ranged, { mode: 'recommended' });
    expect(poor.of('Zaros')).toMatchObject({ use: { name: 'Ancient bracers', owned: false }, buy: { price: expect.any(Number) } });
  });

  it('does not claim to know a bank it has not seen', () => {
    for (const mode of ['bank', 'recommended']) {
      const { of, faults } = setupOf('nex', { ...RANGED, hands: ['Barrows gloves', 'Ancient bracers'] }, 'Ranged', null, { mode });
      expect(faults).toEqual([]);
      expect(of('Zaros')).toMatchObject({ use: { name: 'Ancient bracers', owned: null }, others: [] });
    }
  });

  it('names nothing to buy for an ironman, and none without prices', () => {
    expect(nex(BANK.ranged, { account: { mode: 'ironman' } }).of('Zaros').buy).toBeNull();
    expect(nex(BANK.ranged, { more: { prices: null } }).of('Zaros').buy).toBeNull();
    expect(nex(BANK.ranged).of('Zaros').buy).not.toBeNull();
  });
});

describe('what is left as it is', () => {
  const at = (key, slots, held, more) => setupOf(key, slots, 'Melee', held, more);

  it('a shield beside a two-handed weapon, and the ammunition of a weapon that fires some', () => {
    const { picks, of, faults } = nex([...BANK.ranged, id('Ancient kiteshield'), id('Ancient blessing')]);
    expect(faults).toEqual([]);
    expect(picks).toMatchObject({ weapon: 'Twisted bow', shield: null, ammo: 'Dragon arrow' });
    expect(of('Zaros')).toMatchObject({ covered: [], use: null, others: [], buy: { slot: 'hands' } });
  });

  it('an item that is worn for what it does and not for its bonuses', () => {
    const held = [...BANK.melee, id('Serpentine helm', 'Charged'), id('Zamorak full helm')];
    const { picks, of } = at('kril-tsutsaroth', { ...MELEE, head: ['Serpentine helm'] }, held);
    expect(picks.head).toBe('Serpentine helm');
    expect(of('Zamorak')).toMatchObject({ covered: [], use: null, others: [] });
  });

  it('what is broken in the bank', () => {
    const { of } = nex([...BANK.ranged, id('Ancient halo', 'Broken')]);
    expect(of('Zaros')).toMatchObject({ covered: [], use: null, others: [] });
  });

  it('a set that works only whole, and not two pieces of it', () => {
    const slots = { ...MELEE, head: ['Obsidian helmet'], body: ['Obsidian platebody'], legs: ['Obsidian platelegs'] };
    const [helmet, body, legs] = ['Obsidian helmet', 'Obsidian platebody', 'Obsidian platelegs'].map((name) => id(name));
    const rest = BANK.melee.filter((each) => ![id('Neitiznot faceguard'), id('Fighter torso'), legs].includes(each));
    const zamorak = id('Zamorak platelegs');
    expect(at('kril-tsutsaroth', slots, [...rest, helmet, body, legs, zamorak]).picks).toMatchObject({ head: 'Obsidian helmet', body: 'Obsidian platebody', legs: 'Obsidian platelegs' });
    expect(at('kril-tsutsaroth', slots, [...rest, helmet, legs, zamorak]).picks).toMatchObject({ head: 'Obsidian helmet', legs: 'Zamorak platelegs' });
  });

  it('what protects from one god, where the only item for the other wants its slot', () => {
    const { picks, of, faults } = at('general-graardor', { ...MELEE, body: ['Bandos chestplate', 'Oathplate chest'] }, [...BANK.melee, id('Bandos chestplate'), id('Oathplate chest')]);
    expect(faults).toEqual([]);
    expect(picks.body).toBe('Bandos chestplate');
    expect(of('Bandos').covered.map(({ name }) => name)).toEqual(['Bandos chestplate']);
    expect(of('Zamorak').covered).toEqual([]);
  });
});

describe('the choice', () => {
  const PLAIN = { ...MELEE, head: ["Verac's helm"], legs: ["Monk's robe"] };
  const rest = BANK.melee.filter((each) => ![id('Neitiznot faceguard'), id('Obsidian platelegs')].includes(each));

  it('is the least loss of defence among those that cost as little damage, and prayer after that', () => {
    const held = [...rest, id("Verac's helm", '100'), id("Monk's robe"), id('Zamorak full helm'), id('Zamorak platelegs')];
    const { picks, of } = setupOf('kril-tsutsaroth', PLAIN, 'Melee', held);
    expect(picks).toMatchObject({ head: "Verac's helm 100", legs: 'Zamorak platelegs' });
    expect(of('Zamorak').swap).toMatchObject({ slot: 'legs', instead: "Monk's robe", loss: 0 });
  });

  it('counts the defence too: a robe costs a fighter no damage, and is no good trade for armour', () => {
    // Neither pair of legs adds to the damage: the robe would cost none of it, and three hundred of the defence.
    const slots = { ...MELEE, body: ["Karil's leathertop"], hands: ['Barrows gloves'], legs: ["Verac's plateskirt"] };
    const own = [...rest.filter((each) => ![id('Fighter torso'), id('Ferocious gloves')].includes(each)), id('Neitiznot faceguard'), id("Karil's leathertop", 'Undamaged'), id("Verac's plateskirt", '100'), id('Barrows gloves')];
    const robe = setupOf('kril-tsutsaroth', slots, 'Melee', [...own, id('Zamorak monk bottom'), id('Zamorak platelegs')]);
    expect(robe.picks.legs).toBe('Zamorak platelegs');
    const only = setupOf('kril-tsutsaroth', slots, 'Melee', [...own, id('Zamorak monk bottom')]);
    expect(only.of('Zamorak')).toMatchObject({ covered: [], use: { name: 'Zamorak monk bottom', loss: 0 }, buy: { name: 'Unholy blessing' } });
    expect(only.of('Zamorak').use.defenceLost).toBeGreaterThan(0.2);
  });

  // prices: { name: price }, with no price for anything else.
  const buys = (key, slots, label, held, prices) => setupOf(key, slots, label, held, { more: { prices: Object.fromEntries(Object.entries(prices).map(([name, price]) => [id(name), { high: price, low: price, highTime: null, lowTime: null }])) } }).result.protection[0].buy;

  it('of what to buy is the cheapest of those that lose about as little', () => {
    const bare = { ...MELEE, cape: [] };
    const held = BANK.melee.filter((each) => each !== id('Infernal cape', 'Normal'));
    expect(buys('kril-tsutsaroth', bare, 'Melee', held, { 'Zamorak cloak': 2000, 'Unholy blessing': 13000 })).toMatchObject({ name: 'Zamorak cloak', price: 2000 });
    expect(buys('kril-tsutsaroth', bare, 'Melee', held, { 'Zamorak cloak': 20000, 'Unholy blessing': 13000 })).toMatchObject({ name: 'Unholy blessing', price: 13000 });
  });

  it('of what to buy is never a dear item, however good it is', () => {
    expect(buys('nex', RANGED, 'Ranged', BANK.ranged, { 'Zaryte vambraces': 68_000_000, 'Ancient coif': 54_000 })).toMatchObject({ name: 'Ancient coif' });
    expect(buys('nex', RANGED, 'Ranged', BANK.ranged, { 'Zaryte vambraces': 68_000_000 })).toBeNull();
  });
});

describe('in Recommended', () => {
  it('no shield counts beside a two-handed weapon of the list', () => {
    const { of } = setupOf('nex', { ...RANGED, hands: ['Barrows gloves'], shield: ['Ancient kiteshield'] }, 'Ranged', BANK.ranged, { mode: 'recommended' });
    expect(of('Zaros').covered).toEqual([]);
  });

  it('an item the account cannot use is none it has', () => {
    const { of } = nex([...BANK.ranged, id('Zaryte vambraces')], { mode: 'recommended', manual: { unusable: [id('Zaryte vambraces')] } });
    expect(of('Zaros')).toMatchObject({ covered: [{ name: 'Zaryte vambraces', owned: false }], buy: { name: expect.any(String) } });
  });
});

describe('with two gods', () => {
  it('uses the blessing slot of a melee setup first, for it costs no damage', () => {
    const held = [...BANK.melee, id("Rada's blessing 4"), id('Unholy blessing'), id('Zamorak bracers'), id('Zamorak full helm')];
    expect(setupOf('synthetic', MELEE, 'Melee', held).picks.ammo).toBe("Rada's blessing 4");
    const { picks, of, faults } = setupOf('kril-tsutsaroth', MELEE, 'Melee', held);
    expect(faults).toEqual([]);
    expect(picks.ammo).toBe('Unholy blessing');
    expect(of('Zamorak')).toMatchObject({ swap: { slot: 'ammo', instead: "Rada's blessing 4", loss: 0 } });
    expect(picks.hands).toBe('Ferocious gloves');
  });

  it('gives a slot both want to the god of the boss, and says what the other one has and could buy', () => {
    const { picks, of, faults } = setupOf('commander-zilyana', RANGED, 'Ranged', [...BANK.ranged, id('Saradomin bracers'), id('Zamorak bracers')]);
    expect(faults).toEqual([]);
    expect(picks.hands).toBe('Saradomin bracers');
    expect(of('Saradomin')).toMatchObject({ covered: [{ name: 'Saradomin bracers' }], taken: null });
    expect(of('Zamorak')).toMatchObject({ covered: [], swap: null, use: null, others: [], taken: { name: 'Zamorak bracers', by: 'Saradomin bracers' }, buy: { name: expect.any(String) } });
    expect(of('Zamorak').buy.slot).not.toBe('hands');
  });

  it('names one way for the other god: an item with a slot of its own before one whose slot is taken', () => {
    const held = [...BANK.ranged, id('Saradomin bracers'), id('Zamorak bracers'), id('Zamorak stole')];
    expect(setupOf('commander-zilyana', RANGED, 'Ranged', held).of('Zamorak')).toMatchObject({ covered: [], use: { name: 'Zamorak stole' }, taken: null });
    // A god that has two items can spare the slot of one.
    const armadyl = { ...RANGED, head: ['Armadyl helmet'], body: ['Armadyl chestplate'] };
    const own = [...BANK.ranged.filter((each) => ![id('Masori mask (f)'), id('Masori body (f)')].includes(each)), id('Armadyl helmet'), id('Armadyl chestplate'), id('Zamorak platebody')];
    expect(setupOf('kreearra', armadyl, 'Ranged', own).of('Zamorak')).toMatchObject({ covered: [], use: { name: 'Zamorak platebody' }, taken: null });
  });

  it('gives each god a slot of its own where both want the same', () => {
    const held = [...BANK.ranged, id('Saradomin bracers'), id('Zamorak bracers'), id('Zamorak coif')];
    const { picks, of, faults } = setupOf('commander-zilyana', RANGED, 'Ranged', held);
    expect(faults).toEqual([]);
    expect(picks.hands).toBe('Saradomin bracers');
    expect(of('Zamorak').swap).toMatchObject({ slot: 'head', name: 'Zamorak coif' });
  });

  it('does not take away what is worn for the other god', () => {
    const held = [...BANK.ranged.filter((each) => each !== id('Masori mask (f)')), id('Armadyl helmet'), id('Zamorak coif'), id("Zamorak d'hide boots")];
    const { picks, of, faults } = setupOf('kreearra', RANGED, 'Ranged', held);
    expect(faults).toEqual([]);
    expect(picks.head).toBe('Armadyl helmet');
    expect(of('Armadyl')).toMatchObject({ covered: [{ name: 'Armadyl helmet' }], swap: null });
    expect(of('Zamorak').swap).toMatchObject({ slot: 'feet' });
  });

  it('counts one item that is worn anyway: Oathplate armour is of Zamorak', () => {
    const { of, picks } = setupOf('kril-tsutsaroth', MELEE, 'Melee', [...BANK.melee, id('Oathplate helm'), id('Unholy blessing')]);
    expect(picks.head).toBe('Oathplate helm');
    expect(of('Zamorak')).toMatchObject({ covered: [{ name: 'Oathplate helm' }, { name: 'Unholy blessing' }], swap: null });
  });

  it('protects from one where nothing is held for the other', () => {
    const { of } = setupOf('general-graardor', MELEE, 'Melee', [...BANK.melee, id('Bandos boots')]);
    expect(of('Bandos').covered.map(({ name }) => name)).toEqual(['Bandos boots']);
    expect(of('Zamorak')).toMatchObject({ covered: [], buy: { name: expect.any(String) } });
  });
});

describe('anywhere else', () => {
  it('nothing is said and nothing is changed', () => {
    const { result, picks } = setupOf('vorkath', RANGED, 'Ranged', [...BANK.ranged, id('Ancient bracers')]);
    expect(Object.hasOwn(result, 'protection')).toBe(false);
    expect(picks.hands).toBe('Barrows gloves');
  });

  it('nothing is put on where the walk is asked for alone either, and at a boss of the dungeon the same as on its page', () => {
    const { ctx, call, picks } = nex([...BANK.ranged, id('Ancient bracers')]);
    for (const explain of [true, false]) expect(selectSlots(ctx, call, { explain }).slots.hands.pick.name).toBe(picks.hands);
    // Whoever asks what gear is best, as Upgrades does, is told of the gear alone.
    expect(selectSlots(ctx, call, { protect: false }).slots.hands.pick.name).toBe('Barrows gloves');
    const elsewhere = { ...call, activity: { ...call.activity, id: 'boss:vorkath' } };
    expect(selectSlots(ctx, elsewhere).swaps).toBeUndefined();
  });
});

describe('the items of the gods', () => {
  it('are known by the name of the god, or by the table', () => {
    for (const [god, name] of [['Ancient', 'Zaryte vambraces'], ['Ancient', 'Torva platebody'], ['Ancient', 'Ancient bracers'], ['Zamorak', 'Zamorakian hasta'], ['Zamorak', 'Toxic staff of the dead'], ['Bandos', 'Ancient mace'], ['Armadyl', 'Armadyl crossbow'], ['Saradomin', 'Holy blessing']]) {
      expect(isOfGod(god, name), name).toBe(true);
    }
    for (const [god, name] of [['Ancient', 'Ancient mace'], ['Ancient', 'Ancient wyvern shield'], ['Ancient', 'Barrows gloves'], ['Zamorak', 'Saradomin sword'], ['Bandos', undefined]]) expect(isOfGod(god, name), String(name)).toBe(false);
  });

  it('are asked for at the five bosses alone', () => {
    for (const [key] of BOSSES) expect(godsAt({ id: `boss:${key}` }).length).toBeGreaterThan(0);
    for (const activity of [{ id: 'boss:vorkath' }, { id: 'boss:constructor' }, { id: 'slayer:aviansies' }, {}, null]) expect(godsAt(activity)).toEqual([]);
  });
});

describe('the check of a setup', () => {
  it('finds a god that is said to be covered and is not, an item that is not worn for it, and a section that is missing', () => {
    const { ctx, call, result } = nex([...BANK.ranged, id('Ancient bracers')]);
    const faultsOf = (change) => checkSetup({ ...result, ...change }, ctx, call).join('\n');
    const [entry] = result.protection;
    expect(faultsOf({ protection: [{ ...entry, covered: [] }] })).toContain('what is said to be worn for it is not what is worn');
    expect(faultsOf({ protection: [{ ...entry, swap: { ...entry.swap, id: id('Ancient coif'), slot: 'head' } }] })).toContain('rule 25');
    expect(faultsOf({ protection: [{ ...entry, god: 'Bandos' }] })).toContain('is not the god whose followers are there');
    const { protection, ...without } = result;
    expect(protection).toHaveLength(1);
    expect(checkSetup(without, ctx, call).join('\n')).toContain('protection');
  });
});
