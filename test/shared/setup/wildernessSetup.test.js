// What a Wilderness setup says (the Wilderness spec's 6, 7.4, 7.5 and 7.9; its plan's 5.7 with
// D6, D19, D26, D28 and D29): the setup's risk, the risk notes in the order of W§6.1, the loss of
// every alternative of a Wilderness table in Recommended mode, and what an inventory carries to
// the Wilderness. The banks are the four of the fixtures (mid, kept 3, limit 25,000 and the
// switch on unless a test says otherwise); every figure is a fixture price or a row of the death
// table, worked out next to the assertion (the plan's rule 25).
import { describe, expect, it } from 'vitest';
import { midPrice } from '../../../src/shared/prices.js';
import { buildActivity } from '../../../src/shared/setup/activity.js';
import { buildSetup, checkOtherInventories, checkSetup, defaultVariantId, otherInventories, summariseVariants } from '../../../src/shared/setup/buildSetup.js';
import { namedId } from '../../../src/shared/setup/context.js';
import { coverageOf } from '../../../src/shared/setup/coverage.js';
import { WORN_SLOTS } from '../../../src/shared/setup/gearCell.js';
import { annotateInventory } from '../../../src/shared/setup/inventory.js';
import { parseInventory } from '../../../src/shared/setup/invTemplates.js';
import { reason, reasonSentence } from '../../../src/shared/setup/reasons.js';
import { lossReason, riskOf, riskProfile } from '../../../src/shared/setup/risk.js';
import { selectSlots } from '../../../src/shared/setup/select.js';
import { findTemplates } from '../../../src/shared/setup/wikitext.js';
import {
  SKILLING_GOLDEN,
  WILDERNESS_GOLDEN,
  accountWith,
  activity,
  activityEnv,
  bank,
  callFor,
  contextFor,
  prices,
  skillingActivity,
  slayerEntry,
  syntheticActivity,
  syntheticPage,
  taskCall,
  variantNamed,
  wildernessActivity,
} from './data.js';

const VETION = "Vet'ion/Strategies";
const CALLISTO = 'Callisto/Strategies';
const CHAOS_ELEMENTAL = 'Chaos Elemental/Strategies';
const KING_BLACK_DRAGON = 'King Black Dragon/Strategies';
const WILDERNESS_SOURCE = 'https://oldschool.runescape.wiki/w/Wilderness#Bosses';

const ABYSSAL_WHIP = 4151;
const RUNE_SCIMITAR = 1333;
const DRAGON_SCIMITAR = 4587;
const ARDOUGNE_CLOAK_2 = 13122;
const CRYSTAL_HALBERD = 23987;
const DRAGON_CLAWS = 13652;
const DRAGON_DAGGER_P = 1231;
const DRAGON_DAGGER_PPP = 5698;
const DRAGON_MACE = 1434;
const FEROCIOUS_GLOVES = 22981;
const FIGHTER_TORSO = 10551;
const HOLY_BLESSING = 20220;
const LEAF_BLADED_BATTLEAXE = 20727;
const LOOTING_BAG = 11941;
const MYSTIC_AIR_STAFF = 1405;
const RUNE_POUCH = 12791;
const SHARK = 385;
const VOIDWAKER = 27690;
const ZAMORAKIAN_HASTA = 11889;

const LIMIT = 25000;
const price = (id) => midPrice(prices()[id]);
const held = (ids) => ids.map((id) => ({ id, qty: 1 }));
const ofBank = (name, more = {}) => contextFor(accountWith({ bank: bank(name) }), more);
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
// The setup of one variant of a Wilderness page, and checkSetup() over it.
const setupOf = (title, label, ctx, options, mode = 'bank') => {
  const call = bossCall(title, label, options);
  const result = buildSetup(ctx, call, mode);
  return { call, result, problems: checkSetup(result, ctx, call) };
};
// A Slayer task from Krystilia, through the exporter (the zone task, plan D1).
const krystiliaCall = (category, options) => {
  const act = slayerEntry(category).activity;
  return withRisk(taskCall(act, variantNamed(act, 'Melee'), { master: 'Krystilia' }), options);
};

const codes = (reasons) => reasons.map((entry) => entry.code);
// The notes of a setup that only a Wilderness setup says.
const riskNotes = (result) => result.notes.filter((entry) => /^(RISK_|WILDERNESS_BOSS$)/.test(entry.code));
const noted = (result, code) => result.notes.filter((entry) => entry.code === code);
const altsOf = (rows) => rows.flatMap((row) => row.parts.flatMap((part) => part.tiers.flatMap((tier) => tier.alts)));
const altNamed = (slot, wikiName) => {
  const found = altsOf(slot.rows).filter((alt) => alt.ref.wikiName === wikiName);
  expect(found, wikiName).toHaveLength(1);
  return found[0];
};
// Every reason a result holds anywhere: notes, slots, alternatives, carried items, inventories.
const everyCode = (result) => [
  ...codes(result.notes),
  ...codes(result.blockers),
  ...Object.values(result.slots).flatMap((slot) => [
    slot.reason, ...(slot.details ?? []), ...(slot.warnings ?? []), ...(slot.skipped ?? []).map((skip) => skip.reason),
    ...altsOf(slot.rows ?? []).map((alt) => alt.risk?.reason),
  ].filter(Boolean).map((entry) => entry.code)),
  ...result.special.flatMap((entry) => codes(entry.reasons ?? [])),
  ...result.inventories.flatMap((inventory) => codes(inventory.risk?.notes ?? [])),
];

describe('wildernessSetup: the risk of a setup and its notes', () => {
  it("wildernessSetup: the notes of Vet'ion stand in the order of W§6.1", () => {
    const { result, problems } = setupOf(VETION, 'Melee', ofBank('mid'));

    expect(problems).toEqual([]);
    // The figure of S1: the sallet, the cloak, the body, the chaps, the boots, the ring and the
    // blessing (5,507.5 + 200 + 7,385 + 2,696.5 + 6,829 + 200 + 3,207.5 = 26,025.5).
    expect(result.risk).toMatchObject({ zone: 'in', kept: 3, limit: LIMIT, on: true, active: true, why: null, total: 26025.5, notCounted: [], gone: [], leftOut: [], requiredUnkept: [] });
    expect(result.risk.keptItems.map((entry) => [entry.place, entry.name, entry.designated])).toEqual([
      ['weapon', 'Abyssal whip', true], ['hands', 'Barrows gloves', true], ['shield', 'Dragon defender', true],
    ]);
    expect(result.risk.lost.map((entry) => entry.place)).toEqual(['head', 'cape', 'neck', 'ammo', 'body', 'legs', 'feet', 'ring']);
    // The risk notes come first, right after what the task says (nothing here), in the order of
    // W§6.1; the boss is in level 35 to 40 Wilderness.
    expect(result.notes.slice(0, 8)).toEqual([
      reason('WILDERNESS_BOSS', { zone: 'in', minLevel: 35, maxLevel: 40 }, WILDERNESS_SOURCE),
      reason('RISK_MODE', { kept: 3, limit: LIMIT }),
      reason('RISK_KEPT_RULE', { setting: 3 }),
      reason('RISK_TOTAL', { gp: 26025.5, kept: 3 }),
      reason('RISK_EXCLUDES'),
      reason('RISK_CHECK_GAME'),
      reason('RISK_SKULL'),
      reason('RISK_PVM_DEATH', { zone: 'in' }),
    ]);
    expect(riskNotes(result)).toHaveLength(8);
    expect(reasonSentence(result.notes[3])).toBe(
      "If another player kills you, about 26K gp is lost at GearScape's prices: everything you wear and carry here but the 3 most valuable items.",
    );
    // Plain data: it crosses to the renderer as it is.
    expect(JSON.parse(JSON.stringify(result.risk))).toEqual(result.risk);
  });

  it('wildernessSetup: the King Black Dragon says approach in WILDERNESS_BOSS and RISK_PVM_DEATH', () => {
    const { result, problems } = setupOf(KING_BLACK_DRAGON, 'Crossbow & shield', ofBank('mid'));

    expect(problems).toEqual([]);
    expect(result.risk).toMatchObject({ zone: 'approach', active: true });
    expect(result.notes[0]).toEqual(reason('WILDERNESS_BOSS', { zone: 'approach', minLevel: 42, maxLevel: 42 }, WILDERNESS_SOURCE));
    expect(reasonSentence(result.notes[0])).toBe(
      "The wiki says this boss's lair is outside the Wilderness and is reached only through level 42 Wilderness, where other players can attack you.",
    );
    expect(riskNotes(result).at(-1)).toEqual(reason('RISK_PVM_DEATH', { zone: 'approach' }));
  });

  it('wildernessSetup: a Krystilia task says WILDERNESS_TASK and no WILDERNESS_BOSS or RISK_PVM_DEATH', () => {
    const ctx = ofBank('mid');
    const call = krystiliaCall('Dust Devils');
    const result = buildSetup(ctx, call, 'bank');

    expect(checkSetup(result, ctx, call)).toEqual([]);
    expect(result.risk).toMatchObject({ zone: 'task', active: true });
    const all = codes(result.notes);
    expect(all).not.toContain('WILDERNESS_BOSS');
    expect(all).not.toContain('RISK_PVM_DEATH');
    // The task's note, then the risk notes, before what the monsters are.
    const at = all.indexOf('WILDERNESS_TASK');
    expect(at).toBeGreaterThanOrEqual(0);
    expect(all.slice(at, at + 3)).toEqual(['WILDERNESS_TASK', 'RISK_MODE', 'RISK_KEPT_RULE']);
    const last = all.indexOf('RISK_SKULL');
    for (const later of ['CLASS_CANNOT_HARM', 'TASK_ATTRIBUTE']) {
      if (all.includes(later)) expect(all.indexOf(later), later).toBeGreaterThan(last);
    }
    // Dust devils are no revenants: nothing of the Revenant Caves.
    expect(all).not.toContain('RISK_REVENANT_DEATH');
  });

  it('wildernessSetup: a Krystilia task of revenants says RISK_REVENANT_DEATH where a boss says RISK_PVM_DEATH (review of the built work, finding 4)', () => {
    const ctx = holding(bank('mid'));
    const call = krystiliaCall('Revenants');
    const result = buildSetup(ctx, call, 'bank');

    expect(checkSetup(result, ctx, call)).toEqual([]);
    expect(call.activity.categories).toEqual(['Revenants']);
    const all = codes(result.notes);
    expect(all).not.toContain('RISK_PVM_DEATH');
    // Last of the risk notes, as RISK_PVM_DEATH is at a boss.
    expect(all.slice(all.indexOf('RISK_SKULL'), all.indexOf('RISK_SKULL') + 2)).toEqual(['RISK_SKULL', 'RISK_REVENANT_DEATH']);
    expect(reasonSentence(noted(result, 'RISK_REVENANT_DEATH')[0])).toBe(
      'If a revenant kills you in the Revenant Caves: the wiki says that death counts as a kill by another player even when no player fought you, so what you do not keep is lost as it would be to a player.',
    );
    // Without prices too; in Recommended mode, which states no death of a boss either, not.
    const noPrices = { ...ctx, prices: null };
    const without = buildSetup(noPrices, call, 'bank');
    expect(checkSetup(without, noPrices, call)).toEqual([]);
    expect(codes(without.notes)).toContain('RISK_REVENANT_DEATH');
    const recommended = buildSetup(ctx, call, 'recommended');
    expect(checkSetup(recommended, ctx, call)).toEqual([]);
    expect(codes(recommended.notes)).not.toContain('RISK_REVENANT_DEATH');
    // checkSetup holds it: left out, it is a fault.
    expect(checkSetup({ ...result, notes: result.notes.filter((entry) => entry.code !== 'RISK_REVENANT_DEATH') }, ctx, call)).toEqual([expect.stringMatching(/^risk zone: RISK_REVENANT_DEATH does not stand/)]);
  });

  it('wildernessSetup: kept 1 says RISK_PROTECT_ITEM and no RISK_SKULL', () => {
    const { result, problems } = setupOf(VETION, 'Melee', ofBank('mid'), { kept: 1 });

    expect(problems).toEqual([]);
    const shown = codes(riskNotes(result));
    expect(shown).toContain('RISK_PROTECT_ITEM');
    expect(shown).not.toContain('RISK_SKULL');
    expect(noted(result, 'RISK_MODE')).toEqual([reason('RISK_MODE', { kept: 1, limit: LIMIT })]);
    expect(noted(result, 'RISK_KEPT_RULE')).toEqual([reason('RISK_KEPT_RULE', { setting: 1 })]);
    expect(noted(result, 'RISK_TOTAL')[0].params.kept).toBe(1);
    // Kept 4: both.
    const four = setupOf(VETION, 'Melee', ofBank('mid'), { kept: 4 });
    expect(four.problems).toEqual([]);
    expect(codes(riskNotes(four.result))).toEqual(expect.arrayContaining(['RISK_SKULL', 'RISK_PROTECT_ITEM']));
  });

  it('wildernessSetup: kept 0 at Vet\'ion holds the weapon to the limit too and uses the form for 0', () => {
    const { result, problems } = setupOf(VETION, 'Melee', ofBank('mid'), { kept: 0 });

    expect(problems).toEqual([]);
    expect(result.risk.keptItems).toEqual([]);
    // The stage 3b part 1 plan, D1 (c): no weapon of the list is found, so the fill among what is
    // cheap, the Dragon dagger(p++) (17,069), is worn, and nothing is over the limit.
    expect(result.slots.weapon.pick.ownedId).toBe(DRAGON_DAGGER_PPP);
    expect(noted(result, 'RISK_WEAPON_UNKEPT')).toEqual([]);
    expect(noted(result, 'RISK_MODE')).toEqual([reason('RISK_MODE', { kept: 0, limit: LIMIT })]);
    expect(reasonSentence(noted(result, 'RISK_MODE')[0])).toBe(
      "Picked for risk: nothing is kept with this setting, so everything you wear costs 25,000 gp or less to lose, the weapon too where one of the wiki's list for this setup is found that does. Ammunition is picked so that 100 of it cost 25,000 gp or less where such is found.",
    );
    expect(noted(result, 'RISK_TOTAL')).toEqual([reason('RISK_TOTAL', { gp: result.risk.total, kept: 0 })]);
    expect(codes(riskNotes(result))).not.toContain('RISK_SKULL');
    expect(codes(riskNotes(result))).not.toContain('RISK_PROTECT_ITEM');
  });

  it('wildernessSetup: kept 0 with every listed weapon found over the limit names the one that costs least in RISK_WEAPON_UNKEPT of the role cheapest', () => {
    // The mid bank with the Zamorakian hasta (1,300,514) and the Leaf-bladed battleaxe (60,006.5),
    // both of Vet'ion's list and both over 25,000: the battleaxe is worn (the plan's D1 (b)).
    const ctx = holding([...bank('mid'), ...held([ZAMORAKIAN_HASTA, LEAF_BLADED_BATTLEAXE])]);
    const { result, problems } = setupOf(VETION, 'Melee', ctx, { kept: 0 });

    expect(problems).toEqual([]);
    expect(result.slots.weapon.pick.ownedId).toBe(LEAF_BLADED_BATTLEAXE);
    expect(noted(result, 'RISK_WEAPON_UNKEPT')).toEqual([
      reason('RISK_WEAPON_UNKEPT', { item: 'Leaf-bladed battleaxe', gp: price(LEAF_BLADED_BATTLEAXE), role: 'cheapest', limit: LIMIT }),
    ]);
    expect(reasonSentence(noted(result, 'RISK_WEAPON_UNKEPT')[0])).toBe(
      "Nothing is kept with this setting, and no weapon of the wiki's list for this setup that was found in your synced bank costs 25,000 gp or less to lose, so GearScape picks the one that costs least: Leaf-bladed battleaxe. About 60K gp of the figure is the weapon.",
    );
  });

  // The review of the built work, finding 1: with nothing kept, no listed weapon found and no fill
  // under the limit, the fill of least loss, not the strongest.
  it('wildernessSetup: kept 0 with no listed weapon found and no fill under the limit wears the fill of least loss, with RISK_WEAPON_UNKEPT of the role cheapestFill', () => {
    // The mid bank without its cheap weapons (the Dragon daggers, the Rune scimitar, the Mystic air
    // staff): the whip and the Dragon scimitar compete, both over 25,000; the scimitar costs less.
    const out = [DRAGON_DAGGER_PPP, DRAGON_DAGGER_P, RUNE_SCIMITAR, MYSTIC_AIR_STAFF];
    const ctx = holding(bank('mid').filter((item) => !out.includes(item.id)));
    const { result, problems } = setupOf(VETION, 'Melee', ctx, { kept: 0 });

    expect(problems).toEqual([]);
    expect(result.slots.weapon.pick.ownedId).toBe(DRAGON_SCIMITAR);
    expect(result.slots.weapon.reason).toEqual(reason('FILL_STAT', { basis: 'leastLoss', limit: LIMIT }));
    expect(reasonSentence(result.slots.weapon.reason)).toBe(
      "Not on the wiki's list for this setup. Of the weapons found in your synced bank that this setup can use, the one that costs least to lose, since none costs 25,000 gp or less.",
    );
    expect(noted(result, 'RISK_WEAPON_UNKEPT')).toEqual([
      reason('RISK_WEAPON_UNKEPT', { item: 'Dragon scimitar', gp: price(DRAGON_SCIMITAR), role: 'cheapestFill', limit: LIMIT }),
    ]);
    expect(reasonSentence(noted(result, 'RISK_WEAPON_UNKEPT')[0])).toMatch(
      /^Nothing is kept with this setting, no weapon of the wiki's list for this setup was found in your synced bank, and no weapon found that this setup can use costs 25,000 gp or less to lose, so GearScape picks the one that costs least: Dragon scimitar\. About .* gp of the figure is the weapon\.$/,
    );
  });

  it("T9: wildernessSetup: with the switch off Vet'ion shows RISK_MODE_OFF, the figure of today's picks, the Fighter torso in RISK_GONE_WORN and nothing designated", () => {
    const { result, problems } = setupOf(VETION, 'Melee', ofBank('mid'), { on: false });

    expect(problems).toEqual([]);
    expect(result.risk).toMatchObject({ on: false, active: false, why: 'off', gone: ['Fighter torso'], leftOut: [], requiredUnkept: [] });
    // Today's picks (S2); the game keeps the Berserker ring (3,757,500.5), the whip (786,126.5)
    // and the Dragon boots (196,330). The figure is the known losses of the rest: the Dragon
    // defender's repair 240,000, the Helm of Neitiznot 44,835.5, the Fire cape's repair 150,000,
    // the Salve amulet(ei) 0 (always kept), the Holy blessing 3,207.5, the chaps 2,696.5 and the
    // Barrows gloves 130,000 to buy again: 570,739.5. The torso is lost for good and in no figure.
    expect(result.risk.keptItems.map((entry) => entry.name)).toEqual(['Berserker ring', 'Abyssal whip', 'Dragon boots']);
    expect(result.risk.keptItems.every((entry) => entry.designated === false)).toBe(true);
    expect(240000 + price(10828) + 150000 + 0 + price(HOLY_BLESSING) + price(2497) + 130000).toBe(570739.5);
    expect(result.risk.total).toBe(570739.5);
    expect(result.slots.body.pick.ownedId).toBe(FIGHTER_TORSO);
    expect(riskNotes(result)).toEqual([
      reason('WILDERNESS_BOSS', { zone: 'in', minLevel: 35, maxLevel: 40 }, WILDERNESS_SOURCE),
      reason('RISK_MODE_OFF'),
      reason('RISK_KEPT_RULE', { setting: 3 }),
      reason('RISK_TOTAL', { gp: 570739.5, kept: 3 }),
      reason('RISK_EXCLUDES'),
      reason('RISK_GONE_WORN', { items: ['Fighter torso'] }),
      reason('RISK_CHECK_GAME'),
      reason('RISK_SKULL'),
      reason('RISK_PVM_DEATH', { zone: 'in' }),
    ]);
    for (const slot of WORN_SLOTS) expect(codes(result.slots[slot].details), slot).not.toContain('RISK_KEPT');
    // The switch is Vet'ion's alone: Callisto is still picked for risk.
    const settings = { wildernessRiskOff: ['boss:vetion'] };
    const callisto = wildernessActivity(CALLISTO);
    const call = callFor(callisto, variantNamed(callisto, 'Magic'));
    expect(riskProfile(call, settings).on).toBe(true);
    expect(buildSetup(ofBank('mid'), { ...call, risk: riskProfile(call, settings) }, 'bank').risk.active).toBe(true);
  });

  it('wildernessSetup: the switch off without prices has no figure, and the Fighter torso worn is named lost for good by the death table alone (review, finding 10)', () => {
    const { result, problems } = setupOf(VETION, 'Melee', ofBank('mid', { prices: null }), { on: false });

    expect(problems).toEqual([]);
    expect(result.risk).toEqual({
      zone: 'in', kept: 3, limit: LIMIT, on: false, active: false, why: 'noPrices', total: null, keptItems: [], lost: [], notCounted: [], gone: [], leftOut: [], requiredUnkept: [],
    });
    // The setup is the one of anywhere else, with the torso in the body slot.
    expect(result.slots.body.pick).toMatchObject({ ownedId: FIGHTER_TORSO, risk: null });
    expect(riskNotes(result)).toEqual([
      reason('WILDERNESS_BOSS', { zone: 'in', minLevel: 35, maxLevel: 40 }, WILDERNESS_SOURCE),
      reason('RISK_MODE_OFF'),
      reason('RISK_NO_PRICES'),
      reason('RISK_KEPT_RULE', { setting: 3 }),
      reason('RISK_GONE_WORN', { items: ['Fighter torso'], figure: false }),
      reason('RISK_CHECK_GAME'),
      reason('RISK_PVM_DEATH', { zone: 'in' }),
    ]);
    expect(reasonSentence(riskNotes(result)[4])).toBe(
      'Fighter torso: the wiki says it is lost for good when a player kills you above level 20 Wilderness and it is not among the items kept, unless it is locked with a Trouver parchment.',
    );
    // checkSetup holds it: left out, or with the figure's form, it is a fault.
    const call = bossCall(VETION, 'Melee', { on: false });
    const ctx = ofBank('mid', { prices: null });
    const without = { ...result, notes: result.notes.filter((entry) => entry.code !== 'RISK_GONE_WORN') };
    expect(checkSetup(without, ctx, call)).toEqual([expect.stringMatching(/^risk 6: RISK_GONE_WORN names nothing/)]);
    const figured = { ...result, notes: result.notes.map((entry) => (entry.code === 'RISK_GONE_WORN' ? reason('RISK_GONE_WORN', { items: ['Fighter torso'] }) : entry)) };
    expect(checkSetup(figured, ctx, call)).toEqual([expect.stringMatching(/^risk 6: /)]);
  });

  it('wildernessSetup: the switch off without prices says RISK_MODE_OFF and RISK_NO_PRICES, has no RISK_TOTAL and no kept items, and names the torso in RISK_GONE_WORN without a figure', () => {
    const { result, problems } = setupOf(VETION, 'Melee', ofBank('mid', { prices: null }), { on: false });

    expect(problems).toEqual([]);
    expect(result.risk).toMatchObject({ on: false, active: false, why: 'noPrices', total: null, keptItems: [], gone: [] });
    expect(codes(riskNotes(result))).toEqual(['WILDERNESS_BOSS', 'RISK_MODE_OFF', 'RISK_NO_PRICES', 'RISK_KEPT_RULE', 'RISK_GONE_WORN', 'RISK_CHECK_GAME', 'RISK_PVM_DEATH']);
    expect(noted(result, 'RISK_GONE_WORN')).toEqual([reason('RISK_GONE_WORN', { items: ['Fighter torso'], figure: false })]);
    // The torso is worn, and no pick says what it risks.
    expect(result.slots.body.pick).toMatchObject({ ownedId: FIGHTER_TORSO, risk: null });
  });

  it('wildernessSetup: a profile without a death table has why noTable, no figure, no RISK_NO_PRICES, and checkSetup reports a risk table line', () => {
    for (const on of [true, false]) {
      const { result, problems } = setupOf(VETION, 'Melee', ofBank('mid', { deathIndex: null }), { on });

      expect(result.risk, String(on)).toMatchObject({ on, active: false, why: 'noTable', total: null, keptItems: [], lost: [] });
      expect(codes(riskNotes(result)), String(on)).toEqual(['WILDERNESS_BOSS', ...(on ? [] : ['RISK_MODE_OFF']), 'RISK_KEPT_RULE', 'RISK_CHECK_GAME', 'RISK_PVM_DEATH']);
      // The app ships the table: its absence is a fault, never a sentence.
      expect(problems, String(on)).toEqual([expect.stringMatching(/^risk table: /)]);
    }
  });

  it('wildernessSetup: with the bank not known no figure and no RISK_TOTAL', () => {
    const ctx = contextFor(accountWith({}));
    const { result, problems } = setupOf(VETION, 'Melee', ctx);

    expect(problems).toEqual([]);
    expect(result.risk).toMatchObject({ active: false, why: 'bankUnknown', total: null, keptItems: [], lost: [] });
    // The place of the boss is a fact whatever the bank; nothing is picked to say more of.
    expect(riskNotes(result)).toEqual([reason('WILDERNESS_BOSS', { zone: 'in', minLevel: 35, maxLevel: 40 }, WILDERNESS_SOURCE)]);
  });

  it('wildernessSetup: an example loadout picks nothing, and says the rules it rests on', () => {
    const ctx = ofBank('late');
    const { result, problems } = setupOf("Calvar'ion/Strategies", 'Low-Risk', ctx);

    expect(problems).toEqual([]);
    expect(result.risk).toMatchObject({ active: false, why: 'example', total: null, keptItems: [] });
    expect(codes(riskNotes(result))).toEqual(['WILDERNESS_BOSS', 'RISK_KEPT_RULE', 'RISK_CHECK_GAME']);
  });

  it('T2: wildernessSetup: RISK_TOTAL never stands without RISK_EXCLUDES and RISK_CHECK_GAME', () => {
    let totals = 0;
    for (const bankName of ['early', 'mid', 'late', 'edge']) {
      for (const options of [{}, { on: false }, { kept: 0 }, { kept: 1 }, { limit: 100000 }]) {
        for (const [title, label] of [[VETION, 'Melee'], [CALLISTO, 'Magic'], [KING_BLACK_DRAGON, 'Crossbow & shield']]) {
          const { result } = setupOf(title, label, ofBank(bankName), options);
          const shown = codes(result.notes);
          if (!shown.includes('RISK_TOTAL')) continue;
          totals += 1;
          expect(shown, `${title} ${bankName} ${JSON.stringify(options)}`).toEqual(expect.arrayContaining(['RISK_EXCLUDES', 'RISK_CHECK_GAME']));
          expect(shown.indexOf('RISK_EXCLUDES')).toBe(shown.indexOf('RISK_TOTAL') + 1);
        }
      }
    }
    expect(totals).toBe(60);
  });

  it('T4: wildernessSetup: a boss outside the Wilderness has risk null and no new code in either mode', () => {
    for (const [title, label] of [['Zulrah/Strategies', 'Magic'], ['Vorkath/Strategies', 'Ranged']]) {
      const act = activity(title);
      const call = callFor(act, variantNamed(act, label));
      // The settings give no profile to a call without a zone.
      expect(riskProfile(call, {})).toBeNull();
      for (const mode of ['bank', 'recommended']) {
        const ctx = ofBank('mid');
        const result = buildSetup(ctx, withRisk(call), mode);
        expect(result.risk, `${title} ${mode}`).toBeNull();
        expect(everyCode(result).filter((code) => /^(RISK_|SKIP_RISK_|WILDERNESS_)/.test(code)), `${title} ${mode}`).toEqual([]);
        for (const alt of Object.values(result.slots).flatMap((slot) => altsOf(slot.rows ?? []))) expect(alt.risk).toBeNull();
        for (const inventory of result.inventories) expect(inventory.risk).toBeNull();
        expect(checkSetup(result, ctx, withRisk(call))).toEqual([]);
      }
    }
  });

  it('wildernessSetup: the summaries of a call with a profile come from the picks under the rule', () => {
    const ctx = ofBank('mid');
    const act = wildernessActivity(VETION);
    const call = withRisk(callFor(act, null));
    const [ruled] = summariseVariants(ctx, call);
    const [today] = summariseVariants(ctx, callFor(act, null));

    // Under the rule eight of the eleven lists hold a pick of the wiki's: the shield (row 2), the
    // cape (row 4), the neck (row 1), the blessing (row 2), the body (row 2), the legs (row 1), the
    // hands (row 1) and the feet (row 2); the weapon, the head and the ring are fills. Today the
    // Helm of Neitiznot of row 1 is a ninth, and the plain Berserker ring a tenth, below the imbued one
    // of row 2 (lesserForms.js): the rule offers no lesser form.
    expect([ruled.filled, ruled.listed]).toEqual([8, 11]);
    expect([today.filled, today.listed]).toEqual([10, 11]);
    const { slots, twoHanded } = selectSlots(ctx, withRisk(callFor(act, variantNamed(act, 'Melee'))), { explain: true });
    const picks = Object.fromEntries(WORN_SLOTS.map((slot) => [slot, slots[slot].pick]));
    expect(ruled.coverage).toBe(coverageOf(picks, Object.keys(variantNamed(act, 'Melee').gear.slots), twoHanded).coverage);
    expect(ruled.coverage).toBeLessThan(today.coverage);
    expect(ruled.weapon).toEqual({ name: 'Abyssal whip', wikiRow: null });
  });
});

describe('wildernessSetup: a slot a row of required items locks (D26)', () => {
  it('wildernessSetup: dust devils at kept 0 with only the Slayer helmet (i) found: RISK_WEAPON_UNKEPT of the form required names it, RISK_MODE names it in required, and checkSetup finds nothing', () => {
    const ctx = ofBank('mid');
    const call = krystiliaCall('Dust Devils', { kept: 0 });
    const result = buildSetup(ctx, call, 'bank');

    expect(checkSetup(result, ctx, call)).toEqual([]);
    // The helmet converts to a Black mask, 854,552.5 at the fixture prices.
    expect(result.risk.requiredUnkept).toEqual([{ slot: 'head', name: 'Slayer helmet (i)', gp: 854552.5 }]);
    expect(noted(result, 'RISK_MODE')).toEqual([reason('RISK_MODE', { kept: 0, limit: LIMIT, required: ['Slayer helmet (i)'] })]);
    // The weapon first, then the required item. The whip is the one weapon of the general Melee
    // table the mid bank holds, so with nothing kept it is the listed weapon that costs least (the
    // stage 3b part 1 plan, D1 (b)); the Dragon dagger(p++) is no weapon of that list (its Q1).
    expect(noted(result, 'RISK_WEAPON_UNKEPT')).toEqual([
      reason('RISK_WEAPON_UNKEPT', { item: 'Abyssal whip', gp: price(ABYSSAL_WHIP), role: 'cheapest', limit: LIMIT }),
      reason('RISK_WEAPON_UNKEPT', { item: 'Slayer helmet (i)', gp: 854552.5, role: 'required', limit: LIMIT }),
    ]);
    expect(reasonSentence(noted(result, 'RISK_MODE')[0])).toBe(
      "Picked for risk: nothing is kept with this setting, so everything you wear, apart from Slayer helmet (i), which this setup needs, costs 25,000 gp or less to lose, the weapon too where one of the wiki's list for this setup is found that does. Ammunition is picked so that 100 of it cost 25,000 gp or less where such is found.",
    );
  });
});

describe('wildernessSetup: the special-attack weapons left in the bank', () => {
  it('wildernessSetup: RISK_SPECIAL_LEFT stands once per cause, naming only that cause\'s weapons', () => {
    // Kept 1: the Dragon mace (29,350, over the limit) takes the one place. The Voidwaker
    // (43,735,702) and the Dragon claws (37,339,909.5) are over the limit with no place left; the
    // Mystic air staff costs 24,963.5, and 24,963.5 × 1.25 = 31,204.4 is above the mace's 29,350;
    // the Crystal halberd cannot be traded, has no row and is valued at 300,000. The Dragon
    // dagger(p) (17,776; × 1.25 = 22,220) is carried.
    const act = syntheticActivity({ weapon: ['Dragon mace'], special: ['Voidwaker', 'Mystic air staff', 'Crystal halberd', 'Dragon claws', 'Dragon dagger(p)'] });
    const ctx = holding(held([DRAGON_MACE, VOIDWAKER, MYSTIC_AIR_STAFF, CRYSTAL_HALBERD, DRAGON_CLAWS, DRAGON_DAGGER_P]));
    const call = withRisk(callFor(act, act.variants[0], { zone: 'in', wilderness: true }), { kept: 1 });
    const result = buildSetup(ctx, call, 'bank');

    expect(checkSetup(result, ctx, call)).toEqual([]);
    expect(noted(result, 'RISK_SPECIAL_LEFT')).toEqual([
      reason('RISK_SPECIAL_LEFT', { items: ['Voidwaker', 'Dragon claws'], cause: 'limit', limit: LIMIT }),
      reason('RISK_SPECIAL_LEFT', { items: ['Mystic air staff'], cause: 'order' }),
      reason('RISK_SPECIAL_LEFT', { items: ['Crystal halberd'], cause: 'unknown', limit: LIMIT }),
    ]);
    expect(result.risk.leftOut.map((entry) => entry.cause)).toEqual(['limit', 'order', 'unknown', 'limit']);
    // The dagger is carried, with what it risks; the carried weapon's reasons are the setup's.
    expect(result.special.map((entry) => entry.ownedId)).toEqual([DRAGON_DAGGER_P]);
    expect(result.special[0].reasons).toEqual([reason('RISK_LOSS_PRICE', { gp: price(DRAGON_DAGGER_P) })]);
  });

  it('S7: wildernessSetup: the Voidwaker\'s cell carries RISK_INV_ITEM, the Voidwaker is no INV_SWITCH line of its own, RISK_SPECIAL_LEFT names it', () => {
    const ctx = ofBank('late');
    const { result, problems } = setupOf(CHAOS_ELEMENTAL, 'Melee', ctx);

    expect(problems).toEqual([]);
    expect(noted(result, 'RISK_SPECIAL_LEFT')).toEqual([reason('RISK_SPECIAL_LEFT', { items: ['Voidwaker', 'Dragon claws'], cause: 'limit', limit: LIMIT })]);
    expect(result.special).toEqual([]);
    const [inventory] = result.inventories;
    // The cell keeps what it is, a gear switch the bank holds; the inventory says what it risks.
    const cell = inventory.cells.find((each) => each?.ref?.wikiName === 'Voidwaker');
    expect(cell).toMatchObject({ status: 'owned', reason: reason('INV_SWITCH'), held: 1 });
    expect(inventory.risk.notes).toContainEqual(reason('RISK_INV_ITEM', { item: 'Voidwaker', limit: LIMIT, gp: price(VOIDWAKER) }));
    // One line for the Voidwaker, its cell's; none for the Dragon claws, which no cell names.
    expect(inventory.lines.filter((line) => line.ref?.wikiName === 'Voidwaker')).toHaveLength(1);
    expect(inventory.lines.filter((line) => line.ref?.wikiName === 'Dragon claws')).toEqual([]);
    // Today both are carried, and the claws are a line of their own.
    const today = buildSetup(ctx, callFor(wildernessActivity(CHAOS_ELEMENTAL), variantNamed(wildernessActivity(CHAOS_ELEMENTAL), 'Melee')), 'bank');
    expect(today.inventories[0].lines.filter((line) => line.ref?.wikiName === 'Dragon claws')).toHaveLength(1);
    expect(today.inventories[0].risk).toBeNull();
  });
});

describe('wildernessSetup: an inventory taken to the Wilderness', () => {
  // A table of one weapon with one inventory, fought in the Wilderness. `written` is the
  // inventory as the wiki writes it.
  const withInventory = (written, slots = { weapon: ['Dragon mace'] }) => {
    const [template] = findTemplates(written, ['Inventory']);
    const page = syntheticPage(slots);
    page.variants[0].inventories.push({ label: 'Inventory 1', headingPath: [], ...parseInventory(template), runePouch: null, source: 'Inventory' });
    return buildActivity({ id: 'boss:synthetic', kind: 'boss', title: 'Synthetic', pages: [{ page, role: 'strategy' }], monsters: [], slayer: null }, activityEnv());
  };
  const INVENTORY = '{{Inventory|Ferocious gloves|Fighter torso|Voidwaker|Looting bag|Rune pouch|Shark|Shark|Shark|Rune boots}}';
  const BANK = held([DRAGON_MACE, FEROCIOUS_GLOVES, FIGHTER_TORSO, VOIDWAKER, LOOTING_BAG, RUNE_POUCH]).concat([{ id: SHARK, qty: 2 }]);

  it('wildernessSetup: RISK_INV_ITEM of an inventory line whose loss is not known gives the game\'s value, not a gp to lose', () => {
    const act = withInventory(INVENTORY);
    const ctx = holding(BANK);
    const call = withRisk(callFor(act, act.variants[0], { zone: 'in', wilderness: true }));
    const result = buildSetup(ctx, call, 'bank');

    expect(checkSetup(result, ctx, call)).toEqual([]);
    const { notes } = result.inventories[0].risk;
    // The Ferocious gloves cannot be traded, have no row and are valued at 100,000: that value,
    // as such. The Fighter torso is lost for good. The Voidwaker costs 43,735,702 to lose. The
    // Looting bag (value 10), the Rune pouch (10,000) and the Sharks (953 each) cost the limit or
    // less; the Rune boots were not found.
    expect(notes.filter((entry) => entry.code === 'RISK_INV_ITEM')).toEqual([
      reason('RISK_INV_ITEM', { item: 'Ferocious gloves', limit: LIMIT, value: 100000 }),
      reason('RISK_INV_ITEM', { item: 'Fighter torso', limit: LIMIT, gone: true }),
      reason('RISK_INV_ITEM', { item: 'Voidwaker', limit: LIMIT, gp: price(VOIDWAKER) }),
    ]);
    expect(reasonSentence(notes[1])).toBe(
      "Ferocious gloves cannot be traded, GearScape has no wiki rule for what a player kill does to it, and the game values it at 100,000 gp, more than your limit of 25,000 gp. In your inventory it counts among your most valuable items and can take the place of one that is meant to be kept.",
    );
  });

  it('wildernessSetup: RISK_INV_TOTAL is the worth of what the grid draws and RISK_TOTAL does not hold it', () => {
    const act = withInventory(INVENTORY);
    const ctx = holding(BANK);
    const call = withRisk(callFor(act, act.variants[0], { zone: 'in', wilderness: true }));
    const result = buildSetup(ctx, call, 'bank');
    const { risk } = result.inventories[0];

    // The found lines with a price: the Voidwaker, 43,735,702, and two of the three Sharks the
    // wiki packs, 2 × 953 = 1,906: 43,737,608. The gloves, the torso, the bag and the pouch
    // cannot be traded and have no price.
    expect(price(VOIDWAKER) + 2 * price(SHARK)).toBe(43737608);
    expect(risk.total).toBe(43737608);
    expect(risk.notes[0]).toEqual(reason('RISK_INV_TOTAL', { gp: 43737608 }));
    // The worn figure is the mace's alone? No: the mace is the one keeper of three places, so the
    // figure holds nothing (everything worn is kept), and the inventory is not in it.
    expect(result.risk.total).toBe(0);
    expect(noted(result, 'RISK_TOTAL')).toEqual([reason('RISK_TOTAL', { gp: 0, kept: 3 })]);
    // The inventory is said only with the rule on: off, it has no risk.
    const off = buildSetup(ctx, withRisk(callFor(act, act.variants[0], { zone: 'in', wilderness: true }), { on: false }), 'bank');
    expect(off.inventories[0].risk).toBeNull();
  });

  it("wildernessSetup: RISK_INV_TOTAL counts what stands in for a cell (review, finding 1): Vet'ion's potions with the mid bank", () => {
    const ctx = ofBank('mid');
    const { result, problems } = setupOf(VETION, 'Melee', ctx);

    expect(problems).toEqual([]);
    // The mid bank holds none of the wiki's potions of the first inventory: the Super combat
    // potion stands in for the Divine super combat potion(4), and Super restore(4) for the three
    // Blighted super restore(4) and the Sanfew serum(4). Its Sharks stand in for the wiki's food. The
    // full trip packs the four slots of what the bank lacks (the Looting bag, the Royal seed pod, the
    // Revenant cave teleport and the Saradomin brew) with Super restore(4): a third of 28 supplies. The
    // total is what the cells are drawn as: 12,527 + 8 × 10,475 = 96,327, and 19 × 953 for the Sharks.
    const [first] = result.inventories;
    const all = first.cells.filter((cell) => cell?.held > 0);
    const drawn = all.filter((cell) => cell.chosen?.wikiName !== 'Shark');
    expect([all.length, all.length - drawn.length]).toEqual([28, 19]);
    expect(drawn.map((cell) => [cell.status, cell.chosen?.wikiName])).toEqual([
      ['trip', 'Super restore'], ['trip', 'Super restore'], ['substitute', 'Super combat potion'], ['trip', 'Super restore'],
      ['substitute', 'Super restore'], ['substitute', 'Super restore'], ['substitute', 'Super restore'], ['substitute', 'Super restore'], ['trip', 'Super restore'],
    ]);
    const superCombat = drawn[2].chosen.id;
    const superRestore = drawn[0].chosen.id;
    expect(price(superCombat) + 8 * price(superRestore)).toBe(96327);
    expect(first.risk.total).toBe(96327 + 19 * price(SHARK));
    expect(first.risk.notes[0]).toEqual(reason('RISK_INV_TOTAL', { gp: 114434 }));
  });

  it('wildernessSetup: a placeholder the bank fills counts by the member it names, and an inventory that draws nothing with a price has no RISK_INV_TOTAL', () => {
    // Two {{Cheap food}} cells, filled with the Sharks the bank holds (2 × 953).
    const food = withInventory('{{Inventory|{{Cheap food}}|{{Cheap food}}|Rune boots}}');
    const ctx = holding([...held([DRAGON_MACE]), { id: SHARK, qty: 2 }]);
    const call = withRisk(callFor(food, food.variants[0], { zone: 'in', wilderness: true }));
    const result = buildSetup(ctx, call, 'bank');
    expect(checkSetup(result, ctx, call)).toEqual([]);
    expect(result.inventories[0].cells.filter((cell) => cell?.held > 0).map((cell) => [cell.status, cell.chosen?.wikiName])).toEqual([['placeholder', 'Shark'], ['placeholder', 'Shark']]);
    expect(result.inventories[0].risk.notes).toEqual([reason('RISK_INV_TOTAL', { gp: 2 * price(SHARK) })]);

    // Only the Looting bag is found: it has no price, so no worth is said, and the bag is.
    const bag = withInventory('{{Inventory|Looting bag|Rune boots}}');
    const bagCtx = holding(held([DRAGON_MACE, LOOTING_BAG]));
    const bagCall = withRisk(callFor(bag, bag.variants[0], { zone: 'in', wilderness: true }));
    const bagResult = buildSetup(bagCtx, bagCall, 'bank');
    expect(checkSetup(bagResult, bagCtx, bagCall)).toEqual([]);
    expect(bagResult.inventories[0].risk).toEqual({ total: 0, notes: [reason('RISK_INV_LOOTING_BAG')] });
  });

  it('wildernessSetup: a special-attack weapon the setup carries is in no inventory total, the own one or one below the setup (task 9, the double count)', () => {
    const act = withInventory('{{Inventory|Dragon dagger(p++)|Shark}}', { weapon: ['Dragon mace'], special: ['Dragon dagger(p++)'] });
    const ctx = holding([...held([DRAGON_MACE, DRAGON_DAGGER_P]), { id: SHARK, qty: 1 }]);
    const call = withRisk(callFor(act, act.variants[0], { zone: 'in', wilderness: true }));
    const result = buildSetup(ctx, call, 'bank');

    expect(checkSetup(result, ctx, call)).toEqual([]);
    expect(result.special.map((entry) => entry.ownedId)).toEqual([DRAGON_DAGGER_P]);
    expect(result.inventories[0].risk.total).toBe(price(SHARK));
    // The same grid as an inventory of no variant, below the setup: annotated with what the setup
    // carries, it leaves the dagger out too; with nothing carried it counts it.
    const grid = act.variants[0].inventories[0];
    const forNone = { ...call, variant: null };
    expect(annotateInventory(grid, ctx, forNone, { mode: 'bank', special: [], carried: result.special }).risk.total).toBe(price(SHARK));
    expect(annotateInventory(grid, ctx, forNone, { mode: 'bank', special: [] }).risk.total).toBe(price(SHARK) + price(DRAGON_DAGGER_P));
  });

  it('wildernessSetup: a looting bag\'s cell gives RISK_INV_LOOTING_BAG, and a rune pouch RISK_INV_RUNE_POUCH', () => {
    const act = withInventory(INVENTORY);
    const ctx = holding(BANK);
    const call = withRisk(callFor(act, act.variants[0], { zone: 'in', wilderness: true }));
    const { notes } = buildSetup(ctx, call, 'bank').inventories[0].risk;

    expect(codes(notes)).toEqual(['RISK_INV_TOTAL', 'RISK_INV_ITEM', 'RISK_INV_ITEM', 'RISK_INV_ITEM', 'RISK_INV_LOOTING_BAG', 'RISK_INV_RUNE_POUCH']);
    // Found or not: Vet'ion's inventory names a Looting bag the mid bank does not hold.
    const { result } = setupOf(VETION, 'Melee', ofBank('mid'));
    expect(result.inventories.map((inventory) => codes(inventory.risk.notes).includes('RISK_INV_LOOTING_BAG'))).toEqual([true, true]);
  });
});

describe('wildernessSetup: Recommended mode (ruling 9, D29)', () => {
  it('T3: wildernessSetup: Recommended at Vet\'ion: the rows are the parsed table, every alternative of kind item or group has risk and every one of kind text has none, the Fighter torso is gone, a found item has no price', () => {
    const ctx = ofBank('mid');
    const { call, result, problems } = setupOf(VETION, 'Melee', ctx, {}, 'recommended');

    expect(problems).toEqual([]);
    expect(result.risk).toMatchObject({ active: false, why: 'recommended', total: null, keptItems: [] });
    expect(riskNotes(result)).toEqual([
      reason('WILDERNESS_BOSS', { zone: 'in', minLevel: 35, maxLevel: 40 }, WILDERNESS_SOURCE),
      reason('RISK_KEPT_RULE', { setting: 3 }),
      reason('RISK_CHECK_GAME'),
    ]);
    const lists = call.variant.gear.slots;
    expect(Object.keys(result.slots)).toEqual(Object.keys(lists));
    let alts = 0;
    for (const [list, cells] of Object.entries(lists)) {
      expect(result.slots[list].rows.map((row) => row.row), list).toEqual(cells.map((cell) => cell.row));
      for (const alt of altsOf(result.slots[list].rows)) {
        alts += 1;
        if (alt.ref.kind === 'text') {
          expect(alt.risk, alt.ref.wikiName).toBeNull();
          continue;
        }
        // The found copy, else the item the name itself names.
        const listed = altsOf(cells).find((each) => each.ref.wikiName === alt.ref.wikiName);
        const risk = riskOf(ctx, alt.ownedId ?? namedId(listed.ref));
        expect(alt.risk, `${list}: ${alt.ref.wikiName}`).toEqual({
          loss: risk.loss, basis: risk.basis, to: risk.to, plus: risk.plus, keepValue: risk.keepValue, reason: lossReason(risk, { mode: 'recommended' }),
        });
        if (alt.owned) expect(alt.price, alt.ref.wikiName).toBeNull();
      }
    }
    expect(alts).toBeGreaterThan(40);
    const torso = altNamed(result.slots.body, 'Fighter torso');
    expect(torso).toMatchObject({ owned: true, price: null, risk: { basis: 'gone', loss: null, reason: reason('RISK_LOSS', { basis: 'gone' }) } });
    // The Mythical cape cannot be traded and has no row: its line says so, with no "Not counted",
    // since Recommended has no figure (review, finding 13).
    const mythical = altNamed(result.slots.cape, 'Mythical cape');
    expect(mythical.risk.basis).toBe('unknown');
    expect(mythical.risk.reason.params.mode).toBe('recommended');
    expect(reasonSentence(mythical.risk.reason)).toMatch(/^It cannot be traded/);
  });

  it("T3: wildernessSetup: the God blessing row's group has the risk of the found Holy blessing (RISK_LOSS_PRICE) and the Ardougne cloak row's that of the found Ardougne cloak 2 (perdu, 200)", () => {
    const { result } = setupOf(VETION, 'Melee', ofBank('mid'), {}, 'recommended');

    const blessing = altNamed(result.slots.ammo, 'God blessing');
    expect(blessing).toMatchObject({ ref: { kind: 'group' }, owned: true, ownedId: HOLY_BLESSING, ownedName: 'Holy blessing', price: null });
    expect(blessing.risk).toEqual({ loss: price(HOLY_BLESSING), basis: 'price', to: null, plus: null, keepValue: price(HOLY_BLESSING), reason: reason('RISK_LOSS_PRICE', { gp: 3207.5 }) });
    const cloak = altNamed(result.slots.cape, 'Ardougne cloak');
    expect(cloak).toMatchObject({ ref: { kind: 'group' }, owned: true, ownedId: ARDOUGNE_CLOAK_2, ownedName: 'Ardougne cloak 2' });
    expect(cloak.risk).toMatchObject({ loss: 200, basis: 'perdu', reason: reason('RISK_LOSS', { basis: 'perdu', gp: 200 }) });
  });

  it('T3: wildernessSetup: a group with no found member has the risk of the item it is shown by', () => {
    const ctx = ofBank('mid');
    const { call, result } = setupOf(CALLISTO, 'Magic', ctx, {}, 'recommended');

    // Cape row 1 of Callisto "Magic" is the group "Imbued god cape"; the mid bank holds none.
    const listed = altsOf(call.variant.gear.slots.cape).find((alt) => alt.ref.wikiName === 'Imbued god cape');
    const shown = altNamed(result.slots.cape, 'Imbued god cape');
    expect(shown).toMatchObject({ ref: { kind: 'group' }, owned: false, ownedId: null });
    const risk = riskOf(ctx, namedId(listed.ref));
    expect(shown.risk).toEqual({ loss: risk.loss, basis: risk.basis, to: risk.to, plus: risk.plus, keepValue: risk.keepValue, reason: lossReason(risk, { mode: 'recommended' }) });
    // The imbued god capes break: a repair of 96,000 (the "(broken)" row of the three capes).
    expect(shown.risk).toMatchObject({ basis: 'repair', loss: 96000 });
  });

  it('wildernessSetup: an alternative that is no item has no risk, and without prices or the death table no alternative has one', () => {
    const act = syntheticActivity({ weapon: ['Abyssal whip'], cape: ['Achievement cape of nothing', 'Fire cape'] });
    const call = withRisk(callFor(act, act.variants[0], { zone: 'in', wilderness: true }));
    const ctx = holding(held([ABYSSAL_WHIP]));
    const result = buildSetup(ctx, call, 'recommended');

    expect(checkSetup(result, ctx, call)).toEqual([]);
    expect(altNamed(result.slots.cape, 'Achievement cape of nothing')).toMatchObject({ ref: { kind: 'text' }, risk: null });
    // The Fire cape is not found: its price, and its repair of 150,000.
    expect(altNamed(result.slots.cape, 'Fire cape')).toMatchObject({ owned: false, risk: { basis: 'repair', loss: 150000 } });
    for (const more of [{ prices: null }, { deathIndex: null }]) {
      const bare = buildSetup(holding(held([ABYSSAL_WHIP]), more), call, 'recommended');
      for (const alt of Object.values(bare.slots).flatMap((slot) => altsOf(slot.rows))) expect(alt.risk, JSON.stringify(more)).toBeNull();
    }
  });
});

// --- Held back without prices (the plan of the right market, B7) ----------------------------------

// The integers a value holds anywhere: among them would be the id of whatever was picked.
const numbersIn = (value) => {
  if (Number.isInteger(value)) return [value];
  return value !== null && typeof value === 'object' ? Object.values(value).flatMap(numbersIn) : [];
};
const heldIn = (value, bankName) => {
  const ids = new Set(bank(bankName).map((item) => item.id));
  return numbersIn(value).filter((number) => ids.has(number));
};
// The Wilderness places of the fixtures: the six bosses, and the skilling places that lie in the
// Wilderness or are reached through it.
const PLACES = [
  ...WILDERNESS_GOLDEN.map((title) => [title, wildernessActivity(title)]),
  ...SKILLING_GOLDEN.map((title) => [title, skillingActivity(title)]).filter(([, act]) => act.wilderness),
];
const REASONS = ['not-downloaded', 'hardcore', 'unknown'];
// A context without prices, for the reason given.
const unpriced = (bankName, noPricesWhy) => ({ ...ofBank(bankName, { prices: null }), noPricesWhy });

// The setup of a small table written by hand, as the code before the price gate built it (01d5bc3, copied from
// its answer): a Dragon mace, a Fighter torso and a Dragon dagger(p) are found. Outside the Wilderness it is KEPT;
// in it with the switch off and without prices it is KEPT_OFF; with the switch on and prices KEPT_ON.
const TABLE = { weapon: ['Dragon mace'], body: ['Fighter torso'], special: ['Dragon dagger(p)'] };
const BANK_TIME = 1791882000000;
const TORSO = { wikiName: 'Fighter torso', kind: 'item', id: 10551, image: 'Fighter torso.png' };
const DAGGER = { wikiName: 'Dragon dagger', kind: 'item', id: 1231, image: 'Dragon dagger(p).png' };
const SPECIAL = { ref: { wikiName: 'Dragon dagger(p)', kind: 'item', id: 1215, image: 'Dragon dagger.png' }, owned: true, ownedId: 1231 };
const emptySlot = (params, more = {}) => ({ pick: null, reason: reason('KEEP_EMPTY', params), details: [], warnings: [], skipped: [], switches: [], alternative: null, ...more });
const wornSlot = (name, id, risk, details = []) => ({
  pick: { itemId: id, name, image: `${name}.png`, ownedId: id, ownedVariant: 'usable', wikiRow: 1, wikiTier: 1, rows: 1, ...risk },
  reason: reason('WIKI_TOP'), details, warnings: [], skipped: [], switches: [], alternative: null,
});
const useless = emptySlot({ why: 'nothingUseful' });
const slotsWith = (weapon, body) => ({
  weapon, shield: useless, head: useless, cape: useless, neck: useless, ammo: emptySlot({ why: 'notNeeded', weapon: 'Dragon mace' }), body, legs: useless, hands: useless, feet: useless, ring: useless,
});
const PACKED = {
  label: 'Packed by GearScape', source: 'gearscape', orient: 'v', annotated: true, why: null,
  cells: [
    {
      raw: null, ref: null, cls: null, clsText: null, qty: null, noted: false, need: null, have: null, status: 'trip', chosen: DAGGER,
      reason: reason('TRIP_SLOT', { what: 'special', why: 'packed' }), warning: null, held: 1, heldAs: null, standIn: null, coveredBy: null, switchOf: null,
    },
    ...Array(27).fill(null),
  ],
  overflow: [],
  lines: [{ ref: DAGGER, clsText: null, need: null, have: null, status: 'trip', reason: reason('TRIP_SLOT', { what: 'special', why: 'packed' }), heldAs: null, fills: true, n: 1 }],
  runePouch: null, notFound: [], risk: null,
  trip: {
    lines: [reason('TRIP_NO_WIKI'), reason('TRIP_FILLED', { n: 1, items: ['1 Dragon dagger'] }), reason('TRIP_EMPTY', { n: 27, none: true })],
    added: [{ ref: DAGGER, n: 1, what: 'special' }],
  },
};
const LAST_NOTES = [reason('WEAR_NOT_CHECKED'), reason('BANK_AGE', { source: 'exporter', at: BANK_TIME })];
const KEPT = {
  activityId: 'boss:synthetic', variantId: 'Synthetic#g0', mode: 'bank',
  context: { onTask: false, taskName: null, bankKnown: true, bankAt: BANK_TIME, bankSource: 'exporter' },
  variantReason: reason('VARIANT_DEFAULT', { filled: 2, listed: 2 }),
  slots: slotsWith(wornSlot('Dragon mace', DRAGON_MACE, {}), wornSlot('Fighter torso', FIGHTER_TORSO, {})),
  special: [SPECIAL], loadouts: [], inventories: [PACKED], required: [], checklist: null, blockers: [], notes: LAST_NOTES, risk: null,
};
const NO_FIGURE = { zone: 'in', kept: 3, limit: LIMIT, on: false, active: false, why: 'noPrices', total: null, keptItems: [], lost: [], notCounted: [], gone: [], leftOut: [], requiredUnkept: [] };
const KEPT_OFF = {
  ...KEPT,
  slots: slotsWith(wornSlot('Dragon mace', DRAGON_MACE, { risk: null }), wornSlot('Fighter torso', FIGHTER_TORSO, { risk: null })),
  special: [{ ...SPECIAL, risk: null, reasons: [] }],
  notes: [
    reason('RISK_MODE_OFF'), reason('RISK_NO_PRICES'), reason('RISK_KEPT_RULE', { setting: 3 }), reason('RISK_GONE_WORN', { items: ['Fighter torso'], figure: false }), reason('RISK_CHECK_GAME'),
    reason('RISK_PVM_DEATH', { zone: 'in' }), ...LAST_NOTES,
  ],
  risk: NO_FIGURE,
};
const riskOfOne = (gp, designated) => ({ loss: gp, basis: 'price', to: null, plus: null, keepValue: gp, limitValue: gp, kept: true, designated, assumed: false, traded: true, alwaysLost: false });
const keptEntry = (place, ownedId, name, gp, designated) => ({ place, ownedId, name, loss: gp, basis: 'price', to: null, keepValue: gp, designated });
const KEPT_ON = {
  ...KEPT,
  variantReason: reason('VARIANT_DEFAULT', { filled: 1, listed: 2 }),
  slots: slotsWith(
    wornSlot('Dragon mace', DRAGON_MACE, { risk: riskOfOne(29350, true) }, [reason('RISK_KEPT', { kept: 3 }), reason('RISK_LOSS_PRICE', { gp: 29350 })]),
    emptySlot({ why: 'riskLimit', limit: LIMIT }, { skipped: [{ ref: TORSO, reason: reason('SKIP_RISK_GONE', { item: 'Fighter torso' }) }] }),
  ),
  special: [{ ...SPECIAL, risk: riskOfOne(17776, false), reasons: [reason('RISK_KEPT_FREE', { kept: 3, also: true }), reason('RISK_LOSS_PRICE', { gp: 17776 })] }],
  inventories: [{ ...PACKED, risk: { total: 0, notes: [] } }],
  notes: [
    reason('RISK_MODE', { kept: 3, limit: LIMIT }), reason('RISK_KEPT_RULE', { setting: 3 }), reason('RISK_TOTAL', { gp: 0, kept: 3 }), reason('RISK_EXCLUDES'), reason('RISK_CHECK_GAME'), reason('RISK_SKULL'),
    reason('RISK_PVM_DEATH', { zone: 'in' }), ...LAST_NOTES,
  ],
  risk: {
    ...NO_FIGURE, on: true, active: true, why: null, total: 0,
    keptItems: [keptEntry('weapon', DRAGON_MACE, 'Dragon mace', 29350, true), keptEntry('special', DRAGON_DAGGER_P, 'Dragon dagger(p)', 17776, false)],
  },
};

describe('wildernessSetup: held back while GearScape cannot check what would be lost', () => {
  const small = (options, more) => {
    const act = syntheticActivity(TABLE);
    const ctx = { ...holding(held([DRAGON_MACE, FIGHTER_TORSO, DRAGON_DAGGER_P])), ...more };
    const call = options === null ? callFor(act, act.variants[0]) : withRisk(callFor(act, act.variants[0], { zone: 'in', wilderness: true }), options);
    const result = buildSetup(ctx, call, 'bank');
    expect(checkSetup(result, ctx, call)).toEqual([]);
    return result;
  };

  it('rule on, no prices: no slot is filled, and the reason is the true one', () => {
    for (const why of REASONS) {
      const ctx = unpriced('mid', why);
      const { call, result, problems } = setupOf(VETION, 'Melee', ctx);

      expect(problems, why).toEqual([]);
      expect(result, why).toEqual({
        activityId: 'boss:vetion', variantId: call.variant.id, mode: 'bank',
        context: { onTask: false, taskName: null, bankKnown: true, bankAt: BANK_TIME, bankSource: 'exporter' },
        variantReason: null, slots: {}, special: [], loadouts: [], inventories: [], required: [], checklist: null, blockers: [],
        // Where it is and what a death there does are true whatever is worn. What is kept, what is lost for
        // good and what wearing an item asks for speak of a setup, and there is none.
        notes: [
          reason('WILDERNESS_BOSS', { zone: 'in', minLevel: 35, maxLevel: 40 }, WILDERNESS_SOURCE),
          reason('RISK_CHECK_GAME'),
          reason('RISK_PVM_DEATH', { zone: 'in' }),
          reason('BANK_AGE', { source: 'exporter', at: BANK_TIME }),
        ],
        // The switch is drawn from this.
        risk: { ...NO_FIGURE, on: true },
        withheld: { code: 'no-price-check', why },
      });
    }
  });

  it('an empty price set counts as none, and a missing death table changes nothing of it', () => {
    const expected = setupOf(VETION, 'Melee', unpriced('mid', 'not-downloaded')).result;
    for (const given of [{}, undefined]) {
      const { result, problems } = setupOf(VETION, 'Melee', { ...ofBank('mid'), prices: given });
      expect(problems, JSON.stringify(given)).toEqual([]);
      expect(result, JSON.stringify(given)).toEqual(expected);
    }
    // The app ships the table: its absence is a fault, never a sentence, and the setup is held back all the same.
    const { result, problems } = setupOf(VETION, 'Melee', ofBank('mid', { prices: null, deathIndex: null }));
    expect(result).toEqual(expected);
    expect(problems).toEqual([expect.stringMatching(/^risk table: /)]);
  });

  it('rule off: as before', () => {
    for (const why of [undefined, 'not-downloaded']) expect(small({ on: false }, { prices: null, ...(why === undefined ? {} : { noPricesWhy: why }) }), String(why)).toEqual(KEPT_OFF);
    // Where the prices are withheld only the words about them differ.
    const notes = KEPT_OFF.notes.map((entry) => (entry.code === 'RISK_NO_PRICES' ? reason('RISK_NO_PRICES', { withheld: true }) : entry));
    for (const why of ['hardcore', 'unknown']) expect(small({ on: false }, { prices: null, noPricesWhy: why }), why).toEqual({ ...KEPT_OFF, notes });
  });

  it('outside the Wilderness: as before', () => {
    expect(small(null, { prices: null })).toEqual(KEPT);
    expect(small(null, {})).toEqual(KEPT);
  });

  it('with prices: as before, and the field that says a setup is held back is not there', () => {
    const result = small({}, {});
    expect(result).toEqual(KEPT_ON);
    expect(Object.keys(result)).toEqual(['activityId', 'variantId', 'mode', 'context', 'variantReason', 'slots', 'special', 'loadouts', 'inventories', 'required', 'checklist', 'blockers', 'notes', 'risk']);
  });

  it('rule off: that there are no prices is said as a download that is missing only where it is one', () => {
    const saidFor = (why) => {
      const { result, problems } = setupOf(VETION, 'Melee', unpriced('mid', why), { on: false });
      expect(problems, why).toEqual([]);
      const [entry, ...more] = noted(result, 'RISK_NO_PRICES');
      expect(more, why).toEqual([]);
      return reasonSentence(entry);
    };
    expect(saidFor('not-downloaded')).toBe('Prices are not downloaded, so this setup could not be picked for risk. It is the setup GearScape picks anywhere else.');
    for (const why of ['hardcore', 'unknown']) {
      expect(saidFor(why), why).toBe('There are no prices for this character, so this setup could not be picked for risk. It is the setup GearScape picks anywhere else.');
      expect(saidFor(why), why).not.toMatch(/connection|download|main save|market/i);
    }
  });

  it('the switch stays, and turned off it gives the setup', () => {
    const ctx = unpriced('mid', 'hardcore');
    const on = setupOf(VETION, 'Melee', ctx).result;
    const off = setupOf(VETION, 'Melee', ctx, { on: false }).result;

    expect(on.risk).toMatchObject({ on: true, active: false, why: 'noPrices' });
    expect(off.risk).toMatchObject({ on: false, active: false, why: 'noPrices' });
    expect(off).not.toHaveProperty('withheld');
    expect(off.slots.body.pick).toMatchObject({ ownedId: FIGHTER_TORSO });
    // It is the setup of a call without the rule: the same picks as anywhere else.
    const act = wildernessActivity(VETION);
    const plain = buildSetup(ctx, callFor(act, variantNamed(act, 'Melee')), 'bank');
    for (const slot of WORN_SLOTS) expect(off.slots[slot].pick?.ownedId, slot).toBe(plain.slots[slot].pick?.ownedId);
  });

  it('a bank that is not known is said first, and the list of the wiki stays', () => {
    const noBank = { ...contextFor(accountWith({})), prices: null, noPricesWhy: 'unknown' };
    const first = setupOf(VETION, 'Melee', noBank);
    expect(first.problems).toEqual([]);
    expect(first.result).not.toHaveProperty('withheld');
    expect(codes(first.result.blockers)).toEqual(['BANK_UNKNOWN']);
    expect(first.result.risk.why).toBe('bankUnknown');
    expect(first.result.loadouts.length).toBeGreaterThan(0);

    // GearScape picks nothing there: the list is the wiki's, with its loadout and its inventories.
    const wiki = setupOf(VETION, 'Melee', unpriced('mid', 'unknown'), {}, 'recommended');
    expect(wiki.problems).toEqual([]);
    expect(wiki.result).not.toHaveProperty('withheld');
    expect(Object.keys(wiki.result.slots)).toEqual(Object.keys(wiki.call.variant.gear.slots));
    expect(wiki.result.inventories).toHaveLength(2);
    expect(wiki.result.loadouts).toHaveLength(1);

    // So are the other inventories of the page below it, in both cases: as many as with prices.
    let below = 0;
    for (const [title, act] of PLACES) {
      const call = withRisk(callFor(act, act.variants[0]));
      for (const [ctx, mode] of [[unpriced('mid', 'unknown'), 'recommended'], [noBank, 'bank']]) {
        const shown = otherInventories(ctx, call, mode);
        expect(shown.length, title).toBe(otherInventories({ ...ctx, prices: prices() }, call, mode).length);
        expect(checkOtherInventories(shown, ctx, call, mode), title).toEqual([]);
        below += shown.length;
      }
    }
    expect(below).toBeGreaterThan(0);
  });

  it('Recommended has the same lists without prices, but opens as with a bank that is not known: on the table the wiki has first, with no word of a fit', () => {
    const act = wildernessActivity(KING_BLACK_DRAGON);
    const ctx = unpriced('mid', 'unknown');
    const [on, off] = [true, false].map((state) => withRisk(callFor(act, null), { on: state }));
    const opensOn = (given, call) => {
      const { variantId, by } = defaultVariantId(act, summariseVariants(given, call), given.account, { mode: 'recommended' });
      expect(by).toBe('default');
      return act.variants.find((variant) => variant.id === variantId).label;
    };
    // The counts of the bank order the tables. Where the setups are held back there are none, for this mode as well.
    expect(opensOn(ofBank('mid'), on)).toBe('Crossbow & shield');
    expect(opensOn(ctx, off)).toBe('Crossbow & shield');
    expect(opensOn(ctx, on)).toBe('Melee');
    expect(opensOn(contextFor(accountWith({})), on)).toBe('Melee');

    const said = [];
    for (const variant of act.variants) {
      const [held, usual] = [on, off].map((call) => buildSetup(ctx, { ...call, variant }, 'recommended'));
      expect(checkSetup(held, ctx, { ...on, variant }), variant.label).toEqual([]);
      expect(held.variantReason, variant.label).toBeNull();
      if (usual.variantReason !== null) said.push([variant.label, usual.variantReason.code]);
      expect({ ...held, risk: { ...held.risk, on: false } }, variant.label).toEqual({ ...usual, variantReason: null });
    }
    expect(said).toEqual([['Crossbow & shield', 'VARIANT_DEFAULT']]);
  });

  it('nothing of it is anywhere else: no item of the bank in any setup, its strip or the inventories below it, at every Wilderness place of the fixtures', () => {
    let built = 0;
    for (const [title, act] of PLACES) {
      for (const bankName of ['early', 'mid', 'late', 'edge', 'skiller']) {
        const ctx = unpriced(bankName, 'unknown');
        const strip = summariseVariants(ctx, withRisk(callFor(act, null)));
        expect(strip.map((summary) => summary.id), title).toEqual(act.variants.map((variant) => variant.id));
        for (const summary of strip) expect(summary, title).toMatchObject({ coverage: null, filled: null, higher: null, listed: null, weapon: null });
        expect(heldIn(strip, bankName), title).toEqual([]);
        for (const variant of act.variants) {
          const call = withRisk(callFor(act, variant));
          const result = buildSetup(ctx, call, 'bank');
          const below = otherInventories(ctx, call, 'bank');
          const where = `${title} ${variant.label} ${bankName}`;
          expect(checkSetup(result, ctx, call), where).toEqual([]);
          expect(result.withheld, where).toEqual({ code: 'no-price-check', why: 'unknown' });
          expect(result.risk, where).toMatchObject({ on: true, why: 'noPrices' });
          expect(heldIn(result, bankName), where).toEqual([]);
          expect(below, where).toEqual([]);
          expect(checkOtherInventories(below, ctx, call, 'bank'), where).toEqual([]);
          built += 1;
        }
      }
    }
    // Five bosses and the King Black Dragon, and four skilling places, each with every setup of its page.
    expect(PLACES.map(([title]) => title)).toEqual([...WILDERNESS_GOLDEN, 'Hunter training', 'Pay-to-play Prayer training', 'Abyss/Strategies', "Chest (Rogues' Castle)/Strategies"]);
    expect(built).toBe(5 * PLACES.reduce((sum, [, act]) => sum + act.variants.length, 0));
    // The search finds what there is to find: the same setups with the switch off.
    for (const [title, act] of PLACES) {
      const call = withRisk(callFor(act, act.variants[0]), { on: false });
      expect(heldIn(buildSetup(unpriced('late', 'unknown'), call, 'bank'), 'late').length, title).toBeGreaterThan(0);
    }
  });

  it('a skilling place in the Wilderness is held back too, with the tool it would bring', () => {
    const act = skillingActivity('Hunter training');
    const [variant] = act.variants;
    const ctx = unpriced('skiller', 'hardcore');
    const on = withRisk(callFor(act, variant));
    const off = withRisk(callFor(act, variant), { on: false });

    expect(on.zone).toBe('in');
    // Without prices the rule of a skill lets every tool of the bank through (skillRulesOf()).
    expect(heldIn(buildSetup(ctx, off, 'bank'), 'skiller').length).toBeGreaterThan(0);
    const result = buildSetup(ctx, on, 'bank');
    expect(result).toMatchObject({ slots: {}, special: [], inventories: [], loadouts: [], checklist: null, withheld: { code: 'no-price-check', why: 'hardcore' } });
    expect(heldIn(result, 'skiller')).toEqual([]);
    // No note speaks of the items of a setup that is not there.
    expect(codes(result.notes)).toEqual(['WILDERNESS_BOSS', 'RISK_CHECK_GAME', 'RISK_PVM_DEATH', 'BANK_AGE']);
    expect(checkSetup(result, ctx, on)).toEqual([]);
  });

  it('a task Krystilia gave is held back at a boss outside the Wilderness as well, and the notes say nothing of picks', () => {
    const vorkath = activity('Vorkath/Strategies');
    const task = { name: 'Blue dragons', tier: 'boss', master: 'Krystilia', location: null, unknownName: null };
    // Its list names a Slayer helmet, which works on a task alone: the note on the task stands.
    const variant = variantNamed(vorkath, 'Melee');
    const ctx = unpriced('mid', 'unknown');
    const hers = withRisk(callFor(vorkath, variant, { onTask: true, taskName: 'Blue dragons', category: 'Blue dragons', task, wildernessTask: true }));
    expect(hers).toMatchObject({ zone: 'task', risk: { on: true } });
    const result = buildSetup(ctx, hers, 'bank');
    expect(result).toMatchObject({ slots: {}, special: [], inventories: [], loadouts: [], checklist: null, withheld: { code: 'no-price-check', why: 'unknown' } });
    expect(result.notes).toContainEqual(reason('WILDERNESS_TASK', { master: 'Krystilia' }));
    // "Task-only items are included" is said of picks; of a setup without any, only that it is a task.
    expect(noted(result, 'ON_TASK')).toEqual([reason('ON_TASK', { task: 'Blue dragons', mode: 'recommended' })]);
    expect(checkSetup(result, ctx, hers)).toEqual([]);

    // The same task from another master is done outside the Wilderness, and the setup is there.
    const his = withRisk(callFor(vorkath, variant, { onTask: true, taskName: 'Blue dragons', category: 'Blue dragons', task: { ...task, master: 'Duradel' } }));
    expect(his.risk).toBeNull();
    const usual = buildSetup(ctx, his, 'bank');
    expect(usual).not.toHaveProperty('withheld');
    expect(usual.slots.weapon.pick).not.toBeNull();
  });

  it('a Slayer task that is not known is said as that alone: nothing is left out of a setup that is not there', () => {
    // The list of the King Black Dragon names a Slayer helmet, which works on a task alone.
    const act = wildernessActivity(KING_BLACK_DRAGON);
    const ctx = unpriced('mid', 'hardcore');
    const [on, off] = [true, false].map((state) => withRisk(callFor(act, variantNamed(act, 'Melee'), { onTask: 'unknown' }), { on: state }));
    const result = buildSetup(ctx, on, 'bank');
    expect(result.withheld).toEqual({ code: 'no-price-check', why: 'hardcore' });
    expect(noted(result, 'ON_TASK_UNKNOWN')).toEqual([reason('ON_TASK_UNKNOWN', { mode: 'recommended' })]);
    expect(reasonSentence(noted(result, 'ON_TASK_UNKNOWN')[0])).toBe('Your Slayer task is not known.');
    expect(checkSetup(result, ctx, on)).toEqual([]);
    // With the switch off items are picked, and what is left out of them is said.
    expect(reasonSentence(noted(buildSetup(ctx, off, 'bank'), 'ON_TASK_UNKNOWN')[0])).toBe('Your Slayer task is not known, so task-only items are left out.');
  });

  it('a task of hers with items it asks for: what is missing, what to wear and what to carry is still said', () => {
    const of = (bankName, category) => {
      const [ctx, call] = [unpriced(bankName, 'unknown'), krystiliaCall(category)];
      const result = buildSetup(ctx, call, 'bank');
      expect(checkSetup(result, ctx, call), category).toEqual([]);
      expect(result, category).toMatchObject({ slots: {}, special: [], inventories: [], withheld: { why: 'unknown' } });
      return { result, withPrices: buildSetup(ofBank(bankName), call, 'bank') };
    };
    // The early bank holds nothing against the dust, and the setup is blocked for that as it is with prices.
    const missing = of('early', 'Dust Devils');
    expect(codes(missing.result.blockers)).toEqual(['MISSING_REQUIRED']);
    expect(missing.result.blockers).toEqual(missing.withPrices.blockers);
    // The mid bank does. No slot is worn that says it, so the note does, as where the bank is not known.
    expect(noted(of('mid', 'Dust Devils').result, 'REQUIRED_NOTE')).toHaveLength(1);
    // What the task asks the player to carry stands above the setup, and is no part of it.
    const carried = of('mid', 'Black Dragons');
    expect(carried.result.required).toHaveLength(1);
    expect(carried.result.required).toEqual(carried.withPrices.required);
  });

  it('no set tab is built for it, as for any call with a risk profile', () => {
    const act = wildernessActivity(VETION);
    const variant = variantNamed(act, 'Melee');
    const tab = { id: `${variant.id}+set:void`, kind: 'set', setId: 'void', baseId: variant.id, label: 'Melee: Void' };
    const call = { ...bossCall(VETION, 'Melee'), tab, tabs: [tab] };
    expect(() => buildSetup(ofBank('mid'), call, 'bank')).toThrow(RangeError);
    expect(() => buildSetup(unpriced('mid', 'unknown'), call, 'bank')).toThrow(RangeError);
  });

  it('checkSetup holds it: a setup held back shows nothing, says why, and stands nowhere else', () => {
    const ctx = unpriced('mid', 'unknown');
    const { call, result } = setupOf(VETION, 'Melee', ctx);
    const off = setupOf(VETION, 'Melee', ctx, { on: false });
    const faults = (more) => checkSetup({ ...result, ...more }, ctx, call);

    // Not said, or said with another reason.
    const { withheld, ...silent } = result;
    expect(checkSetup(silent, ctx, call)).toContainEqual(expect.stringMatching(/^withheld: /));
    expect(faults({ withheld: { code: 'no-price-check', why: 'not-downloaded' } })).toEqual([expect.stringMatching(/^withheld: /)]);
    // Said of a setup that is there, and of one whose bank is not known.
    expect(checkSetup({ ...off.result, withheld }, ctx, off.call)).toEqual([expect.stringMatching(/^withheld: /)]);
    expect(checkSetup({ ...off.result, withheld: null }, ctx, off.call)).toEqual([expect.stringMatching(/^withheld: /)]);
    // Something shown beside it: the parts of a setup that has them all.
    const whole = setupOf(KING_BLACK_DRAGON, 'Melee', unpriced('late', 'unknown'), { on: false }).result;
    const dragon = setupOf(KING_BLACK_DRAGON, 'Melee', unpriced('late', 'unknown'));
    for (const key of ['slots', 'special', 'inventories', 'loadouts']) {
      expect(Object.keys(whole[key]).length, key).toBeGreaterThan(0);
      expect(checkSetup({ ...dragon.result, [key]: whole[key] }, unpriced('late', 'unknown'), dragon.call), key).toContainEqual(expect.stringMatching(new RegExp(`^withheld: the setup is held back, and it shows ${key}$`)));
    }
    // And GearScape's default list, which stands where a page packs no inventory.
    const chest = skillingActivity("Chest (Rogues' Castle)/Strategies");
    const lootless = callFor(chest, variantNamed(chest, 'Best never lost'));
    const { checklist } = buildSetup(ctx, withRisk(lootless, { on: false }), 'bank');
    expect(checklist).not.toBeNull();
    const heldChest = buildSetup(ctx, withRisk(lootless), 'bank');
    expect(heldChest.checklist).toBeNull();
    expect(checkSetup({ ...heldChest, checklist }, ctx, withRisk(lootless))).toEqual([expect.stringMatching(/^withheld: .* it shows checklist$/)]);
    // The notes of a setup without prices that is shown.
    for (const code of ['RISK_NO_PRICES', 'RISK_KEPT_RULE', 'RISK_GONE_WORN']) {
      const [entry] = noted(off.result, code);
      expect(faults({ notes: [...result.notes, entry] }), code).toEqual([expect.stringMatching(new RegExp(`^risk 6: ${code}`))]);
    }
  });
});
