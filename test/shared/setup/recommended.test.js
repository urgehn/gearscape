// The Recommended view (amendment 8.7): every list of a wiki gear table as the wiki wrote it,
// with a tick on what the synced bank holds, the price of what it does not, the wiki's notes in
// full and the answer to each condition. Nothing is chosen and nothing is added up.
import { describe, expect, it } from 'vitest';
import { midPrice } from '../../../src/shared/prices.js';
import { buildSetup } from '../../../src/shared/setup/buildSetup.js';
import { buildConditionIndex } from '../../../src/shared/setup/conditions.js';
import { exampleLoadouts, recommendedSlots } from '../../../src/shared/setup/recommended.js';
import {
  GOLDEN,
  accountWith,
  activity,
  bank,
  callFor,
  contextFor,
  groups,
  index,
  prices,
  syntheticActivity,
  tables,
  variantNamed,
} from './data.js';

const ABYSSAL_WHIP = 4151;
const TOXIC_BLOWPIPE = 12926;
const RUNE_CROSSBOW = 9185;
const DRAGON_HUNTER_CROSSBOW = 21012;
const HOLY_BLESSING = 20220;
const FIRE_CAPE = 6570;
const TROUVER_PARCHMENT = 24187;
const DRAGON_DART = 11230;
const RUNE_ARROW = 892;

const holding = (held) => accountWith({ bank: held.map((id) => ({ id, qty: 1 })) });
const ofBank = (name) => accountWith({ bank: bank(name) });
const altsOf = (cells) => cells.flatMap((cell) => cell.parts.flatMap((part) => part.tiers.flatMap((tier) => tier.alts)));
// The rows of a list as the names they hold: row → parts → tiers → alternatives.
const names = (rows) => rows.map((row) => ({
  row: row.row,
  text: row.text,
  lead: row.lead,
  parts: row.parts.map((part) => part.tiers.map((tier) => tier.alts.map((alt) => alt.ref.wikiName))),
}));
// The Recommended lists of one variant of a golden page for an account.
const slotsOf = (title, label, account, task) => {
  const anActivity = activity(title);
  return recommendedSlots(contextFor(account), callFor(anActivity, variantNamed(anActivity, label), task));
};
// The one alternative of a list that carries a wiki name.
const altNamed = (slot, wikiName) => {
  const found = altsOf(slot.rows).filter((alt) => alt.ref.wikiName === wikiName);
  expect(found, wikiName).toHaveLength(1);
  return found[0];
};
const keysIn = (value) => (value === null || typeof value !== 'object'
  ? []
  : [...(Array.isArray(value) ? [] : Object.keys(value)), ...Object.values(value).flatMap(keysIn)]);

describe('recommended', () => {
  it('the rows equal the parsed table', () => {
    const vorkath = activity('Vorkath/Strategies');
    const [variant] = vorkath.variants;
    expect(variant.id).toBe('Vorkath/Strategies#g0');
    const slots = recommendedSlots(contextFor(ofBank('mid')), callFor(vorkath, variant));

    // Every list of the table, the special-attack weapons too, in the order of the table.
    expect(Object.keys(slots)).toEqual(['head', 'neck', 'cape', 'body', 'legs', 'weapon', 'shield', 'ammo', 'hands', 'feet', 'ring', 'special']);
    for (const [list, cells] of Object.entries(variant.gear.slots)) {
      expect(Object.keys(slots[list]), list).toEqual(['rows', 'firstOwned']);
      expect(names(slots[list].rows), list).toEqual(names(cells));
    }
    // Rows, parts, tiers and alternatives as the wiki has them: "Ruby dragon bolts (e) + Diamond
    // dragon bolts (e)" is one row of two parts, "Dragonfire ward / Twisted buckler" one tier of two.
    expect(names(slots.ammo.rows)).toEqual([
      { row: 1, text: null, lead: null, parts: [[['Ruby dragon bolts (e)']], [['Diamond dragon bolts (e)']]] },
      { row: 2, text: null, lead: null, parts: [[['Ruby bolts (e)']], [['Diamond bolts (e)']]] },
    ]);
    expect(names(slots.shield.rows)).toEqual([
      { row: 1, text: null, lead: null, parts: [[['Dragonfire ward', 'Twisted buckler']]] },
      { row: 2, text: null, lead: null, parts: [[['Anti-dragon shield']]] },
    ]);
    const blowpipe = altNamed(slots.weapon, 'Toxic blowpipe');
    expect(Object.keys(blowpipe)).toEqual(['ref', 'owned', 'ownedId', 'ownedName', 'price', 'tradeable', 'notes', 'conditions', 'risk']);
    // Only a Wilderness table says what an alternative costs to lose (ruling 9).
    expect(blowpipe.risk).toBeNull();
    expect(blowpipe.ref).toEqual({ wikiName: 'Toxic blowpipe', kind: 'item', id: TOXIC_BLOWPIPE, image: index().imageOf(TOXIC_BLOWPIPE) });

    // The separate list of two-handed weapons keeps its place, a row without an item its text,
    // and a row its lead.
    const pure = slotsOf('One-defence pure', 'Melee', ofBank('mid'));
    expect(Object.keys(pure)).toEqual(['head', 'neck', 'cape', 'body', 'legs', 'weapon', 'twoHanded', 'shield', 'ammo', 'hands', 'feet', 'ring', 'special']);
    expect(slotsOf('Chambers of Xeric/Strategies', 'Melee', ofBank('mid')).ammo.rows).toEqual([{ row: 1, text: 'See Ranged', lead: null, parts: [] }]);
    expect(slotsOf('Free-to-play Melee training', 'Melee gear', ofBank('early')).cape.rows[0]).toMatchObject({ row: 1, lead: 'Any cape with stats' });
  });

  it('the rows equal the parsed table on every golden page', () => {
    const ctx = contextFor(ofBank('late'));
    let lists = 0;
    for (const title of GOLDEN) {
      for (const variant of activity(title).variants) {
        const slots = recommendedSlots(ctx, callFor(activity(title), variant));
        expect(Object.keys(slots), variant.id).toEqual(Object.keys(variant.gear?.slots ?? {}));
        for (const [list, cells] of Object.entries(variant.gear?.slots ?? {})) {
          expect(names(slots[list].rows), `${variant.id} ${list}`).toEqual(names(cells));
          lists += 1;
        }
      }
    }
    // bucket-rows.json: the 61 gear tables have 537 lists between them
    // (K'ril Tsutsaroth 59, Dagannoth Kings 35, Zulrah 43, Free-to-play Melee training 9,
    // Abyssal Sire 83, Chambers of Xeric 47, One-defence pure 36, Vorkath 24, Inferno 36,
    // Trolls 54, Fortis Colosseum 70, Yama 25, Doom of Mokhaiotl 16). The Sire's eight tables
    // list 10, 8, 8, 10, 12, 12, 12 and 11 slots.
    expect(lists).toBe(537);
    // An example loadout has no rows.
    const example = activity('Zulrah/Strategies').variants.find((variant) => variant.kind === 'example');
    expect(recommendedSlots(ctx, callFor(activity('Zulrah/Strategies'), example))).toEqual({});
  });

  it('a tick appears exactly on items found in the bank', () => {
    const vorkath = activity('Vorkath/Strategies');
    const [variant] = vorkath.variants;
    const ctx = contextFor(ofBank('mid'));
    const slots = recommendedSlots(ctx, callFor(vorkath, variant));

    let ticks = 0;
    for (const [list, cells] of Object.entries(variant.gear.slots)) {
      const shown = altsOf(slots[list].rows);
      altsOf(cells).forEach((alt, i) => {
        const found = ctx.ownership.find(alt.ref);
        expect(shown[i].owned, `${list}: ${alt.ref.wikiName}`).toBe(found !== null);
        expect(shown[i].ownedId, `${list}: ${alt.ref.wikiName}`).toBe(found?.ownedId ?? null);
        ticks += Number(shown[i].owned);
      });
    }
    // The mid bank holds: Salve amulet(ei) (neck); Ava's accumulator (cape); Karil's leathertop
    // and Black d'hide body (body); Karil's leatherskirt and Black d'hide chaps (legs); Toxic
    // blowpipe and Rune crossbow (weapon); Anti-dragon shield (shield); Ruby and Diamond bolts
    // (e) (ammo); Barrows gloves (hands; the list is "Zaryte vambraces / Void knight gloves"
    // and "Barrows gloves"); the Toxic blowpipe again on the special list. No helm, boots or
    // ring of the lists.
    const ticked = Object.fromEntries(Object.entries(slots).map(([list, slot]) => [list, altsOf(slot.rows).filter((alt) => alt.owned).map((alt) => alt.ref.wikiName)]));
    expect(ticked).toEqual({
      head: [],
      neck: ['Salve amulet(ei)'],
      cape: ["Ava's accumulator"],
      body: ["Karil's leathertop", "Black d'hide body"],
      legs: ["Karil's leatherskirt", "Black d'hide chaps"],
      weapon: ['Toxic blowpipe', 'Rune crossbow'],
      shield: ['Anti-dragon shield'],
      ammo: ['Ruby bolts (e)', 'Diamond bolts (e)'],
      hands: ['Barrows gloves'],
      feet: [],
      ring: [],
      special: ['Toxic blowpipe'],
    });
    expect(ticks).toBe(13);
    expect(altNamed(slots.weapon, 'Toxic blowpipe')).toMatchObject({ owned: true, ownedId: TOXIC_BLOWPIPE, ownedName: null });
    expect(altNamed(slots.weapon, 'Dragon hunter crossbow')).toMatchObject({ owned: false, ownedId: null, ownedName: null });
    // The bank holds the copy 26782 of the Salve amulet(ei): the same item under the same name.
    expect(altNamed(slots.neck, 'Salve amulet(ei)')).toMatchObject({ owned: true, ownedId: 26782, ownedName: null });
  });

  it('nothing is ticked while the bank is unknown', () => {
    // Worn items are known: the bank is not, and a tick would say the bank was looked at.
    const account = accountWith({ equipment: [{ id: TOXIC_BLOWPIPE, qty: 1 }], inventory: [{ id: RUNE_CROSSBOW, qty: 1 }] });
    const slots = slotsOf('Vorkath/Strategies', 'Ranged', account);

    for (const [list, slot] of Object.entries(slots)) {
      expect(slot.firstOwned, list).toBeNull();
      for (const alt of altsOf(slot.rows)) {
        expect(alt, `${list}: ${alt.ref.wikiName}`).toMatchObject({ owned: false, ownedId: null, ownedName: null, price: null });
      }
    }
    // What the wiki says of an item stays.
    expect(altNamed(slots.ammo, 'Ruby dragon bolts (e)').notes).toEqual(['Use until 250-300 HP (33-40%).']);
    expect(altNamed(slots.weapon, 'Dragon hunter crossbow').tradeable).toBe(true);
  });

  it('a group is ticked when a member is found and names the member', () => {
    // Zulrah "Magic", ammo row 2: "God blessing / Rada's blessing 3 / Rada's blessing 2".
    const mid = altNamed(slotsOf('Zulrah/Strategies', 'Magic', ofBank('mid')).ammo, 'God blessing');
    expect(mid).toMatchObject({ owned: true, ownedId: HOLY_BLESSING, ownedName: 'Holy blessing', price: null });
    // Shown under the wiki's name.
    expect(mid.ref).toMatchObject({ wikiName: 'God blessing', kind: 'group' });

    // The early bank holds no blessing. A group stands for several items and has no one price.
    const early = altNamed(slotsOf('Zulrah/Strategies', 'Magic', ofBank('early')).ammo, 'God blessing');
    expect(early).toMatchObject({ owned: false, ownedId: null, ownedName: null, price: null });
  });

  it('a name that is no equipment is never ticked', () => {
    const table = syntheticActivity({ cape: ['Fire cape + Trouver parchment', 'Gnome hat'] });
    const ctx = contextFor(holding([FIRE_CAPE, TROUVER_PARCHMENT]));
    const { cape } = recommendedSlots(ctx, callFor(table, table.variants[0]));

    expect(altNamed(cape, 'Fire cape')).toMatchObject({ owned: true, ownedId: FIRE_CAPE });
    // The parchment is an item and it is held, but nothing that is worn.
    const parchment = altsOf(table.variants[0].gear.slots.cape).find((alt) => alt.ref.wikiName === 'Trouver parchment');
    expect(parchment.ref.kind).toBe('item');
    expect(ctx.ownership.find(parchment.ref)).toMatchObject({ ownedId: TROUVER_PARCHMENT });
    // No tick, and no price either: a price stands on what was not found.
    expect(altNamed(cape, 'Trouver parchment')).toMatchObject({ owned: false, ownedId: null, ownedName: null, price: null, tradeable: true });
    // A name that is no item at all is shown as written.
    expect(altNamed(cape, 'Gnome hat')).toEqual({
      ref: { wikiName: 'Gnome hat', kind: 'text', id: null, image: null },
      owned: false,
      ownedId: null,
      ownedName: null,
      price: null,
      tradeable: null,
      notes: [],
      conditions: [],
      risk: null,
    });
  });

  it('an item without a price has price null, never 0', () => {
    const slots = slotsOf('Vorkath/Strategies', 'Melee', ofBank('early'));

    // The Slayer helmet (i) is not traded: no price entry, and no price.
    expect(prices()[11865]).toBeUndefined();
    expect(altNamed(slots.head, 'Slayer helmet (i)')).toMatchObject({ owned: false, price: null });
    for (const [list, slot] of Object.entries(slots)) {
      for (const alt of altsOf(slot.rows)) {
        expect(alt.price === null || alt.price > 0, `${list}: ${alt.ref.wikiName} has the price ${alt.price}`).toBe(true);
      }
    }
    // latest.json: the Dragon hunter crossbow was last bought at 30,935,676 and sold at 30,259,998.
    const crossbow = altNamed(slotsOf('Vorkath/Strategies', 'Ranged', ofBank('early')).weapon, 'Dragon hunter crossbow');
    expect(crossbow.price).toBe(30597837);
    expect(crossbow.price).toBe(midPrice(prices()[DRAGON_HUNTER_CROSSBOW]));
    // Without price data no item has one.
    const vorkath = activity('Vorkath/Strategies');
    const unpriced = recommendedSlots(contextFor(ofBank('early'), { prices: null }), callFor(vorkath, vorkath.variants[0]));
    expect(altsOf(Object.values(unpriced).flatMap((slot) => slot.rows)).every((alt) => alt.price === null)).toBe(true);
  });

  it('an owned item has no price', () => {
    const slots = slotsOf('Vorkath/Strategies', 'Ranged', ofBank('mid'));

    // The Rune crossbow is traded and held.
    expect(midPrice(prices()[RUNE_CROSSBOW])).toBeGreaterThan(0);
    expect(altNamed(slots.weapon, 'Rune crossbow')).toMatchObject({ owned: true, price: null });
    for (const alt of altsOf(Object.values(slots).flatMap((slot) => slot.rows))) {
      if (alt.owned) expect(alt.price, alt.ref.wikiName).toBeNull();
    }
    // What the bank does not hold keeps its price: the early bank has no crossbow.
    expect(altNamed(slotsOf('Vorkath/Strategies', 'Ranged', ofBank('early')).weapon, 'Rune crossbow').price).toBe(midPrice(prices()[RUNE_CROSSBOW]));
  });

  it('an untradeable item is marked as such', () => {
    const slots = slotsOf('Vorkath/Strategies', 'Ranged', ofBank('early'));

    expect(altNamed(slots.neck, 'Salve amulet(ei)')).toMatchObject({ owned: false, price: null, tradeable: false });
    expect(altNamed(slots.weapon, 'Dragon hunter crossbow')).toMatchObject({ tradeable: true });
    // The wiki writes the ring in its imbued, charged version, which cannot be traded.
    expect(altNamed(slots.ring, 'Ring of suffering (ri)')).toMatchObject({ price: null, tradeable: false });
  });

  it('an item that takes charges is priced by the version of its page that is traded', () => {
    // Zulrah "Magic", row 1: Tumeken's shadow. The name is that of the charged staff, which
    // nobody can trade; what is bought is "Tumeken's shadow (uncharged)" of the same page.
    const [CHARGED, UNCHARGED] = [27275, 27277];
    expect(index().idsOfPage("Tumeken's shadow")).toEqual([CHARGED, UNCHARGED]);
    expect([index().isTradeable(CHARGED), index().isTradeable(UNCHARGED)]).toEqual([false, true]);
    expect(prices()[CHARGED]).toBeUndefined();

    const shadow = altNamed(slotsOf('Zulrah/Strategies', 'Magic', ofBank('mid')).weapon, "Tumeken's shadow");
    // latest.json: the uncharged staff was last bought at 784,000,000 and sold at 780,100,000.
    expect(shadow).toMatchObject({ owned: false, price: 782050000, tradeable: true });
    expect(shadow.price).toBe(midPrice(prices()[UNCHARGED]));
    // The name is still shown by its own page and picture.
    expect(shadow.ref).toMatchObject({ wikiName: "Tumeken's shadow", id: CHARGED });

    // The late bank holds the staff: a found item has no price, as before.
    expect(altNamed(slotsOf('Zulrah/Strategies', 'Magic', ofBank('late')).weapon, "Tumeken's shadow")).toMatchObject({ owned: true, price: null, tradeable: true });
    // Without price data there is no price; that a version is traded is still known.
    const zulrah = activity('Zulrah/Strategies');
    const unpriced = recommendedSlots(contextFor(ofBank('mid'), { prices: null }), callFor(zulrah, variantNamed(zulrah, 'Magic')));
    expect(altNamed(unpriced.weapon, "Tumeken's shadow")).toMatchObject({ price: null, tradeable: true });

    // Of several traded versions the cheapest. "Trident of the Seas" names the partly charged
    // staff (11907); the page also has the full one (886,746 and 868,530) and the "Uncharged
    // trident" (41,758 and 39,101).
    const trident = altNamed(slotsOf('Zulrah/Strategies', 'Magic (Diary kill)', ofBank('early')).weapon, 'Trident of the Seas');
    expect(trident).toMatchObject({ owned: false, price: 40429.5, tradeable: true });
    expect(trident.price).toBe(midPrice(prices()[11908]));

    // An item of which no version is traded stays what it is: the Abyssal tentacle of K'ril
    // Tsutsaroth "Melee", and the Salve amulet(ei) and Slayer helmet (i) of Vorkath.
    const tentacle = altNamed(slotsOf("K'ril Tsutsaroth/Strategies", 'Melee', ofBank('mid')).weapon, 'Abyssal tentacle');
    expect(tentacle).toMatchObject({ owned: false, price: null, tradeable: false });
    expect(altNamed(slotsOf('Vorkath/Strategies', 'Ranged', ofBank('early')).neck, 'Salve amulet(ei)')).toMatchObject({ price: null, tradeable: false });
    expect(altNamed(slotsOf('Vorkath/Strategies', 'Melee', ofBank('early')).head, 'Slayer helmet (i)')).toMatchObject({ price: null, tradeable: false });

    // Over all golden pages: nothing is called untradeable while a version of its page has a price.
    let charged = 0;
    for (const title of GOLDEN) {
      const anActivity = activity(title);
      for (const variant of anActivity.variants.filter((entry) => entry.kind === 'table')) {
        const slots = recommendedSlots(contextFor(ofBank('early')), callFor(anActivity, variant));
        for (const alt of altsOf(Object.values(slots).flatMap((slot) => slot.rows))) {
          if (alt.ref.kind !== 'item' || alt.owned) continue;
          const page = index().row(alt.ref.id)?.page;
          const traded = index().idsOfPage(page).filter((id) => index().isTradeable(id) === true && midPrice(prices()[id]) !== null);
          if (traded.length === 0) continue;
          expect(alt.price, `${variant.id}: ${alt.ref.wikiName}`).toBeGreaterThan(0);
          expect(alt.tradeable, `${variant.id}: ${alt.ref.wikiName}`).toBe(true);
          if (index().isTradeable(alt.ref.id) === false) charged += 1;
        }
      }
    }
    expect(charged).toBeGreaterThan(50);
  });

  it('conditions carry their status', () => {
    const helmet = (task) => altNamed(slotsOf('Vorkath/Strategies', 'Melee', ofBank('mid'), task).head, 'Slayer helmet (i)');

    expect(helmet({ onTask: false }).conditions).toEqual([{ text: 'on task', status: 'unmet' }]);
    expect(helmet({ onTask: true }).conditions).toEqual([{ text: 'on task', status: 'met' }]);
    expect(helmet({ onTask: 'unknown' }).conditions).toEqual([{ text: 'on task', status: 'unknown' }]);
    // The helmet is ticked whatever the task: the bank holds it.
    expect(helmet({ onTask: false })).toMatchObject({ owned: true, ownedId: 26674 });
    // The wiki's note in full, next to the condition that was read from it.
    expect(helmet({ onTask: false }).notes).toEqual([
      'DPS is slightly higher in max melee gear with slayer helm (i) and amulet of rancour or torture compared to salve amulet (ei) with torva full helm, but can vary with your individual setup. Only on a blue dragon, zombie, or Vorkath slayer task.',
    ]);

    // The Void set, said by a footnote and by the condition table: one line. The mid bank holds
    // no Void piece, the late bank the whole set with the ranger helm.
    const voidTop = (bankName) => altNamed(slotsOf('Vorkath/Strategies', 'Ranged', ofBank(bankName)).body, 'Elite void top');
    expect(voidTop('mid').conditions).toEqual([{ text: 'full Void Knight set', status: 'unmet' }]);
    expect(voidTop('late').conditions).toEqual([{ text: 'full Void Knight set', status: 'met' }]);
    expect(voidTop('mid').notes).toEqual(['Only use with the full set of Void knight armour.']);
    // A Salve amulet on a page about an undead monster.
    expect(altNamed(slotsOf('Vorkath/Strategies', 'Ranged', ofBank('mid')).neck, 'Salve amulet(ei)').conditions).toEqual([{ text: 'against undead monsters', status: 'met' }]);
    // A note that states no condition is a note and nothing else.
    expect(altNamed(slotsOf('Vorkath/Strategies', 'Ranged', ofBank('mid')).shield, 'Twisted buckler')).toMatchObject({
      notes: ['Loses some anti-fire protection. You must pray protect from magic.'],
      conditions: [],
    });
  });

  it('where a boss is fought and what it is are answered from data, never from the wiki listing the item', () => {
    const ctx = contextFor(ofBank('mid'));
    const conditionsOf = (anActivity, variant, list, name, more = {}) =>
      altNamed(recommendedSlots(more.ctx ?? ctx, { ...callFor(anActivity, variant), ...more.call })[list], name).conditions;

    // Zulrah "Ranged", special-attack list, row 4: "Tonalztics of Ralos / Accursed sceptre".
    // The sceptre works in the Wilderness (condition table). That the wiki lists it for Zulrah
    // does not put Zulrah there: the line is shown, and has no answer.
    const zulrah = activity('Zulrah/Strategies');
    const ranged = variantNamed(zulrah, 'Ranged');
    expect(conditionsOf(zulrah, ranged, 'special', 'Accursed sceptre')).toEqual([{ text: 'in the Wilderness', status: null }]);
    // A call that is known to be in the Wilderness answers it.
    expect(conditionsOf(zulrah, ranged, 'special', 'Accursed sceptre', { call: { wilderness: true } })).toEqual([{ text: 'in the Wilderness', status: 'met' }]);
    // Nothing in the data says that a place is not the Wilderness: there is no "no".
    const wildy = syntheticActivity({ weapon: ['Accursed sceptre'], special: ['Accursed sceptre'] });
    expect(conditionsOf(wildy, wildy.variants[0], 'weapon', 'Accursed sceptre')).toEqual([{ text: 'in the Wilderness', status: null }]);

    // What the monsters are is in the monster data. Vorkath's two rows are undead: yes.
    const vorkath = activity('Vorkath/Strategies');
    expect(ctx.monstersOf(vorkath).map((row) => row.attributes.includes('undead'))).toEqual([true, true]);
    expect(conditionsOf(vorkath, vorkath.variants[0], 'neck', 'Salve amulet(ei)')).toEqual([{ text: 'against undead monsters', status: 'met' }]);
    // Zulrah's rows are not: the same amulet, written into a list of Zulrah's page, is answered "no".
    const salve = syntheticActivity({ neck: ['Salve amulet(ei)'] });
    const atZulrah = { ...salve, monsters: zulrah.monsters };
    expect(ctx.monstersOf(atZulrah).length).toBeGreaterThan(0);
    expect(ctx.monstersOf(atZulrah).some((row) => row.attributes.includes('undead'))).toBe(false);
    expect(conditionsOf(atZulrah, salve.variants[0], 'neck', 'Salve amulet(ei)')).toEqual([{ text: 'against undead monsters', status: 'unmet' }]);
    // An activity without monster rows, and rows whose attributes are not known: no answer,
    // although the wiki lists the amulet.
    expect(conditionsOf(salve, salve.variants[0], 'neck', 'Salve amulet(ei)')).toEqual([{ text: 'against undead monsters', status: null }]);
    const unknown = contextFor(ofBank('mid'), { monsters: ctx.monstersOf(vorkath).map((row) => ({ ...row, attributes: null })) });
    expect(conditionsOf(vorkath, vorkath.variants[0], 'neck', 'Salve amulet(ei)', { ctx: unknown })).toEqual([{ text: 'against undead monsters', status: null }]);
    // The weapons whose strength hangs on the monster (rows 9 to 14 of the condition table) are
    // answered the same way: Vorkath is a dragon, Zulrah is none, and a table without monster
    // rows gives no answer.
    expect(conditionsOf(vorkath, vorkath.variants[0], 'weapon', 'Dragon hunter crossbow')).toEqual([{ text: 'against dragon monsters', status: 'met' }]);
    const lance = syntheticActivity({ weapon: ['Dragon hunter lance'] });
    expect(conditionsOf({ ...lance, monsters: zulrah.monsters }, lance.variants[0], 'weapon', 'Dragon hunter lance')).toEqual([{ text: 'against dragon monsters', status: 'unmet' }]);
    expect(conditionsOf(lance, lance.variants[0], 'weapon', 'Dragon hunter lance')).toEqual([{ text: 'against dragon monsters', status: null }]);

    // Over all golden pages: no line about a place or about the monsters carries an answer the
    // data does not give.
    let places = 0;
    for (const title of GOLDEN) {
      const anActivity = activity(title);
      const attributes = ctx.monstersOf(anActivity).map((row) => row.attributes);
      for (const variant of anActivity.variants.filter((entry) => entry.kind === 'table')) {
        const slots = recommendedSlots(ctx, callFor(anActivity, variant));
        for (const alt of altsOf(Object.values(slots).flatMap((slot) => slot.rows))) {
          for (const condition of alt.conditions) {
            if (condition.text.startsWith('in the ')) {
              expect(condition.status, `${variant.id}: ${alt.ref.wikiName}`).toBeNull();
              places += 1;
            }
            if (condition.text.startsWith('against ') && attributes.length === 0) expect(condition.status, `${variant.id}: ${alt.ref.wikiName}`).toBeNull();
          }
        }
      }
    }
    expect(places).toBeGreaterThan(0);
  });

  it('a row about what the monsters are shows no line until it is validated on its item page', () => {
    // The user's ruling on Q2 (3a plan): what the condition table says of a weapon whose
    // strength hangs on the monster is shown once its row was read on the item's page (§20.2).
    // The activity is built with the shipped table; the context holds a table whose row 9 (the
    // dragon hunter weapons) and row 3 (the Salve amulets) are not validated.
    const ctx = contextFor(accountWith({ bank: bank('mid') }));
    const doctored = buildConditionIndex({
      ...tables().itemConditions,
      rows: tables().itemConditions.rows.map((row) => ([3, 9].includes(row.id) ? { ...row, validated: false, effect: null } : row)),
    }, index(), tables().equipmentSets, groups());
    const unproven = contextFor(accountWith({ bank: bank('mid') }), { conditionIndex: doctored });
    const vorkath = activity('Vorkath/Strategies');
    const conditionsOf = (context, list, name) => altNamed(recommendedSlots(context, callFor(vorkath, vorkath.variants[0]))[list], name).conditions;

    expect(conditionsOf(ctx, 'weapon', 'Dragon hunter crossbow')).toEqual([{ text: 'against dragon monsters', status: 'met' }]);
    expect(conditionsOf(unproven, 'weapon', 'Dragon hunter crossbow')).toEqual([]);
    expect(conditionsOf(ctx, 'neck', 'Salve amulet(ei)')).toEqual([{ text: 'against undead monsters', status: 'met' }]);
    expect(conditionsOf(unproven, 'neck', 'Salve amulet(ei)')).toEqual([]);
    // A row about another thing keeps its line either way: the Slayer helmet's task.
    const helm = syntheticActivity({ head: ['Slayer helmet (i)'] });
    const taskLine = (context) => altNamed(recommendedSlots(context, callFor(helm, helm.variants[0])).head, 'Slayer helmet (i)').conditions;
    expect(taskLine(ctx)).toEqual([{ text: 'on task', status: 'unmet' }]);
    expect(taskLine(unproven)).toEqual(taskLine(ctx));
  });

  it('a condition on the weapon in hand has no answer, because nothing is chosen', () => {
    // K'ril Tsutsaroth "Ranged", body row 3: Crystal body "With Bow of Faerdhinen and full crystal armour".
    const body = (account) => altNamed(slotsOf("K'ril Tsutsaroth/Strategies", 'Ranged', account).body, 'Crystal body').conditions;
    const withBow = 'full crystal armour set and with the listed weapon';

    // The late bank holds the armour: what is left open is the weapon.
    expect(body(ofBank('late'))).toEqual([{ text: withBow, status: null }, { text: 'full crystal armour set', status: 'met' }]);
    // The mid bank does not: the armour alone answers.
    expect(body(ofBank('mid'))).toEqual([{ text: withBow, status: 'unmet' }, { text: 'full crystal armour set', status: 'unmet' }]);
    expect(body(accountWith({}))).toEqual([{ text: withBow, status: 'unknown' }, { text: 'full crystal armour set', status: 'unknown' }]);

    const table = syntheticActivity({ weapon: ['Rune crossbow', 'Abyssal whip'], shield: ['Anti-dragon shield {if using a crossbow}'] });
    const { shield } = recommendedSlots(contextFor(holding([ABYSSAL_WHIP])), callFor(table, table.variants[0]));
    expect(altNamed(shield, 'Anti-dragon shield')).toMatchObject({ notes: ['if using a crossbow'], conditions: [{ text: 'with the listed weapon', status: null }] });
  });

  it('firstOwned points at the first row with a found item', () => {
    const mid = slotsOf('Vorkath/Strategies', 'Ranged', ofBank('mid'));
    // The blowpipe of row 2: Recommended shows what is found, not what the label asks for.
    expect(mid.weapon.firstOwned).toEqual({ row: 2, tier: 1 });
    expect(mid.shield.firstOwned).toEqual({ row: 2, tier: 1 });
    expect(mid.neck.firstOwned).toEqual({ row: 1, tier: 1 });
    // Karil's leathertop stands in row 4.
    expect(mid.body.firstOwned).toEqual({ row: 4, tier: 1 });
    expect(mid.head.firstOwned).toBeNull();
    expect(mid.special.firstOwned).toEqual({ row: 2, tier: 1 });

    // A found item of a later tier, and one that stands in a second part or in the wrong list.
    const table = syntheticActivity({
      weapon: ['Dragon hunter crossbow > Rune crossbow'],
      ammo: ['God blessing + Dragon dart', 'Dragon dart', 'Rune arrow'],
    });
    const slots = recommendedSlots(contextFor(holding([RUNE_CROSSBOW, DRAGON_DART, RUNE_ARROW])), callFor(table, table.variants[0]));
    expect(slots.weapon.firstOwned).toEqual({ row: 1, tier: 2 });
    // The dart is ticked in both rows: it is found. It is no ammunition, so the arrows are the first row.
    expect(altsOf(slots.ammo.rows).map((alt) => [alt.ref.wikiName, alt.owned])).toEqual([['God blessing', false], ['Dragon dart', true], ['Dragon dart', true], ['Rune arrow', true]]);
    expect(slots.ammo.firstOwned).toEqual({ row: 3, tier: 1 });
  });

  it('no field of the result is a total', () => {
    const vorkath = activity('Vorkath/Strategies');
    for (const bankName of ['early', 'mid', 'late']) {
      const ctx = contextFor(ofBank(bankName));
      for (const variant of vorkath.variants) {
        const keys = new Set(keysIn(buildSetup(ctx, callFor(vorkath, variant), 'recommended')));
        expect(keys.size).toBeGreaterThan(20);
        for (const key of keys) expect(key, `${variant.id} (${bankName})`).not.toMatch(/total|sum|cost/i);
      }
    }
    // The check is not blind: it reads every key down to the alternatives.
    expect(keysIn({ rows: [{ parts: [{ price: 1, total: 2 }] }] })).toEqual(['rows', 'parts', 'price', 'total']);
  });

  it('is plain data and the same on a second run', () => {
    const vorkath = activity('Vorkath/Strategies');
    const ctx = contextFor(ofBank('late'));
    const call = callFor(vorkath, vorkath.variants[1], { onTask: true });
    const slots = recommendedSlots(ctx, call);

    expect(JSON.parse(JSON.stringify(slots))).toEqual(slots);
    expect(recommendedSlots(ctx, call)).toEqual(slots);
    // The activity is frozen: nothing was written into it.
    expect(Object.isFrozen(vorkath.variants[1].gear.slots.head[0])).toBe(true);
  });
});

describe('recommendedSlots: an item that counts as the one the wiki names', () => {
  it('ticks the Bow of Faerdhinen for a held corrupted bow, and prices it as before when nothing is held', () => {
    const BOW_C = 25867;
    const held = accountWith({ bank: [{ id: BOW_C, qty: 1 }] });
    const none = accountWith({ bank: [{ id: 4151, qty: 1 }] });
    const bowOf = (account) => altNamed(slotsOf('Vorkath/Strategies', 'Ranged', account).weapon, 'Bow of Faerdhinen');

    expect(bowOf(held)).toMatchObject({ owned: true, ownedId: BOW_C, ownedName: 'Bow of Faerdhinen (c)', price: null });
    // Not found: the name is still the item it was, with the price of its own tradeable version.
    const missing = bowOf(none);
    expect(missing).toMatchObject({ owned: false, ownedId: null, ownedName: null, tradeable: true });
    expect(missing.price).toBeGreaterThan(0);
    expect(missing.ref).toMatchObject({ wikiName: 'Bow of Faerdhinen', kind: 'item', id: 25865 });
  });
});

describe('exampleLoadouts', () => {
  it('marks the worn items of an example loadout that are found', () => {
    const zulrah = activity('Zulrah/Strategies');
    const example = zulrah.variants.find((variant) => variant.id === 'Zulrah/Strategies#l3');
    const marks = (account) => {
      const loadouts = exampleLoadouts(contextFor(account), callFor(zulrah, example));
      expect(loadouts).toHaveLength(1);
      expect(Object.keys(loadouts[0])).toEqual(['label', 'source', 'worn']);
      expect(loadouts[0]).toMatchObject({ label: 'Zulrah (ranged)', source: 'Loadout' });
      return Object.fromEntries(Object.entries(loadouts[0].worn).map(([slot, item]) => [slot, [item.ref.wikiName, item.owned, item.ownedId]]));
    };

    // The late bank holds the crystal armour and its bow, an Ava's assembler, Rada's blessing 4
    // and a Ring of suffering (i) in its recoil version; no Necklace of rupture, no Barrows
    // gloves and no blessed boots.
    expect(marks(ofBank('late'))).toEqual({
      head: ['Crystal helm', true, 23971],
      cape: ["Ava's assembler", true, 22109],
      neck: ['Necklace of rupture', false, null],
      ammo: ["Rada's blessing 4", true, 22947],
      weapon: ['Bow of Faerdhinen', true, 25865],
      body: ['Crystal body', true, 23975],
      legs: ['Crystal legs', true, 23979],
      hands: ['Barrows gloves', false, null],
      feet: ["Saradomin d'hide boots", false, null],
      ring: ['Ring of suffering (ri)', true, 20657],
    });
    // Of the ten the mid bank holds the gloves alone.
    const mid = marks(ofBank('mid'));
    expect(Object.entries(mid).filter(([, [, owned]]) => owned)).toEqual([['hands', ['Barrows gloves', true, 7462]]]);
    // No bank, no mark.
    expect(Object.values(marks(accountWith({ equipment: [{ id: 7462, qty: 1 }] }))).every(([, owned, ownedId]) => owned === false && ownedId === null)).toBe(true);

    const [loadout] = exampleLoadouts(contextFor(ofBank('late')), callFor(zulrah, example));
    expect(loadout.worn.weapon).toEqual({
      ref: { wikiName: 'Bow of Faerdhinen', kind: 'item', id: 25865, image: index().imageOf(25865) },
      owned: true,
      ownedId: 25865,
      qty: null,
    });
  });

  it('lists every loadout of a variant, and none for a variant without one', () => {
    const ctx = contextFor(ofBank('mid'));
    const vorkath = activity('Vorkath/Strategies');
    const zulrah = activity('Zulrah/Strategies');

    // A gear table with an example setup in its tab.
    expect(exampleLoadouts(ctx, callFor(vorkath, vorkath.variants[0])).map((loadout) => [loadout.label, loadout.source])).toEqual([['Ranged (crossbow)', 'Equipment']]);
    expect(exampleLoadouts(ctx, callFor(zulrah, zulrah.variants[0]))).toEqual([]);
    expect(exampleLoadouts(ctx, callFor(zulrah, null))).toEqual([]);
  });
});
