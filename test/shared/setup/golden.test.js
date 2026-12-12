// The golden pages of amendment 18.1: what the three banks of 18.2 wear on real wiki tables in
// bank mode, and what is said of the inventories the wiki shows next to them. Every number
// pinned here is worked out from the fixture in the comment beside it: the rows are those of
// the page as cut, the weights and the rank quality those of 8.2 (weapon 3; head, neck, cape,
// body, legs, hands, shield 1; feet, ring 0.75; ammo 0.5;
// q = 1 − 0.2·(row − 1) − 0.05·(tier − 1), a fill 0.05).
import { describe, expect, it } from 'vitest';
import { buildSetup, defaultVariantId, readinessVariantId, summariseVariants } from '../../../src/shared/setup/buildSetup.js';
import { orderVariants } from '../../../src/shared/setup/coverage.js';
import { WORN_SLOTS } from '../../../src/shared/setup/gearCell.js';
import { reason, reasonSentence } from '../../../src/shared/setup/reasons.js';
import {
  accountWith,
  activity,
  bank,
  callFor,
  conditionIndex,
  contextFor,
  index,
  setupFor,
  variantNamed,
} from './data.js';

const BANKS = ['early', 'mid', 'late'];
const EYE_OF_AYAK = 31113;
const DRAGON_DART = 11230;
const GUTHIX_PLATEBODY = 2669;
const MASORI_MASK_F = 27235;

const codes = (reasons) => reasons.map((entry) => entry.code);
// What a setup wears: per slot the name of the pick and its wiki row, null for a fill.
const worn = (result) => Object.fromEntries(WORN_SLOTS.map((slot) => {
  const { pick } = result.slots[slot];
  return [slot, pick === null ? null : [pick.name, pick.wikiRow]];
}));
const altsOf = (cells) => (cells ?? []).flatMap((cell) => cell.parts.flatMap((part) => part.tiers.flatMap((tier) => tier.alts)));
const tablesOf = (title) => activity(title).variants.filter((variant) => variant.kind === 'table');
const summariesFor = (title, account) => summariseVariants(contextFor(account), callFor(activity(title), null));
const ofBank = (name, extra = []) => accountWith({ bank: [...bank(name), ...extra] });
// The setup of one variant for an account, off task.
const setupOf = (title, variant, account, task = { onTask: false }) =>
  buildSetup(contextFor(account), callFor(activity(title), variant, task), 'bank');

describe('golden', () => {
  it('Vorkath mid bank picks Rune crossbow, Anti-dragon shield, Ruby bolts (e)', () => {
    const result = setupFor('Vorkath/Strategies', 'Ranged', 'mid');
    const { weapon, shield, ammo } = result.slots;

    // The weapon list is Dragon hunter crossbow, Toxic blowpipe, Bow of Faerdhinen, Armadyl
    // crossbow / Dragon crossbow, Rune crossbow, and the style is "Ranged (crossbow)". The bank
    // holds the blowpipe of row 2 and the crossbow of row 5; the label asks for a crossbow.
    expect(weapon.pick).toMatchObject({ name: 'Rune crossbow', wikiRow: 5, wikiTier: 1, rows: 5 });
    expect(weapon.reason).toEqual(reason('WIKI_RANK', { row: 5, of: 5, tier: 1, betterNotFound: ['Dragon hunter crossbow', 'Bow of Faerdhinen'] }));
    expect(weapon.skipped.map((entry) => entry.reason)).toEqual([
      reason('NOT_FOUND', { item: 'Dragon hunter crossbow' }),
      reason('SKIP_LABEL', { item: 'Toxic blowpipe', label: 'a crossbow' }),
      reason('NOT_FOUND', { item: 'Bow of Faerdhinen' }),
    ]);
    expect(weapon.alternative).toEqual({
      pick: expect.objectContaining({ name: 'Toxic blowpipe', wikiRow: 2, rows: 5 }),
      reason: reason('ALTERNATIVE', { item: 'Toxic blowpipe', kind: 'notLabel', row: 2, of: 5 }),
    });
    expect(codes(result.notes)).not.toContain('LABEL_MISMATCH');

    // The crossbow leaves a hand free: Dragonfire ward / Twisted buckler, then Anti-dragon shield.
    expect(shield.pick).toMatchObject({ name: 'Anti-dragon shield', wikiRow: 2, rows: 2 });
    expect(shield.reason).toEqual(reason('WIKI_RANK', { row: 2, of: 2, tier: 1, betterNotFound: ['Dragonfire ward', 'Twisted buckler'] }));

    // Bolts for a crossbow: row 1 is the pair of dragon bolts, row 2 "Ruby bolts (e) + Diamond bolts (e)".
    expect(ammo.pick).toMatchObject({ name: 'Ruby bolts (e)', wikiRow: 2, rows: 2 });
    expect(ammo.reason).toEqual(reason('AMMO_FOR_WEAPON', { weapon: 'Rune crossbow', row: 2, of: 2 }));
    expect(ammo.switches.map((entry) => [entry.ref.wikiName, entry.owned])).toEqual([['Diamond bolts (e)', true]]);
    // The bolts of row 2 with the crossbow of row 5: a Rune crossbow fires up to runite bolts.
    expect(ammo.warnings).toEqual([]);

    expect(worn(result)).toEqual({
      weapon: ['Rune crossbow', 5],
      shield: ['Anti-dragon shield', 2],
      // No helm of the list is found. Of the bank's helms that the setup can use, the Helm of
      // Neitiznot is the best by the ordered bonuses (see below).
      head: ['Helm of Neitiznot', null],
      cape: ["Ava's accumulator", 3],
      neck: ['Salve amulet(ei)', 1],
      ammo: ['Ruby bolts (e)', 2],
      body: ["Karil's leathertop", 4],
      legs: ["Karil's leatherskirt", 4],
      hands: ['Barrows gloves', 2],
      // Snakeskin boots: ranged attack 3. The plain Archers ring stands below the imbued one of row 2.
      feet: ['Snakeskin boots', null],
      ring: ['Archers ring', 2],
    });
    // 3·0.2 + head 0.05 + neck 1 + cape 0.6 + body 0.4 + legs 0.4 + shield 0.8 + hands 0.8
    // + ammo 0.5·0.8 + feet 0.75·0.05 + ring 0.75·0.75 (a lesser form counts a tier less) = 5.65 of 12.
    // The Helm of Neitiznot stands first by the comparison (no ranged penalty; the Proselyte
    // sallet has prayer 4 against its 3, and ranged attack −3). What is said of it is said of
    // the helms this setup can use: it has the highest defences of them, 127. The Slayer helmet
    // (i), task-only, and Dharok's helm (defences 187), a piece of a set, are found too and can
    // not be used here.
    expect(result.slots.head.reason).toEqual(reason('FILL_STAT', { basis: 'slotStat', metric: 'total defence bonus', value: 127 }));
    expect(reasonSentence(result.slots.head.reason)).toBe(
      "Not on the wiki's list for this setup. Highest total defence bonus among the items found in your synced bank that this setup can use (127).",
    );
    const helms = contextFor(ofBank('mid')).ownership.inSlot('head').map((id) => index().equipmentFor(id));
    expect(helms.map((helm) => helm.name)).toEqual(expect.arrayContaining(['Helm of Neitiznot', "Dharok's helm", 'Slayer helmet (i)', 'Proselyte sallet']));
    expect(result.slots.feet.reason).toEqual(reason('FILL_STAT', { basis: 'slotStat', metric: 'ranged attack', value: 3 }));
    expect(result.slots.ring.reason).toEqual(reason('LESSER_FORM', { other: 'Archers ring (i)', row: 2, of: 5, betterNotFound: ['Venator ring', 'Lightbearer'] }));
    const [summary, melee] = summariesFor('Vorkath/Strategies', ofBank('mid'));
    expect(summary).toMatchObject({ label: 'Ranged', filled: 9, listed: 11, isDefault: true, weapon: { name: 'Rune crossbow', wikiRow: 5 } });
    expect(summary.coverage).toBeCloseTo(5.65 / 12, 10);

    // "Melee" fills more of its lists. The Salve amulet(ei) counts as the Salve amulet (e) that
    // it lists in row 1 of its neck list (item-equivalents.json):
    //   weapon   no listed melee weapon; the whip fills             3 · 0.05
    //   shield   Dragon defender, row 2        0.8     head    Helm of Neitiznot, row 4    0.4
    //   cape     Fire cape, row 2              0.8     neck    Salve amulet(ei), row 1     1
    //   ammo     Holy blessing, row 2    0.5 · 0.8     body    Fighter torso, row 4        0.4
    //   legs     Verac's plateskirt, row 4     0.4     hands   Barrows gloves, row 2       0.8
    //   feet     Dragon boots, row 3    0.75 · 0.6
    //   ring     the plain Berserker ring, a tier below the imbued one of row 2     0.75 · 0.75
    // 6.1625 of 12 = 0.514 against 0.471. But its weapon is a fill, and "Ranged" holds a weapon
    // of its own list: a table with a found listed weapon comes before one without (8.2), so
    // "Ranged" with the Rune crossbow is the table that opens.
    expect(melee).toMatchObject({ label: 'Melee', filled: 10, listed: 11, isDefault: false, weapon: { name: 'Abyssal whip', wikiRow: null } });
    expect(melee.coverage).toBeCloseTo(6.1625 / 12, 10);
    expect(orderVariants([summary, melee].map((entry) => ({ ...entry }))).map((entry) => entry.label)).toEqual(['Ranged', 'Melee']);
    // The sentence does not say that "Ranged" fits the bank best, which "Melee" does by the
    // count of its slots: it says what put it first.
    expect(result.variantReason).toEqual(reason('VARIANT_DEFAULT', { filled: 9, listed: 11, weapon: 'Rune crossbow' }));
    expect(reasonSentence(result.variantReason)).toBe(
      "Shown first because Rune crossbow, a weapon the wiki lists for this setup, was found in your synced bank: 9 of 11 slots are filled from the wiki's list.",
    );
    const neck = setupFor('Vorkath/Strategies', 'Melee', 'mid').slots.neck;
    expect(neck.pick).toMatchObject({ name: 'Salve amulet(ei)', wikiRow: 1 });
    expect(neck.details).toContainEqual(reason('WIKI_EQUIVALENT', { ownedName: 'Salve amulet(ei)', wikiName: 'Salve amulet (e)' }));
  });

  it('Vorkath late bank decides the Void set', () => {
    const vorkath = activity('Vorkath/Strategies');
    const ranged = variantNamed(vorkath, 'Ranged');
    // The lists name a Void piece in each of the four slots of the set, all in row 1.
    for (const slot of ['head', 'body', 'legs', 'hands']) {
      const pieces = altsOf(ranged.gear.slots[slot].filter((cell) => cell.row === 1)).filter((alt) => alt.ref.itemIds.some((id) => conditionIndex().setOf(id) === 'void'));
      expect(pieces.length, slot).toBe(1);
    }

    // The late bank holds the set and the items written before it in the same four cells
    // (Masori mask, body and chaps (f), Zaryte vambraces). Without the set: weapon 3·1 (Dragon
    // hunter crossbow, row 1) + head 1 + neck 1 + cape 0.8 (Ava's assembler, row 2) + body 1
    // + legs 1 + shield 1 + hands 1 + ammo 0.5·1 + feet 0.75·0.8 (Pegasian boots, row 2)
    // + ring 0.75·1 = 11.65 of 12. With the set its four slots are row 1 as well: 11.65 of 12.
    // A tie leaves the set off.
    const late = setupFor('Vorkath/Strategies', 'Ranged', 'late');
    expect(worn(late)).toEqual({
      weapon: ['Dragon hunter crossbow', 1],
      shield: ['Dragonfire ward', 1],
      head: ['Masori mask (f)', 1],
      cape: ["Ava's assembler", 2],
      neck: ['Salve amulet(ei)', 1],
      ammo: ['Ruby dragon bolts (e)', 1],
      body: ['Masori body (f)', 1],
      legs: ['Masori chaps (f)', 1],
      hands: ['Zaryte vambraces', 1],
      feet: ['Pegasian boots', 2],
      ring: ['Venator ring', 1],
    });
    expect(codes(Object.values(late.slots).map((slot) => slot.reason))).not.toContain('SET_PIECE');
    const [summary] = summariesFor('Vorkath/Strategies', ofBank('late'));
    expect(summary).toMatchObject({ label: 'Ranged', filled: 11, listed: 11 });
    expect(summary.coverage).toBeCloseTo(11.65 / 12, 10);

    // Without the Masori mask (f) no helm of the list but the Void helm is found. Without the
    // set the head is a fill: 11.65 − 1 + 0.05 = 10.7 of 12. With it, 11.65 of 12: the set is worn.
    const noMask = accountWith({ bank: bank('late').filter((item) => item.id !== MASORI_MASK_F) });
    const withSet = setupOf('Vorkath/Strategies', ranged, noMask);
    const setPiece = reason('SET_PIECE', { set: 'Void Knight' });
    expect(worn(withSet)).toMatchObject({
      head: ['Void ranger helm', 1],
      body: ['Elite void top', 1],
      legs: ['Elite void robe', 1],
      hands: ['Void knight gloves', 1],
      weapon: ['Dragon hunter crossbow', 1],
    });
    for (const slot of ['head', 'body', 'legs', 'hands']) expect(withSet.slots[slot].reason, slot).toEqual(setPiece);
    const [withSetSummary] = summariesFor('Vorkath/Strategies', noMask);
    expect(withSetSummary.coverage).toBeCloseTo(11.65 / 12, 10);
    // The crystal armour of the bank is not worn here: the weapon is no crystal bow.
    expect(Object.values(withSet.slots).some((slot) => conditionIndex().setOf(slot.pick?.ownedId ?? 0) === 'crystal')).toBe(false);
  });

  it('Vorkath "Melee" — Torva full helm and Slayer helmet (i) are equal alternatives in row 1', () => {
    const melee = variantNamed(activity('Vorkath/Strategies'), 'Melee');
    expect(altsOf(melee.gear.slots.head.filter((cell) => cell.row === 1)).map((alt) => alt.ref.wikiName)).toEqual(['Torva full helm', 'Slayer helmet (i)']);
    const onTask = { onTask: true };

    // The late bank holds both: the one written first is worn, and the other is named as its equal.
    const late = setupFor('Vorkath/Strategies', 'Melee', 'late', onTask).slots.head;
    expect(late.pick).toMatchObject({ name: 'Torva full helm', wikiRow: 1, wikiTier: 1 });
    expect(late.reason).toEqual(reason('WIKI_TOP'));
    expect(late.details).toContainEqual(reason('WIKI_EQUAL_ALT', { others: ['Slayer helmet (i)'] }));

    // The mid bank holds the helmet alone. On task it is the wiki's first choice all the same.
    const mid = setupFor('Vorkath/Strategies', 'Melee', 'mid', onTask).slots.head;
    expect(mid.pick).toMatchObject({ name: 'Slayer helmet (i)', wikiRow: 1, wikiTier: 1 });
    expect(mid.reason).toEqual(reason('WIKI_TOP'));
    expect(mid.details).toContainEqual(reason('WIKI_EQUAL_ALT', { others: ['Torva full helm'] }));
    expect(mid.skipped.map((entry) => entry.reason)).toEqual([reason('NOT_FOUND', { item: 'Torva full helm' })]);

    // Off task: row 4, "Helm of Neitiznot / Barrows helm".
    const offTask = setupFor('Vorkath/Strategies', 'Melee', 'mid').slots.head;
    expect(offTask.pick).toMatchObject({ name: 'Helm of Neitiznot', wikiRow: 4 });
    expect(offTask.skipped.map((entry) => entry.reason.code)).toEqual(['NOT_FOUND', 'SKIP_NOT_ON_TASK', 'NOT_FOUND']);
  });

  it('Zulrah — the default variant is "Ranged"', () => {
    const summaries = summariesFor('Zulrah/Strategies', ofBank('mid'));
    const [first] = orderVariants(summaries);

    expect(first).toMatchObject({ label: 'Ranged', isDefault: true, weapon: { name: 'Toxic blowpipe', wikiRow: 1 } });
    // The tab lists ten slots (no shield). Off task, from the picks:
    //   weapon   Toxic blowpipe, row 1 ("Twisted bow / Toxic blowpipe")       3 · 1
    //   head     nothing listed is found (the helmet is task-only)            1 · 0.05
    //   neck     Amulet of fury, row 3                                        1 · 0.6
    //   cape     Ava's accumulator, row 3                                     1 · 0.6
    //   body     Karil's leathertop, row 4                                    1 · 0.4
    //   legs     Karil's leatherskirt, row 4                                  1 · 0.4
    //   hands    Barrows gloves, row 2                                        1 · 0.8
    //   ammo     a blowpipe takes none; the Holy blessing is not listed       0.5 · 0.05
    //   feet     no boots of the list                                         0.75 · 0.05
    //   ring     Ring of recoil, row 2                                        0.75 · 0.8
    // 6.5125 of 11 = 0.592. The amendment gives 0.61 (20.1), which comes out when a fill counts
    // nothing and the Amethyst arrows of ammo row 2 are counted for the blowpipe: 6.75 of 11.
    expect(worn(setupFor('Zulrah/Strategies', 'Ranged', 'mid'))).toEqual({
      weapon: ['Toxic blowpipe', 1],
      shield: null,
      // A fill: the best helm the setup can use, as on Vorkath "Ranged".
      head: ['Helm of Neitiznot', null],
      cape: ["Ava's accumulator", 3],
      neck: ['Amulet of fury', 3],
      ammo: ['Holy blessing', null],
      body: ["Karil's leathertop", 4],
      legs: ["Karil's leatherskirt", 4],
      hands: ['Barrows gloves', 2],
      feet: ['Snakeskin boots', null],
      ring: ['Ring of recoil', 2],
    });
    expect(first.filled).toBe(7);
    expect(first.listed).toBe(10);
    expect(first.coverage).toBeCloseTo(6.5125 / 11, 10);
    expect(first.coverage).toBeCloseTo(0.59, 2);
    expect(Math.abs(first.coverage - 0.61)).toBeLessThan(0.05);

    // The other tabs, for the order.
    const byLabel = Object.fromEntries(summaries.filter((summary) => summary.kind === 'table').map((summary) => [summary.label, summary]));
    // "Magic" (twelve slots) lists none of the bank's staves: weapon 3·0.05 (the trident fills)
    // + head 0.6 (Ahrim's hood, row 3) + neck 1 (Occult necklace) + cape 0.95 (the Saradomin cape,
    // a tier below the imbued god cape of row 1) + body 0.6 + legs 0.6 + shield 0.05 + hands 0.4
    // (Barrows gloves, row 4) + ammo 0.5·0.8 (Holy blessing for "God blessing", row 2) + feet
    // 0.75·0.05 + ring 0.75·0.8 = 5.3875 of 12.
    expect(byLabel.Magic.coverage).toBeCloseTo(5.3875 / 12, 10);
    // "Melee" (eleven slots, no shield) lists a Noxious halberd alone: weapon 3·0.05 + head 0.2
    // (Helm of Neitiznot, row 5) + neck 0.6 + cape 0.8 + body 0.4 + legs 0.05 + hands 0.8
    // + ammo 0.5·0.05 + feet 0.75·0.6 + ring 0.75·0.55 (the plain Berserker ring, a tier below the
    // imbued one of row 3) = 3.8875 of 11.
    expect(byLabel.Melee.coverage).toBeCloseTo(3.8875 / 11, 10);
    // "Magic (Diary kill)" (ten slots with a shield, no ammo: 11.5) names the Trident of the
    // Seas in row 3: weapon 3·0.6 + head 1 + neck 0.8 + cape 0.8 (a god cape, row 2) + body 1
    // + legs 1 + shield 0.05 + hands 0.8 + feet 0.75·0.05 + ring 0.75·0.8 = 7.8875 of 11.5 = 0.686.
    // It is the table the mid bank fits best, and it is a special-purpose tab: it comes after
    // the three tables the wiki wrote for everyone, whatever its coverage.
    expect(byLabel['Magic (Diary kill)']).toMatchObject({ special: true, isDefault: false, weapon: { name: 'Trident of the Seas (full)', wikiRow: 3 } });
    expect(byLabel['Magic (Diary kill)'].coverage).toBeCloseTo(7.8875 / 11.5, 10);
    expect(byLabel['Magic (Diary kill)'].coverage).toBeGreaterThan(first.coverage);
    expect(orderVariants(summaries).map((summary) => summary.label).slice(0, 4)).toEqual(['Ranged', 'Magic', 'Melee', 'Magic (Diary kill)']);
  });

  it('Zulrah — a bank that fits the diary table best still opens on a table for everyone (R1)', () => {
    // A Smoke battlestaff, a Serpentine helm, Ahrim's robes, a Tormented bracelet, Eternal
    // boots, an imbued god cape and an Amulet of fire: row 1 of eight lists of "Magic (Diary
    // kill)", and the staff is its first weapon. "Magic" lists the staff in row 4.
    const held = [11998, 12931, 4712, 4714, 19544, 13235, 21791, 34425];
    expect(held.map((id) => index().nameOf(id))).toEqual([
      'Smoke battlestaff', 'Serpentine helm', "Ahrim's robetop", "Ahrim's robeskirt", 'Tormented bracelet', 'Eternal boots',
      'Imbued Saradomin cape', 'Amulet of fire',
    ]);
    const account = accountWith({ bank: held.map((id) => ({ id, qty: 1 })) });
    const zulrah = activity('Zulrah/Strategies');
    const summaries = summariesFor('Zulrah/Strategies', account);
    const byLabel = Object.fromEntries(summaries.filter((summary) => summary.kind === 'table').map((summary) => [summary.label, summary]));

    // The diary table is covered far better than any other …
    expect(byLabel['Magic (Diary kill)']).toMatchObject({ special: true, filled: 8, listed: 10, weapon: { name: 'Smoke battlestaff', wikiRow: 1 } });
    expect(byLabel.Magic).toMatchObject({ special: false, partial: false, filled: 8, listed: 11, weapon: { name: 'Smoke battlestaff', wikiRow: 4 } });
    expect(byLabel['Magic (Diary kill)'].coverage).toBeGreaterThan(byLabel.Magic.coverage + 0.3);
    // … and is not the one shown first, nor the one the boss list judges gear by.
    expect(summaries.filter((summary) => summary.isDefault).map((summary) => summary.label)).toEqual(['Magic']);
    expect(defaultVariantId(zulrah, summaries, account)).toEqual({ variantId: byLabel.Magic.id, by: 'default' });
    expect(readinessVariantId(summaries)).toBe(byLabel.Magic.id);
    // It stays in the strip, with its mark, and opens when the account chooses it.
    expect(summaries.map((summary) => summary.label)).toContain('Magic (Diary kill)');
    const chosen = { ...account, manual: { ...account.manual, variantChoice: { [zulrah.id]: byLabel['Magic (Diary kill)'].id } } };
    expect(defaultVariantId(zulrah, summaries, chosen)).toEqual({ variantId: byLabel['Magic (Diary kill)'].id, by: 'user' });
    const diary = buildSetup(contextFor(chosen), callFor(zulrah, variantNamed(zulrah, 'Magic (Diary kill)')), 'bank');
    expect(diary.variantReason).toEqual(reason('VARIANT_USER'));
    expect(diary.slots.weapon.pick).toMatchObject({ name: 'Smoke battlestaff', wikiRow: 1 });
  });

  it('Zulrah "Melee" and Doom of Mokhaiotl "Melee Punish" — a melee setup is filled with a melee weapon', () => {
    const rangedFills = (result) => WORN_SLOTS
      .map((slot) => [slot, result.slots[slot].reason])
      .filter(([, why]) => why.code === 'FILL_STAT' && (why.params.cls === 'ranged' || String(why.params.metric).startsWith('ranged')))
      .map(([slot]) => slot);

    // Zulrah "Melee", row 1: "Noxious halberd + Eclipse atlatl (as a switch)". The halberd is
    // what is worn, so the setup is a melee one. The mid bank holds neither; of its melee
    // weapons the whip stands above the scimitar on 17 of the wiki's lists. Its blowpipe, the
    // best ranged weapon it holds, does not compete.
    const zulrah = setupFor('Zulrah/Strategies', 'Melee', 'mid');
    expect(variantNamed(activity('Zulrah/Strategies'), 'Melee').combatClass).toBe('melee');
    expect(zulrah.slots.weapon.pick).toMatchObject({ name: 'Abyssal whip', wikiRow: null });
    expect(zulrah.slots.weapon.reason).toEqual(reason('FILL_STAT', { basis: 'wikiOrder', other: 'Dragon scimitar', lists: 17 }));
    expect(zulrah.slots.weapon.details).toEqual([reason('OTHER_CANDIDATES', { items: ['Dragon scimitar', 'Dragon dagger'] })]);
    // The legs, the one worn slot whose list names nothing the bank holds, follow the class:
    // no "highest ranged attack" for Karil's leatherskirt.
    expect(zulrah.slots.legs.pick).toMatchObject({ name: 'Proselyte cuisse', wikiRow: null });
    expect(rangedFills(zulrah)).toEqual([]);
    // The late bank: its melee weapons compete, not the Bow of Faerdhinen.
    const late = setupFor('Zulrah/Strategies', 'Melee', 'late');
    expect(late.slots.weapon.reason).toMatchObject({ code: 'FILL_STAT' });
    expect(index().equipmentFor(late.slots.weapon.pick.ownedId).category).not.toBe('Bow');
    expect(rangedFills(late)).toEqual([]);

    // Doom of Mokhaiotl "Melee Punish" has a two-handed list without a row 1, and so no class
    // of its own; the label names it. Every slot but the weapon is unlisted and filled for melee.
    const punish = variantNamed(activity('Doom of Mokhaiotl/Strategies'), 'Melee Punish');
    expect(punish).toMatchObject({ tabLabel: 'Melee Punish', combatClass: null });
    const doom = setupFor('Doom of Mokhaiotl/Strategies', 'Melee Punish', 'mid');
    expect(doom.slots.weapon.pick).toMatchObject({ name: 'Abyssal whip', wikiRow: null });
    expect(doom.slots.body.pick).toMatchObject({ name: 'Fighter torso' });
    expect(doom.slots.ring.pick).toMatchObject({ name: 'Berserker ring' });
    expect(rangedFills(doom)).toEqual([]);
  });

  it("K'ril Tsutsaroth — the default variant is \"Melee\", 9 of 11 slots, the weapon is a FILL_STAT pick", () => {
    const title = "K'ril Tsutsaroth/Strategies";
    const summaries = summariesFor(title, ofBank('mid'));
    const [first] = orderVariants(summaries);

    expect(summaries.map((summary) => summary.label)).toEqual(['Ranged', 'Solo Melee', 'Melee Tank', 'Melee', 'Magic']);
    expect(first).toMatchObject({ label: 'Melee', isDefault: true, filled: 9, listed: 11, weapon: { name: 'Abyssal whip', wikiRow: null } });
    // The tab lists eleven slots. Off task, from the picks:
    //   weapon   none of Emberlight, Arclight, Osmumten's fang, Ghrazi rapier,
    //            Abyssal tentacle is found; the whip fills the slot                3 · 0.05
    //   head     Helm of Neitiznot, row 4          1 · 0.4     neck    Amulet of fury, row 4     1 · 0.4
    //   cape     Fire cape, row 2                  1 · 0.8     body    Fighter torso, row 2      1 · 0.8
    //   legs     Verac's plateskirt, row 3         1 · 0.6     shield  Dragon defender, row 2    1 · 0.8
    //   hands    Barrows gloves, row 2             1 · 0.8     feet    Dragon boots, row 3       0.75 · 0.6
    //   ammo     Unholy blessing is not found; the Holy blessing fills           0.5 · 0.05
    //   ring     the plain Berserker ring, a tier below the imbued one of row 3  0.75 · 0.55
    // 5.6375 of 12 = 0.4698. The amendment's 0.42 (8.2) came out when a fill counted nothing and the
    // ring was a fill: 5.05 of 12.
    const melee = setupFor(title, 'Melee', 'mid');
    expect(worn(melee)).toEqual({
      weapon: ['Abyssal whip', null],
      shield: ['Dragon defender', 2],
      head: ['Helm of Neitiznot', 4],
      cape: ['Fire cape', 2],
      neck: ['Amulet of fury', 4],
      ammo: ['Holy blessing', null],
      body: ['Fighter torso', 2],
      legs: ["Verac's plateskirt", 3],
      hands: ['Barrows gloves', 2],
      feet: ['Dragon boots', 3],
      ring: ['Berserker ring', 3],
    });
    expect(first.coverage).toBeCloseTo(5.6375 / 12, 10);
    expect(first.coverage).toBeCloseTo(0.47, 2);
    expect(Math.abs(first.coverage - 0.42)).toBeLessThan(0.06);
    expect(melee.slots.weapon.reason).toEqual(reason('FILL_STAT', { basis: 'wikiOrder', other: 'Dragon scimitar', lists: 17 }));
    expect(melee.variantReason).toEqual(reason('VARIANT_DEFAULT', { filled: 9, listed: 11 }));

    // No tab lists a main weapon the mid bank holds. "Ranged" lists the Toxic blowpipe for its
    // special attack: worn as the main weapon it is said to be that, and no fill "not on the
    // wiki's list" (R6).
    for (const variant of tablesOf(title)) {
      const { weapon } = setupOf(title, variant, ofBank('mid')).slots;
      expect(weapon.pick, variant.label).toMatchObject({ wikiRow: null });
      if (variant.label === 'Ranged') {
        expect(weapon.pick.name).toBe('Toxic blowpipe');
        expect(weapon.reason).toEqual(reason('SPECIAL_MAIN', { why: 'noneFound' }));
      } else {
        expect(weapon.reason.code, variant.label).toBe('FILL_STAT');
      }
    }
    expect(summaries.every((summary) => summary.weapon.wikiRow === null)).toBe(true);
  });

  it('Chambers of Xeric — the default variant is a whole setup for every bank', () => {
    const title = 'Chambers of Xeric/Strategies';
    const defaultOf = (bankName) => {
      const summaries = summariesFor(title, ofBank(bankName));
      const [first] = orderVariants(summaries);
      return { first, summaries };
    };
    // The page has three tabs with a whole setup (Melee, Ranged, Magic) and twelve tables that
    // list one weapon each, for one room of the raid ("Tekton", "Mage Vanguard", ...). A table
    // of one slot is covered in full as soon as its one weapon is found, and a whole setup never
    // is: such tables do not compete for the default.
    const tables = tablesOf(title);
    expect(tables.map((variant) => variant.label).slice(0, 3)).toEqual(['Melee', 'Ranged', 'Magic']);
    expect(tables.slice(3).map((variant) => Object.keys(variant.gear.slots).join())).toEqual(tables.slice(3).map(() => 'weapon'));

    // Early bank (rune gear): no item of any list is found, every slot is a fill or empty.
    // "Ranged": the Magic shortbow takes both hands, so the shield is not counted (11 of 12);
    // every other slot but the ring is a fill: (11 − 0.75) · 0.05 = 0.5125 of 11 = 0.0466.
    // "Melee" and "Magic": 12, less the ammunition and the ring: 10.75 · 0.05 of 12 = 0.0448.
    const early = defaultOf('early');
    expect(early.first).toMatchObject({ label: 'Ranged', partial: false, isDefault: true, filled: 0, listed: 10, weapon: { name: 'Magic shortbow', wikiRow: null } });
    expect(early.first.coverage).toBeCloseTo(0.5125 / 11, 10);
    // "Tekton" lists a weapon the bank lacks (a fill, 0.05) and comes after all three.
    expect(orderVariants(early.summaries).slice(0, 3).map((summary) => summary.label)).toEqual(['Ranged', 'Melee', 'Magic']);
    expect(Math.max(...early.summaries.filter((summary) => summary.partial).map((summary) => summary.coverage))).toBeGreaterThan(early.first.coverage);

    // Mid bank, "Melee": weapon Abyssal whip, row 5 (3 · 0.2) + shield Dragon defender, row 2
    // (0.8) + head Helm of Neitiznot, row 5 (0.2) + cape Fire cape, row 2 (0.8) + neck Amulet of
    // fury, row 3 (0.6) + body Fighter torso, row 2 (0.8) + hands Barrows gloves, row 2 (0.8)
    // + feet Dragon boots, row 4 (0.75 · 0.4) + ring the plain Berserker ring, a tier below the
    // imbued one of row 3 (0.75 · 0.55) + fills in legs (0.05) and ammo (0.5 · 0.05) = 5.3875 of 12.
    const mid = defaultOf('mid');
    expect(mid.first).toMatchObject({ label: 'Melee', partial: false, isDefault: true, filled: 9, listed: 11, weapon: { name: 'Abyssal whip', wikiRow: 5 } });
    expect(mid.first.coverage).toBeCloseTo(5.3875 / 12, 10);
    // "Mage Vanguard" lists the bank's trident in row 1: 1 of 1, and no default.
    expect(mid.summaries.find((summary) => summary.label === 'Mage Vanguard')).toMatchObject({ partial: true, filled: 1, listed: 1, coverage: 1, isDefault: false });
    expect(setupFor(title, 'Melee', 'mid').variantReason).toEqual(reason('VARIANT_DEFAULT', { filled: 9, listed: 11 }));
    expect(setupFor(title, 'Mage Vanguard', 'mid').variantReason).toBeNull();

    // Late bank, "Ranged": weapon Twisted bow, row 1 (3) + head, body, legs and hands row 1 (4)
    // + cape Ava's assembler, row 2 (0.8) + neck Necklace of anguish, row 2 (0.8) + ammo Dragon
    // arrow, row 2 (0.5 · 0.8) + feet Pegasian boots, row 2 (0.75 · 0.8) + ring Venator ring,
    // row 1 (0.75) = 10.35 of 11; the bow takes both hands.
    const late = defaultOf('late');
    expect(late.first).toMatchObject({ label: 'Ranged', partial: false, isDefault: true, filled: 10, listed: 10, weapon: { name: 'Twisted bow', wikiRow: 1 } });
    expect(late.first.coverage).toBeCloseTo(10.35 / 11, 10);
    expect(late.summaries.find((summary) => summary.label === 'Tekton')).toMatchObject({ partial: true, filled: 1, listed: 1, coverage: 1, isDefault: false });

    for (const { summaries } of [early, mid, late]) expect(summaries.filter((summary) => summary.isDefault)).toHaveLength(1);
  });

  it('Doom of Mokhaiotl — wrong-slot items are never picked', () => {
    const title = 'Doom of Mokhaiotl/Strategies';
    const variants = tablesOf(title);
    expect(variants).toHaveLength(3);
    // "clearing Demonic larvae" lists an Eye of Ayak, a staff, as a shield, next to two names
    // that are no items at all.
    const shields = altsOf(variantNamed(activity(title), 'Larvae').gear.slots.shield).map((alt) => alt.ref);
    expect(shields.map((ref) => [ref.wikiName, ref.kind, ref.slotOk])).toEqual([
      ['Eye of Ayak', 'item', false],
      ['Autocast', 'text', false],
      ['Powered staff', 'text', false],
    ]);

    // The late bank with an Eye of Ayak added: it is found, and worn in a hand at most.
    const accounts = [...BANKS.map((name) => ofBank(name)), ofBank('late', [{ id: EYE_OF_AYAK, qty: 1 }])];
    let picks = 0;
    for (const account of accounts) {
      for (const variant of variants) {
        const result = setupOf(title, variant, account);
        for (const slot of WORN_SLOTS) {
          const { pick } = result.slots[slot];
          if (pick === null) continue;
          expect(index().equipmentFor(pick.ownedId).slot, `${variant.label} ${slot}: ${pick.name}`).toBe(slot);
          picks += 1;
        }
        expect(result.slots.shield.pick?.ownedId, variant.label).not.toBe(EYE_OF_AYAK);
        expect(result.slots.shield.skipped.map((entry) => entry.ref.wikiName), variant.label).not.toContain('Eye of Ayak');
      }
    }
    expect(picks).toBeGreaterThan(60);
  });

  it('Inferno — the dart in the ammo list is never the ammunition', () => {
    const title = 'Inferno/Strategies';
    const darts = tablesOf(title).flatMap((variant) => altsOf(variant.gear.slots.ammo)).filter((alt) => alt.ref.wikiName.endsWith(' dart'));
    // "Blessing + Dragon dart": the dart is what a blowpipe is loaded with, and no ammunition.
    expect(darts.map((alt) => alt.ref.wikiName)).toEqual(['Dragon dart', 'Amethyst dart', 'Dragon dart', 'Amethyst dart']);
    expect(darts.every((alt) => alt.ref.kind === 'item' && alt.ref.slotOk === false)).toBe(true);

    const accounts = [...BANKS.map((name) => ofBank(name)), ofBank('mid', [{ id: DRAGON_DART, qty: 2000 }]), ofBank('late', [{ id: DRAGON_DART, qty: 2000 }])];
    for (const account of accounts) {
      for (const variant of tablesOf(title)) {
        const { ammo } = setupOf(title, variant, account).slots;
        if (ammo.pick !== null) expect(index().equipmentFor(ammo.pick.ownedId).slot, variant.label).toBe('ammo');
        expect(ammo.pick?.name ?? '', variant.label).not.toMatch(/ dart$/);
        expect(ammo.skipped.map((entry) => entry.ref.wikiName).join(), variant.label).not.toMatch(/ dart/);
      }
    }
    // The darts are the second part of their cell: where the first part is worn, they are a
    // switch. "Learner / First cape" wears the blowpipe of weapon row 1, which fires nothing
    // from the ammo slot, so the blessing of ammo row 1 is worn ("Seeking dragon arrow / Blessing").
    const switched = (account) => {
      const { weapon, ammo } = setupOf(title, tablesOf(title)[0], account).slots;
      expect(weapon.pick).toMatchObject({ name: 'Toxic blowpipe', wikiRow: 1 });
      expect(ammo.pick).toMatchObject({ name: "Rada's blessing 4", wikiRow: 1 });
      expect(ammo.skipped.map((entry) => entry.reason)).toEqual([reason('SKIP_AMMO_KIND', { item: 'Seeking dragon arrow', weapon: 'Toxic blowpipe' })]);
      return ammo.switches.map((entry) => [entry.ref.wikiName, entry.owned]);
    };
    expect(switched(ofBank('late'))).toEqual([['Dragon dart', false]]);
    expect(switched(ofBank('late', [{ id: DRAGON_DART, qty: 2000 }]))).toEqual([['Dragon dart', true]]);
  });

  it('Fortis Colosseum — MULTI_STYLE is noted and switches are listed', () => {
    const title = 'Fortis Colosseum/Strategies';
    for (const variant of tablesOf(title)) {
      expect(variant.multiStyle, variant.label).toBe(true);
      const result = setupOf(title, variant, ofBank('late'));

      expect(result.notes, variant.label).toContainEqual(reason('MULTI_STYLE'));
      const switches = Object.values(result.slots).flatMap((slot) => slot.switches);
      expect(switches.length, variant.label).toBeGreaterThan(0);
      for (const entry of switches) {
        expect(Object.keys(entry), variant.label).toEqual(['ref', 'owned']);
        expect(Object.keys(entry.ref), variant.label).toEqual(['wikiName', 'kind', 'id', 'image']);
      }
    }
    // The late bank holds raids gear of all three styles: some switch is found, and some is not.
    const all = tablesOf(title).flatMap((variant) => Object.values(setupOf(title, variant, ofBank('late')).slots).flatMap((slot) => slot.switches));
    expect(all.some((entry) => entry.owned)).toBe(true);
    expect(all.some((entry) => !entry.owned)).toBe(true);
  });

  it('Fortis Colosseum "Budget" — the blowpipe of a later part is the wiki\'s weapon, not a fill', () => {
    const title = 'Fortis Colosseum/Strategies';
    const budget = variantNamed(activity(title), 'Budget');
    // The one row of the weapon list: four parts, the blowpipe in the last.
    expect(budget.gear.slots.weapon.map((cell) => cell.parts.map((part) => part.tiers.map((tier) => tier.alts.map((alt) => alt.ref.wikiName))))).toEqual([[
      [["Osmumten's fang", 'Noxious halberd']],
      [['Bow of Faerdhinen']],
      [['Sanguinesti staff', 'Trident of the Swamp']],
      [['Venator bow', 'Toxic blowpipe']],
    ]]);

    // The mid bank holds the blowpipe and none of the others. It also holds a Magic shortbow
    // (i), which the list does not name and which was worn here before, as an estimate.
    const mid = setupFor(title, 'Budget', 'mid');
    const { weapon } = mid.slots;
    expect(weapon.pick).toMatchObject({ name: 'Toxic blowpipe', wikiRow: 1, wikiTier: 1, rows: 1 });
    expect(weapon.reason).toEqual(reason('WIKI_TOP'));
    expect(weapon.details).toContainEqual(reason('WIKI_EQUAL_ALT', { others: ['Venator bow'] }));
    expect(weapon.skipped.map((entry) => entry.reason)).toEqual([
      reason('NOT_FOUND', { item: "Osmumten's fang" }),
      reason('NOT_FOUND', { item: 'Noxious halberd' }),
      reason('NOT_FOUND', { item: 'Bow of Faerdhinen' }),
    ]);
    // The parts before it are the switches of the cell.
    expect(weapon.switches.map((entry) => [entry.ref.wikiName, entry.owned])).toEqual([["Osmumten's fang", false], ['Bow of Faerdhinen', false], ['Sanguinesti staff', false]]);
    // A blowpipe fires nothing from the ammo slot: the blessing "if using a toxic blowpipe" is
    // not found, the arrows "if using a venator bow" are no ammunition for it.
    expect(mid.slots.ammo.pick?.name ?? null).not.toBe('Amethyst arrow');
    expect(mid.slots.ammo.warnings).toEqual([]);
    expect(mid.slots.shield).toMatchObject({ pick: null, reason: reason('KEEP_EMPTY', { why: 'twoHanded', weapon: 'Toxic blowpipe' }) });

    // The late bank holds the fang of the first part: that is the weapon, and the blowpipe a switch.
    const late = setupFor(title, 'Budget', 'late').slots.weapon;
    expect(late.pick).toMatchObject({ name: "Osmumten's fang", wikiRow: 1 });
    expect(late.switches.map((entry) => entry.ref.wikiName)).toContain('Toxic blowpipe');
    // The early bank holds no weapon of any part: its best melee weapon fills the slot.
    const early = setupFor(title, 'Budget', 'early').slots.weapon;
    expect(early.pick).toMatchObject({ name: 'Rune scimitar', wikiRow: null });
    expect(early.reason.code).toBe('FILL_STAT');
  });

  it('One-defence pure — weapon, 2h and shield lists give no shield with a two-handed weapon', () => {
    const title = 'One-defence pure';
    const variants = tablesOf(title);
    expect(variants.filter((variant) => variant.gear.slots.twoHanded && variant.gear.slots.shield).length).toBeGreaterThan(0);

    let twoHanded = 0;
    let shielded = 0;
    for (const bankName of BANKS) {
      for (const variant of variants) {
        const { weapon, shield } = setupOf(title, variant, ofBank(bankName)).slots;
        const hands = weapon.pick === null ? null : index().equipmentFor(weapon.pick.ownedId).isTwoHanded;
        if (hands === true) {
          expect(shield, `${variant.label} (${bankName})`).toMatchObject({ pick: null, reason: reason('KEEP_EMPTY', { why: 'twoHanded', weapon: weapon.pick.name }) });
          twoHanded += 1;
        } else if (shield.pick !== null) {
          shielded += 1;
        }
      }
    }
    expect(twoHanded).toBeGreaterThan(0);
    expect(shielded).toBeGreaterThan(0);

    // "Melee" has Osmumten's fang in row 1 of `weapon` and the Scythe of Vitur in row 1 of `2h`.
    // The late bank holds both and none of the listed shields (Antler guard, Mooleta, Unholy
    // book / Book of War, Iron defender): the scythe is worn, and the fang is the alternative.
    const late = setupFor(title, 'Melee', 'late').slots;
    expect(late.weapon.pick).toMatchObject({ name: 'Scythe of Vitur', wikiRow: 1 });
    expect(late.weapon.details).toContainEqual(reason('TWO_HANDED_CHOICE', { other: "Osmumten's fang", rule: 'noShieldFound' }));
    expect(late.weapon.alternative.reason).toEqual(reason('ALTERNATIVE', { item: "Osmumten's fang", kind: 'oneHanded', row: 1, of: 4 }));
    expect(late.shield.pick).toBeNull();
    // The mid bank: the Dragon scimitar of row 4, no two-handed weapon of the list, and the Unholy book.
    const mid = setupFor(title, 'Melee', 'mid').slots;
    expect(mid.weapon.pick).toMatchObject({ name: 'Dragon scimitar', wikiRow: 4, wikiTier: 1 });
    expect(mid.shield.pick).toMatchObject({ name: 'Unholy book', wikiRow: 3 });
  });

  it('Free-to-play Melee training — a Rune god armour piece is picked through the group', () => {
    const title = 'Free-to-play Melee training';
    const [variant] = tablesOf(title);
    // Body row 1: "Rune chainbody / Rune god armour / Rune platebody". The group stands for the
    // platebodies of the six gods there; the early bank holds none of them.
    const row1 = altsOf(variant.gear.slots.body.filter((cell) => cell.row === 1));
    expect(row1.map((alt) => [alt.ref.wikiName, alt.ref.kind])).toEqual([['Rune chainbody', 'item'], ['Rune god armour', 'group'], ['Rune platebody', 'item']]);
    expect(row1[1].ref.itemIds).toContain(GUTHIX_PLATEBODY);
    expect(contextFor(ofBank('early')).ownership.find(row1[1].ref)).toBeNull();

    const plain = setupOf(title, variant, ofBank('early')).slots.body;
    expect(plain.pick).toMatchObject({ name: 'Rune platebody', wikiRow: 1 });

    const blessed = setupOf(title, variant, ofBank('early', [{ id: GUTHIX_PLATEBODY, qty: 1 }])).slots;
    expect(blessed.body.pick).toMatchObject({ ownedId: GUTHIX_PLATEBODY, itemId: GUTHIX_PLATEBODY, name: 'Guthix platebody', wikiRow: 1, wikiTier: 1 });
    expect(blessed.body.reason).toEqual(reason('WIKI_TOP'));
    expect(blessed.body.details).toEqual([
      reason('WIKI_EQUIVALENT', { ownedName: 'Guthix platebody', wikiName: 'Rune god armour' }),
      reason('WIKI_EQUAL_ALT', { others: ['Rune chainbody', 'Rune platebody'] }),
      reason('NOTE_WIKI', { text: '+1 Prayer bonus' }),
    ]);
    // In the head list the same name stands for the helms: a platebody is none of them.
    expect(blessed.head.pick).toMatchObject({ name: 'Rune full helm', wikiRow: 1 });
    expect(blessed.head.skipped.map((entry) => entry.reason)).toEqual([reason('NOT_FOUND', { item: 'Rune god armour' })]);
  });

  it('Vorkath — the inventory pairs through the style and its placeholders are class cells', () => {
    const vorkath = activity('Vorkath/Strategies');
    const [ranged, melee, blowpipe] = vorkath.variants;
    // The gear table stands in the tab "Ranged" and has the style "Ranged (crossbow)". The
    // inventories stand in a tabber of their own, whose tabs are named like the styles.
    expect(ranged).toMatchObject({ id: 'Vorkath/Strategies#g0', tabLabel: 'Ranged', style: 'Ranged (crossbow)' });
    expect(vorkath.variants.map((variant) => variant.inventories.map((inventory) => inventory.label))).toEqual([['Ranged (crossbow)'], ['Melee'], ['Ranged (blowpipe)']]);
    expect(blowpipe).toMatchObject({ kind: 'example', gear: null });
    expect(new Set([ranged, melee, blowpipe].map((variant) => variant.inventories[0])).size).toBe(3);

    const [inventory, ...others] = setupFor('Vorkath/Strategies', 'Ranged', 'mid').inventories;
    expect(others).toEqual([]);
    expect(inventory).toMatchObject({ label: 'Ranged (crossbow)', source: 'wiki', annotated: true });
    // Slots 6 to 8 are {{Cheap prayer}} and slots 10 to 14 {{Cheap food}}.
    const classCells = (shown) => shown.cells.map((cell, i) => (cell.cls === null ? null : [i + 1, cell.raw, cell.cls, cell.status])).filter(Boolean);
    expect(classCells(inventory)).toEqual([
      [6, '{{Cheap prayer}}', 'prayerRestore', 'placeholder'],
      [7, '{{Cheap prayer}}', 'prayerRestore', 'placeholder'],
      [8, '{{Cheap prayer}}', 'prayerRestore', 'placeholder'],
      [10, '{{Cheap food}}', 'food', 'placeholder'],
      [11, '{{Cheap food}}', 'food', 'placeholder'],
      [12, '{{Cheap food}}', 'food', 'placeholder'],
      [13, '{{Cheap food}}', 'food', 'placeholder'],
      [14, '{{Cheap food}}', 'food', 'placeholder'],
    ]);
    // Three prayer cells and five food cells: the mid bank holds 10 Super restore(4) and 200 sharks.
    expect(inventory.cells[5]).toMatchObject({ need: 3, have: 10, reason: reason('INV_PLACEHOLDER', { clsText: 'a prayer restore', chosen: 'Super restore' }) });
    expect(inventory.cells[9]).toMatchObject({ need: 5, have: 200, reason: reason('INV_PLACEHOLDER', { clsText: 'any good food', chosen: 'Shark' }) });
    // The early bank: 6 Prayer potion(3), and 60 swordfish, which stand before its lobsters.
    const early = setupFor('Vorkath/Strategies', 'Ranged', 'early').inventories[0];
    expect(early.cells[5]).toMatchObject({ have: 6, chosen: { wikiName: 'Prayer potion' } });
    expect(early.cells[9]).toMatchObject({ have: 60, chosen: { wikiName: 'Swordfish' } });
    // The late bank: 150 Super restore(4), and 300 manta rays before its 400 anglerfish.
    const late = setupFor('Vorkath/Strategies', 'Ranged', 'late').inventories[0];
    expect(late.cells[5]).toMatchObject({ have: 150, chosen: { wikiName: 'Super restore' } });
    expect(late.cells[9]).toMatchObject({ have: 300, chosen: { wikiName: 'Manta ray' } });
    // Recommended reads a placeholder in the same way.
    expect(classCells(setupFor('Vorkath/Strategies', 'Ranged', 'mid', { mode: 'recommended' }).inventories[0])).toEqual(classCells(inventory));
  });

  it('Zulrah — table variants have no inventory, the five loadouts have one', () => {
    const zulrah = activity('Zulrah/Strategies');
    const tables = tablesOf('Zulrah/Strategies');
    const examples = zulrah.variants.filter((variant) => variant.kind === 'example');
    expect([tables.length, examples.length]).toEqual([4, 5]);
    const ctx = contextFor(ofBank('late'));

    for (const mode of ['bank', 'recommended']) {
      // The page has no {{Inventory}} at all: a gear table has nothing packed next to it.
      for (const variant of tables) {
        const result = buildSetup(ctx, callFor(zulrah, variant), mode);
        expect(result.inventories, `${variant.label} ${mode}`).toEqual([]);
        expect(result.loadouts, `${variant.label} ${mode}`).toEqual([]);
      }
      // Each {{Loadout}} is an example with what it wears, what it packs and its runes.
      const shown = examples.map((variant) => buildSetup(ctx, callFor(zulrah, variant), mode));
      for (const result of shown) {
        expect(result.slots, `${result.variantId} ${mode}`).toEqual({});
        expect(result.loadouts, `${result.variantId} ${mode}`).toHaveLength(1);
        expect(result.inventories, `${result.variantId} ${mode}`).toHaveLength(1);
        expect(result.inventories[0], `${result.variantId} ${mode}`).toMatchObject({ label: result.loadouts[0].label, source: 'wiki', annotated: true });
        expect(result.inventories[0].cells, `${result.variantId} ${mode}`).toHaveLength(28);
        expect(result.loadouts[0].source, `${result.variantId} ${mode}`).toBe('Loadout');
      }
      // The loadouts name 3, 2, 2, 4 and 4 runes; a fourth rune asks for the divine pouch,
      // which the late bank holds.
      expect(shown.map((result) => result.inventories[0].runePouch.runes.length), mode).toEqual([3, 2, 2, 4, 4]);
      expect(shown.map((result) => result.inventories[0].runePouch.pouchFound), mode).toEqual(['divine', 'divine', 'divine', 'divine', 'divine']);
    }
    // The variant is named by its tab, the loadout by its own name.
    expect(examples[3].label).toBe('Ranged Only');
    expect(buildSetup(ctx, callFor(zulrah, examples[3]), 'bank').loadouts[0].label).toBe('Zulrah (ranged)');
  });

  it("Yama — every variant's inventories are annotated without loss", () => {
    const yama = activity('Yama/Strategies');
    // Thirteen inventories for three tables: one that the two tables of the tab "Melee" share,
    // none for "Mage", one with each of the eleven example loadouts, and one that fits nothing.
    expect(yama.variants.map((variant) => variant.inventories.length)).toEqual([1, 1, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1]);
    expect(yama.variants[0].inventories[0]).toBe(yama.variants[1].inventories[0]);
    expect(new Set(yama.variants.flatMap((variant) => variant.inventories)).size + yama.extras.length).toBe(13);

    let cells = 0;
    for (const bankName of BANKS) {
      const ctx = contextFor(ofBank(bankName));
      for (const variant of yama.variants) {
        for (const mode of ['bank', 'recommended']) {
          const result = buildSetup(ctx, callFor(yama, variant), mode);
          const where = `${variant.id} (${bankName}, ${mode})`;
          expect(result.inventories, where).toHaveLength(variant.inventories.length);

          result.inventories.forEach((inventory, i) => {
            const grid = variant.inventories[i];
            const written = [...grid.cells, ...grid.overflow].filter(Boolean);
            const shown = [...inventory.cells, ...inventory.overflow].filter(Boolean);
            expect(inventory, where).toMatchObject({ label: grid.label, annotated: true, why: null });
            // The 28 slots as the wiki packed them, empty slots included.
            expect(inventory.cells, where).toHaveLength(28);
            expect(inventory.cells.map((cell) => cell?.raw ?? null), where).toEqual(grid.cells.map((cell) => cell?.raw ?? null));
            expect(inventory.overflow.map((cell) => cell.raw), where).toEqual(grid.overflow.map((cell) => cell.raw));
            // Every cell has its answer, and the lines count each cell once: a stack by its amount.
            for (const cell of shown) expect(cell.status !== null && cell.reason !== null, `${where}: ${cell.raw}`).toBe(true);
            // What fills the cells the wiki's items leave has a line of its own, which counts nothing.
            const lines = inventory.lines.filter((line) => line.fills !== true);
            expect(inventory.lines.filter((line) => line.fills === true).every((line) => mode === 'bank' && line.need === null && line.have === null), where).toBe(true);
            const carried = mode === 'bank' ? lines.filter((line) => !shown.some((cell) => cell.ref?.wikiName === line.ref?.wikiName && cell.clsText === line.clsText)).length : 0;
            const counted = lines.reduce((sum, line) => sum + line.need, 0) - carried;
            expect(counted, where).toBe(written.reduce((sum, cell) => sum + (cell.qty ?? 1), 0));
            cells += shown.length;
          });
        }
      }
    }
    // Thirteen inventories of 20 to 28 packed slots, three banks, two modes.
    expect(cells).toBeGreaterThan(13 * 20 * 3 * 2);
  });
});
