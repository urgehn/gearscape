// The Wilderness rule of the slot walk (the Wilderness spec's 5.6, its plan's 5.6 with D12, D13,
// D19, D20, D25 to D28): with a risk profile whose switch is on, prices and the death table, the
// weapon is never swapped, at most K items that cost more than the limit to lose are worn, they
// are the picks that add the most damage bonus over what the slot holds under the limit, and
// every other slot wears the best-ranked found item that costs the limit or less to lose. The
// banks are the four of the fixtures (mid, kept 3, limit 25,000 and the switch on unless a test
// says otherwise); every figure is a fixture price or a row of the death table, worked out next
// to the assertion (the plan's rule 25).
import { describe, expect, it } from 'vitest';
import { midPrice } from '../../../src/shared/prices.js';
import { WORN_SLOTS } from '../../../src/shared/setup/gearCell.js';
import { reason, reasonSentence } from '../../../src/shared/setup/reasons.js';
import { isCheap, riskOf, riskProfile } from '../../../src/shared/setup/risk.js';
import { fillCandidates, selectSlots, slotCandidates } from '../../../src/shared/setup/select.js';
import {
  accountWith,
  bank,
  callFor,
  contextFor,
  index,
  prices,
  slayerEntry,
  syntheticActivity,
  taskCall,
  variantNamed,
  wildernessActivity,
} from './data.js';

const VETION = "Vet'ion/Strategies";
const CALVARION = "Calvar'ion/Strategies";
const CALLISTO = 'Callisto/Strategies';
const CHAOS_ELEMENTAL = 'Chaos Elemental/Strategies';
const CRAZY_ARCHAEOLOGIST = 'Crazy archaeologist/Strategies';
const KING_BLACK_DRAGON = 'King Black Dragon/Strategies';

const ABYSSAL_WHIP = 4151;
const ANTI_DRAGON_SHIELD = 1540;
const ARDOUGNE_CLOAK_2 = 13122;
const BARROWS_GLOVES = 7462;
const BERSERKER_RING = 6737;
const BLACK_DHIDE_BODY = 2503;
const BLACK_DHIDE_CHAPS = 2497;
const BLACK_SLAYER_HELMET_I = 19641;
const CRYSTAL_HALBERD = 23987;
const DRAGON_BOOTS = 11840;
const DRAGON_DAGGER_P = 1231;
const DRAGON_DAGGER_PPP = 5698;
const DRAGON_DEFENDER = 12954;
const DRAGON_DEFENDER_T = 19722;
const DRAGON_MACE = 1434;
const DRAGONFIRE_SHIELD = 11283;
const EXPLORERS_RING_2 = 13126;
const FACEMASK = 4164;
const FIGHTER_TORSO = 10551;
const FIGHTER_TORSO_OR = 28067;
const FIRE_CAPE = 6570;
const HELM_OF_NEITIZNOT = 10828;
const HOLY_BLESSING = 20220;
const MYSTIC_AIR_STAFF = 1405;
const PRIMORDIAL_BOOTS = 13239;
const PROSELYTE_SALLET = 9672;
const RUNE_BOOTS = 4131;
const RUNE_SCIMITAR = 1333;
const ANCIENT_ROBE_TOP = 12193;
const SALVE_AMULET_EI = 26782;
// The Slayer helmet (i) of the mid and late banks is the copy imbued at Emir's Arena.
const SLAYER_HELMET_I = 26674;
const VIGGORAS_CHAINMACE = 22545;
const VIGGORAS_CHAINMACE_U = 22542;
const VOIDWAKER = 27690;

const LIMIT = 25000;
const price = (id) => midPrice(prices()[id]);
const held = (ids) => ids.map((id) => ({ id, qty: 1 }));
const ofBank = (name, more = {}) => contextFor(accountWith({ bank: bank(name) }), more);
// A fixture bank with ids taken out and others added.
const swapped = (name, out = [], add = []) => [...bank(name).filter((item) => !out.includes(item.id)), ...held(add)];
const holding = (items, more = {}) => contextFor(accountWith({ bank: items }), more);

// The call with the profile riskProfile() makes from the settings: kept, limit and the switch.
const withRisk = (call, { kept = 3, limit = LIMIT, on = true } = {}) => ({
  ...call,
  risk: riskProfile(call, { wildernessKept: kept, wildernessLimit: limit, wildernessRiskOff: on ? [] : [call.activity.id] }),
});
const bossCall = (title, label, options) => {
  const act = wildernessActivity(title);
  return withRisk(callFor(act, variantNamed(act, label)), options);
};
// The selection of one variant of a Wilderness page under the rule.
const wild = (title, label, ctx, options, { explain = true } = {}) => selectSlots(ctx, bossCall(title, label, options), { explain });
// The same variant with today's walk: a call without a profile.
const plain = (title, label, ctx) => {
  const act = wildernessActivity(title);
  return selectSlots(ctx, callFor(act, variantNamed(act, label)), { explain: true });
};
// A Slayer task from Krystilia, through the exporter (the zone task, plan D1).
const krystilia = (category, ctx, options) => {
  const act = slayerEntry(category).activity;
  return selectSlots(ctx, withRisk(taskCall(act, variantNamed(act, 'Melee'), { master: 'Krystilia' }), options), { explain: true });
};
// A table written by hand, fought in the Wilderness.
const synthetic = (slots, ctx, options) => {
  const act = syntheticActivity(slots);
  return selectSlots(ctx, withRisk(callFor(act, act.variants[0], { zone: 'in', wilderness: true }), options), { explain: true });
};

const pickOf = (selection, slot) => selection.slots[slot].pick;
const picked = (selection) => Object.fromEntries(WORN_SLOTS.map((slot) => [slot, pickOf(selection, slot)?.ownedId ?? null]));
const skips = (slot) => slot.skipped.map(({ ref, reason: why }) => [ref.wikiName, why.code]);
const detail = (slot, code) => slot.details.find((entry) => entry.code === code);
const codesOf = (slot) => [slot.reason, ...slot.details, ...slot.warnings, ...slot.skipped.map((skip) => skip.reason)].map((entry) => entry.code);
const designated = (selection) => WORN_SLOTS.filter((slot) => pickOf(selection, slot)?.risk?.designated === true);
const said = (entry) => reasonSentence(entry);

describe('wilderness: the rule at the bosses of the fixtures', () => {
  it("S1: wilderness: Vet'ion \"Melee\" keeps the whip, the Dragon defender and the Barrows gloves, and wears what costs 25,000 gp or less elsewhere", () => {
    const selection = wild(VETION, 'Melee', ofBank('mid'));
    const { slots } = selection;

    expect(picked(selection)).toEqual({
      weapon: ABYSSAL_WHIP,
      shield: DRAGON_DEFENDER,
      head: PROSELYTE_SALLET,
      cape: ARDOUGNE_CLOAK_2,
      neck: SALVE_AMULET_EI,
      ammo: HOLY_BLESSING,
      body: BLACK_DHIDE_BODY,
      legs: BLACK_DHIDE_CHAPS,
      hands: BARROWS_GLOVES,
      feet: RUNE_BOOTS,
      ring: EXPLORERS_RING_2,
    });
    // The whip first; then the shield and the gloves, each +6 strength bonus over the slot's
    // cheap choice (Dragon defender 6 against the Unholy book's 0; Barrows gloves 12 against the
    // Combat bracelet's 6). The tie goes to the second bonus, the whip's slash: the defender's 24
    // against the book's 8 is 16, the gloves' 12 against the bracelet's 7 is 5. The Berserker
    // ring and the Fire cape (+4 each) and the Dragon boots (+2) find no place.
    expect(selection.risk.keepers).toEqual(['weapon', 'shield', 'hands']);
    expect(designated(selection)).toEqual(['weapon', 'shield', 'hands']);
    expect(detail(slots.shield, 'RISK_KEPT').params).toEqual({ kept: 3, gain: 6, metric: 'strength bonus', over: 'Unholy book' });
    expect(detail(slots.hands, 'RISK_KEPT').params).toEqual({ kept: 3, gain: 6, metric: 'strength bonus', over: 'Combat bracelet' });
    expect(detail(slots.weapon, 'RISK_KEPT').params).toEqual({ kept: 3 });
    expect(said(detail(slots.shield, 'RISK_KEPT'))).toBe(
      "Meant to be kept: at GearScape's prices it is one of the 3 most valuable items of this setup. It gives 6 more strength bonus than Unholy book, which this slot would hold under your limit.",
    );

    // What is passed over for the limit, and what is lost for good.
    expect(skips(slots.head)[0]).toEqual(['Helm of Neitiznot', 'SKIP_RISK_LIMIT']);
    expect(slots.head.skipped[0].reason.params).toEqual({ item: 'Helm of Neitiznot', gp: price(HELM_OF_NEITIZNOT), limit: LIMIT, basis: 'price' });
    expect(skips(slots.cape)).toContainEqual(['Fire cape', 'SKIP_RISK_LIMIT']);
    expect(slots.cape.skipped.find((skip) => skip.ref.wikiName === 'Fire cape').reason.params).toEqual({ item: 'Fire cape', gp: 150000, limit: LIMIT, basis: 'repair' });
    expect(skips(slots.body)[0]).toEqual(['Fighter torso', 'SKIP_RISK_GONE']);
    expect(skips(slots.feet)[0]).toEqual(['Dragon boots', 'SKIP_RISK_LIMIT']);
    // The sallet and the ring are fills chosen under the limit; the Berserker ring, a fill over
    // it, is named among what the ring slot passed over.
    expect(slots.head.reason).toEqual(reason('FILL_STAT', { basis: 'slotStat', metric: 'prayer bonus', value: 4, limit: LIMIT, cls: 'melee' }));
    expect(slots.ring.reason).toMatchObject({ code: 'FILL_STAT', params: { basis: 'slotStat', limit: LIMIT } });
    expect(skips(slots.ring)).toContainEqual(['Berserker ring', 'SKIP_RISK_LIMIT']);
    // No slot is empty.
    expect(WORN_SLOTS.filter((slot) => slots[slot].pick === null)).toEqual([]);

    // The figure: the losses of the sallet, the cloak, the body, the chaps, the boots, the ring
    // and the blessing (the Salve amulet(ei) is always kept, a loss of 0): 5,507.5 + 200 + 7,385
    // + 2,696.5 + 6,829 + 200 + 3,207.5 = 26,025.5. The simulation's 22,800 is this without the
    // blessing (D20).
    const losses = [price(PROSELYTE_SALLET), 200, price(BLACK_DHIDE_BODY), price(BLACK_DHIDE_CHAPS), price(RUNE_BOOTS), 200, price(HOLY_BLESSING)];
    expect(losses.reduce((sum, each) => sum + each, 0)).toBe(26025.5);
    expect(selection.risk).toMatchObject({ active: true, why: null, total: 26025.5, notCounted: [], gone: [], leftOut: [], weaponUnkept: null, requiredUnkept: [] });
    // The game keeps the three highest keep values: the whip (786,126.5), the gloves (74,400)
    // and the defender (68,007).
    expect(selection.risk.kept.map((entry) => entry.name)).toEqual(['Abyssal whip', 'Barrows gloves', 'Dragon defender']);
    expect(selection.risk.kept.every((entry) => entry.designated)).toBe(true);
    expect(pickOf(selection, 'shield').risk).toEqual({
      loss: 240000, basis: 'repair', to: null, plus: null, keepValue: 68007, limitValue: 240000, kept: true, designated: true, assumed: false, traded: false, alwaysLost: false,
    });
    // Every pick has its loss line: the sallet a price, the cloak Perdu's, the amulet kept.
    expect(detail(slots.head, 'RISK_LOSS_PRICE').params).toEqual({ gp: price(PROSELYTE_SALLET) });
    expect(detail(slots.cape, 'RISK_LOSS').params).toEqual({ basis: 'perdu', gp: 200 });
    expect(detail(slots.neck, 'RISK_LOSS').params).toEqual({ basis: 'kept' });
    expect(detail(slots.shield, 'RISK_LOSS').params).toEqual({ basis: 'repair', gp: 240000 });
  });

  it('S2: wilderness: without a profile Vet\'ion wears the Fighter torso, the Fire cape, the Dragon boots and the Berserker ring', () => {
    const today = plain(VETION, 'Melee', ofBank('mid'));
    const ruled = wild(VETION, 'Melee', ofBank('mid'));

    expect(picked(today)).toMatchObject({ body: FIGHTER_TORSO, cape: FIRE_CAPE, feet: DRAGON_BOOTS, ring: BERSERKER_RING, head: HELM_OF_NEITIZNOT });
    // The rule changes exactly these, and the head: the Helm of Neitiznot (44,835.5) is over the
    // limit and adds +3 strength bonus, less than the three keepers. (W§8 named the four alone.)
    const changed = WORN_SLOTS.filter((slot) => picked(today)[slot] !== picked(ruled)[slot]);
    expect(changed).toEqual(['head', 'cape', 'body', 'feet', 'ring']);
    // Without a profile the selection is today's, without a word about risk.
    expect(Object.hasOwn(today, 'risk')).toBe(false);
    for (const slot of WORN_SLOTS) {
      if (today.slots[slot].pick) expect(Object.hasOwn(today.slots[slot].pick, 'risk'), slot).toBe(false);
      expect(codesOf(today.slots[slot]).some((code) => /^(RISK_|SKIP_RISK_)/.test(code)), slot).toBe(false);
    }
  });

  it('S3: wilderness: Callisto "Magic" keeps the trident, the Occult necklace and Ahrim\'s robetop, and no Fighter torso', () => {
    const selection = wild(CALLISTO, 'Magic', ofBank('mid'));
    const { slots } = selection;

    expect(selection.risk.keepers).toEqual(['weapon', 'neck', 'body']);
    expect(pickOf(selection, 'weapon').name).toBe('Trident of the Seas (full)');
    expect(pickOf(selection, 'neck').name).toBe('Occult necklace');
    expect(pickOf(selection, 'body').name).toBe("Ahrim's robetop");
    // +5% magic damage over the cheap neck, and the sentence writes the percent sign.
    expect(detail(slots.neck, 'RISK_KEPT').params).toMatchObject({ kept: 3, gain: 5, metric: 'magic damage' });
    expect(said(detail(slots.neck, 'RISK_KEPT'))).toContain('It gives 5% more magic damage than');
    // Not Ahrim's robeskirt, over the limit; and since the review of the built work (finding 11)
    // not the Black d'hide chaps (magic attack -10) nor the Proselyte sallet (magic attack below
    // zero) as fills under the limit of a magic setup: the two slots are empty, and name what the
    // wiki lists for them under the limit.
    expect(WORN_SLOTS.map((slot) => pickOf(selection, slot)?.ownedId)).not.toContain(FIGHTER_TORSO);
    expect(WORN_SLOTS.filter((slot) => slots[slot].pick === null)).toEqual(['head', 'legs']);
    for (const slot of ['head', 'legs']) {
      expect(slots[slot].reason, slot).toEqual(reason('KEEP_EMPTY', { why: 'riskLimit', limit: LIMIT }));
      expect(detail(slots[slot], 'RISK_BUY'), slot).toBeDefined();
    }
    expect(skips(slots.legs)).toContainEqual(["Ahrim's robeskirt", 'SKIP_RISK_LIMIT']);
    // Both are among the cheap items the slots could be filled from: what lowers the magic bonuses
    // is what keeps them out.
    const trident = pickOf(selection, 'weapon').ownedId;
    const fills = (slot) => [...fillCandidates(ofBank('mid'), bossCall(CALLISTO, 'Magic'), slot, { id: trident, row: index().equipmentFor(trident) }, { riskFilter: 'cheap' }).values()];
    expect(fills('legs')).toContain(BLACK_DHIDE_CHAPS);
    expect(fills('head')).toContain(PROSELYTE_SALLET);
  });

  it('S5: wilderness: the late bank at Calvar\'ion keeps the scythe, the Ultor ring and the Torva full helm, and passes the Infernal cape over', () => {
    const selection = wild(CALVARION, 'Melee', ofBank('late'));
    const { slots } = selection;

    expect(selection.risk.keepers).toEqual(['weapon', 'ring', 'head']);
    expect(pickOf(selection, 'weapon').name).toBe('Scythe of Vitur');
    // +12 strength bonus over an empty slot, and +8: nothing found for either is under the limit.
    expect(detail(slots.ring, 'RISK_KEPT').params).toEqual({ kept: 3, gain: 12, metric: 'strength bonus' });
    expect(detail(slots.head, 'RISK_KEPT').params).toEqual({ kept: 3, gain: 8, metric: 'strength bonus' });
    expect(skips(slots.cape)).toContainEqual(['Infernal cape', 'SKIP_RISK_GONE']);
    expect(skips(slots.hands)).toContainEqual(['Ferocious gloves', 'SKIP_RISK_UNKNOWN']);
    expect(slots.hands.skipped.find((skip) => skip.ref.wikiName === 'Ferocious gloves').reason.params).toEqual({ item: 'Ferocious gloves', value: 100000 });
    for (const slot of ['body', 'legs', 'hands', 'feet', 'cape']) {
      expect(slots[slot].pick, slot).toBeNull();
      expect(slots[slot].reason, slot).toEqual(reason('KEEP_EMPTY', { why: 'riskLimit', limit: LIMIT }));
    }
    // The body's list names the Black d'hide body first (the Fighter torso cannot be traded).
    expect(detail(slots.body, 'RISK_BUY').params.items[0]).toBe("Black d'hide body");
    expect(detail(slots.body, 'RISK_BUY').params.prices[0]).toBe(price(BLACK_DHIDE_BODY));
    // What is lost: the Salve amulet(ei) (always kept, 0) and Rada's blessing 4 (Perdu's 200).
    // W§8 said 0: the simulation left the blessing out of every figure (D20).
    expect(selection.risk.total).toBe(200);
    expect(selection.risk.lost.map((entry) => entry.name)).toEqual(['Salve amulet(ei)', "Rada's blessing 4"]);
  });

  it('S6: wilderness: the late bank at the Crazy Archaeologist keeps the Sanguinesti staff and passes the Elidinis\' ward (f) over', () => {
    const selection = wild(CRAZY_ARCHAEOLOGIST, 'Magic', ofBank('late'));
    const { slots } = selection;

    // The staff (17,628,261.5) is kept although three Ancestral pieces are worth more: the
    // weapon is never left unprotected.
    expect(pickOf(selection, 'weapon').name).toBe('Sanguinesti staff');
    expect(selection.risk.keepers[0]).toBe('weapon');
    for (const slot of ['head', 'body', 'legs']) expect(selection.risk.keepers, slot).not.toContain(slot);
    expect(skips(slots.shield)[0]).toEqual(["Elidinis' ward (f)", 'SKIP_RISK_UNKNOWN']);
    expect(pickOf(selection, 'shield').name).toBe('Book of the Dead');
  });

  it('S7: wilderness: the late bank at the Chaos Elemental leaves the Voidwaker and the Dragon claws in the bank', () => {
    const selection = wild(CHAOS_ELEMENTAL, 'Melee', ofBank('late'));

    // Three places: the fang, and two slots by gain; no place is left for a special weapon, and
    // each costs more than the limit to lose.
    expect(selection.special).toEqual([]);
    expect(selection.risk.leftOut).toEqual([
      expect.objectContaining({ ownedId: VOIDWAKER, basis: 'price', loss: price(VOIDWAKER), cause: 'limit' }),
      expect.objectContaining({ ref: expect.objectContaining({ wikiName: 'Dragon claws' }), cause: 'limit' }),
    ]);
    // Today both are carried.
    expect(plain(CHAOS_ELEMENTAL, 'Melee', ofBank('late')).special.map((entry) => entry.ref.wikiName)).toEqual(['Voidwaker', 'Dragon claws']);
  });

  it('S8: wilderness: no crystal piece is picked at Callisto with the late bank', () => {
    const selection = wild(CALLISTO, 'Ranged', ofBank('late'));
    const today = plain(CALLISTO, 'Ranged', ofBank('late'));

    expect(pickOf(selection, 'weapon').name).toBe('Bow of Faerdhinen');
    expect(selection.usedSets).toEqual([]);
    for (const [slot, piece] of [['head', 'Crystal helm'], ['body', 'Crystal body'], ['legs', 'Crystal legs']]) {
      expect(pickOf(selection, slot)?.name, slot).not.toBe(piece);
    }
    // Where the walk reaches a piece, it says why. The body's list has the Masori body (f) first,
    // a keeper (+4 ranged strength), so the walk never comes to the Crystal body.
    expect(skips(selection.slots.head)).toContainEqual(['Crystal helm', 'SKIP_RISK_SET']);
    expect(skips(selection.slots.legs)).toContainEqual(['Crystal legs', 'SKIP_RISK_SET']);
    expect(pickOf(selection, 'body').name).toBe('Masori body (f)');
    expect(selection.risk.keepers).toEqual(['weapon', 'neck', 'body']);
    const set = selection.slots.head.skipped.find((skip) => skip.reason.code === 'SKIP_RISK_SET').reason;
    expect(said(set)).toMatch(/^Crystal helm: part of the .+ set\. GearScape wears no set in a Wilderness setup\.$/);
    // Without the profile the crystal set is worn.
    expect(today.usedSets.length).toBeGreaterThan(0);
    expect(pickOf(today, 'head').name).toBe('Crystal helm');
  });

  it('S9: wilderness: kept 4 designates one more', () => {
    expect(designated(wild(VETION, 'Melee', ofBank('mid'), { kept: 4 }))).toHaveLength(4);
    expect(designated(wild(CALVARION, 'Melee', ofBank('late'), { kept: 4 }))).toHaveLength(4);
  });

  it('S10: wilderness: kept 0 at Vet\'ion wears the whip with RISK_WEAPON_UNKEPT', () => {
    const selection = wild(VETION, 'Melee', ofBank('mid'), { kept: 0 });

    expect(designated(selection)).toEqual([]);
    expect(selection.risk.keepers).toEqual([]);
    expect(pickOf(selection, 'weapon').ownedId).toBe(ABYSSAL_WHIP);
    expect(selection.risk.kept).toEqual([]);
    // Beside it, the weapon the walk would wear under the limit (review of the built work,
    // finding 5): the mid bank's Dragon dagger(p++). The whip is not swapped for it.
    expect(selection.risk.weaponUnkept).toEqual({ name: 'Abyssal whip', gp: price(ABYSSAL_WHIP), cheaper: { name: 'Dragon dagger(p++)', gp: price(DRAGON_DAGGER_PPP) } });
    // The whip's loss is part of the figure; the other slots are those of S1 at most the limit.
    expect(selection.risk.total).toBeGreaterThan(price(ABYSSAL_WHIP));
    for (const slot of WORN_SLOTS.filter((each) => each !== 'weapon')) {
      const risk = pickOf(selection, slot)?.risk;
      if (risk) expect(isCheap(risk, LIMIT), slot).toBe(true);
    }
  });

  it('S11: wilderness: the early bank at Callisto "Magic" wears what it wears anywhere else, and the game keeps three of it', () => {
    // Nothing the early bank holds for this table costs more than 25,000 gp to lose: no keeper.
    const selection = wild(CALLISTO, 'Magic', ofBank('early'));

    expect(picked(selection)).toEqual(picked(plain(CALLISTO, 'Magic', ofBank('early'))));
    expect(selection.risk.keepers).toEqual([]);
    for (const slot of WORN_SLOTS) expect(codesOf(selection.slots[slot]), slot).not.toContain('SKIP_RISK_LIMIT');
    expect(selection.risk.kept).toHaveLength(3);
    for (const entry of selection.risk.kept) {
      expect(entry.designated, entry.name).toBe(false);
      expect(detail(selection.slots[entry.place], 'RISK_KEPT_FREE').params, entry.name).toEqual({ kept: 3 });
    }
    // The figure is the known losses of the rest.
    const rest = selection.risk.lost.reduce((sum, entry) => sum + (entry.loss ?? 0), 0);
    expect(selection.risk.total).toBe(rest);
    expect(selection.risk.lost).toHaveLength(WORN_SLOTS.filter((slot) => pickOf(selection, slot)?.risk).length - 3);
  });

  it('S12: wilderness: the edge bank at Vet\'ion keeps the Rune kiteshield in a free place and never wears the Fighter torso (or)', () => {
    const selection = wild(VETION, 'Melee', ofBank('edge'));

    // The kiteshield (32,587.5, over the limit) adds no bonus; it takes a place that is free.
    expect(pickOf(selection, 'shield').name).toBe('Rune kiteshield');
    expect(selection.risk.keepers).toEqual(['weapon', 'shield']);
    expect(detail(selection.slots.shield, 'RISK_KEPT').params).toEqual({ kept: 3 });
    expect(pickOf(selection, 'body')).toBeNull();
    expect(skips(selection.slots.body)[0]).toEqual(['Fighter torso', 'SKIP_RISK_GONE']);
    // No broken copy is picked (rule 9 of §18.3).
    for (const slot of WORN_SLOTS) {
      const pick = pickOf(selection, slot);
      if (pick) expect(index().versionClass(pick.ownedId), slot).not.toBe('broken');
    }
  });

  it('S13: wilderness: at 50,000 and 100,000 gp the Helm of Neitiznot is worn and the Fighter torso still passed over', () => {
    for (const limit of [50000, 100000]) {
      const selection = wild(VETION, 'Melee', ofBank('mid'), { limit });
      expect(pickOf(selection, 'head').ownedId, String(limit)).toBe(HELM_OF_NEITIZNOT);
      expect(skips(selection.slots.body)[0], String(limit)).toEqual(['Fighter torso', 'SKIP_RISK_GONE']);
      expect(pickOf(selection, 'body').ownedId, String(limit)).toBe(BLACK_DHIDE_BODY);
    }
  });

  it('S14: wilderness: without prices the picks are today\'s and why is noPrices', () => {
    const ctx = ofBank('mid', { prices: null });
    const selection = wild(VETION, 'Melee', ctx);

    expect(picked(selection)).toEqual(picked(plain(VETION, 'Melee', ctx)));
    expect(selection.risk).toEqual({
      active: false, why: 'noPrices', keepers: [], kept: [], lost: [], notCounted: [], gone: [], leftOut: [], total: null, weaponUnkept: null, requiredUnkept: [],
    });
    for (const slot of WORN_SLOTS) {
      if (pickOf(selection, slot)) expect(pickOf(selection, slot).risk, slot).toBeNull();
      expect(codesOf(selection.slots[slot]).some((code) => /^(RISK_|SKIP_RISK_)/.test(code)), slot).toBe(false);
    }
  });

  it('S17: wilderness: a Viggora\'s chainmace is no fill at the King Black Dragon', () => {
    const ctx = holding(swapped('mid', [], [VIGGORAS_CHAINMACE]));
    const act = wildernessActivity(KING_BLACK_DRAGON);
    const call = bossCall(KING_BLACK_DRAGON, 'Melee');

    // The lair is reached through the Wilderness: the rule is on, the Wilderness weapons are not.
    expect(call).toMatchObject({ zone: 'approach', wilderness: false, risk: { zone: 'approach', on: true } });
    const selection = selectSlots(ctx, call, { explain: true });
    expect(pickOf(selection, 'weapon').ownedId).not.toBe(VIGGORAS_CHAINMACE);
    const chainmace = index().equipmentFor(VIGGORAS_CHAINMACE);
    expect([...fillCandidates(ctx, call, 'weapon').keys()]).not.toContain(chainmace);
    // The two gravestone tabs stay what they are.
    expect(act.variants.filter((variant) => /Gravestone/.test(variant.label)).map((variant) => variant.label)).toEqual(['Melee Gravestone method', 'Gravestone method']);
  });

  it('S18: wilderness: a charged Viggora\'s chainmace at Vet\'ion is the weapon, priced by its uncharged version, with RISK_ETHER', () => {
    const selection = wild(VETION, 'Melee', holding(swapped('mid', [], [VIGGORAS_CHAINMACE])));
    const weapon = selection.slots.weapon;

    expect(weapon.pick.ownedId).toBe(VIGGORAS_CHAINMACE);
    // The charged copy cannot be traded; its page's uncharged version can, at 4,205,317.5.
    expect(price(VIGGORAS_CHAINMACE)).toBeNull();
    expect(weapon.pick.risk).toMatchObject({ loss: price(VIGGORAS_CHAINMACE_U), basis: 'price', designated: true });
    expect(weapon.warnings).toContainEqual(reason('RISK_ETHER', { weapon: "Viggora's chainmace" }));
  });
});

describe('wilderness: what the rule takes from the settings', () => {
  it('S4: wilderness: a Magic shortbow (i) is designated by the bow and the scroll at 25,000 and empties nothing; at 100,000 it is under the limit and not designated', () => {
    // A page of Artio's shape: the mid bank holds no bow of rows 1 to 4, so the weapon is the
    // Magic shortbow (i) of row 5.
    const page = {
      weapon: ['Webweaver bow', "Craw's bow", 'Bow of Faerdhinen', 'Armadyl crossbow', 'Magic shortbow (i)'],
      ammo: ['Amethyst arrow'],
      head: ['Armadyl helmet', 'Helm of Neitiznot'],
      neck: ['Necklace of anguish', 'Amulet of fury', 'Amulet of glory'],
      cape: ["Ava's assembler", "Ava's accumulator"],
      body: ["Black d'hide body"],
      legs: ["Black d'hide chaps"],
      hands: ['Barrows gloves', "Black d'hide vambraces"],
      feet: ['Pegasian boots', 'Mystic boots'],
      ring: ['Venator ring', "Explorer's ring 2"],
    };
    // The bow and the scroll at the fixture prices: 749.5 + 49,853 = 50,602.5.
    const bow = { loss: 50602.5, basis: 'converted', to: ['Magic shortbow'], plus: 'Magic shortbow scroll', keepValue: 50602.5, limitValue: 50602.5, assumed: true };

    const at25 = synthetic(page, ofBank('mid'));
    expect(at25.slots.weapon.pick.name).toBe('Magic shortbow (i)');
    expect(at25.slots.weapon.pick.risk).toMatchObject({ ...bow, designated: true, kept: true });
    // The first place, with the value it is ranked by and the scroll it loses besides.
    expect(at25.risk.keepers[0]).toBe('weapon');
    expect(detail(at25.slots.weapon, 'RISK_KEPT').params).toEqual({ kept: 3 });
    expect(detail(at25.slots.weapon, 'RISK_ASSUMED_VALUE').params).toEqual({ item: 'Magic shortbow (i)', as: ['Magic shortbow'], gp: 50602.5, plus: 'Magic shortbow scroll' });
    // The other two places by gain: in ranged strength every slot adds 0, so ranged attack
    // decides. The Barrows gloves (130,000 to buy again) have 12 against the 11 of the Black d'hide
    // vambraces: +1. The Helm of Neitiznot (44,835.5) has 0; the Proselyte sallet (−3 ranged
    // attack) is no cheap fill of a ranged setup since the review of the built work (finding 11),
    // so the head has no cheap choice and the helm adds 0 over it. The Amulet of fury (2,855,000)
    // has 10, as the Amulet of glory: no gain either, and of the two that add nothing the higher
    // loss takes the place left: the fury.
    expect(at25.risk.keepers).toEqual(['weapon', 'hands', 'neck']);
    expect(detail(at25.slots.hands, 'RISK_KEPT').params).toEqual({ kept: 3, gain: 1, metric: 'ranged attack', over: "Black d'hide vambraces" });
    expect(detail(at25.slots.neck, 'RISK_KEPT').params).toEqual({ kept: 3 });
    expect(skips(at25.slots.head)).toContainEqual(['Helm of Neitiznot', 'SKIP_RISK_LIMIT']);
    // The floor is the bow's 50,602.5: every cheap pick costs at most 25,000, and 25,000 × 1.25
    // = 31,250 stays under it, so nothing is passed over for the order. The head is empty for the
    // limit: the helm costs more, and what is cheap lowers the ranged attack. (The bow takes both
    // hands: the shield is empty for that, as today.)
    const emptied = (selection) => WORN_SLOTS.filter((slot) => selection.slots[slot].pick === null);
    expect(emptied(at25)).toEqual(['shield', 'head']);
    expect(at25.slots.head.reason).toEqual(reason('KEEP_EMPTY', { why: 'riskLimit', limit: LIMIT }));
    expect(at25.slots.shield.reason.params.why).toBe('twoHanded');
    for (const slot of WORN_SLOTS) expect(codesOf(at25.slots[slot]), slot).not.toContain('SKIP_RISK_ORDER');

    // At 100,000 the bow is under the limit: the gloves take a place by their gain and the fury
    // the one left. The game keeps the fury, the gloves and the bow all the same.
    const at100 = synthetic(page, ofBank('mid'), { limit: 100000 });
    expect(at100.slots.weapon.pick.risk).toMatchObject({ ...bow, designated: false, kept: true });
    expect(at100.risk.keepers).toEqual(['hands', 'neck']);
    expect(detail(at100.slots.weapon, 'RISK_KEPT_FREE').params).toEqual({ kept: 3, also: true });
    expect(emptied(at100)).toEqual(['shield']);
  });

  it('wilderness: with the switch off the picks are those without a profile, nothing is designated, and the Fighter torso is gone in the summary', () => {
    const selection = wild(VETION, 'Melee', ofBank('mid'), { on: false });
    const today = plain(VETION, 'Melee', ofBank('mid'));

    expect(picked(selection)).toEqual(picked(today));
    expect(designated(selection)).toEqual([]);
    expect(selection.risk).toMatchObject({ active: false, why: 'off', keepers: [], gone: ['Fighter torso'], leftOut: [], weaponUnkept: null, requiredUnkept: [] });
    // The game keeps the Berserker ring (3,757,500.5), the whip (786,126.5) and the Dragon boots
    // (196,330). The figure is the known losses of the rest: the torso has none.
    expect(selection.risk.kept.map((entry) => entry.name)).toEqual(['Berserker ring', 'Abyssal whip', 'Dragon boots']);
    const lost = selection.risk.lost.filter((entry) => entry.loss !== null).reduce((sum, entry) => sum + entry.loss, 0);
    expect(selection.risk.total).toBe(lost);
    expect(selection.risk.lost.find((entry) => entry.name === 'Fighter torso')).toMatchObject({ basis: 'gone', loss: null });
    // A kept pick says so; every pick has its loss line; nothing is meant to be kept.
    expect(detail(selection.slots.ring, 'RISK_KEPT_FREE').params).toEqual({ kept: 3 });
    expect(detail(selection.slots.body, 'RISK_LOSS').params).toEqual({ basis: 'gone' });
    for (const slot of WORN_SLOTS) expect(codesOf(selection.slots[slot]), slot).not.toContain('RISK_KEPT');
    expect(codesOf(selection.slots.body)).not.toContain('SKIP_RISK_GONE');
  });

  it('wilderness: the switch off without prices gives no figure and no kept items', () => {
    const none = { active: false, keepers: [], kept: [], lost: [], notCounted: [], gone: [], leftOut: [], total: null, weaponUnkept: null, requiredUnkept: [] };
    const call = bossCall(VETION, 'Melee', { on: false });
    expect(call.risk.on).toBe(false);

    const noPrices = selectSlots(ofBank('mid', { prices: null }), call, { explain: true });
    expect(noPrices.risk).toEqual({ ...none, why: 'noPrices' });
    // Without the death table, whatever the switch says, before missing prices.
    for (const options of [{ on: false }, { on: true }]) {
      const noTable = selectSlots(ofBank('mid', { deathIndex: null, prices: null }), bossCall(VETION, 'Melee', options), { explain: true });
      expect(noTable.risk, JSON.stringify(options)).toEqual({ ...none, why: 'noTable' });
    }
    const noTable = selectSlots(ofBank('mid', { deathIndex: null }), call, { explain: true });
    expect(noTable.risk).toEqual({ ...none, why: 'noTable' });
    for (const selection of [noPrices, noTable]) {
      expect(picked(selection)).toEqual(picked(plain(VETION, 'Melee', ofBank('mid'))));
      for (const slot of WORN_SLOTS) {
        if (pickOf(selection, slot)) expect(pickOf(selection, slot).risk, slot).toBeNull();
        expect(codesOf(selection.slots[slot]).some((code) => /^(RISK_|SKIP_RISK_)/.test(code)), slot).toBe(false);
      }
    }
  });
});

describe('wilderness: a slot a row of required items locks (D26)', () => {
  it('wilderness: dust devils at kept 3 wear the Slayer helmet (i) as a keeper right after the weapon, with RISK_ASSUMED_VALUE', () => {
    const selection = krystilia('Dust Devils', holding(swapped('mid', [], [FACEMASK])));
    const { head } = selection.slots;

    // The helmet converts to a Black mask (854,552.5), over the limit: the place after the whip.
    expect(head.pick.ownedId).toBe(SLAYER_HELMET_I);
    expect(head.reason.code).toBe('REQUIRED');
    expect(selection.risk.keepers.slice(0, 2)).toEqual(['weapon', 'head']);
    expect(head.pick.risk).toMatchObject({ loss: 854552.5, basis: 'converted', designated: true, assumed: true });
    expect(detail(head, 'RISK_KEPT').params).toEqual({ kept: 3 });
    expect(detail(head, 'RISK_ASSUMED_VALUE').params).toEqual({ item: 'Slayer helmet (i)', as: ['Black mask'], gp: 854552.5 });
    expect(selection.risk.requiredUnkept).toEqual([]);
  });

  it('wilderness: dust devils at kept 0 wear the Facemask and pass the Slayer helmet (i) over with SKIP_RISK_LIMIT', () => {
    const selection = krystilia('Dust Devils', holding(swapped('mid', [], [FACEMASK])), { kept: 0 });
    const { head } = selection.slots;

    expect(head.pick.ownedId).toBe(FACEMASK);
    expect(head.reason.code).toBe('REQUIRED');
    expect(head.skipped.map((skip) => [skip.reason.code, skip.reason.params])).toEqual([
      ['SKIP_RISK_LIMIT', { item: 'Slayer helmet (i)', gp: 854552.5, limit: LIMIT, basis: 'converted' }],
    ]);
    expect(selection.risk.requiredUnkept).toEqual([]);
  });

  it('wilderness: dust devils at kept 0 with only the Slayer helmet (i) found wear it, and name it among the required items not kept', () => {
    const selection = krystilia('Dust Devils', ofBank('mid'), { kept: 0 });
    const { head } = selection.slots;

    expect(head.pick.ownedId).toBe(SLAYER_HELMET_I);
    expect(head.skipped).toEqual([]);
    expect(selection.risk.requiredUnkept).toEqual([{ slot: 'head', name: 'Slayer helmet (i)', gp: 854552.5 }]);
    // Its loss is in the figure; the sentences of the setup (task 6) can be made of it.
    expect(selection.risk.lost.map((entry) => entry.name)).toContain('Slayer helmet (i)');
    const [unkept] = selection.risk.requiredUnkept;
    expect(said(reason('RISK_WEAPON_UNKEPT', { item: unkept.name, gp: unkept.gp, role: 'required', limit: LIMIT }))).toContain('It is worn because this setup needs it');
    // What of the row could be bought under the limit (review of the built work, finding 3): the
    // Facemask, which the bank does not hold; the two helmets cost more.
    expect(detail(head, 'RISK_REQUIRED_BUY')).toEqual(reason('RISK_REQUIRED_BUY', { items: ['Facemask'], prices: [price(FACEMASK)], limit: LIMIT }));
    // At kept 3 the helmet is kept, and nothing of the kind is said.
    expect(detail(krystilia('Dust Devils', ofBank('mid')).slots.head, 'RISK_REQUIRED_BUY')).toBeUndefined();
  });

  it('wilderness: RISK_AMMO prices a stack of 100 and names the listed ammunition of which 100 cost the limit or less (review of the built work, finding 6)', () => {
    const { ammo } = wild(KING_BLACK_DRAGON, 'Crossbow & shield', ofBank('late')).slots;
    const warning = ammo.warnings.find((entry) => entry.code === 'RISK_AMMO');

    // The Diamond dragon bolts (e) the crossbow fires are the wiki's first choice and stay worn; 100
    // of them cost a hundred times one, more than the limit; three bolts of the list cost less.
    expect(ammo.pick.name).toBe('Diamond dragon bolts (e)');
    const each = price(ammo.pick.ownedId);
    expect(warning.params).toMatchObject({ item: 'Diamond dragon bolts (e)', gp: each, stack: 100, stackGp: each * 100, limit: LIMIT });
    expect(warning.params.cheaper).toEqual(['Diamond bolts (e)', 'Sunlight antler bolts', 'Runite bolts']);
    expect(warning.params.prices.every((one) => one * 100 <= LIMIT)).toBe(true);
    // Where 100 cost the limit or less, no other ammunition is named.
    const cheapAmmo = wild(KING_BLACK_DRAGON, 'Crossbow & shield', ofBank('mid')).slots.ammo.warnings.find((entry) => entry.code === 'RISK_AMMO');
    if (cheapAmmo !== undefined && cheapAmmo.params.stackGp <= LIMIT) expect(cheapAmmo.params.cheaper).toBeUndefined();
  });

  it('wilderness: an empty slot names the cheap groups of its list, and what cannot be traded and the death table prices under the limit (review of the built work, finding 3)', () => {
    const { slots } = wild(KING_BLACK_DRAGON, 'Crossbow & shield', ofBank('late'));

    // The hands' list holds the group Blessed vambraces before the d'hide ones: priced by the item it
    // is shown by, it is named first.
    const hands = detail(slots.hands, 'RISK_BUY').params;
    expect(hands.items).toEqual(['Blessed vambraces', "Black d'hide vambraces", "Red d'hide vambraces"]);
    expect(hands.prices.every((each) => each <= LIMIT)).toBe(true);
    // The cape and the ring hold nothing that can be traded under the limit: what Perdu sells.
    expect(slots.cape.pick).toBeNull();
    expect(detail(slots.cape, 'RISK_BUY')).toBeUndefined();
    expect(detail(slots.cape, 'RISK_BUY_UNLOCKED')).toEqual(reason('RISK_BUY_UNLOCKED', { items: ["Ava's accumulator", "Ava's attractor"], prices: [7000, 7000], limit: LIMIT }));
    expect(detail(slots.ring, 'RISK_BUY_UNLOCKED').params).toMatchObject({ items: ["Explorer's ring 4"], prices: [200] });
  });

  it('wilderness: green dragons at kept 1 keep the weapon, wear the Anti-dragon shield and pass the Dragonfire shield over with SKIP_RISK_LIMIT', () => {
    // The mid bank holds no potion of dragonfire immunity, so the row locks the shield.
    const selection = krystilia('Green Dragons', holding(swapped('mid', [], [DRAGONFIRE_SHIELD])), { kept: 1 });
    const { shield } = selection.slots;

    expect(selection.risk.keepers).toEqual(['weapon']);
    expect(shield.pick.ownedId).toBe(ANTI_DRAGON_SHIELD);
    expect(shield.reason.code).toBe('REQUIRED');
    expect(skips(shield)).toEqual([['Dragonfire shield', 'SKIP_RISK_LIMIT']]);
    // The charged shield has no price of its own; its uncharged version (11284) costs 3,440,797.
    expect(price(DRAGONFIRE_SHIELD)).toBeNull();
    expect(shield.skipped[0].reason.params).toEqual({ item: 'Dragonfire shield', gp: price(11284), limit: LIMIT, basis: 'price' });
  });
});

describe('wilderness: a name of the death table stands for its family (D25)', () => {
  const AT = { limit: 100000 };
  const noUnknown = (selection) => {
    expect(selection.risk.notCounted).toEqual([]);
    for (const slot of WORN_SLOTS) expect(codesOf(selection.slots[slot]), slot).not.toContain('SKIP_RISK_UNKNOWN');
  };

  it("wilderness: at Vet'ion \"Melee\" a Fighter torso (or) in the torso's place is passed over with SKIP_RISK_GONE, at a limit of 100,000", () => {
    const selection = wild(VETION, 'Melee', holding(swapped('mid', [FIGHTER_TORSO], [FIGHTER_TORSO_OR])), AT);

    expect(skips(selection.slots.body)[0]).toEqual(['Fighter torso', 'SKIP_RISK_GONE']);
    expect(selection.slots.body.skipped[0].reason.params).toEqual({ item: 'Fighter torso (or)' });
    // The body is what it is at 100,000 with the plain torso (S13).
    expect(pickOf(selection, 'body').ownedId).toBe(pickOf(wild(VETION, 'Melee', ofBank('mid'), AT), 'body').ownedId);
    noUnknown(selection);
  });

  it('wilderness: a Dragon defender (t) in the defender\'s place is priced by its repair of 240,000 and designated', () => {
    const selection = wild(VETION, 'Melee', holding(swapped('mid', [DRAGON_DEFENDER], [DRAGON_DEFENDER_T])), AT);

    expect(pickOf(selection, 'shield').ownedId).toBe(DRAGON_DEFENDER_T);
    expect(pickOf(selection, 'shield').risk).toMatchObject({ loss: 240000, basis: 'repair', keepValue: 68007, designated: true });
    // As the defender is at 100,000: the whip, the shield and the gloves.
    expect(selection.risk.keepers).toEqual(['weapon', 'shield', 'hands']);
    noUnknown(selection);
  });

  it('wilderness: on the dust devils task a Black slayer helmet (i) is priced as a Black mask and takes the place after the weapon', () => {
    const selection = krystilia('Dust Devils', holding(swapped('mid', [SLAYER_HELMET_I], [BLACK_SLAYER_HELMET_I, FACEMASK])), AT);

    expect(pickOf(selection, 'head').ownedId).toBe(BLACK_SLAYER_HELMET_I);
    expect(pickOf(selection, 'head').risk).toMatchObject({ loss: 854552.5, basis: 'converted', to: ['Black mask'], designated: true });
    expect(selection.risk.keepers.slice(0, 2)).toEqual(['weapon', 'head']);
    noUnknown(selection);
  });
});

describe('wilderness: special-attack weapons, the order and the summaries', () => {
  it('wilderness: each special weapon left out has its cause', () => {
    // Kept 1: the Dragon mace (29,350, over the limit) takes the one place, and the floor is its
    // keep value. The Voidwaker is over the limit with no place left; the Mystic air staff costs
    // 24,963.5, under the limit, but 24,963.5 × 1.25 = 31,204.4 is above the floor; the Crystal
    // halberd cannot be traded, has no row and is valued at 300,000. The Dragon dagger(p)
    // (17,776; × 1.25 = 22,220) is carried.
    const page = { weapon: ['Dragon mace'], special: ['Voidwaker', 'Mystic air staff', 'Crystal halberd', 'Dragon dagger(p)'] };
    const selection = synthetic(page, holding(held([DRAGON_MACE, VOIDWAKER, MYSTIC_AIR_STAFF, CRYSTAL_HALBERD, DRAGON_DAGGER_P])), { kept: 1 });

    expect(selection.risk.keepers).toEqual(['weapon']);
    expect(selection.risk.leftOut.map((entry) => [entry.ownedId, entry.cause])).toEqual([
      [VOIDWAKER, 'limit'], [MYSTIC_AIR_STAFF, 'order'], [CRYSTAL_HALBERD, 'unknown'],
    ]);
    expect(selection.risk.leftOut[2]).toMatchObject({ loss: null, basis: 'unknown' });
    expect(selection.special.map((entry) => entry.ownedId)).toEqual([DRAGON_DAGGER_P]);
    expect(selection.special[0].risk).toMatchObject({ loss: price(DRAGON_DAGGER_P), basis: 'price', designated: false, kept: false });
    expect(selection.special[0].reasons).toEqual([reason('RISK_LOSS_PRICE', { gp: price(DRAGON_DAGGER_P) })]);
    // The game keeps the mace; the dagger is in the figure.
    expect(selection.risk.kept.map((entry) => entry.ownedId)).toEqual([DRAGON_MACE]);
    expect(selection.risk.total).toBe(price(DRAGON_DAGGER_P));
  });

  it('wilderness: a Bracelet of ethereum is never kept, counts in the figure and says so; over the limit it is no keeper (review of the built work, finding 7)', () => {
    // The charged bracelet cannot be traded and is priced by its uncharged version (43,174.5); the
    // death table's alwaysLost holds it, and it is no weapon: the item itself is always lost.
    const BRACELET = 21816;
    const page = { weapon: ['Dragon mace'], hands: ['Bracelet of ethereum'] };
    const ctx = holding(held([DRAGON_MACE, BRACELET]));
    expect(riskOf(ctx, BRACELET)).toMatchObject({ loss: price(21817), basis: 'price', alwaysLost: true });
    expect(riskOf(ctx, DRAGON_MACE).alwaysLost).toBe(false);

    // At 100,000 both are under the limit: nothing is designated, and of the two the game keeps the
    // mace alone, though the bracelet's keep value is the higher.
    const at100 = synthetic(page, ctx, { limit: 100000 });
    expect(pickOf(at100, 'hands').ownedId).toBe(BRACELET);
    expect(at100.risk.kept.map((entry) => entry.ownedId)).toEqual([DRAGON_MACE]);
    expect(at100.risk.total).toBe(price(21817));
    expect(pickOf(at100, 'hands').risk).toMatchObject({ kept: false, designated: false, alwaysLost: true });
    expect(detail(at100.slots.hands, 'RISK_ALWAYS_LOST')).toEqual(reason('RISK_ALWAYS_LOST', { item: 'Bracelet of ethereum' }));
    expect(codesOf(at100.slots.hands)).not.toContain('RISK_KEPT_FREE');

    // At 25,000 the mace takes a place, and the bracelet, which no place can keep, is passed over.
    const at25 = synthetic(page, ctx);
    expect(at25.risk.keepers).toEqual(['weapon']);
    expect(pickOf(at25, 'hands')).toBeNull();
    expect(skips(at25.slots.hands)).toEqual([['Bracelet of ethereum', 'SKIP_RISK_LIMIT']]);

    // With the switch off it is worn, never kept, and in the figure.
    const off = synthetic(page, ctx, { on: false });
    expect(off.risk.kept.map((entry) => entry.ownedId)).toEqual([DRAGON_MACE]);
    expect(off.risk.total).toBe(price(21817));
  });

  it('wilderness: two candidates near the keeper\'s value are passed over with SKIP_RISK_ORDER', () => {
    // S15. The Dragon mace (29,350) is the one keeper; 80% of it is 23,480. The Ancient robe top
    // costs 24,674, under the limit, and is worth more than that: it could be kept in the mace's
    // place. The Black d'hide body (7,385) is worn.
    const selection = synthetic({ weapon: ['Dragon mace'], body: ['Ancient robe top', "Black d'hide body"] },
      holding(held([DRAGON_MACE, ANCIENT_ROBE_TOP, BLACK_DHIDE_BODY])), { kept: 1 });

    expect(selection.slots.body.skipped.map((skip) => [skip.ref.wikiName, skip.reason.code, skip.reason.params])).toEqual([
      ['Ancient robe top', 'SKIP_RISK_ORDER', { item: 'Ancient robe top', keeper: 'Dragon mace' }],
    ]);
    expect(pickOf(selection, 'body').ownedId).toBe(BLACK_DHIDE_BODY);
    // Invariant 5: nothing outside the kept items is worth more than 80% of a designated one.
    const floor = Math.min(...selection.risk.kept.filter((entry) => entry.designated).map((entry) => entry.keepValue));
    for (const entry of selection.risk.lost) expect(entry.keepValue, entry.name).toBeLessThanOrEqual(0.8 * floor);
    // With no other candidate the slot is emptied for the limit, and the buy list names what the
    // list holds under it, found or not: the robe top costs 24,674, under the limit.
    const both = synthetic({ weapon: ['Dragon mace'], body: ['Ancient robe top'] }, holding(held([DRAGON_MACE, ANCIENT_ROBE_TOP])), { kept: 1 });
    expect(both.slots.body.reason).toEqual(reason('KEEP_EMPTY', { why: 'riskLimit', limit: LIMIT }));
    expect(skips(both.slots.body)).toEqual([['Ancient robe top', 'SKIP_RISK_ORDER']]);
    expect(detail(both.slots.body, 'RISK_BUY').params).toEqual({ items: ['Ancient robe top'], prices: [price(ANCIENT_ROBE_TOP)], limit: LIMIT });
  });

  it('wilderness: of two equal alternatives over the limit and one place the first in wiki order is the keeper', () => {
    // S16. The Rune scimitar (15,019.5) is under the limit; the one place goes to the feet, whose
    // best is the first of the two written in one tier.
    const ctx = holding(held([RUNE_SCIMITAR, DRAGON_BOOTS, PRIMORDIAL_BOOTS]));
    const first = synthetic({ weapon: ['Rune scimitar'], feet: ['Dragon boots / Primordial boots'] }, ctx, { kept: 1 });
    const second = synthetic({ weapon: ['Rune scimitar'], feet: ['Primordial boots / Dragon boots'] }, ctx, { kept: 1 });

    expect(first.risk.keepers).toEqual(['feet']);
    expect(pickOf(first, 'feet').ownedId).toBe(DRAGON_BOOTS);
    expect(pickOf(second, 'feet').ownedId).toBe(PRIMORDIAL_BOOTS);
    // The same on a second build.
    expect(synthetic({ weapon: ['Rune scimitar'], feet: ['Dragon boots / Primordial boots'] }, ctx, { kept: 1 })).toEqual(first);
  });

  it("wilderness: step 8 drops the cheapest keeper that the game's order does not keep, and walks again", () => {
    // Kept 1 on a dust devils task with only the Slayer helmet (i) for the row: the whip takes
    // the place, and the helmet, which the slot must wear, is worn unkept. The game keeps the
    // helmet (854,552.5) before the whip (786,126.5): the whip is dropped from the keepers, the
    // walk runs again, and the whip is the weapon that is not kept.
    const selection = krystilia('Dust Devils', ofBank('mid'), { kept: 1 });

    expect(selection.risk.keepers).toEqual([]);
    expect(pickOf(selection, 'weapon')).toMatchObject({ ownedId: ABYSSAL_WHIP, risk: { designated: false, kept: false } });
    expect(selection.risk.kept.map((entry) => entry.name)).toEqual(['Slayer helmet (i)']);
    expect(selection.risk.weaponUnkept).toEqual({ name: 'Abyssal whip', gp: price(ABYSSAL_WHIP), cheaper: { name: 'Dragon dagger(p++)', gp: price(DRAGON_DAGGER_PPP) } });
    expect(selection.risk.requiredUnkept).toEqual([]);
    expect(detail(selection.slots.head, 'RISK_KEPT_FREE').params).toEqual({ kept: 1 });
    expect(detail(selection.slots.weapon, 'RISK_KEPT')).toBeUndefined();
  });

  it('wilderness: the summaries\' picks equal the explained picks', () => {
    for (const [title, label, bankName] of [[VETION, 'Melee', 'mid'], [CALVARION, 'Melee', 'late']]) {
      const ctx = ofBank(bankName);
      const lean = wild(title, label, ctx, {}, { explain: false });
      const full = wild(title, label, ctx);
      expect(picked(lean), title).toEqual(picked(full));
      expect(lean.risk, title).toEqual(full.risk);
      // The lean walk explains nothing.
      for (const slot of WORN_SLOTS) expect(lean.slots[slot].details, `${title} ${slot}`).toEqual([]);
    }
  });

  it('wilderness: a slot empty with riskLimit has no wearable cheap candidate', () => {
    const ctx = ofBank('late');
    const call = bossCall(CALVARION, 'Melee');
    const selection = selectSlots(ctx, call, { explain: true });
    const empty = WORN_SLOTS.filter((slot) => selection.slots[slot].reason.params?.why === 'riskLimit');

    expect(empty).toEqual(['cape', 'body', 'legs', 'hands', 'feet']);
    for (const slot of empty) {
      const candidates = slotCandidates(ctx, call, slot);
      expect(candidates.some((candidate) => candidate.cheap), slot).toBe(false);
    }
    // Where a slot is filled, its pick is among its candidates and is cheap.
    const ring = slotCandidates(ctx, call, 'neck');
    expect(ring.find((candidate) => candidate.ownedId === pickOf(selection, 'neck').ownedId)).toMatchObject({ cheap: true });
    expect(isCheap(riskOf(ctx, pickOf(selection, 'neck').ownedId), LIMIT)).toBe(true);
    // Without a profile there are no candidates to speak of.
    expect(slotCandidates(ctx, { ...call, risk: null }, 'body')).toEqual([]);
  });
});
