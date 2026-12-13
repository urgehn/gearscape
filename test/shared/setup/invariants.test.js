// The invariants of amendment 18.3 and 8.3 step 10: whatever the page, the variant, the bank,
// the task and the mode, a setup breaks none of them. checkSetup() is the check the app runs
// on itself; here it runs over every variant of the golden pages, and each rule is shown to
// bite on a setup that was tampered with.
//
// No golden page lists a Black mask, a Dharok's piece or a tier-5 Shayzien piece, and none of
// the three banks of the amendment holds a broken item. The fourth bank, `edge`, and one table
// written by hand cover what would otherwise pass without having been tried.
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { buildActivity } from '../../../src/shared/setup/activity.js';
import { buildSetup, checkSetup, otherInventories, summariseVariants } from '../../../src/shared/setup/buildSetup.js';
import { setStatus } from '../../../src/shared/setup/conditions.js';
import { WORN_SLOTS } from '../../../src/shared/setup/gearCell.js';
import { checkInventory } from '../../../src/shared/setup/inventory.js';
import { reason } from '../../../src/shared/setup/reasons.js';
import { requiredFor } from '../../../src/shared/setup/required.js';
import { riskOf, riskProfile } from '../../../src/shared/setup/risk.js';
import { setTabsOf } from '../../../src/shared/setup/setTabs.js';
import { createRoleBook } from '../../../src/shared/setup/switches.js';
import { ammoKindOf } from '../../../src/shared/setup/weapons.js';
import {
  GOLDEN,
  WILDERNESS_GOLDEN,
  accountWith,
  activity,
  activityEnv,
  bank,
  callFor,
  classIndex,
  conditionIndex,
  contextFor,
  index,
  monsterRows,
  slayerBoss,
  slayerCategories,
  slayerEntry,
  slayerFixtureActivities,
  syntheticActivity,
  syntheticLoadouts,
  syntheticPage,
  tables,
  taskCall,
  variantNamed,
  wildernessActivity,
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
const DRAGON_HUNTER_LANCE = 22978;
const RUNE_KITESHIELD = 1201;
// The edge bank's ornamented copy on a page of its own (Wilderness plan D25).
const FIGHTER_TORSO_OR = 28067;
const VETION_PAGE = "Vet'ion/Strategies";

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

// Every setup of one golden page off task: each variant, gear table or example, each bank,
// both modes. → [{ ctx, call, result, mode, bankName, where }]
function bothModes(title) {
  const key = `${title}, both modes`;
  if (!built.has(key)) {
    const anActivity = activity(title);
    const setups = [];
    for (const bankName of BANKS) {
      const ctx = contextOf(bankName);
      const summaries = summariseVariants(ctx, callFor(anActivity, null));
      for (const variant of anActivity.variants) {
        for (const mode of ['bank', 'recommended']) {
          const call = { ...callFor(anActivity, variant), summaries };
          setups.push({ ctx, call, mode, bankName, result: buildSetup(ctx, call, mode), where: `${variant.id}, ${bankName} bank, ${mode}` });
        }
      }
    }
    built.set(key, setups);
  }
  return built.get(key);
}
const altsIn = (cells) => cells.flatMap((cell) => cell.parts.flatMap((part) => part.tiers.flatMap((tier) => tier.alts)));
const keysIn = (value) => (value === null || typeof value !== 'object'
  ? []
  : [...(Array.isArray(value) ? [] : Object.keys(value)), ...Object.values(value).flatMap(keysIn)]);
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

  it('a fill is the best item the setup can use, and what it is called the highest of, it is', () => {
    // "Highest {metric} among the items found in your synced bank that this setup can use
    // ({value})" is said of the items that may fill the slot, not of the whole bank. Worked out
    // here from ownership.inSlot(), the wiki lists of the variant and the equipment rows alone.
    // An item the setup can plainly use: found for the slot, not broken, not on the slot's own
    // wiki lists, no piece of a set and with no row of the condition table. (What a row of that
    // table allows hangs on the task and the monsters; checkSetup rule 9c asks the walk itself.)
    // Ammunition is compared with ammunition of its kind.
    const valueOf = {
      'strength bonus': (row) => row.bonuses.str,
      'ranged strength': (row) => row.bonuses.ranged_str,
      'ranged attack': (row) => row.offensive.ranged,
      'magic damage': (row) => row.bonuses.magic_str / 10,
      'magic attack': (row) => row.offensive.magic,
      'prayer bonus': (row) => row.bonuses.prayer,
      'total defence bonus': (row) => Object.values(row.defensive).reduce((sum, value) => sum + value, 0),
    };
    const attackOf = (weaponRow) => (row) => {
      const types = ['stab', 'slash', 'crush'];
      if (!weaponRow) return Math.max(...types.map((type) => row.offensive[type]));
      return row.offensive[types.reduce((best, type) => (weaponRow.offensive[type] > weaponRow.offensive[best] ? type : best))];
    };
    const listedFor = (variant, slot) => new Set((slot === 'weapon' ? ['weapon', 'twoHanded'] : [slot])
      .flatMap((list) => altsIn(variant.gear.slots[list] ?? []))
      .flatMap((alt) => alt.ref.itemIds));

    const seen = new Map();
    let fills = 0;
    let toppedByOther = 0;
    for (const { ctx, call, result, where } of goldenSetups()) {
      const weapon = result.slots.weapon.pick;
      const weaponRow = weapon === null ? null : index().equipmentFor(weapon.ownedId);
      for (const slot of WORN_SLOTS) {
        const { pick, reason: why } = result.slots[slot];
        if (why.code !== 'FILL_STAT' || why.params.basis !== 'slotStat') continue;
        const { metric, value } = why.params;
        const read = metric === 'attack bonus' ? attackOf(weaponRow) : valueOf[metric];
        expect(read, `${where}, ${slot}: ${metric}`).toBeTypeOf('function');

        const worn = index().equipmentFor(pick.ownedId);
        const listed = listedFor(call.variant, slot);
        const found = ctx.ownership.inSlot(slot)
          .filter((id) => index().versionClass(id) !== 'broken')
          .filter((id) => slot !== 'ammo' || ammoKindOf(index().equipmentFor(id)) === ammoKindOf(worn));
        const usable = found.filter((id) => !listed.has(id) && conditionIndex().setOf(id) === null && conditionIndex().rowsOf(id).length === 0);

        // The worn item is one of them, or one that a row of the condition table lets through.
        expect(listed.has(pick.ownedId), `${where}, ${slot}: ${pick.name} is on the list`).toBe(false);
        expect(conditionIndex().setOf(pick.ownedId), `${where}, ${slot}: ${pick.name}`).toBeNull();
        if (conditionIndex().isTaskHeadgear(pick.ownedId)) expect(result.context.onTask, `${where}, ${slot}: ${pick.name}`).toBe(true);
        // It has the value it is said to have, and nothing the setup can plainly use has more.
        expect(read(worn), `${where}, ${slot}: ${pick.name}`).toBe(value);
        expect(Math.max(value, ...usable.map((id) => read(index().equipmentFor(id)))), `${where}, ${slot}: ${pick.name}, ${metric}`).toBe(value);
        // Never a penalty that is called the highest.
        expect(value, `${where}, ${slot}`).toBeGreaterThanOrEqual(0);
        fills += 1;
        seen.set(metric, (seen.get(metric) ?? 0) + 1);
        // How often something found for the slot that the setup cannot use has more of the bonus
        // that is named: the cases the wording "that this setup can use" is there for.
        if (found.some((id) => read(index().equipmentFor(id)) > value)) toppedByOther += 1;
      }
    }
    // Not vacuous: thousands of fills, every bonus the comparison knows among them but the
    // melee attack bonus (no fill of these pages is worn for it; fill.test.js has it), and
    // some where an item the setup cannot use has more of the bonus than the one that is worn.
    expect(fills).toBeGreaterThan(2000);
    expect([...seen.keys()].sort()).toEqual([
      'magic attack', 'magic damage', 'prayer bonus', 'ranged attack', 'ranged strength', 'strength bonus', 'total defence bonus',
    ]);
    expect(toppedByOther).toBeGreaterThan(50);
  });

  it('inventories keep 28 cells in wiki order and no count exceeds the bank', () => {
    // What is held of the ids a cell may count, worked out here from the bank alone: every
    // version of the item; for a placeholder every member of its class; for a Rune pouch
    // cell also the divine pouch, which does all a plain one does; and for a Divine rune pouch
    // cell the plain pouch, which is counted and named while the cell stays "partly found".
    const divine = index().idsOfPage('Divine rune pouch');
    const plain = index().idsOfPage('Rune pouch');
    const heldFor = (cell, bankName) => {
      const ids = cell.kind === 'class'
        ? classIndex().members(cell.cls).flatMap((member) => member.ids)
        : [...(cell.ref?.itemIds ?? []), ...(cell.raw.startsWith('Rune pouch') ? divine : cell.raw.startsWith('Divine rune pouch') ? plain : [])];
      return bank(bankName).filter((item) => ids.includes(item.id)).reduce((sum, item) => sum + item.qty, 0);
    };
    const sameName = (a, b) => (a?.wikiName ?? '').toLowerCase() === (b?.wikiName ?? '').toLowerCase();

    let inventories = 0;
    let counted = 0;
    let unmatched = 0;
    for (const title of GOLDEN) {
      for (const { ctx, call, mode, bankName, result, where } of bothModes(title)) {
        const grids = call.variant.inventories;
        // Where the wiki gives the setup none, GearScape packs one from the bank (trip.js): trip.test.js holds it.
        if (grids.length === 0 && result.inventories.length > 0) {
          expect([mode, result.inventories.every((inventory) => inventory.trip !== null && typeof inventory.trip === 'object')], where).toEqual(['bank', true]);
          expect(checkSetup(result, ctx, call), where).toEqual([]);
          continue;
        }
        expect(result.inventories, where).toHaveLength(grids.length);
        result.inventories.forEach((inventory, i) => {
          const grid = grids[i];
          expect(inventory.annotated, where).toBe(true);
          expect(inventory.cells, where).toHaveLength(28);
          expect(inventory.cells.map((cell) => cell?.raw ?? null), where).toEqual(grid.cells.map((cell) => cell?.raw ?? null));
          expect(inventory.overflow.map((cell) => cell.raw), where).toEqual(grid.overflow.map((cell) => cell.raw));

          [...grid.cells, ...grid.overflow].forEach((cell, at) => {
            if (cell === null) return;
            const shown = at < 28 ? inventory.cells[at] : inventory.overflow[at - 28];
            // A slot the trip packs (trip.js) counts nothing of the wiki's item: its line is the item it holds.
            if (shown.status === 'trip') {
              expect(inventory.lines.some((entry) => entry.fills === true && entry.status === 'trip' && sameName(entry.ref, shown.chosen)), `${where}, slot ${at + 1}`).toBe(true);
              return;
            }
            // Only what could not be matched to an item goes without a count.
            expect(shown.have === null, `${where}, slot ${at + 1}: ${cell.raw}`).toBe(cell.kind === 'unresolved');
            if (shown.have === null) {
              unmatched += 1;
            } else {
              expect(shown.have, `${where}, slot ${at + 1}: ${cell.raw}`).toBeLessThanOrEqual(heldFor(cell, bankName));
              counted += 1;
            }
            // A cell and its line say the same.
            const line = inventory.lines.find((entry) => entry.fills !== true && sameName(entry.ref, shown.ref) && entry.clsText === shown.clsText);
            // A cell that gets nothing of its item and holds the next of its class, or more to heal with,
            // says so for itself and has a line of its own for that.
            const own = inventory.lines.find((entry) => entry.fills === true && sameName(entry.ref, shown.chosen) && entry.reason.code === shown.reason.code);
            if (own === undefined) expect(line, `${where}, slot ${at + 1}: ${cell.raw}`).toMatchObject({ need: shown.need, have: shown.have, status: shown.status });
            else expect(['spare', 'substitute', 'placeholder'], `${where}, slot ${at + 1}: ${cell.raw}`).toContain(shown.status);
            expect(line, `${where}, slot ${at + 1}: ${cell.raw}`).toMatchObject({ need: shown.need });
            if (mode === 'recommended') expect(['substitute', 'covered', 'spare'], `${where}, slot ${at + 1}`).not.toContain(shown.status);
          });
          inventories += 1;
        });
        expect(checkSetup(result, ctx, call), where).toEqual([]);
      }
    }
    // 49 of the 91 variants of the golden pages have an inventory, each one (Fortis Colosseum 6,
    // Dagannoth Kings 4, Inferno 4, Chambers of Xeric 5, Doom of Mokhaiotl 2, Zulrah 5, Vorkath 3,
    // Trolls 2, K'ril Tsutsaroth 5, Yama 13); none of the Abyssal Sire's eight tables has one of
    // its own, the page's one inventory belongs to no variant. Four banks, two modes.
    expect(inventories).toBe(49 * 4 * 2);
    // A slot the full trip packs counts nothing of the wiki's item.
    expect(counted).toBeGreaterThan(8500);
    // The one name of these inventories that is no item, "Dwarven rock cake (cool)", stands in one slot;
    // in "From my bank" the full trip packs it.
    expect(unmatched).toBe(4);
  });

  it('Recommended rows equal the parsed table and show no total', () => {
    let tables = 0;
    let ticks = 0;
    for (const title of GOLDEN) {
      for (const { ctx, call, mode, result, where } of bothModes(title)) {
        if (mode !== 'recommended' || call.variant.kind !== 'table') continue;
        const lists = call.variant.gear.slots;
        expect(Object.keys(result.slots), where).toEqual(Object.keys(lists));

        for (const [list, cells] of Object.entries(lists)) {
          const { rows } = result.slots[list];
          expect(rows.map((row) => [row.row, row.text, row.lead]), `${where}, ${list}`).toEqual(cells.map((cell) => [cell.row, cell.text, cell.lead]));
          const shown = altsIn(rows);
          const written = altsIn(cells);
          expect(shown.map((alt) => alt.ref.wikiName), `${where}, ${list}`).toEqual(written.map((alt) => alt.ref.wikiName));
          // A tick exactly on what is found and can be worn.
          written.forEach((alt, i) => {
            const found = alt.ref.kind === 'text' ? null : ctx.ownership.find(alt.ref);
            const worn = alt.ref.itemIds.some((id) => index().equipmentFor(id) !== null);
            expect(shown[i].owned, `${where}, ${list}: ${alt.ref.wikiName}`).toBe(found !== null && worn);
            // A price is of one item that was not found, and is never nothing.
            if (shown[i].price !== null) {
              expect(found, `${where}, ${list}: ${alt.ref.wikiName}`).toBeNull();
              expect(shown[i].price, `${where}, ${list}: ${alt.ref.wikiName}`).toBeGreaterThan(0);
            }
            ticks += Number(shown[i].owned);
          });
        }
        for (const key of new Set(keysIn(result))) expect(key, where).not.toMatch(/total|sum|cost/i);
        expect(result.special, where).toEqual([]);
        tables += 1;
      }
    }
    // 61 gear tables (53 of stage 2a and the Abyssal Sire's 8), four banks.
    expect(tables).toBe(244);
    expect(ticks).toBeGreaterThan(500);
  });

  it('every golden page, every variant, both modes, without a bank section: checkSetup returns []', () => {
    // No section at all, and an account whose inventory and worn items are known while its bank is not.
    const accounts = [accountWith({}), accountWith({ inventory: bank('late'), equipment: bank('mid').slice(0, 11) })];
    let setups = 0;
    for (const account of accounts) {
      const ctx = contextFor(account);
      expect(ctx.ownership.bankKnown).toBe(false);
      for (const title of GOLDEN) {
        const anActivity = activity(title);
        for (const variant of anActivity.variants) {
          for (const mode of ['bank', 'recommended']) {
            for (const onTask of [false, 'unknown']) {
              const call = callFor(anActivity, variant, taskOf(anActivity, onTask));
              const result = buildSetup(ctx, call, mode);
              const where = `${variant.id}, ${mode}, onTask ${onTask}`;

              expect(checkSetup(result, ctx, call), where).toEqual([]);
              expect(result.variantReason, where).toBeNull();
              expect(result.inventories.every((inventory) => inventory.annotated === false && inventory.lines.length === 0), where).toBe(true);
              expect(result.blockers.map((entry) => entry.code), where).toEqual(mode === 'bank' ? ['BANK_UNKNOWN'] : []);
              setups += 1;
            }
          }
        }
      }
    }
    // 91 variants (83 of stage 2a and the Abyssal Sire's eight tables), two modes, two states of
    // the task, two accounts.
    expect(setups).toBe(91 * 2 * 2 * 2);
  });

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

  it('no weapon with an attribute row is worn as a fill unless every monster of the activity has the attribute', () => {
    // A fill is the app's own estimate. A weapon that is strong against dragons, demons or
    // kalphites alone is worn on it only where the monster data says that of every monster of
    // the activity (D12), and so is the Salve amulet in the neck slot. Worked out here from the
    // rows of the condition table and the monster rows alone.
    const attributesOf = (id) => conditionIndex().rowsOf(id).filter((row) => row.condition.t === 'targetAttribute').map((row) => row.condition.attr);
    const listedFor = (variant, slot) => new Set((slot === 'weapon' ? ['weapon', 'twoHanded'] : [slot])
      .flatMap((list) => altsIn(variant.gear.slots[list] ?? []))
      .flatMap((alt) => alt.ref.itemIds));

    // The golden pages wear no such item as a fill, so one table is written by hand: a list
    // that names a weapon the bank lacks, for a bank that holds the lance and a whip, once
    // against the monsters of the category Blue Dragons and once against Zulrah.
    const table = syntheticActivity({ weapon: ['Soulreaper axe'] });
    const dragons = [...new Set(monsterRows().filter((row) => row.categories.includes('Blue Dragons')).map((row) => row.page))];
    const lanceAndWhip = contextFor(accountWith({ bank: [{ id: DRAGON_HUNTER_LANCE, qty: 1 }, { id: ABYSSAL_WHIP, qty: 1 }] }));
    const byHand = [[dragons, 'among dragons'], [['Zulrah'], 'at Zulrah']].map(([pages, place]) => {
      const call = callFor({ ...table, monsters: pages.map((page) => ({ name: page, page })) }, table.variants[0]);
      return { ctx: lanceAndWhip, call, result: buildSetup(lanceAndWhip, call, 'bank'), where: `a table written by hand, ${place}` };
    });
    expect(byHand.map(({ result }) => result.slots.weapon.pick.ownedId)).toEqual([DRAGON_HUNTER_LANCE, ABYSSAL_WHIP]);
    for (const { ctx, call, result, where } of byHand) expect(checkSetup(result, ctx, call), where).toEqual([]);

    let worn = 0;
    let keptOut = 0;
    const keptOutOn = new Set();
    for (const { ctx, call, result, where } of [...goldenSetups(), ...byHand]) {
      const rows = ctx.monstersOf(call.activity);
      const everyMonsterIs = (attr) => rows.length > 0 && rows.every((row) => Array.isArray(row.attributes) && row.attributes.includes(attr));

      for (const [slot, pick] of picksOf(result)) {
        if (pick.wikiRow !== null) continue;
        for (const attr of attributesOf(pick.ownedId)) {
          expect(everyMonsterIs(attr), `${where}, ${slot}: ${pick.name} is a fill, and not every monster is known to be ${attr}`).toBe(true);
          worn += 1;
        }
      }

      // Where the weapon is a fill or the slot is empty: the weapons of the bank that the wiki's
      // lists do not name and whose attribute not every monster has. None of them is worn.
      const weapon = result.slots.weapon.pick;
      if (weapon !== null && weapon.wikiRow !== null) continue;
      const listed = listedFor(call.variant, 'weapon');
      const held = ctx.ownership.inSlot('weapon').filter((id) => !listed.has(id) && attributesOf(id).some((attr) => !everyMonsterIs(attr)));
      expect(held, where).not.toContain(weapon?.ownedId);
      if (held.length > 0) {
        keptOut += 1;
        keptOutOn.add(call.activity.title);
      }
    }
    // Not vacuous. One fill is such a weapon: the lance among dragons. And of the four banks the
    // late one holds the lance and the crossbow of the dragon hunter, Arclight and Emberlight,
    // none of which is worn where the weapon is a fill: on two tables of the Doom of Mokhaiotl
    // and one of Yama (demons, no dragons), two of Zulrah (no attribute), one of the Trolls page,
    // the one of the free-to-play guide (no monster named), and two of the Abyssal Sire (a demon):
    // "Recommended", whose list names the Scorching bow alone and which wears the Twisted bow as a
    // fill, and the Phase 1 "Melee", whose list names the Noxious halberd alone and which wears
    // the Scythe of Vitur. Nine tables in the three states of the task, and the table written by
    // hand at Zulrah.
    expect(worn).toBe(1);
    expect([...keptOutOn].sort()).toEqual(['Abyssal Sire', 'Doom of Mokhaiotl', 'Free-to-play Melee training', 'Slayer task/Trolls', 'Synthetic', 'Yama', 'Zulrah']);
    expect(keptOut).toBe(9 * 3 + 1);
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
    // The golden pages list none of the three but the Black mask (i), which the Abyssal Sire's
    // eight tables list in row 2 of the head behind the Slayer helmet (i): no golden page lists
    // the three together, which is why the table exists.
    const listed = new Set(GOLDEN.flatMap((title) => activity(title).variants).flatMap((variant) => Object.entries(variant.gear?.slots ?? {}))
      .filter(([slot]) => slot !== 'special')
      .flatMap(([, cells]) => cells.flatMap((cell) => cell.parts.flatMap((part) => part.tiers.flatMap((tier) => tier.alts))))
      .filter((entry) => entry.ref.kind === 'item')
      .flatMap((entry) => entry.ref.itemIds));
    for (const id of [DHAROKS_HELM, SHAYZIEN_HELM_5]) expect(listed.has(id), String(id)).toBe(false);
    expect(GOLDEN.filter((title) => activity(title).variants.some((variant) => altsIn(variant.gear?.slots?.head ?? []).some((entry) => entry.ref.itemIds.includes(BLACK_MASK_I))))).toEqual(['Abyssal Sire/Strategies']);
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
      // The legs stay empty: the bank holds nothing else for them. The body is the bank's one
      // other body item, the Fighter torso (or) (Wilderness plan D25), as a fill: no set piece and
      // not broken; its strength bonus is 4.
      expect(result.slots.body, where).toMatchObject({
        pick: { ownedId: FIGHTER_TORSO_OR, wikiRow: null },
        reason: reason('FILL_STAT', { basis: 'slotStat', metric: 'strength bonus', value: 4 }),
      });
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
    // None of the list is worn; the slot takes the Fighter torso (or) as a fill, as above.
    expect(first.slots.body.pick).toMatchObject({ ownedId: FIGHTER_TORSO_OR, wikiRow: null });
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
    // On "Ranged" the two are passed over, each for what is true of it, and the slot takes the
    // bank's one whole body item, the Fighter torso (or), as a fill: neither list item is worn.
    const ranged = setups.find(({ call, result }) => call.variant.label === 'Ranged' && result.context.onTask === false).result;
    expect(ranged.slots.body.pick).toMatchObject({ ownedId: FIGHTER_TORSO_OR, wikiRow: null });
    expect(ranged.slots.body.reason.code).toBe('FILL_STAT');
    expect(skippedOf(ranged.slots.body)).toEqual([['Masori body (f)', 'NOT_FOUND'], ['Armadyl chestplate', 'NOT_FOUND'], ['Crystal body', 'SKIP_SET_INCOMPLETE']]);
  });

  it('checkSetup reports a planted violation', () => {
    const vorkath = activity('Vorkath/Strategies');
    const zulrah = activity('Zulrah/Strategies');
    const from = (anActivity, label, holder, onTask = false, mode = 'bank') => {
      const ctx = typeof holder === 'string' ? contextOf(holder) : holder;
      const call = callFor(anActivity, variantNamed(anActivity, label), taskOf(anActivity, onTask));
      const result = buildSetup(ctx, call, mode);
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
    // 4. The weapon in hand listed among the carried weapons as well: one blowpipe, two places.
    expect(blowpipe((result) => {
      const { pick } = result.slots.weapon;
      result.special.push({ ref: { wikiName: 'Toxic blowpipe', kind: 'item', id: pick.itemId, image: pick.image }, owned: true, ownedId: pick.ownedId });
    })).toEqual(some(/^weapon and special: the id 12926 is picked 2 times and held 1 times/));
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
    // 9c. A fill that is called the highest while another helm the setup can use has more: the
    // mid bank's Helm of Neitiznot fills the head (defences 127, prayer bonus 3); the Proselyte
    // sallet has a prayer bonus of 4. Dharok's helm (defences 187) is no helm the setup can use.
    expect(crossbow((result) => { result.slots.head.reason = reason('FILL_STAT', { basis: 'slotStat', metric: 'prayer bonus', value: 3 }); }))
      .toEqual(some(/^head: Helm of Neitiznot is said to have the highest prayer bonus among what this setup can use \(3\), and Proselyte sallet has 4/));
    expect(crossbow((result) => { result.slots.head.reason = reason('FILL_STAT', { basis: 'slotStat', metric: 'prayer bonus', value: 5 }); }))
      .toEqual(some(/^head: Helm of Neitiznot has a prayer bonus of 3, not 5/));
    // A fill with an item the setup cannot use: Dharok's helm, a piece of a set that is not worn.
    expect(crossbow((result) => {
      result.slots.head.pick = { ...result.slots.head.pick, ownedId: 4716, name: "Dharok's helm" };
      result.slots.head.reason = reason('FILL_STAT', { basis: 'slotStat', metric: 'total defence bonus', value: 187 });
    })).toEqual(some(/^head: Dharok's helm fills the slot although this setup cannot use it/));
    expect(crossbow((result) => { result.slots.head.reason = reason('FILL_STAT', { basis: 'slotStat', metric: 'defence', value: 74 }); }))
      .toEqual(some(/^head: "defence" is no bonus a fill is worn for/));
    // 9e. A weapon that is called one of the special-attack list and is not on it: the Rune
    // crossbow of the mid bank stands on the weapon list of Vorkath "Ranged".
    expect(crossbow((result) => { result.slots.weapon.reason = reason('SPECIAL_MAIN', { why: 'noneFound' }); }))
      .toEqual(some(/^weapon: Rune crossbow is called a weapon of the special-attack list, and that list does not name it/));
    // 9d. A weapon fill that says the table lists no weapon, on a table that lists five.
    expect(crossbow((result) => {
      result.slots.weapon.reason = reason('FILL_STAT', { basis: 'index', cls: 'ranged', a: 90, s: 0, t: 5, noList: true });
    })).toEqual(some(/^weapon: the fill says the table lists no weapon, and it lists one/));
    // 9b. "Fits your synced bank best" of a bank that is not known, and a note about the bank
    // that names another source than the bank came from.
    expect(crossbow((result) => { result.context.bankKnown = false; })).toEqual(some(/^variant reason: VARIANT_DEFAULT while the bank is not known/));
    // "Ranged" opens at Vorkath because of its Rune crossbow, while "Melee" fills more slots:
    // the sentence that says "fits your synced bank best" would be false of it.
    expect(crossbow((result) => { result.variantReason = reason('VARIANT_DEFAULT', { filled: 8, listed: 11 }); }))
      .toEqual(some(/^variant reason: said to fit the bank best, and "Melee" fills more of its lists/));
    expect(crossbow((result) => { result.variantReason = reason('VARIANT_DEFAULT', { filled: 8, listed: 11, weapon: 'Toxic blowpipe' }); }))
      .toEqual(some(/^variant reason: names the weapon Toxic blowpipe, and the weapon worn is Rune crossbow/));
    expect(crossbow((result) => {
      result.notes.push({ code: 'BANK_AGE', params: { source: 'questhelper', at: 1 }, provenance: 'ACCOUNT', severity: 'info' });
    })).toEqual(some(/^notes: BANK_AGE names the source questhelper, and the bank came from exporter/));
    // 10. The inventory of Vorkath "Ranged": a slot too few, a count above the 80 karambwans of
    // the mid bank, an inventory that is left out, and a reason that is not sound.
    expect(crossbow((result) => { result.inventories[0].cells.pop(); })).toEqual(some(/^inventory 1, grid: 27 cells, the wiki's grid has 28/));
    expect(crossbow((result) => { result.inventories[0].cells[8].have = 81; })).toEqual(some(/^inventory 1, slot 9: have is 81, and 80 are held/));
    expect(crossbow((result) => { result.inventories[0].lines[6].have = 81; })).toEqual(some(/^inventory 1, line 7: have is 81, and 80 are held/));
    expect(crossbow((result) => { result.inventories[0].cells.reverse(); })).toEqual(some(/^inventory 1, slot 1: the cell is not the wiki's/));
    expect(crossbow((result) => { result.inventories = []; })).toEqual(some(/^inventories: 0 inventories, the variant has 1/));
    expect(crossbow((result) => { result.inventories[0].annotated = false; })).toEqual(some(/^inventory 1, grid: annotated is false, and should be true/));
    expect(crossbow((result) => { result.inventories[0].cells[25].reason = { ...result.inventories[0].cells[25].reason, code: 'NO_SUCH_CODE' }; }))
      .toEqual(some(/^inventory 1: unknown code NO_SUCH_CODE/));
    expect(crossbow((result) => { result.inventories[0].lines[0].reason = reason('NOTE_WIKI', { text: 'You do not own these bolts.' }); }))
      .toEqual(some(/^inventory 1 lines: the sentence of NOTE_WIKI says what the user owns/));
    // A worn item of the example loadout that is marked without being held: 21012 is the Dragon hunter crossbow.
    expect(crossbow((result) => { Object.assign(result.loadouts[0].worn.weapon, { owned: true, ownedId: 21012 }); }))
      .toEqual(some(/^loadout Ranged \(crossbow\): Dragon hunter crossbow \(weapon\) is marked and is not held/));

    // Recommended mode: no substitute in an inventory; the lists and rows of the wiki's table;
    // a tick only on what is held; a price only on what was not found.
    const wiki = from(vorkath, 'Ranged', 'mid', false, 'recommended');
    const firstAlt = (result, list) => result.slots[list].rows[0].parts[0].tiers[0].alts[0];
    expect(wiki((result) => { result.inventories[0].cells[1].status = 'substitute'; })).toEqual(some(/^inventory 1, slot 2: a substitute in Recommended mode/));
    expect(wiki((result) => { delete result.slots.special; })).toEqual(some(/^slots: the lists are not those of the wiki's table/));
    expect(wiki((result) => { result.slots.weapon.rows.pop(); })).toEqual(some(/^weapon: the rows are not those of the wiki's list/));
    expect(wiki((result) => { Object.assign(firstAlt(result, 'weapon'), { owned: true, ownedId: 21012 }); }))
      .toEqual(some(/^weapon: Dragon hunter crossbow is ticked and is not held/));
    // Row 1 of the neck list is the Salve amulet(ei), which the mid bank holds.
    expect(wiki((result) => { firstAlt(result, 'neck').price = 5; })).toEqual(some(/^neck: Salve amulet\(ei\) has a price it should not have/));
    expect(wiki((result) => { firstAlt(result, 'weapon').price = 0; })).toEqual(some(/^weapon: Dragon hunter crossbow has a price it should not have/));
    // A setup of Recommended has rows and no picks: the rules of the picks are not asked of it.
    expect(wiki(() => {})).toEqual([]);
  });

  it('checkSetup has nothing to say of a setup without slots', () => {
    const zulrah = activity('Zulrah/Strategies');
    const unknown = contextFor(accountWith({}));
    for (const variant of zulrah.variants) {
      const call = callFor(zulrah, variant, { onTask: 'unknown' });
      expect(checkSetup(buildSetup(unknown, call, 'bank'), unknown, call), variant.id).toEqual([]);
    }
    // An example loadout with a known bank has no slots either, in either mode.
    const example = zulrah.variants.find((variant) => variant.kind === 'example');
    const call = callFor(zulrah, example);
    for (const mode of ['bank', 'recommended']) {
      expect(checkSetup(buildSetup(contextOf('mid'), call, mode), contextOf('mid'), call), mode).toEqual([]);
    }
  });

  // Rules 12 to 14, 17 and 18 (plan task 8): what a Slayer task asks of a setup is locked in,
  // left to the wiki's order with a word about it, or reported as missing. The four banks of the
  // amendment meet few of the rows, so a fifth holds what the rows ask for.
  const KIT = [
    31398, // Tortugan shield
    13379, 13381, 13380, 13378, 13377, // the five pieces of tier-5 Shayzien armour
    11902, // Leaf-bladed sword
    { id: 4160, qty: 2000 }, // Broad arrows
    4170, // Slayer's staff
    22398, // Ivandis flail
    8923, // Witchwood icon
    7159, // Insulated boots
    4168, // Nose peg
    7053, // Bug lantern, lit
    { id: 6696, qty: 200 }, // Ice cooler
    { id: 4161, qty: 200 }, // Bag of salt
  ].map((entry) => (typeof entry === 'number' ? { id: entry, qty: 1 } : entry));
  const kitContext = () => {
    if (!contexts.has('kit')) contexts.set('kit', contextFor(accountWith({ bank: [...bank('mid'), ...KIT] })));
    return contexts.get('kit');
  };
  // The monster a row of some task waits for: with it picked, the row counts.
  const PICKED = [null, 'Desert Lizard', 'Lizardman shaman', 'Dire gryphon'];
  // The activities the rules are run over: the task of every category a row of the table
  // names, the task of every category whose monsters the fixture rows hold (most of which no
  // row names), the Basilisk Knight's page and the three bosses. The other tasks of the
  // fixtures are the same five general tables against no monster, with nothing asked of them.
  const ruledActivities = () => {
    const named = new Set([...tables().slayerRequiredItems.rows.flatMap((row) => row.categories), ...slayerCategories()]);
    return slayerFixtureActivities().filter((anActivity) => anActivity.kind !== 'slayerTask' || named.has(anActivity.title));
  };

  // Every setup of those activities for one bank, each held against checkSetup(): on task in
  // both modes and off task in bank mode (off task Recommended differs in the note about the
  // task alone), and once more with each monster picked that a row of the task waits for.
  // → { setups, problems: [string], seen, carried }; seen counts the ways a row stood, carried
  // what the setups said of what to bring (rules 15, 16 and 19). Run once per bank.
  function ruledRun(bankName) {
    const key = `ruled run, ${bankName}`;
    if (built.has(key)) return built.get(key);
    const ctx = bankName === 'kit' ? kitContext() : contextOf(bankName);
    const seen = { locked: 0, missing: 0, noted: 0, conditional: 0, weaponOfRow: 0, setWorn: 0, offTaskHelmet: 0 };
    const carried = { owned: 0, missing: 0, reminder: 0, waiting: 0, shieldAndPotion: 0, immune: 0, checklist: 0, wikiInventory: 0, examplesBelow: 0, trip: 0 };
    const problems = [];
    let setups = 0;
    for (const anActivity of ruledActivities()) {
      // A monster is picked only where the task has it; any other pick counts as none.
      const monsters = PICKED.filter((monster) => monster === null || anActivity.monsters.some((named) => named.page === monster));
      for (const monster of monsters) {
        for (const onTask of [true, false]) {
          const base = taskCall(anActivity, null, { onTask, monster });
          const summaries = summariseVariants(ctx, base);
          for (const variant of anActivity.variants) {
            for (const mode of onTask ? ['bank', 'recommended'] : ['bank']) {
              const call = { ...base, variant, summaries };
              const result = buildSetup(ctx, call, mode);
              const where = `${anActivity.id}, ${variant.id}, ${mode}, onTask ${onTask}, ${monster ?? 'no monster'}`;
              problems.push(...checkSetup(result, ctx, call).map((problem) => `${where}: ${problem}`));
              setups += 1;

              const required = requiredFor(ctx, call);
              seen.missing += result.blockers.filter((entry) => entry.code === 'MISSING_REQUIRED').length;
              seen.noted += result.notes.filter((entry) => entry.code === 'REQUIRED_NOTE').length;
              seen.conditional += required.rows.filter((state) => state.conditional).length;

              // What to bring: a line per row with something to carry, and the potion of the
              // row that a shield or a potion meets.
              const potion = required.twoWay !== null && !required.twoWay.conditional && required.twoWay.potion !== null;
              if (result.required.length !== required.inventory.length + Number(potion)) problems.push(`${where}: ${result.required.length} lines of what to bring`);
              for (const state of required.inventory) carried[state.reminder ? 'reminder' : state.conditional ? 'waiting' : state.item === null ? 'missing' : 'owned'] += 1;
              if (potion) carried[required.twoWay.state === 'immune' ? 'immune' : 'shieldAndPotion'] += 1;
              // And the default list, exactly where the wiki shows no inventory with the setup, in Recommended:
              // from the bank GearScape packs the trip there (trip.js), borrowed from the page or its own.
              const below = variant.inventories.length === 0
                && (anActivity.extras.length > 0 || anActivity.variants.some((other) => other.kind === 'example' && other.id !== variant.id && other.inventories.length > 0));
              const none = variant.inventories.length === 0 && !below;
              carried[result.checklist !== null ? 'checklist' : none ? 'trip' : below ? 'examplesBelow' : 'wikiInventory'] += 1;
              if ((result.checklist !== null) !== (none && mode !== 'bank')) problems.push(`${where}: the default list stands where it should not, or is missing`);
              if (none && mode === 'bank' && result.inventories.length === 0) problems.push(`${where}: the wiki gives no inventory, and GearScape packs none`);
              if (mode !== 'bank' || variant.kind !== 'table') continue;
              const picks = picksOf(result);
              seen.locked += picks.filter(([slot]) => result.slots[slot].reason.code === 'REQUIRED').length;
              if (required.weapon?.found.length > 0 && !required.weapon.conditional) seen.weaponOfRow += 1;
              if (required.set?.lock) seen.setWorn += 1;
              // Invariant 7 as it reads now: task headgear off task only where a row locks it in.
              for (const [slot, pick] of picks) {
                if (!conditionIndex().isTaskHeadgear(pick.ownedId) || result.context.onTask === true) continue;
                if (result.slots[slot].reason.code !== 'REQUIRED' || required.worn.head?.lock !== true) problems.push(`${where}: ${pick.name} is worn off task and no row locks it in`);
                seen.offTaskHelmet += 1;
              }
            }
          }
        }
      }
    }
    built.set(key, { setups, problems, seen, carried });
    return built.get(key);
  }
  const RULED_BANKS = [...BANKS, 'kit'];

  for (const bankName of RULED_BANKS) {
    it(`rules 12 to 14, 17 and 18 hold for every Slayer fixture activity, every variant and the ${bankName} bank`, () => {
      const { setups, problems } = ruledRun(bankName);

      expect(problems).toEqual([]);
      expect(setups).toBeGreaterThan(800);
    });
  }

  it('rules 12 to 14, 17 and 18: the runs above are not vacuous', () => {
    // 38 categories that a row names and 34 with monsters in the fixture rows, 18 of them both
    // (those of the fixture that no row names are the other 16: since the rows of the six
    // Wilderness bosses, Bears and Skeletons among them; Black Dragons a row names); and the four
    // that are no task.
    expect(ruledActivities()).toHaveLength(38 + 16 + 4);

    const seen = {};
    for (const bankName of RULED_BANKS) {
      for (const [what, count] of Object.entries(ruledRun(bankName).seen)) seen[what] = (seen[what] ?? 0) + count;
    }
    // The Shayzien set is locked in for the one bank that holds it, on the five general tables
    // of the Lizardmen task with the shaman picked, on task and off: 5 * 2.
    const { setWorn, ...others } = seen;
    expect(setWorn).toBe(10);
    // Every other way a row can stand was met many times.
    for (const [what, count] of Object.entries(others)) expect(count, what).toBeGreaterThan(20);
  });

  it('invariants: rules 15, 16 and 19 hold for every fixture activity, every variant, every bank and both modes', () => {
    // The Slayer activities: every setup of the runs above was held against checkSetup(), which
    // asks the three rules of each. What those setups said of what to bring, over the five banks:
    const carried = {};
    for (const bankName of RULED_BANKS) {
      const run = ruledRun(bankName);
      expect(run.problems, bankName).toEqual([]);
      for (const [what, count] of Object.entries(run.carried)) carried[what] = (carried[what] ?? 0) + count;
    }
    // A line of each kind, a potion that goes with a locked shield and one that needs none, the
    // default list, a wiki inventory in its place, the examples of a page below a table, and the trip
    // GearScape packs where the wiki gives no inventory.
    for (const what of ['owned', 'missing', 'reminder', 'waiting', 'shieldAndPotion', 'immune', 'checklist', 'wikiInventory', 'examplesBelow', 'trip']) {
      expect(carried[what], what).toBeGreaterThan(20);
    }

    // No bank of the fixtures holds an antifire potion without a shield against dragonfire: the
    // one state of the row with two ways the runs above do not meet. The seven tasks the row
    // names, and Vorkath, for such a bank: every setup lists the potion with its warning.
    const potionOnly = contextFor(accountWith({ bank: [{ id: 11951, qty: 4 }, { id: ABYSSAL_WHIP, qty: 1 }, { id: 12954, qty: 1 }, { id: 12926, qty: 1 }] }));
    const dragons = [...tables().slayerRequiredItems.rows.find((row) => row.id === 28).categories.map((category) => slayerEntry(category).activity), slayerBoss('vorkath').activity];
    let warned = 0;
    for (const anActivity of dragons) {
      const base = taskCall(anActivity, null);
      const summaries = summariseVariants(potionOnly, base);
      for (const variant of anActivity.variants) {
        for (const mode of ['bank', 'recommended']) {
          const call = { ...base, variant, summaries };
          const result = buildSetup(potionOnly, call, mode);
          const where = `${anActivity.id}, ${variant.id}, ${mode}`;
          expect(checkSetup(result, potionOnly, call), where).toEqual([]);
          expect(result.required.map((line) => line.reasons.map((entry) => entry.code)), where).toEqual([['REQUIRED_NOTE', 'INV_NEEDS_SHIELD']]);
          expect(result.blockers.filter((entry) => entry.code === 'MISSING_REQUIRED'), where).toEqual([]);
          warned += 1;
        }
      }
    }
    // Seven tasks with the five general tables each, and the three variants of Vorkath's page
    // (two tables and an example): 7 * 5 + 3 = 38 setups, in two modes.
    expect(warned).toBe(38 * 2);

    // The golden pages, every variant, every bank and both modes. No row applies to them here
    // (the activities of the golden pages carry no Slayer category), so nothing is to be brought.
    let lists = 0;
    let setups = 0;
    for (const title of GOLDEN) {
      for (const { ctx, call, result, where } of bothModes(title)) {
        expect(checkSetup(result, ctx, call), where).toEqual([]);
        expect(result.required, where).toEqual([]);
        if (result.checklist !== null) {
          expect(result.inventories, where).toEqual([]);
          expect(result.checklist.heading, where).toEqual(reason('INV_GENERIC'));
          lists += 1;
        }
        setups += 1;
      }
    }
    // 91 variants (83 of stage 2a and the Abyssal Sire's eight tables), four banks, two modes.
    expect(setups).toBe(91 * 4 * 2);
    // Seven of the 91 have no inventory while their page shows none below them either: three
    // tables of "Slayer task/Trolls", the three of "One-defence pure" and the one of
    // "Free-to-play Melee training". The other 35 without an inventory of their own stand above
    // the inventories of their page's examples (Dagannoth Kings 3, Inferno 1, Chambers of Xeric
    // 15, Doom of Mokhaiotl 3, Zulrah 4) or above one that belongs to no variant (Yama 1, and the
    // Abyssal Sire 8 above its one inventory "Melee and ranged"). The seven have the list in
    // Recommended; from the bank GearScape packs the trip in its place (trip.js).
    expect(lists).toBe(7 * 4);
  });

  it('checkSetup: rules 15, 16 and 19 each fail on a doctored result', () => {
    const task = (category) => slayerEntry(category).activity;
    const some = (pattern) => expect.arrayContaining([expect.stringMatching(pattern)]);
    const pickOf = (id, name) => ({ itemId: id, name, image: null, ownedId: id, ownedVariant: 'usable', wikiRow: null, wikiTier: null, rows: null });
    // A sound setup of one table of an activity; → the lines checkSetup has after `tamper` changed a copy of it.
    const from = (ctx, anActivity, label, options = {}, mode = 'bank') => {
      const call = taskCall(anActivity, variantNamed(anActivity, label), options);
      const result = buildSetup(ctx, call, mode);
      expect(checkSetup(result, ctx, call)).toEqual([]);
      return (tamper) => {
        const copy = structuredClone(result);
        tamper(copy, result);
        return checkSetup(copy, ctx, call);
      };
    };
    const needsShield = reason('INV_NEEDS_SHIELD', { chosen: 'Extended antifire' });
    const dragonfire = { against: 'dragonfire', anyOf: ['Dragonfire shield', 'Dragonfire ward', 'Ancient wyvern shield', 'Anti-dragon shield'], strength: 'recommended', immunity: ['dragonfire immunity'], withShield: ['an antifire potion'] };

    // 15. The early bank on a Rockslugs task holds 60 bags of salt.
    for (const mode of ['bank', 'recommended']) {
      const salted = from(contextOf('early'), task('Rockslugs'), 'Melee', {}, mode);
      // A line `owned` whose `have` is 0, and one that counts more than was found.
      expect(salted((result) => { result.required[0].have = 0; }), mode)
        .toEqual(some(/^required lines: rule 15, the row against Rockslugs: the line is owned with 0, and 60 were found/));
      expect(salted((result) => { result.required[0].have = 61; }), mode).toEqual(some(/^required lines: rule 15, the row against Rockslugs: the line is owned with 61/));
      // The line taken away, and said twice.
      expect(salted((result) => { result.required = []; }), mode).toEqual(some(/^required lines: rule 15, the row against Rockslugs: 0 lines, and the row has one/));
      expect(salted((result) => { result.required.push(result.required[0]); }), mode).toEqual(some(/^required lines: rule 15, the row against Rockslugs: 2 lines, and the row has one/));
      // Found, and reported as missing all the same.
      expect(salted((result) => { result.blockers.push(reason('MISSING_REQUIRED', { against: 'Rockslugs', anyOf: ['Bag of salt'], strength: 'required' })); }), mode)
        .toEqual(some(/^blockers: rule 15, the row against Rockslugs: a MISSING_REQUIRED stands, and the row is not missing/));
      // The mid bank has none: the blocker of the row removed while its line is `missing`.
      const saltless = from(contextOf('mid'), task('Rockslugs'), 'Melee', {}, mode);
      expect(saltless((result) => { result.blockers = result.blockers.filter((entry) => entry.code !== 'MISSING_REQUIRED'); }), mode)
        .toEqual(some(/^blockers: rule 15, the row against Rockslugs: nothing of it was found, and its MISSING_REQUIRED does not stand once/));
      expect(saltless((result) => { result.required[0].status = 'owned'; }), mode).toEqual(some(/^required lines: rule 15, the row against Rockslugs: nothing of it was found, and the line is owned/));
    }
    // A reminder with a status, and a row that waits for its monster as a blocker.
    const horrors = from(contextOf('mid'), task('Cave Horrors'), 'Melee');
    expect(horrors((result) => { Object.assign(result.required[0], { status: 'missing', have: 0 }); })).toEqual(some(/^required lines: rule 15, the row against Cave Horrors: a count or a status on a reminder/));
    const lizards = from(contextOf('mid'), task('Lizards'), 'Melee');
    expect(lizards((result) => { result.required[0].conditional = false; })).toEqual(some(/^required lines: rule 15, the row against Desert Lizard: conditional is false, and should be true/));
    expect(lizards((result) => { result.blockers.push(reason('MISSING_REQUIRED', { against: 'Desert Lizard', anyOf: ['Ice cooler'], strength: 'required' })); }))
      .toEqual(some(/^blockers: rule 15, the row against Desert Lizard: a MISSING_REQUIRED stands, and the row is not missing/));
    // A line for a task that asks for nothing to carry, and a sentence of a line that says what the user owns.
    const banshees = from(contextOf('mid'), task('Banshees'), 'Melee');
    expect(banshees((result) => { result.required.push({ rowId: 20, against: 'Rockslugs', ref: null, text: 'Bag of salt', have: 0, status: 'missing', conditional: false, reasons: [] }); }))
      .toEqual(some(/^required lines: a line of row 20, which asks for nothing to carry here/));
    const unsound = from(contextOf('early'), task('Rockslugs'), 'Melee');
    expect(unsound((result) => { result.required[0].reasons[0].params = {}; })).toEqual(some(/^required lines: INV_REQUIRED: missing required parameter "against"/));

    // 16. A general table has the default list in Recommended (from the bank GearScape packs the trip in
    // its place, trip.js); the Wilderness table has the wiki's inventory.
    const listed = from(contextOf('mid'), task('Banshees'), 'Melee', {}, 'recommended');
    const packed = from(contextOf('mid'), task('Banshees'), 'Ranged (Wilderness Slayer)');
    const checklist = buildSetup(contextOf('mid'), taskCall(task('Banshees'), variantNamed(task('Banshees'), 'Ranged')), 'recommended').checklist;
    expect(checklist.lines).toHaveLength(3);
    // A checklist next to an inventory.
    expect(packed((result) => { result.checklist = structuredClone(checklist); })).toEqual(some(/^checklist: rule 16: the default list stands next to a wiki inventory of the variant/));
    // Neither an inventory nor the list.
    expect(listed((result) => { result.checklist = null; })).toEqual(some(/^checklist: rule 16: the setup has no wiki inventory and no default list/));
    // The list of a table of Zulrah, whose inventories stand below it as examples.
    const zulrah = activity('Zulrah/Strategies');
    const zulrahCall = callFor(zulrah, variantNamed(zulrah, 'Ranged'));
    const zulrahSetup = structuredClone(buildSetup(contextOf('mid'), zulrahCall, 'bank'));
    expect(checkSetup(zulrahSetup, contextOf('mid'), zulrahCall)).toEqual([]);
    zulrahSetup.checklist = structuredClone(checklist);
    expect(checkSetup(zulrahSetup, contextOf('mid'), zulrahCall)).toEqual(some(/^checklist: rule 16: the default list stands above inventories of the wiki page/));
    // Its heading, and a line that is made to look like a cell of the wiki's grid.
    expect(listed((result) => { result.checklist.heading = reason('INV_SWITCH'); })).toEqual(some(/^checklist, rule 16, heading: it is not INV_GENERIC/));
    expect(listed((result) => { result.checklist.lines[0].status = 'owned'; })).toEqual(some(/^checklist, rule 16, line 1: a status, which only a cell of the wiki's grid has/));
    // A line that names what is not held, and one that calls a held class missing.
    expect(listed((result) => { Object.assign(result.checklist.lines[0], { ref: { ...result.checklist.lines[0].ref, id: 391, wikiName: 'Manta ray' }, reason: reason('INV_CLASS_FOUND', { chosen: 'Manta ray', clsText: 'food', have: 200 }) }); }))
      .toEqual(some(/^checklist, rule 16, line 1: Manta ray is named, and the first found member of the class is Shark/));
    expect(listed((result) => { Object.assign(result.checklist.lines[1], { ref: null, have: 0, reason: reason('INV_CLASS_NONE', { clsText: 'prayer restore' }) }); }))
      .toEqual(some(/^checklist, rule 16, line 2: INV_CLASS_NONE, and Super restore is held/));
    // A line of the wiki's placeholder sentence, which begins "The wiki says".
    expect(listed((result) => { result.checklist.lines[0].reason = reason('INV_PLACEHOLDER', { clsText: 'any good food', chosen: 'Shark' }); }))
      .toEqual(some(/^checklist, rule 16, line 1: the reason is INV_PLACEHOLDER/));
    // A potion against dragonfire added to it.
    expect(listed((result) => { result.checklist.lines.push({ cls: 'antifire', clsText: 'antifire potion', ref: null, have: 0, reason: reason('INV_CLASS_NONE', { clsText: 'antifire potion' }) }); }))
      .toEqual(some(/^checklist, rule 16, lines: the classes are food, prayerRestore, meleeBoost, antifire/));

    // 19. The mid bank on a Blue dragons task: its Anti-dragon shield is locked in, and its
    // Extended antifire is listed without a warning.
    for (const mode of ['bank', 'recommended']) {
      const shielded = from(contextOf('mid'), task('Blue Dragons'), 'Melee', {}, mode);
      // INV_NEEDS_SHIELD put on the line while the shield slot holds the Anti-dragon shield.
      const warnedOf = shielded((result) => { result.required[0].reasons.push(needsShield); });
      expect(warnedOf, mode).toEqual(some(/^required lines: rule 19, the row against dragonfire: INV_NEEDS_SHIELD stands in the state shield/));
      if (mode === 'bank') expect(warnedOf).toEqual(some(/^required lines: rule 19: a potion is said to need a shield, and the shield slot holds Anti-dragon shield/));
      // A blocker of the row next to its line.
      expect(shielded((result) => { result.blockers.push(reason('MISSING_REQUIRED', dragonfire)); }), mode)
        .toEqual(some(/^blockers: rule 19, the row against dragonfire: a MISSING_REQUIRED stands, and the row is not missing/));
      // The line of the potion taken away.
      expect(shielded((result) => { result.required = []; }), mode).toEqual(some(/^required lines: rule 19, the row against dragonfire: 0 lines, and a potion was found/));
    }
    // In bank mode the locked shield replaced by the defender of the wiki's list.
    const shielded = from(contextOf('mid'), task('Blue Dragons'), 'Melee');
    expect(shielded((result) => { result.slots.shield.pick = { ...pickOf(12954, 'Dragon defender'), wikiRow: 2, wikiTier: 1, rows: 3 }; }))
      .toEqual(some(/^shield: rule 19, the row against dragonfire locks the slot, and it does not hold an item of the row with the reason REQUIRED/));
    // A potion that needs a shield and none of the row: the warning taken away.
    const alone = from(contextFor(accountWith({ bank: [{ id: 11951, qty: 4 }, { id: ABYSSAL_WHIP, qty: 1 }] })), task('Blue Dragons'), 'Melee');
    expect(alone((result) => { result.required[0].reasons.pop(); })).toEqual(some(/^required lines: rule 19, the row against dragonfire: INV_NEEDS_SHIELD is missing in the state potionOnly/));
    // The potion of the late bank gives immunity: a warning on it, and the row as a blocker.
    const immune = from(contextOf('late'), task('Blue Dragons'), 'Melee');
    expect(immune((result) => { result.required[0].reasons.push(reason('INV_NEEDS_SHIELD', { chosen: 'Extended super antifire' })); }))
      .toEqual(some(/^required lines: rule 19, the row against dragonfire: INV_NEEDS_SHIELD stands in the state immune/));
    expect(immune((result) => { result.blockers.push(reason('MISSING_REQUIRED', dragonfire)); }))
      .toEqual(some(/^blockers: rule 19, the row against dragonfire: a MISSING_REQUIRED stands, and the row is not missing/));
    // The edge bank has nothing of either way: its warning taken away, and a line made up.
    const none = from(contextOf('edge'), task('Blue Dragons'), 'Melee');
    expect(none((result) => { result.blockers = result.blockers.filter((entry) => entry.code !== 'MISSING_REQUIRED'); }))
      .toEqual(some(/^blockers: rule 19, the row against dragonfire: nothing of it was found, and its MISSING_REQUIRED does not stand once/));
    expect(none((result) => { result.required.push({ rowId: 28, against: 'dragonfire', ref: null, text: 'an antifire potion', have: 0, status: 'missing', conditional: false, reasons: [] }); }))
      .toEqual(some(/^required lines: rule 19, the row against dragonfire: 1 lines, and no potion was found/));

    // A table that leads for the task alone is not said to fit the bank best (plan D19).
    const lava = task('Lava Dragons');
    const forced = from(contextOf('mid'), lava, 'Ranged (Wilderness Slayer)', { master: 'Krystilia' });
    expect(forced((result) => { result.variantReason = reason('VARIANT_DEFAULT', { filled: 3, listed: 10 }); }))
      .toEqual(some(/^variant reason: said to be shown first for what the bank holds, and it is first for the task alone/));
  });

  it('checkSetup: each new rule fails on a doctored result', () => {
    const task = (category) => slayerEntry(category).activity;
    const some = (pattern) => expect.arrayContaining([expect.stringMatching(pattern)]);
    const pickOf = (id, name) => ({ itemId: id, name, image: null, ownedId: id, ownedVariant: 'usable', wikiRow: null, wikiTier: null, rows: null });
    // A sound setup of one table of a task; → the lines checkSetup has after `tamper` changed a copy of it.
    const from = (ctx, anActivity, label, options = {}, mode = 'bank') => {
      const call = taskCall(anActivity, variantNamed(anActivity, label), options);
      const result = buildSetup(ctx, call, mode);
      expect(checkSetup(result, ctx, call)).toEqual([]);
      return (tamper) => {
        const copy = structuredClone(result);
        tamper(copy);
        return checkSetup(copy, ctx, call);
      };
    };
    const missingHelmet = reason('MISSING_REQUIRED', { against: 'Banshees', anyOf: ['Slayer helmet (i)', 'Slayer helmet', 'Earmuffs'], strength: 'required' });

    // 12. The mid bank on a Banshees task wears its Slayer helmet (i) for the row.
    const banshees = from(contextOf('mid'), task('Banshees'), 'Melee');
    // The locked head replaced by another helm of that bank.
    expect(banshees((result) => { result.slots.head.pick = pickOf(10828, 'Helm of Neitiznot'); }))
      .toEqual(some(/^head: rule 12, the row against Banshees locks the slot, and it does not hold an item of the row with the reason REQUIRED/));
    // The right helm, for another reason.
    expect(banshees((result) => { result.slots.head.reason = reason('WIKI_TOP'); }))
      .toEqual(some(/^head: rule 12, the row against Banshees locks the slot/));
    // A blocker added for a row whose slot is locked.
    expect(banshees((result) => { result.blockers.push(missingHelmet); }))
      .toEqual(some(/^blockers: rule 12, the row against Banshees: a MISSING_REQUIRED stands, and the row is not missing/));
    // Its note added, although the slot says it.
    expect(banshees((result) => { result.notes.unshift(reason('REQUIRED_NOTE', { ...missingHelmet.params, conditional: false })); }))
      .toEqual(some(/^notes: rule 12, the row against Banshees: its REQUIRED_NOTE stands, and the setup says it another way/));
    // The edge bank holds nothing of the row: the blocker taken away, and said twice.
    const noHelmet = from(contextOf('edge'), task('Banshees'), 'Melee');
    expect(noHelmet((result) => { result.blockers = []; }))
      .toEqual(some(/^blockers: rule 12, the row against Banshees: nothing of it was found, and its MISSING_REQUIRED does not stand once/));
    expect(noHelmet((result) => { result.blockers.push(result.blockers[0]); })).toEqual(some(/^blockers: rule 12, the row against Banshees: nothing of it was found/));
    // Reported in other words than the row's: with the ending for copies that cannot be used.
    expect(noHelmet((result) => { result.blockers[0].params.held = true; })).toEqual(some(/^blockers: rule 12, the row against Banshees: nothing of it was found/));
    // A row that left its slot to the wiki's list: the note taken away where the pick is another item.
    const ranked = buildActivity({
      id: 'monster:shellbane-gryphon',
      kind: 'monster',
      title: 'Shellbane gryphon',
      pages: [{ page: syntheticPage({ cape: ['Infernal cape', 'Fire cape', 'Tortugan shield'], weapon: ['Abyssal whip'] }), role: 'strategy' }],
      monsters: [{ name: 'Shellbane gryphon', version: '', page: 'Shellbane gryphon' }],
      categories: ['Gryphons'],
      slayer: null,
    }, activityEnv());
    const wikiOrder = from(contextFor(accountWith({ bank: [21295, 31398, ABYSSAL_WHIP].map((id) => ({ id, qty: 1 })) })), ranked, 'Setup 1');
    expect(wikiOrder((result) => { result.notes = result.notes.filter((entry) => entry.code !== 'REQUIRED_NOTE'); }))
      .toEqual(some(/^notes: rule 12, the row against Shellbane gryphon: its REQUIRED_NOTE does not stand once/));
    // In Recommended mode nothing is picked: the note is all there is, and it must stand.
    const wiki = from(contextOf('mid'), task('Banshees'), 'Melee', {}, 'recommended');
    const noteOf = (result) => result.notes.findIndex((entry) => entry.code === 'REQUIRED_NOTE');
    expect(wiki((result) => { result.notes.splice(noteOf(result), 1); })).toEqual(some(/^notes: rule 12, the row against Banshees: its REQUIRED_NOTE does not stand once/));
    expect(wiki((result) => { result.notes[noteOf(result)].params.conditional = true; })).toEqual(some(/^notes: rule 12, the row against Banshees: its REQUIRED_NOTE is not the one the row gives/));
    // A blocker or a note of a row that the table does not apply to the setup.
    expect(banshees((result) => { result.blockers.push(reason('MISSING_REQUIRED', { against: 'Trolls', anyOf: ['Earmuffs'], strength: 'required' })); }))
      .toEqual(some(/^blockers: a MISSING_REQUIRED that no row of required items gives/));
    expect(banshees((result) => { result.notes.push(reason('REQUIRED_NOTE', { against: 'Trolls', anyOf: ['Earmuffs'], strength: 'required', conditional: false })); }))
      .toEqual(some(/^notes: a REQUIRED_NOTE that no row of required items gives/));

    // 13. REQUIRED on a slot no row locks, and on the locked slot under another row's name.
    expect(banshees((result) => { result.slots.ring.reason = reason('REQUIRED', { against: 'Banshees', strength: 'required' }); }))
      .toEqual(some(/^ring: rule 13: the reason REQUIRED stands on a slot no row of required items has/));
    expect(banshees((result) => { result.slots.head.reason = reason('REQUIRED', { against: 'Trolls', strength: 'required' }); }))
      .toEqual(some(/^head: rule 13: REQUIRED names Trolls, and the row is against Banshees/));
    // No slot carries one for a row that waits for its monster.
    const waiting = from(kitContext(), task('Gryphons'), 'Melee');
    expect(waiting((result) => {
      result.slots.cape.pick = pickOf(31398, 'Tortugan shield');
      result.slots.cape.reason = reason('REQUIRED', { against: 'Dire gryphon or Shellbane gryphon', strength: 'strong' });
    })).toEqual(some(/^cape: rule 13: the reason REQUIRED stands on a slot no row of required items has/));

    // 14. A two-handed weapon beside a locked shield: the mid bank's blowpipe on a Basilisks task.
    const basilisks = from(contextOf('mid'), task('Basilisks'), 'Ranged');
    expect(basilisks((result) => {
      result.slots.weapon.pick = { ...pickOf(12926, 'Toxic blowpipe'), wikiRow: 2, wikiTier: 1, rows: 3 };
      result.slots.weapon.reason = reason('WIKI_RANK', { row: 2, of: 3, tier: 1 });
      result.slots.ammo = { ...result.slots.ammo, pick: null, reason: reason('KEEP_EMPTY', { why: 'noneFound' }), warnings: [] };
    })).toEqual(some(/^weapon: rule 14: Toxic blowpipe is two-handed, and the row against Basilisks locks the shield/));

    // 17. A Turoth task for a bank with a Leaf-bladed sword: the whip of the wiki's list worn
    // in its place, and nothing said.
    const turoth = from(kitContext(), task('Turoth'), 'Melee');
    expect(turoth((result) => {
      result.slots.weapon.pick = { ...pickOf(ABYSSAL_WHIP, 'Abyssal whip'), wikiRow: 3, wikiTier: 1, rows: 5 };
      result.slots.weapon.reason = reason('WIKI_RANK', { row: 3, of: 5, tier: 1 });
    })).toEqual(some(/^weapon: rule 17, the row against Turoth: Abyssal whip is not what the row asks for, and the row is not reported as missing/));
    // The row reported as missing although its weapon is worn.
    expect(turoth((result) => {
      result.blockers.push(reason('MISSING_REQUIRED', { against: 'Turoth', anyOf: ['Leaf-bladed battleaxe', 'Leaf-bladed sword', 'Leaf-bladed spear'], strength: 'required' }));
    })).toEqual(some(/^weapon: rule 17, the row against Turoth: the weapon is one of the row, and the row is reported as missing/));
    // The Broad bolts of the mid bank replaced by its Ruby bolts (e).
    const ranged = from(contextOf('mid'), task('Turoth'), 'Ranged');
    expect(ranged((result) => {
      result.slots.ammo.pick = pickOf(9242, 'Ruby bolts (e)');
      result.slots.ammo.reason = reason('FILL_STAT', { basis: 'slotStat', metric: 'ranged strength', value: 103 });
    })).toEqual(some(/^weapon: rule 17, the row against Turoth: Rune crossbow with Ruby bolts \(e\) is not what the row asks for, and the row is not reported as missing/));
    // The crossbow replaced by the blowpipe, which fires no broad ammunition.
    expect(ranged((result) => { result.slots.weapon.pick = pickOf(12926, 'Toxic blowpipe'); }))
      .toEqual(some(/^weapon: rule 17, the row against Turoth: Toxic blowpipe with Broad bolts is not what the row asks for/));

    // 18. The Shayzien set locked in on a Lizardmen task with the shaman picked: one of its
    // five slots replaced.
    const shaman = from(kitContext(), task('Lizardmen'), 'Melee', { monster: 'Lizardman shaman' });
    expect(shaman((result) => { result.slots.feet.pick = pickOf(11840, 'Dragon boots'); }))
      .toEqual(some(/^feet: rule 18, the row against Lizardman shaman locks the set, and the slot does not hold its piece with the reason REQUIRED/));
    expect(shaman((result) => { result.slots.hands.reason = reason('WIKI_TOP'); }))
      .toEqual(some(/^hands: rule 18, the row against Lizardman shaman locks the set/));
    // The edge bank holds three of the five: its warning taken away, and a piece worn for the row.
    const incomplete = from(contextOf('edge'), task('Lizardmen'), 'Melee', { monster: 'Lizardman shaman' });
    expect(incomplete((result) => { result.blockers = []; }))
      .toEqual(some(/^blockers: rule 18, the row against Lizardman shaman: nothing of it was found, and its MISSING_REQUIRED does not stand once/));
    expect(incomplete((result) => {
      result.slots.head.pick = pickOf(SHAYZIEN_HELM_5, 'Shayzien helm (5)');
      result.slots.head.reason = reason('REQUIRED', { against: 'Lizardman shaman', strength: 'recommended' });
    })).toEqual(some(/^head: rule 13: the reason REQUIRED stands on a slot no row of required items has/));

    // 7, as it reads now: task headgear off task where no row locks it in is still a fault.
    const offTask = from(contextOf('mid'), task('Trolls'), 'Melee (Mountain trolls)', { onTask: false });
    expect(offTask((result) => {
      result.slots.head.pick = { ...pickOf(26674, 'Slayer helmet (i)'), wikiRow: 1, wikiTier: 1, rows: 5 };
      result.slots.head.reason = reason('WIKI_TOP');
    })).toEqual(some(/^head: Slayer helmet \(i\) is picked while the account is not known to be on a task/));
    // On a Banshees task the same helmet is the row's, off task too.
    expect(from(contextOf('mid'), task('Banshees'), 'Melee', { onTask: false })(() => {})).toEqual([]);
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

// The invariants of a Wilderness setup (the Wilderness spec's 7.9, its plan's 5.7 with D26 and
// D28): every setup of the six Wilderness pages and of two tasks from Krystilia is sound for the
// four banks, with the rule on and off and at other settings, and each line of checkSetup bites
// on a setup that was tampered with.
describe('invariants: the Wilderness (W§7.9)', () => {
  const LIMIT = 25000;
  const SETTINGS = [{}, { on: false }, { kept: 0 }, { kept: 1 }, { kept: 4 }, { limit: 10000 }, { limit: 100000 }];
  const FIGHTER_TORSO = 10551;
  const FEROCIOUS_GLOVES = 22981;
  const HELM_OF_NEITIZNOT = 10828;
  const ANCIENT_ROBE_TOP = 12193;
  const BLACK_DHIDE_BODY = 2503;
  const DRAGON_MACE = 1434;
  const FACEMASK = 4164;
  const SLAYER_HELMET_I = 26674;

  const withRisk = (call, { kept = 3, limit = LIMIT, on = true } = {}) => ({
    ...call,
    risk: riskProfile(call, { wildernessKept: kept, wildernessLimit: limit, wildernessRiskOff: on ? [] : [call.activity.id] }),
  });
  const wildCall = (title, label, options) => {
    const act = wildernessActivity(title);
    return withRisk(callFor(act, variantNamed(act, label)), options);
  };
  const krystilia = (category, options) => {
    const act = slayerEntry(category).activity;
    return withRisk(taskCall(act, variantNamed(act, 'Melee'), { master: 'Krystilia' }), options);
  };
  const some = (pattern) => expect.arrayContaining([expect.stringMatching(pattern)]);
  // A sound setup; → the lines checkSetup has after `tamper` changed a copy of it.
  const from = (ctx, call, mode = 'bank') => {
    const result = buildSetup(ctx, call, mode);
    expect(checkSetup(result, ctx, call)).toEqual([]);
    return (tamper) => {
      const copy = structuredClone(result);
      tamper(copy);
      return checkSetup(copy, ctx, call);
    };
  };
  // A held item put into a slot by hand, with what riskOf() says it risks.
  const pickOf = (ctx, id) => {
    const { loss, basis, to, plus, keepValue, limitValue, assumed } = riskOf(ctx, id);
    return {
      itemId: id, name: index().nameOf(id), image: null, ownedId: id, ownedVariant: 'usable', wikiRow: null, wikiTier: null, rows: null,
      risk: { loss, basis, to, plus, keepValue, limitValue, kept: false, designated: false, assumed },
    };
  };
  const held = (ids) => accountWith({ bank: ids.map((id) => ({ id, qty: 1 })) });

  // Every setup of one Wilderness page for one bank: each variant in both modes with the rule on
  // and off, and each gear table in bank mode at the other settings.
  function wildernessSetups(title, bankName) {
    const act = wildernessActivity(title);
    const ctx = contextOf(bankName);
    const setups = [];
    for (const options of SETTINGS) {
      const summaries = summariseVariants(ctx, withRisk(callFor(act, null), options));
      const modes = options.on === false || Object.keys(options).length === 0 ? ['bank', 'recommended'] : ['bank'];
      for (const variant of act.variants) {
        if (variant.kind !== 'table' && modes.length === 1) continue;
        for (const mode of modes) {
          const call = { ...withRisk(callFor(act, variant), options), summaries };
          setups.push({ ctx, call, result: buildSetup(ctx, call, mode), where: `${variant.id}, ${bankName} bank, ${mode}, ${JSON.stringify(options)}` });
        }
      }
    }
    return setups;
  }

  for (const bankName of BANKS) {
    it(`invariants: every Wilderness setup of the fixtures is sound in both modes for the ${bankName} bank`, () => {
      let active = 0;
      for (const title of WILDERNESS_GOLDEN) {
        for (const { ctx, call, result, where } of wildernessSetups(title, bankName)) {
          expect(result.risk, where).not.toBeNull();
          expect(checkSetup(result, ctx, call), where).toEqual([]);
          if (result.risk.active) active += 1;
        }
      }
      for (const category of ['Dust Devils', 'Green Dragons']) {
        for (const options of SETTINGS) {
          const ctx = contextOf(bankName);
          const call = krystilia(category, options);
          for (const mode of ['bank', 'recommended']) {
            const result = buildSetup(ctx, call, mode);
            expect(checkSetup(result, ctx, call), `${category}, ${bankName}, ${mode}, ${JSON.stringify(options)}`).toEqual([]);
          }
        }
      }
      // Each of the twelve gear tables, at the five settings with the rule on.
      expect(active).toBe(12 * 6);
    }, 60000);
  }

  it('invariants: the edge bank\'s Fighter torso (or) is never worn under the rule', () => {
    expect(bank('edge').some((item) => item.id === FIGHTER_TORSO_OR)).toBe(true);
    for (const { result, where } of wildernessSetups(VETION_PAGE, 'edge')) {
      if (result.risk.active) expect(Object.values(result.slots).map((slot) => slot.pick?.ownedId), where).not.toContain(FIGHTER_TORSO_OR);
    }
  }, 30000);

  it('invariants: each invariant of W§7.9 fails once on a doctored result (1 to 4)', () => {
    const ctx = contextOf('mid');
    const vetion = from(ctx, wildCall(VETION_PAGE, 'Melee'));

    // 1. The Fighter torso, lost for good, worn in the body slot.
    expect(vetion((result) => { result.slots.body.pick = pickOf(ctx, FIGHTER_TORSO); })).toEqual(some(/^risk 1: body: Fighter torso /));
    // 2. The Ferocious gloves: no rule, and the game values them at 100,000, over the limit.
    expect(vetion((result) => { result.slots.hands.pick = pickOf(ctx, FEROCIOUS_GLOVES); })).toEqual(some(/^risk 2: hands: Ferocious gloves /));
    // 3. The Helm of Neitiznot (44,835.5) worn and not kept.
    expect(vetion((result) => { result.slots.head.pick = pickOf(ctx, HELM_OF_NEITIZNOT); })).toEqual(some(/^risk 3: head: Helm of Neitiznot /));
    // 4. The kept items in another order, and a designated item left out of them.
    expect(vetion((result) => { result.risk.keptItems.reverse(); })).toEqual(some(/^risk 4: /));
    expect(vetion((result) => { result.risk.keptItems.pop(); })).toEqual(some(/^risk 4: .*Dragon defender/));
  });

  it('invariants: each invariant of W§7.9 fails once on a doctored result (5 to 10)', () => {
    const ctx = contextOf('mid');
    // 5. S15: the Dragon mace (29,350) is the one keeper; the Ancient robe top (24,674 × 1.25 =
    // 30,842.5) worn in the body's place could be kept instead.
    const act = syntheticActivity({ weapon: ['Dragon mace'], body: ['Ancient robe top', "Black d'hide body"] });
    const robeCtx = contextFor(held([DRAGON_MACE, ANCIENT_ROBE_TOP, BLACK_DHIDE_BODY]));
    const robe = from(robeCtx, withRisk(callFor(act, act.variants[0], { zone: 'in', wilderness: true }), { kept: 1 }));
    expect(robe((result) => { result.slots.body.pick = pickOf(robeCtx, ANCIENT_ROBE_TOP); })).toEqual(some(/^risk 5: body: Ancient robe top /));

    const vetion = from(ctx, wildCall(VETION_PAGE, 'Melee'));
    // 6. A figure that is not the sum of what is lost, and a pick that says another loss.
    expect(vetion((result) => { result.risk.total += 1; })).toEqual(some(/^risk 6: /));
    expect(vetion((result) => { result.slots.ring.pick.risk.loss = 0; })).toEqual(some(/^risk 6: ring: /));
    expect(vetion((result) => { result.risk.notCounted.push('Abyssal whip'); })).toEqual(some(/^risk 6: /));

    // 7. A piece of the crystal set worn at Callisto with the late bank.
    const late = contextOf('late');
    const callisto = from(late, wildCall('Callisto/Strategies', 'Ranged'));
    const crystalHelm = index().idsOfName('Crystal helm')[0];
    expect(callisto((result) => {
      result.slots.head.pick = pickOf(late, crystalHelm);
      result.slots.head.reason = reason('WIKI_TOP');
    })).toEqual(some(/^risk 7: head: Crystal helm /));

    // 8. Four items over the limit worn, three kept.
    expect(vetion((result) => { result.slots.head.pick = pickOf(ctx, HELM_OF_NEITIZNOT); })).toEqual(some(/^risk 8: /));
    // RISK_MODE only where the rule ran.
    expect(vetion((result) => { result.notes = result.notes.filter((entry) => entry.code !== 'RISK_MODE'); })).toEqual(some(/^risk 8: /));

    // 9. RISK_TOTAL without RISK_EXCLUDES; a designated helmet that converts without RISK_ASSUMED_VALUE.
    expect(vetion((result) => { result.notes = result.notes.filter((entry) => entry.code !== 'RISK_EXCLUDES'); })).toEqual(some(/^risk 9: /));
    const devils = from(contextFor(accountWith({ bank: [...bank('mid'), { id: FACEMASK, qty: 1 }] })), krystilia('Dust Devils'));
    expect(devils((result) => { result.slots.head.details = result.slots.head.details.filter((entry) => entry.code !== 'RISK_ASSUMED_VALUE'); }))
      .toEqual(some(/^risk 9: head: /));

    // 10. A slot emptied for the limit that has a cheap candidate: the late bank's neck at Calvar'ion.
    const calvarion = from(late, wildCall("Calvar'ion/Strategies", 'Melee'));
    expect(calvarion((result) => {
      result.slots.neck = { ...result.slots.neck, pick: null, reason: reason('KEEP_EMPTY', { why: 'riskLimit', limit: LIMIT }), details: [], warnings: [] };
    })).toEqual(some(/^risk 10: neck: /));
    // A slot whose one cheap candidate the order check passes over (S15: the Ancient robe top,
    // 24,674 × 1.25 = 30,842.5, against the Dragon mace's 29,350) is empty for the limit, and sound.
    const alone = syntheticActivity({ weapon: ['Dragon mace'], body: ['Ancient robe top'] });
    const aloneCtx = contextFor(held([DRAGON_MACE, ANCIENT_ROBE_TOP]));
    const aloneCall = withRisk(callFor(alone, alone.variants[0], { zone: 'in', wilderness: true }), { kept: 1 });
    const emptied = buildSetup(aloneCtx, aloneCall, 'bank');
    expect(emptied.slots.body.reason).toEqual(reason('KEEP_EMPTY', { why: 'riskLimit', limit: LIMIT }));
    expect(checkSetup(emptied, aloneCtx, aloneCall)).toEqual([]);
  });

  it('invariants: an item of a locked slot over the limit and unkept is a fault of invariant 8 when its row has a wearable cheap found entry, or when RISK_WEAPON_UNKEPT does not name it', () => {
    const helmetOnly = contextOf('mid');
    const alone = from(helmetOnly, krystilia('Dust Devils', { kept: 0 }));
    // The helmet is worn over the limit and unkept, as the row asks: unsaid, it is a fault.
    const unsaid = alone((result) => { result.notes = result.notes.filter((entry) => entry.params?.role !== 'required'); });
    expect(unsaid).toEqual(some(/^risk 8: /));
    expect(unsaid).toEqual(some(/^risk 3: head: Slayer helmet \(i\) /));

    // With the Facemask found the row is met under the limit: the helmet worn in its place is a
    // fault even with its sentence.
    const masked = contextFor(accountWith({ bank: [...bank('mid'), { id: FACEMASK, qty: 1 }] }));
    const facemask = from(masked, krystilia('Dust Devils', { kept: 0 }));
    expect(facemask((result) => {
      result.slots.head.pick = pickOf(masked, SLAYER_HELMET_I);
      result.notes.push(reason('RISK_WEAPON_UNKEPT', { item: 'Slayer helmet (i)', gp: 854552.5, role: 'required', limit: LIMIT }));
    })).toEqual(some(/^risk 8: /));
  });

  it('invariants: risk 3 fails on 100 bolts over the limit where cheap listed ones are found; risk 8 fails on a weapon over the limit at kept 0 where a cheap listed one is found, and passes the role cheapest where none is', () => {
    // The stage 3b part 1 plan, 5.1. 3: the King Black Dragon's crossbow table with a Dragon
    // crossbow in place of the mid bank's Rune crossbow, its Diamond bolts (e) (127 each: 100 cost 12,700) and Diamond dragon bolts (e)
    // (2,734 each: 100 cost 273,400). The rule brings the Diamond bolts (e).
    const DIAMOND_BOLTS_E = 9243;
    const DIAMOND_DRAGON_BOLTS_E = 21946;
    const kbd = () => wildCall('King Black Dragon/Strategies', 'Crossbow & shield');
    const boltsCtx = contextFor(accountWith({ bank: [...bank('mid').filter((item) => item.id !== 9185), { id: 21902, qty: 1 }, { id: DIAMOND_DRAGON_BOLTS_E, qty: 100 }] }));
    const bolts = from(boltsCtx, kbd());
    const dragonBolts = (result) => {
      result.slots.ammo.pick = { ...result.slots.ammo.pick, itemId: DIAMOND_DRAGON_BOLTS_E, ownedId: DIAMOND_DRAGON_BOLTS_E, name: 'Diamond dragon bolts (e)' };
    };
    expect(bolts(dragonBolts)).toEqual(some(/^risk 3: ammo: 100 of Diamond dragon bolts \(e\) cost /));
    // Said to be the cheapest found, it is a fault all the same: the Diamond bolts (e) are within it.
    expect(bolts((result) => {
      dragonBolts(result);
      result.slots.ammo.warnings = [reason('RISK_AMMO', { item: 'Diamond dragon bolts (e)', gp: 2734, stack: 100, stackGp: 273400, limit: LIMIT, over: true })];
    })).toEqual(some(/^risk 3: ammo: .*Diamond bolts \(e\) .*the limit or less/));
    // With the dragon bolts alone, worn over the limit and said so, the setup is sound; unsaid, a fault.
    const dearCtx = contextFor(accountWith({ bank: [...bank('mid').filter((item) => ![9185, DIAMOND_BOLTS_E].includes(item.id)), { id: 21902, qty: 1 }, { id: DIAMOND_DRAGON_BOLTS_E, qty: 100 }] }));
    const dear = from(dearCtx, kbd());
    expect(dear((result) => { result.slots.ammo.warnings = result.slots.ammo.warnings.filter((entry) => entry.code !== 'RISK_AMMO'); }))
      .toEqual(some(/^risk 3: ammo: 100 of Diamond dragon bolts \(e\) cost .*RISK_AMMO/));

    // 8: Vet'ion with the mid bank, the Ursine chainmace (4,315,789.5) and the Dragon mace
    // (29,350), at kept 0 and 50,000: the mace is worn. The chainmace in its place is a fault, said
    // to be the cheapest or not.
    const URSINE_CHAINMACE = 27660;
    const maceCtx = contextFor(accountWith({ bank: [...bank('mid'), { id: URSINE_CHAINMACE, qty: 1 }, { id: DRAGON_MACE, qty: 1 }] }));
    const mace = from(maceCtx, wildCall(VETION_PAGE, 'Melee', { kept: 0, limit: 50000 }));
    const chainmace = (role) => (result) => {
      result.slots.weapon.pick = pickOf(maceCtx, URSINE_CHAINMACE);
      result.notes.push(reason('RISK_WEAPON_UNKEPT', { item: 'Ursine chainmace', gp: 4315789.5, ...(role ? { role, limit: 50000 } : {}) }));
    };
    for (const role of ['cheapest', null]) expect(mace(chainmace(role)), String(role)).toEqual(some(/^risk 8: Ursine chainmace is worn over the limit with nothing kept, and Dragon mace /));

    // With two listed weapons both over 25,000 (the hasta, 1,300,514; the Leaf-bladed battleaxe,
    // 60,006.5) the battleaxe is worn with the role cheapest, and the setup is sound.
    const ZAMORAKIAN_HASTA = 11889;
    const LEAF_BLADED_BATTLEAXE = 20727;
    const twoCtx = contextFor(accountWith({ bank: [...bank('mid'), { id: ZAMORAKIAN_HASTA, qty: 1 }, { id: LEAF_BLADED_BATTLEAXE, qty: 1 }] }));
    const twoCall = wildCall(VETION_PAGE, 'Melee', { kept: 0 });
    const two = buildSetup(twoCtx, twoCall, 'bank');
    expect(two.slots.weapon.pick.ownedId).toBe(LEAF_BLADED_BATTLEAXE);
    expect(two.notes.filter((entry) => entry.code === 'RISK_WEAPON_UNKEPT')).toEqual([reason('RISK_WEAPON_UNKEPT', { item: 'Leaf-bladed battleaxe', gp: 60006.5, role: 'cheapest', limit: LIMIT })]);
    expect(checkSetup(two, twoCtx, twoCall)).toEqual([]);
    const doctored = from(twoCtx, twoCall);
    // The note without its role, and the dearer hasta worn in its place, are faults.
    expect(doctored((result) => {
      result.notes = result.notes.map((entry) => (entry.code === 'RISK_WEAPON_UNKEPT' ? reason('RISK_WEAPON_UNKEPT', { item: 'Leaf-bladed battleaxe', gp: 60006.5 }) : entry));
    })).toEqual(some(/^risk 8: .*role cheapest/));
    expect(doctored((result) => {
      result.slots.weapon.pick = pickOf(twoCtx, ZAMORAKIAN_HASTA);
      result.notes = result.notes.map((entry) => (entry.code === 'RISK_WEAPON_UNKEPT' ? reason('RISK_WEAPON_UNKEPT', { item: 'Zamorakian hasta', gp: 1300514, role: 'cheapest', limit: LIMIT }) : entry));
    })).toEqual(some(/^risk 8: Zamorakian hasta is worn over the limit with nothing kept, and Leaf-bladed battleaxe .*costs less to lose/));
    // Without a listed weapon found the whip over the limit is a fault while a cheap fill exists
    // (the mid bank's Dragon dagger(p++), 17,069).
    const plainCtx = contextOf('mid');
    const plain = from(plainCtx, wildCall(VETION_PAGE, 'Melee', { kept: 0 }));
    expect(plain((result) => {
      result.slots.weapon.pick = pickOf(plainCtx, 4151);
      result.notes.push(reason('RISK_WEAPON_UNKEPT', { item: 'Abyssal whip', gp: 786126.5 }));
    })).toEqual(some(/^risk 8: Abyssal whip is worn over the limit with nothing kept, and Dragon dagger\(p\+\+\) /));
  });

  it('invariants: the lines of the switch off, of the death table, of the zone, of the rows and of the inventory', () => {
    const ctx = contextOf('mid');
    // The switch off: the torso unsaid, or an item meant to be kept.
    const off = from(ctx, wildCall(VETION_PAGE, 'Melee', { on: false }));
    expect(off((result) => { result.notes = result.notes.filter((entry) => entry.code !== 'RISK_GONE_WORN'); })).toEqual(some(/^risk off: /));
    expect(off((result) => { result.slots.weapon.pick.risk.designated = true; })).toEqual(some(/^risk off: /));
    expect(off((result) => { result.notes = result.notes.filter((entry) => entry.code !== 'RISK_MODE_OFF'); })).toEqual(some(/^risk off: /));

    // A profile and no death table.
    const call = wildCall(VETION_PAGE, 'Melee');
    const bare = contextFor(accountWith({ bank: bank('mid') }), { deathIndex: null });
    expect(checkSetup(buildSetup(bare, call, 'bank'), bare, call)).toEqual([expect.stringMatching(/^risk table: /)]);

    // The zone: a Wilderness setup without its risk; a setup far from it with one, or with a note of it.
    const vetion = from(ctx, call);
    expect(vetion((result) => { result.risk = null; })).toEqual(some(/^risk zone: /));
    expect(vetion((result) => { result.risk.limit = 50000; })).toEqual(some(/^risk zone: /));
    const zulrah = activity('Zulrah/Strategies');
    const far = from(ctx, callFor(zulrah, variantNamed(zulrah, 'Magic')));
    expect(far((result) => { result.risk = structuredClone(buildSetup(ctx, call, 'bank').risk); })).toEqual(some(/^risk zone: /));
    expect(far((result) => { result.notes.push(reason('RISK_EXCLUDES')); })).toEqual(some(/^risk zone: notes: RISK_EXCLUDES /));

    // Recommended: a row of the table without what it costs to lose.
    const wiki = from(ctx, call, 'recommended');
    expect(wiki((result) => {
      const torso = result.slots.body.rows[0].parts[0].tiers[0].alts[0];
      torso.risk = null;
    })).toEqual(some(/^risk rows: body: Fighter torso /));

    // An inventory whose worth is not that of its found lines.
    expect(vetion((result) => { result.inventories[0].risk.total += 1; })).toEqual(some(/^inventory 1, risk: /));
  });
});

// The stand-ins of switches from the bank (the set alternative plan, 5.1, task 2): checkInventory
// holds every stand-in to the bank, the setup on screen, the grid and the class of the wiki's item,
// and fails a gear switch left empty while a stand-in exists. The bank is the invented one of the
// Sire tests (switches.test.js); the setup on screen is "Melee - Defence reduction", whose walk
// wears the Abyssal whip, the Dragon defender and the Fire cape and carries nothing, and under
// which the page's one inventory takes the Toxic blowpipe for the Scorching bow, the Trident of
// the Seas for the Blood ancient sceptre, the Dragon claws for the Burning claws and Ava's
// accumulator for Ava's assembler.
describe('invariants: stand-ins', () => {
  const SIRE = 'Abyssal Sire/Strategies';
  const TOXIC_BLOWPIPE = 12926;
  const TRIDENT_OF_THE_SEAS = 11907;
  const DRAGON_CLAWS = 13652;
  const AVAS_ACCUMULATOR = 10499;
  const DRAGON_DEFENDER = 12954;
  const FIRE_CAPE = 6570;
  const DRAMEN_STAFF = 772;
  const ARMADYL_CROSSBOW = 11785;
  const SIRE_BANK = [
    [TOXIC_BLOWPIPE], [TRIDENT_OF_THE_SEAS], [DRAGON_CLAWS], [AVAS_ACCUMULATOR], [ABYSSAL_WHIP], [DRAGON_DEFENDER], [FIRE_CAPE], [DRAMEN_STAFF],
    [13441, 12], [3024, 10],
  ].map(([id, qty = 1]) => ({ id, qty }));
  const some = (pattern) => expect.arrayContaining([expect.stringMatching(pattern)]);

  it('invariants: checkInventory fails a stand-in that is worn, one named by another cell, one of another class, one whose ownedId is not held, one of Recommended, and a cell left missing where a stand-in exists; it passes a stood-in group in notFound', () => {
    const sire = activity(SIRE);
    const call = callFor(sire, sire.variants.find((variant) => variant.id === `${SIRE}#g5`));
    const ctx = contextFor(accountWith({ bank: SIRE_BANK }));
    const result = buildSetup(ctx, call, 'bank');
    const worn = WORN_SLOTS.map((slot) => result.slots[slot].pick?.ownedId).filter(Number.isInteger);
    expect(worn).toEqual(expect.arrayContaining([ABYSSAL_WHIP, DRAGON_DEFENDER, FIRE_CAPE]));
    const [below] = otherInventories(ctx, call, 'bank', { worn, carried: result.special });
    const grid = sire.extras[0];
    const forNone = { ...call, variant: null };
    const roles = createRoleBook(ctx, call, { worn, carried: result.special });
    const at = (name) => below.cells.findIndex((cell) => cell?.ref?.wikiName === name);
    const view = (name, id) => ({ wikiName: name, kind: 'item', id, image: index().imageOf(id) });
    const checked = (tamper = () => {}, mode = 'bank') => {
      const copy = structuredClone(below);
      tamper(copy);
      return checkInventory(copy, grid, ctx, forNone, mode, { carried: result.special, roles: mode === 'bank' ? roles : null, trip: true });
    };

    // Sound, with the four stood-in groups among what was not found.
    expect(below.cells.filter((cell) => cell?.standIn).map((cell) => [cell.ref.wikiName, cell.standIn.ownedId])).toEqual([
      ["Ava's assembler", AVAS_ACCUMULATOR], ['Scorching bow', TOXIC_BLOWPIPE], ['Burning claws', DRAGON_CLAWS], ['Blood ancient sceptre', TRIDENT_OF_THE_SEAS],
    ]);
    expect(below.notFound.map((entry) => entry.raw)).toEqual(expect.arrayContaining(['Scorching bow', 'Blood ancient sceptre', 'Burning claws', "Ava's assembler"]));
    expect(checked()).toEqual([]);
    // The check of the setup holds the variant's own inventories the same way (none here).
    expect(checkSetup(result, ctx, call)).toEqual([]);

    // Worn: the claws cell drawn as the whip the setup wears (one held).
    const claws = at('Burning claws');
    expect(checked((copy) => {
      copy.cells[claws].standIn.ownedId = ABYSSAL_WHIP;
      copy.cells[claws].chosen = view('Abyssal whip', ABYSSAL_WHIP);
    })).toEqual(some(new RegExp(`^slot ${claws + 1}: the stand-in Abyssal whip is worn by the setup on screen`)));
    // Named by another cell: the bow cell drawn as the Dramen staff the grid packs, which is melee besides.
    const bow = at('Scorching bow');
    const dramen = checked((copy) => {
      copy.cells[bow].standIn.ownedId = DRAMEN_STAFF;
      copy.cells[bow].chosen = view('Dramen staff', DRAMEN_STAFF);
    });
    expect(dramen).toEqual(some(new RegExp(`^slot ${bow + 1}: the stand-in Dramen staff is named by another cell of the grid`)));
    expect(dramen).toEqual(some(new RegExp(`^slot ${bow + 1}: the stand-in Dramen staff is melee, and Scorching bow is ranged`)));
    // Another class, said by the stand-in itself.
    expect(checked((copy) => { copy.cells[bow].standIn.cls = 'magic'; })).toEqual(some(new RegExp(`^slot ${bow + 1}: the stand-in says it is magic, and Toxic blowpipe is ranged`)));
    // Not held: an Armadyl crossbow the bank does not hold.
    expect(checked((copy) => {
      copy.cells[bow].standIn.ownedId = ARMADYL_CROSSBOW;
      copy.cells[bow].chosen = view('Armadyl crossbow', ARMADYL_CROSSBOW);
    })).toEqual(some(new RegExp(`^slot ${bow + 1}: the stand-in Armadyl crossbow is not held`)));
    // Drawn as another item than the stand-in, and of a kind there is none of.
    expect(checked((copy) => { copy.cells[bow].chosen = view('Trident of the Seas', TRIDENT_OF_THE_SEAS); })).toEqual(some(new RegExp(`^slot ${bow + 1}: drawn as Trident of the Seas, and the stand-in is Toxic blowpipe`)));
    expect(checked((copy) => { copy.cells[bow].standIn.kind = 'guess'; })).toEqual(some(new RegExp(`^slot ${bow + 1}: the stand-in is of the kind guess`)));
    // Recommended draws no stand-in.
    expect(checked(() => {}, 'recommended')).toEqual(some(new RegExp(`^slot ${bow + 1}: a stand-in in Recommended mode`)));
    // Left empty while a stand-in exists: the bow cell as it was before task 2.
    expect(checked((copy) => {
      Object.assign(copy.cells[bow], { status: 'missing', chosen: null, standIn: null, held: 0, warning: null, reason: reason('INV_SWITCH_MISSING', { item: 'Scorching bow' }) });
    })).toEqual(some(new RegExp(`^slot ${bow + 1}: Scorching bow is left empty, and Toxic blowpipe stands in for it`)));
    // A stood-in group is not found: listed it passes, left out of the list it is missing.
    expect(checked((copy) => { copy.notFound = copy.notFound.filter((entry) => entry.raw !== 'Scorching bow'); })).toEqual(some(/^not found: Scorching bow was not found and is not listed/));
  });
});

// Rules 20, 21, 23 and 24 of checkSetup() (the set alternative plan, 5.4, task 7): a set tab, and
// the notes that speak of the tabs a call offers. Each fails on a doctored copy of a sound result.
describe('invariants: set tabs', () => {
  const MASORI_BODY_F = 27238;
  const NECKLACE_OF_ANGUISH = 19547;
  const AMULET_OF_THE_DAMNED = 12851;
  const some = (pattern) => expect.arrayContaining([expect.stringMatching(pattern)]);
  const pickOf = (id, name) => ({ itemId: id, name, image: null, ownedId: id, ownedVariant: 'usable', wikiRow: null, wikiTier: null, rows: null });
  const noteOf = (code, params) => reason(code, params);

  // The tabs of a call; from(variant, options) builds one setup with them, checks it is sound and
  // gives the lines checkSetup() has after `tamper` changed a copy (checked against `other`, the
  // call the copy is held to, the call itself by default).
  function tabsOf(anActivity, account) {
    const ctx = contextFor(account);
    const call = callFor(anActivity, null, { onTask: false });
    const summaries = summariseVariants(ctx, call);
    const tabs = setTabsOf(ctx, call, summaries, createRoleBook(ctx, call));
    // kind 'switches' asks for the "Void with switches" tab of the table.
    const from = (label, { setId = null, kind = 'set', given = true } = {}) => {
      const variant = variantNamed(anActivity, label);
      const id = kind === 'switches' ? `switches:void@${variant.id}` : setId === null ? null : `set:${setId}@${variant.id}`;
      const tab = id === null ? null : tabs.find((each) => each.id === id) ?? null;
      const each = { ...call, variant, summaries, ...(given ? { tabs } : {}), ...(tab === null ? {} : { tab }) };
      const result = buildSetup(ctx, each, 'bank');
      expect(checkSetup(result, ctx, each)).toEqual([]);
      return (tamper, other = (own) => own) => {
        const copy = structuredClone(result);
        tamper(copy);
        return checkSetup(copy, ctx, other(each));
      };
    };
    return { from, tabs, ctx };
  }

  it('invariants: rules 20, 21, 23 and 24 fail on doctored results', () => {
    const vorkath = tabsOf(activity('Vorkath/Strategies'), accountWith({ bank: bank('late') }));
    const voidTab = vorkath.from('Ranged', { setId: 'void' });
    const crystalTab = vorkath.from('Ranged', { setId: 'crystal' });

    // 20. With a risk profile, for a set the call offers no tab of, under an id that is not its tab's.
    expect(voidTab(() => {}, (call) => ({ ...call, risk: { zone: 'in', kept: 3, limit: 100000, on: true } })))
      .toEqual(some(/^tab: rule 20: a set tab stands in a setup with a risk profile/));
    expect(voidTab((result) => {
      result.tab.setId = 'justiciar';
      result.tab.set = 'Justiciar armour';
      result.variantId = result.variantId.replace('void', 'justiciar');
    })).toEqual(some(/^tab: rule 20: set:justiciar@.* is not among the tabs the call offers/));
    expect(voidTab((result) => { result.variantId = 'Vorkath/Strategies#g0'; })).toEqual(some(/^tab: rule 20: the setup is Vorkath\/Strategies#g0, and its tab set:void@/));
    // A call that asks for a tab, and a setup that is none.
    expect(voidTab((result) => { delete result.tab; })).toEqual(some(/^tab: rule 20: the call asks for a set tab, and the setup is none/));
    // A tab said to be the setup the bank fits best (task 9: a tab is never the default).
    expect(voidTab((result) => { result.variantReason = reason('VARIANT_DEFAULT', { filled: 8, listed: 11 }); }))
      .toEqual(some(/^variant reason: rule 20: a set tab is said to be shown first for what the bank holds$/));

    // 21. A piece, the companion, the enhancer and the ammunition of a tab.
    expect(voidTab((result) => { result.slots.body.pick = { ...pickOf(MASORI_BODY_F, 'Masori body (f)'), wikiRow: 1, wikiTier: 1, rows: 5 }; }))
      .toEqual(some(/^body: rule 21: the slot holds no piece of the Void Knight set/));
    expect(voidTab((result) => { result.slots.hands.reason = reason('WIKI_TOP'); }))
      .toEqual(some(/^hands: rule 21: the piece of the Void Knight set does not stand for its set \(SET_PIECE\)/));
    expect(crystalTab((result) => { result.slots.weapon.pick = { ...pickOf(20997, 'Twisted bow'), wikiRow: null }; }))
      .toEqual(some(/^weapon: rule 21: the weapon is no companion of the crystal armour set/));
    const zulrah = tabsOf(activity('Zulrah/Strategies'), accountWith({ bank: [...bank('sets'), { id: 11212, qty: 500 }, { id: AMULET_OF_THE_DAMNED, qty: 1 }] }));
    const karil = zulrah.from('Ranged', { setId: 'karil' });
    expect(karil((result) => { result.slots.neck.pick = pickOf(NECKLACE_OF_ANGUISH, 'Necklace of anguish'); }))
      .toEqual(some(/^neck: rule 21: the enhancer of the Karil set that a note of the table asks for is not worn/));
    expect(karil((result) => { result.slots.ammo = { ...result.slots.ammo, pick: null, reason: reason('KEEP_EMPTY', { why: 'noneFound' }), warnings: [], details: [] }; }))
      .toEqual(some(/^ammo: rule 21: the ammunition slot holds nothing the weapon of the Karil set fires/));
    // The helm of another class than the weapon's, on a tab and on any other setup, and no weapon.
    const VOID_MAGE_HELM = 11663;
    expect(voidTab((result) => { result.slots.head.pick = { ...result.slots.head.pick, ownedId: VOID_MAGE_HELM, itemId: VOID_MAGE_HELM, name: 'Void mage helm' }; }))
      .toEqual(some(/^head: rule 21: the helm is for magic, and the weapon is [^,]+, for ranged/));
    expect(vorkath.from('Ranged')((result) => { result.slots.head.pick = { ...result.slots.head.pick, ownedId: VOID_MAGE_HELM, itemId: VOID_MAGE_HELM, name: 'Void mage helm' }; }))
      .toEqual(some(/^head: rule 21: the helm is for magic, and the weapon is [^,]+, for ranged/));
    expect(voidTab((result) => { result.slots.weapon = { ...result.slots.weapon, pick: null, reason: reason('KEEP_EMPTY', { why: 'noneFound' }), warnings: [], details: [] }; }))
      .toEqual(some(/^weapon: rule 21: no weapon is worn with the Void Knight set/));

    // 23. The base's SET_OFFERED taken away, naming another tab, standing without call.tabs; a
    // SKIP_SET_NOT_USED naming a tab the table does not have.
    const base = vorkath.from('Ranged');
    const offeredAt = (result) => result.notes.findIndex((entry) => entry.code === 'SET_OFFERED');
    expect(base((result) => { result.notes.splice(offeredAt(result), 1); })).toEqual(some(/^notes: rule 23: SET_OFFERED names nothing, and the set tabs of this table are Ranged · Void Knight, Ranged · Crystal armour/));
    expect(base((result) => { result.notes[offeredAt(result)] = noteOf('SET_OFFERED', { sets: ['Void Knight'], tabs: ['Ranged · Void Knight'] }); }))
      .toEqual(some(/^notes: rule 23: SET_OFFERED names Ranged · Void Knight, and the set tabs of this table are/));
    const bare = vorkath.from('Ranged', { given: false });
    expect(bare((result) => { result.notes.push(noteOf('SET_OFFERED', { sets: ['Void Knight'], tabs: ['Ranged · Void Knight'] })); }))
      .toEqual(some(/^notes: rule 23: SET_OFFERED names Ranged · Void Knight, and the set tabs of this table are none/));
    expect(voidTab((result) => { result.notes.push(noteOf('SET_OFFERED', { sets: ['Void Knight'], tabs: ['Ranged · Void Knight'] })); }))
      .toEqual(some(/^notes: rule 23: SET_OFFERED names Ranged · Void Knight, and the set tabs of this table are none/));
    expect(base((result) => {
      result.slots.body.skipped.push({ ref: { wikiName: 'Elite void top', kind: 'item', id: 13072, image: null }, reason: noteOf('SKIP_SET_NOT_USED', { item: 'Elite void top', set: 'Void Knight', tab: 'Ranged · Void' }) });
    })).toEqual(some(/^body: rule 23: SKIP_SET_NOT_USED names the setup Ranged · Void, which is no tab of this table for the Void Knight set/));

    // 24. Taken away at CoX, where it holds; standing at Zulrah, whose tables name Void; standing
    // without call.tabs.
    const cox = tabsOf(activity('Chambers of Xeric/Strategies'), accountWith({ bank: bank('sets') }));
    const coxMelee = cox.from('Melee');
    expect(coxMelee((result) => { result.notes = result.notes.filter((entry) => entry.code !== 'VOID_NOT_LISTED'); }))
      .toEqual(some(/^notes: rule 24: VOID_NOT_LISTED does not stand, and the Void set is found and listed nowhere/));
    const listed = noteOf('VOID_NOT_LISTED', { activity: 'Zulrah' });
    expect(zulrah.from('Magic')((result) => { result.notes.push(listed); })).toEqual(some(/^notes: rule 24: VOID_NOT_LISTED stands, and it does not hold here/));
    expect(cox.from('Melee', { given: false })((result) => { result.notes.push(noteOf('VOID_NOT_LISTED', { activity: 'Chambers of Xeric' })); }))
      .toEqual(some(/^notes: rule 24: VOID_NOT_LISTED stands, and it does not hold here/));
    // Naming another activity.
    expect(coxMelee((result) => { result.notes.find((entry) => entry.code === 'VOID_NOT_LISTED').params.activity = 'Zulrah'; }))
      .toEqual(some(/^notes: rule 24: VOID_NOT_LISTED stands, and the Void set is found and listed nowhere/));
  });

  it('invariants: rule 22 fails on a dropped cell the tab does not wear, a worn switch, a helm of the worn class, a switch of a class the grid does not carry, and a missing SWITCHES_OVERFLOW', () => {
    const TRIDENT_OF_THE_SEAS = 11907;
    const VOID_RANGER_HELM = 11664;
    const held = (ids) => accountWith({ bank: ids.map(([id, qty = 1]) => ({ id, qty })) });
    const MAGE = { head: ['Ancestral hat / Void mage helm'], body: ['Ancestral robe top / Elite void top'], legs: ['Ancestral robe bottom / Elite void robe'], hands: ['Tormented bracelet / Void knight gloves'], cape: ['Imbued god cape'], feet: ['Eternal boots'] };
    const RANGE = { head: ['Masori mask (f) / Void ranger helm'], body: ['Masori body (f) / Elite void top'], legs: ['Masori chaps (f) / Elite void robe'], hands: ['Zaryte vambraces / Void knight gloves'], cape: ["Ava's assembler"], feet: ['Pegasian boots'] };
    // A hybrid page: Magic and Ranged name Void; the example wears the mage helm and carries the
    // ranger helm, a rune pouch, a teleport and 25 sharks, and no ranged weapon. The Ranged table's
    // Armadyl crossbow, Twisted buckler and Ruby dragon bolts (e) are added in front, and three of
    // the sharks go below the grid (switches.test.js works it out).
    const hybrid = syntheticLoadouts([
      { label: 'Magic', slots: { ...MAGE, weapon: ['Trident of the seas'], shield: ['Malediction ward'] } },
      { label: 'Ranged', slots: { ...RANGE, weapon: ['Armadyl crossbow'], shield: ['Twisted buckler'], ammo: ['Ruby dragon bolts (e)'] } },
    ], [{
      label: 'Hybrid',
      worn: { head: 'Void mage helm', body: 'Elite void top', legs: 'Elite void robe', hands: 'Void knight gloves', weapon: 'Trident of the seas' },
      grid: { label: 'Hybrid', cells: ['Void ranger helm', 'Rune pouch', 'Teleport to house', ...Array(25).fill('Shark')] },
    }]);
    const account = held([[13072], [13073], [8842], [11663], [VOID_RANGER_HELM], [TRIDENT_OF_THE_SEAS], [11924], [11785], [21000], [21944, 120], [385, 30], [12791], [8013, 5]]);
    const { from, tabs } = tabsOf(hybrid, account);
    const switches = tabs.find((tab) => tab.kind === 'switches');
    expect(switches.baseId).toBe('Synthetic#g0');
    const tab = from('Magic', { kind: 'switches' });
    const base = from('Magic');

    // A sound result first: three switches in front, three sharks below (from() holds it to []).
    expect(tab((result) => {
      expect(result.inventories[0]).toMatchObject({ switches: 3, pushed: 3, switchesOver: 0, dropped: [] });
    })).toEqual([]);
    // A dropped cell the tab does not wear: the ranger helm, which it carries.
    expect(tab((result) => { result.inventories[0].dropped.push({ where: 'cells', at: 0, raw: 'Void ranger helm' }); }))
      .toEqual(some(/^inventory 1, dropped: rule 22: Void ranger helm is dropped, and the tab does not wear every held copy of it/));
    // A worn switch: the Armadyl crossbow cell made the tab's own Trident of the Seas.
    expect(tab((result) => {
      const [cell] = result.inventories[0].cells;
      cell.switchOf.ownedId = TRIDENT_OF_THE_SEAS;
      cell.ref = { wikiName: index().nameOf(TRIDENT_OF_THE_SEAS), kind: 'item', id: result.slots.weapon.pick.itemId, image: null };
    })).toEqual(some(/: rule 22: the switch Trident of the Seas is worn by the setup, and 1 is held/));
    // A helm of another class than the one worn.
    expect(tab((result) => { result.slots.head.pick = { ...result.slots.head.pick, itemId: VOID_RANGER_HELM, ownedId: VOID_RANGER_HELM, name: 'Void ranger helm' }; }))
      .toEqual(some(/^head: rule 22: the slot holds no piece of the Void Knight set for magic/));
    // A switch of a class the grid does not carry.
    expect(tab((result) => { result.inventories[0].cells[0].switchOf.cls = 'melee'; }))
      .toEqual(some(/^switch Armadyl crossbow: rule 22: the switch is for melee, which the tab does not carry/));
    // SWITCHES_OVERFLOW taken away, and miscounted.
    const overflowAt = (result) => result.notes.findIndex((entry) => entry.code === 'SWITCHES_OVERFLOW');
    expect(tab((result) => { result.notes.splice(overflowAt(result), 1); }))
      .toEqual(some(/^notes: rule 22: SWITCHES_OVERFLOW does not stand, and the grid pushes 3 cells and 0 switches below the 28/));
    expect(tab((result) => { result.notes[overflowAt(result)] = reason('SWITCHES_OVERFLOW', { n: 3, m: 2 }); }))
      .toEqual(some(/^notes: rule 22: SWITCHES_OVERFLOW stands, and the grid pushes 3 cells/));
    // The counts of the grid against its cells.
    expect(tab((result) => { result.inventories[0].pushed = 2; })).toEqual(some(/^inventory 1, grid: rule 22: the counts say 3 switches, 2 pushed and 0 below/));
    // A cell pushed below the grid that gives up no slot by D26: the rune pouch, in a shark's place.
    expect(tab((result) => {
      const inventory = result.inventories[0];
      const pouch = inventory.cells.findIndex((cell) => cell?.raw === 'Rune pouch');
      [inventory.cells[pouch], inventory.overflow[0]] = [inventory.overflow[0], inventory.cells[pouch]];
    })).toEqual(some(/^inventory 1, overflow 1: rule 22: Rune pouch is pushed below the grid, and it is no empty, not-found, repeated or consumable cell/));
    // The first inventory not the plan's grid.
    expect(tab((result) => { result.inventories[0].label = 'Another'; })).toEqual(some(/^inventories: rule 22: the first inventory is Another, and the wiki's grid of the tab is Hybrid/));
    // SWITCHES_OFFERED taken away from the base.
    expect(base((result) => { result.notes = result.notes.filter((entry) => entry.code !== 'SWITCHES_OFFERED'); }))
      .toEqual(some(/^notes: rule 23: SWITCHES_OFFERED does not stand, and this table is offered “Void with switches”/));
  });
});
