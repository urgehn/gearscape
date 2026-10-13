// The invariants of amendment 18.3 and 8.3 step 10 for bank mode: whatever the page, the
// variant, the bank and the task, a setup breaks none of them. checkSetup() is the check the
// app runs on itself; here it runs over every gear table of the golden pages, and each rule
// is shown to bite on a setup that was tampered with.
//
// No golden page lists a Black mask, a Dharok's piece or a tier-5 Shayzien piece, and none of
// the three banks of the amendment holds a broken item. The fourth bank, `edge`, and one table
// written by hand cover what would otherwise pass without having been tried.
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { buildSetup, checkSetup, summariseVariants } from '../../../src/shared/setup/buildSetup.js';
import { setStatus } from '../../../src/shared/setup/conditions.js';
import { WORN_SLOTS } from '../../../src/shared/setup/gearCell.js';
import { reason } from '../../../src/shared/setup/reasons.js';
import {
  GOLDEN,
  accountWith,
  activity,
  bank,
  callFor,
  conditionIndex,
  contextFor,
  index,
  syntheticActivity,
  variantNamed,
} from './data.js';

const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../src');
const BANKS = ['early', 'mid', 'late', 'edge'];
const TASK_STATES = [true, false, 'unknown'];

const BLACK_MASK_I = 11774;
const DHAROKS_HELM = 4716;
const DHAROKS_PLATEBODY_BROKEN = 4896;
const KARILS_LEATHERTOP_BROKEN = 4944;
const ELITE_VOID_TOP_BROKEN = 33480;
const SHAYZIEN_HELM_5 = 13379;
const SHAYZIEN_GREAVES_5 = 13380;
const SHAYZIEN_BODY_5 = 13381;
const ABYSSAL_WHIP = 4151;
const RUNE_KITESHIELD = 1201;

const contexts = new Map();
const contextOf = (bankName) => {
  if (!contexts.has(bankName)) contexts.set(bankName, contextFor(accountWith({ bank: bank(bankName) })));
  return contexts.get(bankName);
};
const taskOf = (anActivity, onTask) => ({ onTask, taskName: onTask === true ? anActivity.title : null });

// Every setup of one activity's gear tables: each bank, each state of the task.
// → [{ ctx, call, result, where }]
const built = new Map();
function setupsOf(anActivity, key = anActivity.id, banks = BANKS) {
  if (!built.has(key)) {
    const setups = [];
    for (const bankName of banks) {
      const ctx = contextOf(bankName);
      for (const onTask of TASK_STATES) {
        const task = taskOf(anActivity, onTask);
        const summaries = summariseVariants(ctx, callFor(anActivity, null, task));
        for (const variant of anActivity.variants.filter((entry) => entry.kind === 'table')) {
          const call = { ...callFor(anActivity, variant, task), summaries };
          setups.push({ ctx, call, result: buildSetup(ctx, call, 'bank'), where: `${variant.id}, ${bankName} bank, onTask ${onTask}` });
        }
      }
    }
    built.set(key, setups);
  }
  return built.get(key);
}
const goldenSetups = () => GOLDEN.flatMap((title) => setupsOf(activity(title)));
const picksOf = (result) => WORN_SLOTS.map((slot) => [slot, result.slots[slot].pick]).filter(([, pick]) => pick !== null);
const skippedOf = (slot) => slot.skipped.map((entry) => [entry.ref.wikiName, entry.reason.code]);

// The table of D35: what the golden pages do not list, for the edge bank.
const edgeTable = () => syntheticActivity({
  head: ['Black mask (i) / Shayzien helm (5)', "Dharok's helm"],
  body: ["Dharok's platebody", 'Shayzien body (5)', "Karil's leathertop", 'Elite void top'],
  legs: ['Shayzien greaves (5)'],
});
// The same with the Void top first, so that its reason is among the three a slot keeps.
const voidFirst = () => syntheticActivity({ body: ['Elite void top', "Karil's leathertop"] });

describe('invariants', () => {
  for (const title of GOLDEN) {
    it(`checkSetup finds nothing on ${title}`, () => {
      const anActivity = activity(title);
      const tables = anActivity.variants.filter((variant) => variant.kind === 'table');
      const setups = setupsOf(anActivity);

      expect(setups).toHaveLength(tables.length * BANKS.length * TASK_STATES.length);
      for (const { ctx, call, result, where } of setups) {
        expect(checkSetup(result, ctx, call), where).toEqual([]);
        expect(Object.keys(result.slots), where).toEqual([...WORN_SLOTS]);
      }
    });
  }

  it('a Slayer helmet or Black mask is picked only on task', () => {
    let onTask = 0;
    for (const { result, where } of goldenSetups()) {
      for (const [slot, pick] of picksOf(result)) {
        if (!conditionIndex().isTaskHeadgear(pick.ownedId)) continue;
        expect(result.context.onTask, `${where}, ${slot}`).toBe(true);
        expect(slot, where).toBe('head');
        onTask += 1;
      }
    }
    // The mid and late banks hold the helmet, and many tables list it: it is worn where it may be.
    expect(onTask).toBeGreaterThan(20);
  });

  it('a set piece only with its set', () => {
    // → how many pieces of each set the setups wear, after checking each piece.
    const count = (setups) => {
      const worn = { void: 0, crystal: 0, dharok: 0, shayzien5: 0 };
      for (const { ctx, call, result, where } of setups) {
        for (const [slot, pick] of picksOf(result)) {
          const setId = conditionIndex().setOf(pick.ownedId);
          if (setId === null) continue;
          const status = setStatus(conditionIndex().sets[setId], ctx.ownership, call.variant.combatClass);
          expect(status.complete, `${where}, ${slot}: ${pick.name}`).toBe(true);
          // Worn as a set: by its own reason, and never to fill a slot.
          expect(result.slots[slot].reason.code, `${where}, ${slot}: ${pick.name}`).toBe('SET_PIECE');
          worn[setId] += 1;
        }
      }
      return worn;
    };

    // The late bank holds the Void and the crystal set, and next to them the items every table
    // ranks as high or higher (Masori armour, Zaryte vambraces, the Twisted bow): on the golden
    // pages no set is worn by any of the four banks. The mid bank's Dharok set and the edge
    // bank's Shayzien pieces are listed by no golden page.
    expect(count(goldenSetups())).toEqual({ void: 0, crystal: 0, dharok: 0, shayzien5: 0 });

    // Without those items the sets are worn: the Void set where its four pieces are the best
    // found (Vorkath, Doom of Mokhaiotl, Zulrah, K'ril Tsutsaroth), the crystal armour where
    // the Bow of Faerdhinen is the weapon (Dagannoth Kings, Chambers of Xeric).
    const better = [27235, 27238, 27241, 26235, 20997, 12926, 21012]; // … and the blowpipe and the Dragon hunter crossbow
    const ctx = contextFor(accountWith({ bank: bank('late').filter((item) => !better.includes(item.id)) }));
    const setups = GOLDEN.flatMap((title) => activity(title).variants
      .filter((variant) => variant.kind === 'table')
      .flatMap((variant) => [false, true].map((onTask) => {
        const call = callFor(activity(title), variant, taskOf(activity(title), onTask));
        return { ctx, call, result: buildSetup(ctx, call, 'bank'), where: `${variant.id}, late bank without its best ranged gear, onTask ${onTask}` };
      })));
    const worn = count(setups);
    // Four pieces of the Void set, three of the crystal armour.
    expect(worn.void).toBeGreaterThanOrEqual(4);
    expect(worn.void % 4).toBe(0);
    expect(worn.crystal).toBeGreaterThanOrEqual(3);
    expect(worn.crystal % 3).toBe(0);
    for (const { call, result, where } of setups) expect(checkSetup(result, ctx, call), where).toEqual([]);
  });

  it('the tests above are not vacuous', () => {
    const table = edgeTable();
    const edge = contextOf('edge');
    const { head, body, legs } = table.variants[0].gear.slots;
    const alt = (cells, name) => cells.flatMap((cell) => cell.parts.flatMap((part) => part.tiers.flatMap((tier) => tier.alts))).find((entry) => entry.ref.wikiName === name);
    const held = (cells, name) => edge.ownership.find(alt(cells, name).ref)?.ownedId;

    // The lists resolve to ids the edge bank holds.
    expect(held(head, 'Black mask (i)')).toBe(BLACK_MASK_I);
    expect(held(head, 'Shayzien helm (5)')).toBe(SHAYZIEN_HELM_5);
    expect(held(head, "Dharok's helm")).toBe(DHAROKS_HELM);
    expect(held(body, "Dharok's platebody")).toBe(DHAROKS_PLATEBODY_BROKEN);
    expect(held(body, 'Shayzien body (5)')).toBe(SHAYZIEN_BODY_5);
    expect(held(body, "Karil's leathertop")).toBe(KARILS_LEATHERTOP_BROKEN);
    expect(held(body, 'Elite void top')).toBe(ELITE_VOID_TOP_BROKEN);
    expect(held(legs, 'Shayzien greaves (5)')).toBe(SHAYZIEN_GREAVES_5);
    // And they are what the invariants speak of.
    expect(conditionIndex().isTaskHeadgear(BLACK_MASK_I)).toBe(true);
    expect(conditionIndex().setOf(SHAYZIEN_HELM_5)).toBe('shayzien5');
    expect(conditionIndex().setOf(DHAROKS_HELM)).toBe('dharok');
    for (const id of [DHAROKS_PLATEBODY_BROKEN, KARILS_LEATHERTOP_BROKEN, ELITE_VOID_TOP_BROKEN]) expect(index().versionClass(id), String(id)).toBe('broken');
    for (const setId of ['dharok', 'shayzien5', 'void']) expect(setStatus(conditionIndex().sets[setId], edge.ownership, null).complete, setId).toBe(false);
    // The golden pages list none of the three, which is why the table exists.
    const listed = new Set(GOLDEN.flatMap((title) => activity(title).variants).flatMap((variant) => Object.entries(variant.gear?.slots ?? {}))
      .filter(([slot]) => slot !== 'special')
      .flatMap(([, cells]) => cells.flatMap((cell) => cell.parts.flatMap((part) => part.tiers.flatMap((tier) => tier.alts))))
      .filter((entry) => entry.ref.kind === 'item')
      .flatMap((entry) => entry.ref.itemIds));
    for (const id of [BLACK_MASK_I, DHAROKS_HELM, SHAYZIEN_HELM_5]) expect(listed.has(id), String(id)).toBe(false);
  });

  it('the edge bank on a table that lists what the golden pages do not', () => {
    const table = edgeTable();
    const setups = setupsOf(table, 'edge table', ['edge']);
    expect(setups).toHaveLength(3);
    const byTask = Object.fromEntries(setups.map((setup) => [String(setup.result.context.onTask), setup.result]));
    const shayzienMissing = ['Shayzien boots (5)', 'Shayzien gloves (5)'];
    const dharokMissing = ["Dharok's platebody", "Dharok's platelegs", "Dharok's greataxe"];
    const incomplete = (item, set, missing) => reason('SKIP_SET_INCOMPLETE', { item, set, missing });

    // Invariant 7 for the Black mask: worn on task, and only then.
    expect(byTask.true.slots.head.pick).toMatchObject({ ownedId: BLACK_MASK_I, wikiRow: 1, wikiTier: 1 });
    expect(byTask.true.slots.head.reason).toEqual(reason('WIKI_TOP'));
    expect(byTask.false.slots.head.pick).toBeNull();
    expect(byTask.false.slots.head.skipped[0].reason).toEqual(reason('SKIP_NOT_ON_TASK', { item: 'Black mask (i)', state: 'none' }));
    expect(byTask.unknown.slots.head.pick).toBeNull();
    expect(byTask.unknown.slots.head.skipped[0].reason).toEqual(reason('SKIP_NOT_ON_TASK', { item: 'Black mask (i)', state: 'unknown' }));

    for (const { ctx, call, result, where } of setups) {
      // Invariant 8 for the two sets no golden page lists: no piece in any slot, listed or filled.
      for (const [slot, pick] of picksOf(result)) {
        expect(conditionIndex().setOf(pick.ownedId), `${where}, ${slot}`).toBeNull();
        // Invariant 9: none of the three broken copies.
        expect(pick.ownedVariant, `${where}, ${slot}`).not.toBe('broken');
        expect([DHAROKS_PLATEBODY_BROKEN, KARILS_LEATHERTOP_BROKEN, ELITE_VOID_TOP_BROKEN], `${where}, ${slot}`).not.toContain(pick.ownedId);
      }
      // Each piece is passed over with the pieces that are missing named. A set condition is
      // judged before the bank is looked at, so the broken Dharok's platebody is said to lack
      // its set, and the Karil's leathertop, which belongs to no set, to be broken.
      if (result.context.onTask !== true) {
        expect(result.slots.head.skipped.map((entry) => entry.reason).slice(1), where).toEqual([
          incomplete('Shayzien helm (5)', 'tier-5 Shayzien', shayzienMissing),
          incomplete("Dharok's helm", 'Dharok', dharokMissing),
        ]);
      }
      expect(result.slots.body.skipped.map((entry) => entry.reason), where).toEqual([
        incomplete("Dharok's platebody", 'Dharok', dharokMissing),
        incomplete('Shayzien body (5)', 'tier-5 Shayzien', shayzienMissing),
        reason('SKIP_BROKEN', { item: "Karil's leathertop" }),
      ]);
      expect(result.slots.legs.skipped.map((entry) => entry.reason), where).toEqual([
        incomplete('Shayzien greaves (5)', 'tier-5 Shayzien', shayzienMissing),
      ]);
      // The body and the legs stay empty: the bank holds nothing else for them.
      expect(result.slots.body, where).toMatchObject({ pick: null, reason: reason('KEEP_EMPTY', { why: 'nothingUseful' }) });
      expect(result.slots.legs, where).toMatchObject({ pick: null, reason: reason('KEEP_EMPTY', { why: 'nothingUseful' }) });
      // What it does hold is worn: the table has no weapon list and no shield list.
      expect(result.slots.weapon.pick, where).toMatchObject({ ownedId: ABYSSAL_WHIP, wikiRow: null });
      expect(result.slots.shield.pick, where).toMatchObject({ ownedId: RUNE_KITESHIELD, wikiRow: null });

      expect(checkSetup(result, ctx, call), where).toEqual([]);
    }

    // A slot keeps three passed-over items, and the Void top is the fourth of the body list.
    // Listed first, it is said to lack its set as well: its broken copy is never looked at.
    const first = buildSetup(contextOf('edge'), callFor(voidFirst(), voidFirst().variants[0]), 'bank');
    expect(skippedOf(first.slots.body)).toEqual([['Elite void top', 'SKIP_SET_INCOMPLETE'], ["Karil's leathertop", 'SKIP_BROKEN']]);
    // Without a weapon list the table has no class, and any Void helm would do.
    // Each missing group is named by the first of its items.
    expect(first.slots.body.skipped[0].reason.params.missing).toEqual(['Void knight gloves', 'Void knight top', 'Void knight robe', 'Void melee helm']);
    expect(first.slots.body.pick).toBeNull();
  });

  it("the edge bank on K'ril Tsutsaroth", () => {
    const kril = activity("K'ril Tsutsaroth/Strategies");
    // "Ranged" lists Karil's leathertop (body row 4) and Elite void top (row 5).
    const names = variantNamed(kril, 'Ranged').gear.slots.body.flatMap((cell) => cell.parts.flatMap((part) => part.tiers.flatMap((tier) => tier.alts.map((alt) => alt.ref.wikiName))));
    expect(names).toEqual(expect.arrayContaining(["Karil's leathertop", 'Elite void top']));

    const setups = setupsOf(kril).filter(({ ctx }) => ctx === contextOf('edge'));
    expect(setups).toHaveLength(5 * TASK_STATES.length);
    for (const { result, where } of setups) {
      for (const [slot, pick] of picksOf(result)) {
        expect(pick.ownedVariant, `${where}, ${slot}`).not.toBe('broken');
        expect([KARILS_LEATHERTOP_BROKEN, ELITE_VOID_TOP_BROKEN], `${where}, ${slot}`).not.toContain(pick.ownedId);
      }
    }
    // On "Ranged" the two are passed over, each for what is true of it.
    const ranged = setups.find(({ call, result }) => call.variant.label === 'Ranged' && result.context.onTask === false).result;
    expect(ranged.slots.body.pick).toBeNull();
    expect(skippedOf(ranged.slots.body)).toEqual([['Masori body (f)', 'NOT_FOUND'], ['Armadyl chestplate', 'NOT_FOUND'], ['Crystal body', 'SKIP_SET_INCOMPLETE']]);
  });

  it('checkSetup reports a planted violation', () => {
    const vorkath = activity('Vorkath/Strategies');
    const zulrah = activity('Zulrah/Strategies');
    const from = (anActivity, label, holder, onTask = false) => {
      const ctx = typeof holder === 'string' ? contextOf(holder) : holder;
      const call = callFor(anActivity, variantNamed(anActivity, label), taskOf(anActivity, onTask));
      const result = buildSetup(ctx, call, 'bank');
      expect(checkSetup(result, ctx, call)).toEqual([]);
      // → the lines checkSetup has for the result after `tamper` changed a copy of it.
      return (tamper) => {
        const copy = structuredClone(result);
        tamper(copy);
        return checkSetup(copy, ctx, call);
      };
    };
    const crossbow = from(vorkath, 'Ranged', 'mid');
    const blowpipe = from(zulrah, 'Ranged', 'mid');
    const tasked = from(zulrah, 'Ranged', 'mid', true);
    const some = (pattern) => expect.arrayContaining([expect.stringMatching(pattern)]);
    const pickOf = (id, name) => ({ itemId: id, name, image: null, ownedId: id, ownedVariant: 'usable', wikiRow: 1, wikiTier: 1, rows: 1 });

    // 1. A picked id that no synced container holds: 28307 is the Ultor ring.
    expect(crossbow((result) => { result.slots.ring.pick.ownedId = 28307; })).toEqual(some(/^ring: the picked id 28307 is in no synced container/));
    // 2. A shield next to a two-handed weapon.
    expect(blowpipe((result) => {
      result.slots.shield.pick = pickOf(1540, 'Anti-dragon shield');
      result.slots.shield.reason = reason('WIKI_TOP');
    })).toEqual(some(/^shield: Anti-dragon shield is picked next to the two-handed Toxic blowpipe/));
    // 3. Arrows for a crossbow: 892 is the Rune arrow.
    expect(crossbow((result) => { result.slots.ammo.pick = pickOf(892, 'Rune arrow'); })).toEqual(some(/^ammo: Rune arrow is not what Rune crossbow fires/));
    // 4. One ring in two slots.
    expect(crossbow((result) => { result.slots.neck.pick = { ...result.slots.ring.pick }; })).toEqual(some(/^neck and ring: the id 6733 is picked 2 times and held 1 times/));
    // 5. A slot without its one primary reason, with two, with none, with one that does not fit,
    // and a reason that is not sound.
    expect(crossbow((result) => { delete result.slots.ring; })).toEqual(some(/^ring: the slot has no entry/));
    expect(crossbow((result) => { result.slots.ring.details.push(reason('WIKI_TOP')); })).toEqual(some(/^ring: the slot does not have exactly one primary reason/));
    expect(crossbow((result) => { result.slots.ring.reason = reason('NOT_FOUND', { item: 'Ultor ring' }); })).toEqual(some(/^ring: the slot does not have exactly one primary reason/));
    expect(crossbow((result) => { result.slots.ring.reason = reason('KEEP_EMPTY', { why: 'nothingUseful' }); })).toEqual(some(/^ring: the reason KEEP_EMPTY does not fit a pick/));
    expect(crossbow((result) => { delete result.slots.weapon.reason.params.of; })).toEqual(some(/^weapon: WIKI_RANK: missing required parameter "of"/));
    expect(crossbow((result) => { result.slots.weapon.skipped[0].reason.code = 'NO_SUCH_CODE'; })).toEqual(some(/^weapon skipped: unknown code NO_SUCH_CODE/));
    // 6. A sentence that speaks of owning, here in words that came in as a wiki note.
    expect(crossbow((result) => { result.slots.weapon.details.push(reason('NOTE_WIKI', { text: 'If you do not own a Twisted bow, use this.' })); }))
      .toEqual(some(/^weapon details: the sentence of NOTE_WIKI says what the user owns/));
    expect(crossbow((result) => { result.notes.push(reason('LABEL_MISMATCH', { label: "you don't own one" })); }))
      .toEqual(some(/^notes: the sentence of LABEL_MISMATCH says what the user owns/));
    // 7. Task headgear on an account that is not known to be on a task.
    expect(tasked((result) => { result.context.onTask = false; })).toEqual(some(/^head: Slayer helmet \(i\) is picked while the account is not known to be on a task/));
    expect(tasked((result) => { result.context.onTask = 'unknown'; })).toEqual(some(/^head: Slayer helmet \(i\) is picked while/));
    // 8. A Dharok's helm without the set, for an account that holds the helm alone.
    const edge = from(edgeTable(), 'Setup 1', 'edge');
    expect(edge((result) => {
      result.slots.head.pick = pickOf(DHAROKS_HELM, "Dharok's helm");
      result.slots.head.reason = reason('WIKI_TOP');
    })).toEqual(some(/^head: Dharok's helm is picked while its set \(dharok\) is not complete/));
    // The Void helm rule: gloves, top, robe and the melee helm are a set for a melee setup and
    // none for a ranged one, which needs the ranger helm.
    const meleeVoid = contextFor(accountWith({ bank: [8842, 13072, 13073, 11665].map((id) => ({ id, qty: 1 })) }));
    const withMeleeHelm = (result) => {
      result.slots.head.pick = pickOf(11665, 'Void melee helm');
      result.slots.head.reason = reason('WIKI_TOP');
    };
    expect(from(vorkath, 'Ranged', meleeVoid)(withMeleeHelm)).toEqual(some(/^head: Void melee helm is picked while its set \(void\) is not complete/));
    expect(from(vorkath, 'Melee', meleeVoid)(withMeleeHelm)).not.toEqual(some(/its set/));
    // 9. A broken copy.
    expect(edge((result) => {
      result.slots.body.pick = pickOf(KARILS_LEATHERTOP_BROKEN, "Karil's leathertop");
      result.slots.body.reason = reason('WIKI_TOP');
    })).toEqual(some(/^body: the picked copy of Karil's leathertop is broken/));
    expect(crossbow((result) => { result.slots.body.pick.ownedVariant = 'broken'; })).toEqual(some(/^body: the picked copy of Karil's leathertop is broken/));
    // 9a. A fill that the slot's own list names: the leathertop stands in row 4 of the body list.
    expect(crossbow((result) => { result.slots.body.reason = reason('FILL_STAT', { basis: 'slotStat', metric: 'ranged attack', value: 30 }); }))
      .toEqual(some(/^body: Karil's leathertop fills the slot although the wiki's list for it names the item/));
    // 9b. "Fits your synced bank best" of a bank that is not known, and an age for a bank read
    // from Quest Helper's file.
    expect(crossbow((result) => { result.context.bankKnown = false; })).toEqual(some(/^variant reason: VARIANT_DEFAULT while the bank is not known/));
    expect(crossbow((result) => {
      result.notes.push({ code: 'BANK_AGE', params: { source: 'questhelper', at: 1 }, provenance: 'ACCOUNT', severity: 'info' });
    })).toEqual(some(/^notes: BANK_AGE for a bank from a file-dated source/));
  });

  it('checkSetup has nothing to say of a setup without slots', () => {
    const zulrah = activity('Zulrah/Strategies');
    const unknown = contextFor(accountWith({}));
    for (const variant of zulrah.variants) {
      const call = callFor(zulrah, variant, { onTask: 'unknown' });
      expect(checkSetup(buildSetup(unknown, call, 'bank'), unknown, call), variant.id).toEqual([]);
    }
    // An example loadout with a known bank has no slots either.
    const example = zulrah.variants.find((variant) => variant.kind === 'example');
    const call = callFor(zulrah, example);
    expect(checkSetup(buildSetup(contextOf('mid'), call, 'bank'), contextOf('mid'), call)).toEqual([]);
  });

  it('no source file contains "you do not own" or "you don\'t own"', () => {
    const files = readdirSync(SRC, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile());
    expect(files.length).toBeGreaterThan(60);

    // Either apostrophe, any case, and a line break where a space could stand.
    const banned = /you\s+(?:do\s+not|don['\u2019]t)\s+own/i;
    for (const entry of files) {
      const file = path.join(entry.parentPath, entry.name);
      if (/\.(?:png|ico|icns|jpg|woff2?)$/.test(entry.name)) continue;
      expect(banned.test(readFileSync(file, 'utf8')), path.relative(SRC, file)).toBe(false);
    }
  });
});
