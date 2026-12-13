// The slot walk of bank mode (amendment 8.3): which item of the synced bank is worn in each
// slot, the one reason it was picked for, and why the items the wiki ranks above it were passed
// over. Most rules run on gear tables written by hand, so that one test shows one rule; the
// golden pages show the rules on real tables.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { buildActivity } from '../../../src/shared/setup/activity.js';
import { buildConditionIndex } from '../../../src/shared/setup/conditions.js';
import { reason, reasonSentence } from '../../../src/shared/setup/reasons.js';
import { requiredFor } from '../../../src/shared/setup/required.js';
import { riskProfile } from '../../../src/shared/setup/risk.js';
import { fillCandidates, selectSlots } from '../../../src/shared/setup/select.js';
import { WORN_SLOTS } from '../../../src/shared/setup/gearCell.js';
import {
  GOLDEN,
  accountWith,
  activity,
  activityEnv,
  bank,
  callFor,
  conditionIndex,
  contextFor,
  groups,
  index,
  monsterRows,
  slayerCategories,
  slayerParsedPage,
  syntheticActivity,
  syntheticPage,
  tables,
  variantNamed,
  weaponListActivity,
  weaponOrder,
  wildernessActivity,
} from './data.js';
import { PICK_BANKS, goldenPicks } from './goldenPicks.js';

const ABYSSAL_WHIP = 4151;
const GRANITE_MAUL = 4153;
const DRAGON_SCIMITAR = 4587;
const DHAROKS_HELM = 4716;
const DHAROKS_GREATAXE = 4718;
const DHAROKS_PLATEBODY = 4720;
const DHAROKS_PLATELEGS = 4722;
const KARILS_LEATHERTOP = 4736;
const TORAGS_PLATEBODY = 4749;
const KARILS_LEATHERTOP_BROKEN = 4944;
const DRAGON_DAGGER_PP = 5698;
const BERSERKER_RING = 6737;
const VOID_KNIGHT_GLOVES = 8842;
const RUNE_CROSSBOW = 9185;
const RUBY_BOLTS_E = 9242;
const DIAMOND_BOLTS_E = 9243;
const FIGHTER_TORSO = 10551;
const HELM_OF_NEITIZNOT = 10828;
const BANDOS_CHESTPLATE = 11832;
const DRAGON_ARROW = 11212;
const TOXIC_BLOWPIPE_EMPTY = 12924;
const TOXIC_BLOWPIPE = 12926;
const DRAGON_DEFENDER = 12954;
const DHAROKS_ARMOUR_SET = 12877;
const SHAYZIEN_HELM_5 = 13379;
const HOLY_BLESSING = 20220;
const TWISTED_BOW = 20997;
const CRYSTAL_HELM = 23971;
const CRYSTAL_BODY = 23975;
const CRYSTAL_LEGS = 23979;
const BOW_OF_FAERDHINEN = 25865;
const TORVA_FULL_HELM = 26382;
// The Slayer helmet (i) of the mid and late banks is the copy imbued at Emir's Arena.
const SLAYER_HELMET_I = 26674;
const BLACK_DHIDE_BODY = 2503;
const RUNE_PLATEBODY = 1127;
const RUNE_KITESHIELD = 1201;
const RUNE_ARROW = 892;
const DRAGON_PLATELEGS = 4087;
const KARILS_LEATHERSKIRT = 4738;
const ZARYTE_VAMBRACES = 26235;
const DRAGON_HUNTER_CROSSBOW = 21012;
const GHRAZI_RAPIER = 22324;
const DRAGON_HUNTER_LANCE = 22978;
const SALVE_AMULET_EI = 26782;
const EMBERLIGHT = 29589;
const DRAGON_HUNTER_WAND = 30070;
const ANCIENT_STAFF = 4675;

// An account whose bank holds these: an id is one of the item, { id, qty } a stack.
const holding = (held, more = {}) => contextFor(accountWith({
  bank: held.map((entry) => (typeof entry === 'number' ? { id: entry, qty: 1 } : entry)),
  ...more,
}));
const ofBank = (name) => contextFor(accountWith({ bank: bank(name) }));
// The selection for the one variant of a table written by hand, or for a variant of a page.
const select = (anActivity, ctx, task, variant = anActivity.variants[0]) =>
  selectSlots(ctx, callFor(anActivity, variant, task), { explain: true });
const codes = (reasons) => reasons.map((entry) => entry.code);
const skips = (slot) => slot.skipped.map(({ ref, reason: why }) => [ref.wikiName, why.code]);
const detail = (slot, code) => slot.details.find((entry) => entry.code === code);
const altsOf = (cells) => (cells ?? []).flatMap((cell) => cell.parts.flatMap((part) => part.tiers.flatMap((tier) => tier.alts)));
// The lists a worn slot is picked from.
const listsOf = (variant, slot) => (slot === 'weapon' ? ['weapon', 'twoHanded'] : [slot]).flatMap((list) => variant.gear.slots[list] ?? []);
const tableVariants = (title) => activity(title).variants.filter((variant) => variant.kind === 'table');

const ON_ZULRAH = { onTask: true, taskName: 'Zulrah' };
const SLAYER_HELMET_PAGE = 'https://oldschool.runescape.wiki/w/Slayer_helmet';
const LANCE_PAGE = 'https://oldschool.runescape.wiki/w/Dragon_hunter_lance';
const DRAGON_RULE = 'A dragon hunter weapon only gives its bonus against dragons.';

// The monster pages of one Slayer category of the fixture rows, as an activity names its monsters.
const monstersOf = (category) => [...new Set(monsterRows().filter((row) => row.categories.includes(category)).map((row) => row.page))]
  .map((page) => ({ name: page, page }));
// An activity fought against these monsters. Zulrah has no attribute at all.
const against = (anActivity, monsters) => ({ ...anActivity, monsters });
const ZULRAH = [{ name: 'Zulrah', page: 'Zulrah' }];
// The condition table with rows changed by their id, resolved as the app resolves it; and an
// account that holds these ids, read with that table.
const conditionsWith = (changes) => buildConditionIndex({
  ...tables().itemConditions,
  rows: tables().itemConditions.rows.map((row) => ({ ...row, ...changes[row.id] })),
}, index(), tables().equipmentSets, groups());
const holdingUnder = (conditions, held, more = {}) =>
  contextFor(accountWith({ bank: held.map((id) => ({ id, qty: 1 })), ...more }), { conditionIndex: conditions });
// A page as the wiki's general Slayer setup: a table that is written for every task.
const generalOf = (page, monsters = []) => buildActivity({
  id: 'slayer:test',
  kind: 'boss',
  title: 'Test task',
  pages: [{ page, role: 'generic' }],
  monsters,
  slayer: null,
}, activityEnv());

describe('select', () => {
  it('a text ref is never a candidate', () => {
    const table = syntheticActivity({ head: ['No such helm', 'Helm of Neitiznot'], special: ['No such weapon'] });
    expect(table.variants[0].gear.slots.head[0].parts[0].tiers[0].alts[0].ref).toMatchObject({ kind: 'text', itemIds: [] });

    const selection = select(table, holding([HELM_OF_NEITIZNOT]));
    const { head } = selection.slots;

    expect(head.pick).toMatchObject({ ownedId: HELM_OF_NEITIZNOT, wikiRow: 2, wikiTier: 1, rows: 2 });
    // Nothing is said of a name that is no item: it was not looked for.
    expect(head.reason).toEqual(reason('WIKI_RANK', { row: 2, of: 2, tier: 1 }));
    expect(head.skipped).toEqual([]);
    expect(selection.special).toEqual([]);
  });

  it('a wrong-slot ref is never a candidate', () => {
    // A whip in a head list. The account holds it, and it is still not worn on the head.
    const table = syntheticActivity({ head: ['Abyssal whip', 'Helm of Neitiznot'] });
    expect(table.variants[0].gear.slots.head[0].parts[0].tiers[0].alts[0].ref).toMatchObject({ kind: 'item', slotOk: false });

    const { head, weapon } = select(table, holding([ABYSSAL_WHIP, HELM_OF_NEITIZNOT])).slots;

    expect(head.pick).toMatchObject({ ownedId: HELM_OF_NEITIZNOT, wikiRow: 2 });
    expect(head.skipped).toEqual([]);
    // The table has no weapon list; the whip is worn as what it is.
    expect(weapon.pick).toMatchObject({ ownedId: ABYSSAL_WHIP, wikiRow: null });
  });

  it('the first found alternative by row, tier and written order is picked', () => {
    const table = syntheticActivity({
      body: ['Torva platebody / Bandos chestplate', "Fighter torso > Karil's leathertop / Black d'hide body", 'Rune platebody'],
    });
    const body = (...held) => select(table, holding(held)).slots.body;
    const notFound = ['Torva platebody', 'Bandos chestplate'];

    // Row 1: the second of two equal alternatives.
    expect(body(BANDOS_CHESTPLATE, FIGHTER_TORSO)).toMatchObject({
      pick: { ownedId: BANDOS_CHESTPLATE, name: 'Bandos chestplate', wikiRow: 1, wikiTier: 1, rows: 3 },
      reason: reason('WIKI_TOP'),
    });
    // Row 2, first tier.
    expect(body(FIGHTER_TORSO, KARILS_LEATHERTOP)).toMatchObject({
      pick: { ownedId: FIGHTER_TORSO, wikiRow: 2, wikiTier: 1, rows: 3 },
      reason: reason('WIKI_RANK', { row: 2, of: 3, tier: 1, betterNotFound: notFound }),
    });
    // Row 2, second tier: of its two alternatives the one written first.
    expect(body(BLACK_DHIDE_BODY, KARILS_LEATHERTOP, RUNE_PLATEBODY).pick).toMatchObject({ ownedId: KARILS_LEATHERTOP, wikiRow: 2, wikiTier: 2 });
    const second = body(BLACK_DHIDE_BODY, RUNE_PLATEBODY);
    expect(second.pick).toMatchObject({ ownedId: BLACK_DHIDE_BODY, wikiRow: 2, wikiTier: 2, rows: 3 });
    expect(second.reason).toEqual(reason('WIKI_RANK', { row: 2, of: 3, tier: 2, betterNotFound: notFound }));
    expect(reasonSentence(second.reason)).toBe(
      'Wiki choice 2 of 3 for this slot. Not found in your synced bank: Torva platebody, Bandos chestplate.' +
      ' It is preference 2 within that row.',
    );
    // Row 3.
    expect(body(RUNE_PLATEBODY)).toMatchObject({
      pick: { ownedId: RUNE_PLATEBODY, wikiRow: 3, wikiTier: 1, rows: 3 },
      reason: reason('WIKI_RANK', { row: 3, of: 3, tier: 1, betterNotFound: notFound }),
    });
  });

  it('WIKI_RANK names at most two better items that were not found', () => {
    const table = syntheticActivity({
      head: ['Torva full helm', 'Rune full helm', "Ahrim's hood", 'Proselyte sallet', 'Helm of Neitiznot'],
    });

    const plain = select(table, holding([HELM_OF_NEITIZNOT])).slots.head;
    expect(plain.reason).toEqual(reason('WIKI_RANK', { row: 5, of: 5, tier: 1, betterNotFound: ['Torva full helm', 'Rune full helm'] }));

    // Only what was not found is named there. The helm the account marked is in the bank.
    const marked = select(table, holding([TORVA_FULL_HELM, HELM_OF_NEITIZNOT], { manual: { unusable: [TORVA_FULL_HELM] } })).slots.head;
    expect(skips(marked)).toEqual([
      ['Torva full helm', 'SKIP_MARKED_UNUSABLE'],
      ['Rune full helm', 'NOT_FOUND'],
      ["Ahrim's hood", 'NOT_FOUND'],
    ]);
    expect(marked.reason.params.betterNotFound).toEqual(['Rune full helm', "Ahrim's hood"]);
  });

  it('skipped holds at most three', () => {
    const table = syntheticActivity({
      head: ['Torva full helm', 'Rune full helm', "Ahrim's hood", 'Proselyte sallet', 'Helm of Neitiznot'],
    });
    const { head } = select(table, holding([HELM_OF_NEITIZNOT])).slots;

    // Four items stand above the pick; the first three are kept, each with its sentence.
    expect(head.skipped).toEqual([
      { ref: { wikiName: 'Torva full helm', kind: 'item', id: TORVA_FULL_HELM, image: index().imageOf(TORVA_FULL_HELM) }, reason: reason('NOT_FOUND', { item: 'Torva full helm' }) },
      { ref: { wikiName: 'Rune full helm', kind: 'item', id: 1163, image: index().imageOf(1163) }, reason: reason('NOT_FOUND', { item: 'Rune full helm' }) },
      { ref: { wikiName: "Ahrim's hood", kind: 'item', id: 4708, image: index().imageOf(4708) }, reason: reason('NOT_FOUND', { item: "Ahrim's hood" }) },
    ]);
    expect(index().imageOf(TORVA_FULL_HELM)).toEqual(expect.any(String));
    // Also when nothing of the list is found.
    expect(select(table, holding([])).slots.head.skipped).toHaveLength(3);
  });

  it('a marked item is passed over with SKIP_MARKED_UNUSABLE', () => {
    const table = syntheticActivity({ weapon: ['Abyssal whip', 'Dragon scimitar'] });
    const marked = { manual: { unusable: [ABYSSAL_WHIP] } };

    const { weapon } = select(table, holding([ABYSSAL_WHIP, DRAGON_SCIMITAR], marked)).slots;
    expect(weapon.pick).toMatchObject({ ownedId: DRAGON_SCIMITAR, wikiRow: 2 });
    expect(weapon.skipped).toEqual([{ ref: expect.objectContaining({ wikiName: 'Abyssal whip' }), reason: reason('SKIP_MARKED_UNUSABLE', { item: 'Abyssal whip' }) }]);
    // The mark is no "not found".
    expect(weapon.reason).toEqual(reason('WIKI_RANK', { row: 2, of: 2, tier: 1 }));

    // And the marked item does not come back as a fill. It was found, so the slot is not
    // empty for nothing having been found: nothing found would help in it.
    const alone = select(table, holding([ABYSSAL_WHIP], marked)).slots.weapon;
    expect(alone.pick).toBeNull();
    expect(alone.reason).toEqual(reason('KEEP_EMPTY', { why: 'nothingUseful' }));
    expect(reasonSentence(alone.reason)).toBe('Empty: nothing found in your synced bank would help in this slot.');
    const unlisted = select(syntheticActivity({ head: ['Helm of Neitiznot'] }), holding([ABYSSAL_WHIP], marked)).slots.weapon;
    expect(unlisted.pick).toBeNull();
  });

  it('a broken copy is passed over with SKIP_BROKEN', () => {
    // 4944 is Karil's leathertop with the version "0".
    expect(index().versionClass(KARILS_LEATHERTOP_BROKEN)).toBe('broken');
    const table = syntheticActivity({ body: ["Karil's leathertop"] });

    const { body } = select(table, holding([KARILS_LEATHERTOP_BROKEN])).slots;
    expect(body.pick).toBeNull();
    expect(body.skipped).toEqual([{ ref: expect.objectContaining({ wikiName: "Karil's leathertop" }), reason: reason('SKIP_BROKEN', { item: "Karil's leathertop" }) }]);
    expect(body.reason).toEqual(reason('KEEP_EMPTY', { why: 'nothingUseful' }));

    // A whole copy next to the broken one is the one that counts.
    const both = select(table, holding([KARILS_LEATHERTOP_BROKEN, KARILS_LEATHERTOP])).slots.body;
    expect(both.pick).toMatchObject({ ownedId: KARILS_LEATHERTOP, ownedVariant: 'usable' });
  });

  it('an uncharged pick carries VARIANT_UNCHARGED', () => {
    const table = syntheticActivity({ weapon: ['Toxic blowpipe'] });

    const { weapon } = select(table, holding([TOXIC_BLOWPIPE_EMPTY])).slots;
    expect(weapon.pick).toMatchObject({ ownedId: TOXIC_BLOWPIPE_EMPTY, ownedVariant: 'uncharged', name: 'Toxic blowpipe (empty)' });
    expect(weapon.reason).toEqual(reason('WIKI_TOP'));
    expect(weapon.warnings).toEqual([reason('VARIANT_UNCHARGED', { item: 'Toxic blowpipe (empty)', version: 'Empty' })]);

    // The charged one carries no warning, and is the one picked when both are held.
    const both = select(table, holding([TOXIC_BLOWPIPE_EMPTY, TOXIC_BLOWPIPE])).slots.weapon;
    expect(both.pick).toMatchObject({ ownedId: TOXIC_BLOWPIPE, ownedVariant: 'usable' });
    expect(both.warnings).toEqual([]);
  });

  it('a degraded pick carries VARIANT_DEGRADED', () => {
    // 4940 is Karil's leathertop with 100 charges left.
    const { body } = select(syntheticActivity({ body: ["Karil's leathertop"] }), holding([4940])).slots;

    expect(body.pick).toMatchObject({ ownedId: 4940, ownedVariant: 'degraded' });
    expect(body.warnings).toEqual([reason('VARIANT_DEGRADED', { item: index().nameOf(4940), version: '100' })]);
  });

  it('a group pick names the found member', () => {
    const table = syntheticActivity({ weapon: ['Abyssal whip'], ammo: ['God blessing'] });

    const { ammo } = select(table, holding([ABYSSAL_WHIP, HOLY_BLESSING])).slots;
    expect(ammo.pick).toMatchObject({ ownedId: HOLY_BLESSING, itemId: HOLY_BLESSING, name: 'Holy blessing', wikiRow: 1, wikiTier: 1, rows: 1 });
    expect(ammo.reason).toEqual(reason('WIKI_TOP'));
    expect(ammo.details).toEqual([reason('WIKI_EQUIVALENT', { ownedName: 'Holy blessing', wikiName: 'God blessing' })]);
  });

  it('a pick found through a set item says so', () => {
    // 12877 is Dharok's armour set, the Grand Exchange item that holds the four pieces.
    const table = syntheticActivity({
      weapon: ["Dharok's greataxe"],
      head: ["Dharok's helm"],
      body: ["Dharok's platebody"],
      legs: ["Dharok's platelegs"],
    });
    const selection = select(table, holding([DHAROKS_ARMOUR_SET]));
    const { head, weapon, shield } = selection.slots;

    // The set is complete and nothing else is found: with it four slots are filled from the list.
    expect(selection.usedSets).toEqual(['dharok']);
    expect(head.pick).toMatchObject({ ownedId: DHAROKS_HELM, name: "Dharok's helm", wikiRow: 1 });
    expect(head.reason).toEqual(reason('SET_PIECE', { set: 'Dharok' }));
    expect(head.details).toEqual([reason('WIKI_EQUIVALENT', { ownedName: "Dharok's armour set", wikiName: "Dharok's helm" })]);
    expect(weapon.pick).toMatchObject({ ownedId: DHAROKS_GREATAXE });
    expect(weapon.reason).toEqual(reason('SET_PIECE', { set: 'Dharok' }));
    expect(shield.reason).toEqual(reason('KEEP_EMPTY', { why: 'twoHanded', weapon: "Dharok's greataxe" }));
  });

  it('Zulrah off task skips the Slayer helmet (i) in row 1 and picks it on a Zulrah task', () => {
    const zulrah = activity('Zulrah/Strategies');
    const ctx = ofBank('mid');

    // Row 1 of the head list in the three tabs that list it.
    for (const label of ['Magic', 'Ranged', 'Melee']) {
      const variant = variantNamed(zulrah, label);
      const offTask = select(zulrah, ctx, { onTask: false }, variant).slots.head;
      const onTask = select(zulrah, ctx, ON_ZULRAH, variant).slots.head;

      expect(offTask.skipped[0], label).toEqual({
        ref: { wikiName: 'Slayer helmet (i)', kind: 'item', id: 11865, image: index().imageOf(11865) },
        reason: reason('SKIP_NOT_ON_TASK', { item: 'Slayer helmet (i)', state: 'none' }),
      });
      expect(offTask.pick, label).not.toBeNull();
      expect(conditionIndex().isTaskHeadgear(offTask.pick.ownedId), label).toBe(false);

      expect(onTask.pick, label).toMatchObject({ ownedId: SLAYER_HELMET_I, name: 'Slayer helmet (i)', wikiRow: 1, wikiTier: 1 });
      expect(onTask.reason, label).toEqual(reason('WIKI_TOP'));
      expect(onTask.skipped, label).toEqual([]);
    }
    // Off task the Magic tab wears the hood of row 3 instead.
    expect(select(zulrah, ctx, { onTask: false }, variantNamed(zulrah, 'Magic')).slots.head.pick).toMatchObject({ name: "Ahrim's hood", wikiRow: 3 });
    // With another task the sentence names it.
    const other = select(zulrah, ctx, { onTask: false, taskName: 'Abyssal demons' }, variantNamed(zulrah, 'Ranged')).slots.head;
    expect(other.skipped[0].reason).toEqual(reason('SKIP_NOT_ON_TASK', { item: 'Slayer helmet (i)', state: 'other', task: 'Abyssal demons' }));
  });

  it('an unknown task skips task headgear with state unknown', () => {
    const zulrah = activity('Zulrah/Strategies');
    const { head } = select(zulrah, ofBank('mid'), { onTask: 'unknown' }, variantNamed(zulrah, 'Ranged')).slots;

    expect(head.skipped[0].reason).toEqual(reason('SKIP_NOT_ON_TASK', { item: 'Slayer helmet (i)', state: 'unknown' }));
    expect(reasonSentence(head.skipped[0].reason)).toBe('Slayer helmet (i): only works on a matching Slayer task. Your task is not known.');
    expect(head.pick?.ownedId).not.toBe(SLAYER_HELMET_I);
  });

  it('a failed condition is said before "not found"', () => {
    // The early bank holds no Slayer helmet. Off task that is not what keeps it off the head.
    const zulrah = activity('Zulrah/Strategies');
    const ctx = ofBank('early');
    expect(ctx.ownership.find({ itemIds: [11865, SLAYER_HELMET_I] })).toBeNull();

    for (const label of ['Magic', 'Ranged', 'Melee']) {
      const { head } = select(zulrah, ctx, { onTask: false }, variantNamed(zulrah, label)).slots;

      expect(head.skipped[0].reason, label).toEqual(reason('SKIP_NOT_ON_TASK', { item: 'Slayer helmet (i)', state: 'none' }));
      const saidOfHelmet = head.skipped.filter((entry) => entry.ref.wikiName === 'Slayer helmet (i)').map((entry) => entry.reason.code);
      expect(saidOfHelmet, label).toEqual(['SKIP_NOT_ON_TASK']);
      expect(head.reason.params.betterNotFound ?? [], label).not.toContain('Slayer helmet (i)');
    }
    // On task the helmet is looked for, and then it is not found.
    const onTask = select(zulrah, ctx, ON_ZULRAH, variantNamed(zulrah, 'Ranged')).slots.head;
    expect(onTask.skipped[0].reason).toEqual(reason('NOT_FOUND', { item: 'Slayer helmet (i)' }));
  });

  it("a note that names another task's category skips the item", () => {
    // The monster slice has no Wyrms; the note must name a category the monster data has.
    const env = { ...activityEnv(), categories: [...slayerCategories(), 'Wyrms'] };
    const table = syntheticActivity({ head: ['Slayer helmet (i) [Only on a Wyrm slayer task]', 'Helm of Neitiznot'] }, {}, env);
    expect(table.variants[0].gear.slots.head[0].parts[0].tiers[0].alts[0].conditions).toEqual([
      { t: 'onTask', category: 'Wyrms', source: 'footnote', text: 'Only on a Wyrm slayer task' },
    ]);
    const ctx = holding([SLAYER_HELMET_I, HELM_OF_NEITIZNOT]);

    const blueDragons = select(table, ctx, { onTask: true, category: 'Blue Dragons', taskName: 'Blue Dragons' }).slots.head;
    expect(blueDragons.pick).toMatchObject({ ownedId: HELM_OF_NEITIZNOT, wikiRow: 2 });
    expect(blueDragons.skipped[0].reason).toEqual(reason('SKIP_NOT_ON_TASK', { item: 'Slayer helmet (i)', state: 'other', task: 'Blue Dragons' }));

    const wyrms = select(table, ctx, { onTask: true, category: 'Wyrms', taskName: 'Wyrms' }).slots.head;
    expect(wyrms.pick).toMatchObject({ ownedId: SLAYER_HELMET_I, wikiRow: 1 });
    expect(wyrms.details).toContainEqual(reason('NOTE_WIKI', { text: 'Only on a Wyrm slayer task' }));
  });

  it('a table condition without a note gives no SKIP_CONDITION', () => {
    // Every SKIP_CONDITION and every NOTE_WIKI quotes a note or a remark the wiki wrote on the
    // very item it stands on. A condition of the condition table has no words to quote.
    let quoted = 0;
    const contexts = { mid: ofBank('mid'), late: ofBank('late') };
    for (const title of GOLDEN) {
      for (const variant of tableVariants(title)) {
        for (const bankName of ['mid', 'late']) {
          const { slots } = select(activity(title), contexts[bankName], { onTask: false }, variant);
          for (const slot of WORN_SLOTS) {
            const alts = altsOf(listsOf(variant, slot));
            const wordsOn = (wikiName) => alts
              .filter((alt) => alt.ref.wikiName === wikiName)
              .flatMap((alt) => [...alt.notes.map((note) => note.text), ...alt.annotations]);
            const where = `${variant.id} ${slot} (${bankName})`;

            for (const { ref, reason: why } of slots[slot].skipped) {
              if (why.code !== 'SKIP_CONDITION') continue;
              expect(wordsOn(ref.wikiName), where).toContain(why.params.text);
              quoted += 1;
            }
            const notes = slots[slot].details.filter((entry) => entry.code === 'NOTE_WIKI');
            if (notes.length === 0) continue;
            const said = alts.flatMap((alt) => [...alt.notes.map((note) => note.text), ...alt.annotations]);
            for (const note of notes) expect(said, where).toContain(note.params.text);
            quoted += notes.length;
          }
        }
      }
    }
    expect(quoted).toBeGreaterThan(20);

    // The Salve amulet's condition (undead targets) comes from the table and has no note. Where
    // it fails, the amulet is no candidate and no sentence is made for it.
    // 26782 is the Salve amulet(ei) of the mid bank; Zulrah is not undead.
    const atZulrah = { ...syntheticActivity({ weapon: ['Abyssal whip'] }), monsters: [{ name: 'Zulrah', page: 'Zulrah' }] };
    const selection = select(atZulrah, holding([ABYSSAL_WHIP, 26782]));
    expect(contextFor(accountWith({})).monstersOf(atZulrah).length).toBeGreaterThan(0);
    expect(selection.slots.neck.pick).toBeNull();
    expect(selection.slots.neck.skipped).toEqual([]);
  });

  it('a condition that cannot be judged keeps the item and shows the note', () => {
    const text = 'Requires the Elite Kourend diary';
    const table = syntheticActivity({ feet: [`Boots of stone [${text}]`, 'Dragon boots'] });
    expect(table.variants[0].gear.slots.feet[0].parts[0].tiers[0].alts[0].conditions).toEqual([
      { t: 'diary', area: 'Kourend & Kebos', tier: 'elite', source: 'footnote', text },
    ]);
    // 23037 are the Boots of stone, 11840 the Dragon boots.
    const feet = (diaries) => select(table, holding([23037, 11840], { diaries })).slots.feet;
    const kourend = (elite) => ({ 'Kourend & Kebos': { easy: true, medium: true, hard: true, elite } });

    // No diary section: not known. The boots stay, and the wiki's own words are shown with them.
    const unknown = feet(undefined);
    expect(unknown.pick).toMatchObject({ ownedId: 23037, wikiRow: 1 });
    expect(unknown.details).toEqual([reason('NOTE_WIKI', { text })]);
    expect(feet(kourend(true)).pick).toMatchObject({ ownedId: 23037, wikiRow: 1 });
    // Known not to hold: the note is quoted as the reason the boots are passed over.
    const unmet = feet(kourend(false));
    expect(unmet.pick).toMatchObject({ ownedId: 11840, wikiRow: 2 });
    expect(unmet.skipped.map((entry) => entry.reason)).toEqual([reason('SKIP_CONDITION', { item: 'Boots of stone', text })]);
  });

  it('a two-handed pick empties the shield slot', () => {
    const table = syntheticActivity({ weapon: ['Toxic blowpipe'], shield: ['Dragon defender'] });
    const selection = select(table, holding([TOXIC_BLOWPIPE, DRAGON_DEFENDER]));

    expect(selection.twoHanded).toBe(true);
    expect(selection.slots.weapon.pick).toMatchObject({ ownedId: TOXIC_BLOWPIPE });
    expect(selection.slots.shield).toEqual({
      pick: null,
      reason: reason('KEEP_EMPTY', { why: 'twoHanded', weapon: 'Toxic blowpipe' }),
      details: [],
      warnings: [],
      skipped: [],
      switches: [],
      alternative: null,
    });
    // Also for a two-handed weapon that fills the slot, and for a shield no list names.
    const filled = select(syntheticActivity({ shield: ['Dragon defender'] }), holding([GRANITE_MAUL, DRAGON_DEFENDER, RUNE_KITESHIELD]));
    expect(filled.slots.weapon.pick).toMatchObject({ ownedId: GRANITE_MAUL, wikiRow: null });
    expect(filled.slots.shield.reason).toEqual(reason('KEEP_EMPTY', { why: 'twoHanded', weapon: 'Granite maul' }));
    expect(filled.twoHanded).toBe(true);
  });

  it('equal row — one-handed wins with a listed shield, two-handed without', () => {
    // Parallel lists, as on One-defence pure: both weapons stand in row 1 of their list.
    const table = syntheticActivity({ weapon: ['Abyssal whip'], twoHanded: ['Granite maul'], shield: ['Dragon defender'] });

    const withShield = select(table, holding([ABYSSAL_WHIP, GRANITE_MAUL, DRAGON_DEFENDER])).slots;
    expect(withShield.weapon.pick).toMatchObject({ ownedId: ABYSSAL_WHIP, wikiRow: 1 });
    expect(withShield.weapon.reason).toEqual(reason('WIKI_TOP'));
    expect(withShield.weapon.details).toEqual([reason('TWO_HANDED_CHOICE', { other: 'Granite maul', rule: 'shieldFound' })]);
    expect(withShield.weapon.alternative).toEqual({
      pick: expect.objectContaining({ ownedId: GRANITE_MAUL, name: 'Granite maul', wikiRow: 1, wikiTier: 1, rows: 1 }),
      reason: reason('ALTERNATIVE', { item: 'Granite maul', kind: 'twoHanded', row: 1, of: 1 }),
    });
    expect(withShield.shield.pick).toMatchObject({ ownedId: DRAGON_DEFENDER });

    // A shield the list does not name does not count: the rule speaks of a listed shield.
    const without = select(table, holding([ABYSSAL_WHIP, GRANITE_MAUL, RUNE_KITESHIELD])).slots;
    expect(without.weapon.pick).toMatchObject({ ownedId: GRANITE_MAUL, wikiRow: 1 });
    expect(without.weapon.details).toEqual([reason('TWO_HANDED_CHOICE', { other: 'Abyssal whip', rule: 'noShieldFound' })]);
    expect(without.weapon.alternative).toEqual({
      pick: expect.objectContaining({ ownedId: ABYSSAL_WHIP, wikiRow: 1 }),
      reason: reason('ALTERNATIVE', { item: 'Abyssal whip', kind: 'oneHanded', row: 1, of: 1 }),
    });
    expect(without.shield.reason).toEqual(reason('KEEP_EMPTY', { why: 'twoHanded', weapon: 'Granite maul' }));

    // The same in one list that mixes the two kinds in one tier.
    const mixed = syntheticActivity({ weapon: ['Granite maul / Abyssal whip'], shield: ['Dragon defender'] });
    expect(select(mixed, holding([ABYSSAL_WHIP, GRANITE_MAUL, DRAGON_DEFENDER])).slots.weapon.pick).toMatchObject({ ownedId: ABYSSAL_WHIP });
    expect(select(mixed, holding([ABYSSAL_WHIP, GRANITE_MAUL])).slots.weapon.pick).toMatchObject({ ownedId: GRANITE_MAUL });
  });

  it('the lower row wins between a one-handed and a two-handed weapon and the loser is the alternative', () => {
    const table = syntheticActivity({ weapon: ['Granite maul', 'Abyssal whip'], shield: ['Dragon defender'] });
    const { weapon, shield } = select(table, holding([ABYSSAL_WHIP, GRANITE_MAUL, DRAGON_DEFENDER])).slots;

    // The shield does not decide here: the maul stands a row above the whip.
    expect(weapon.pick).toMatchObject({ ownedId: GRANITE_MAUL, wikiRow: 1 });
    expect(weapon.details).toEqual([]);
    expect(weapon.alternative).toEqual({
      pick: expect.objectContaining({ ownedId: ABYSSAL_WHIP, wikiRow: 2, rows: 2 }),
      reason: reason('ALTERNATIVE', { item: 'Abyssal whip', kind: 'oneHanded', row: 2, of: 2 }),
    });
    expect(shield.pick).toBeNull();

    const other = syntheticActivity({ weapon: ['Abyssal whip', 'Granite maul'] });
    const turned = select(other, holding([ABYSSAL_WHIP, GRANITE_MAUL])).slots.weapon;
    expect(turned.pick).toMatchObject({ ownedId: ABYSSAL_WHIP, wikiRow: 1 });
    expect(turned.alternative.reason).toEqual(reason('ALTERNATIVE', { item: 'Granite maul', kind: 'twoHanded', row: 2, of: 2 }));
    // One kind only: nothing lost, no alternative.
    expect(select(other, holding([ABYSSAL_WHIP])).slots.weapon.alternative).toBeNull();
  });

  it('the label hint passes a better weapon over with SKIP_LABEL and offers it as the alternative', () => {
    const table = syntheticActivity({ weapon: ['Toxic blowpipe', 'Rune crossbow'] }, { style: 'Ranged (crossbow)' });
    const selection = select(table, holding([TOXIC_BLOWPIPE, RUNE_CROSSBOW, RUBY_BOLTS_E]));
    const { weapon } = selection.slots;

    expect(weapon.pick).toMatchObject({ ownedId: RUNE_CROSSBOW, wikiRow: 2 });
    expect(weapon.reason).toEqual(reason('WIKI_RANK', { row: 2, of: 2, tier: 1 }));
    expect(weapon.skipped).toEqual([{
      ref: expect.objectContaining({ wikiName: 'Toxic blowpipe' }),
      reason: reason('SKIP_LABEL', { item: 'Toxic blowpipe', label: 'a crossbow' }),
    }]);
    expect(weapon.alternative).toEqual({
      pick: expect.objectContaining({ ownedId: TOXIC_BLOWPIPE, wikiRow: 1, rows: 2 }),
      reason: reason('ALTERNATIVE', { item: 'Toxic blowpipe', kind: 'notLabel', row: 1, of: 2 }),
    });
    expect(selection.notes).toEqual([]);
    // The crossbow is worn with a shield hand free.
    expect(selection.twoHanded).toBe(false);
  });

  it('LABEL_MISMATCH drops the hint', () => {
    const table = syntheticActivity({ weapon: ['Toxic blowpipe', 'Rune crossbow'] }, { style: 'Ranged (crossbow)' });
    // A whip is no crossbow either, and no ranged weapon: it changes nothing.
    const selection = select(table, holding([TOXIC_BLOWPIPE, ABYSSAL_WHIP]));
    const { weapon } = selection.slots;

    expect(weapon.pick).toMatchObject({ ownedId: TOXIC_BLOWPIPE, wikiRow: 1 });
    expect(weapon.reason).toEqual(reason('WIKI_TOP'));
    expect(weapon.skipped).toEqual([]);
    expect(weapon.alternative).toBeNull();
    expect(selection.notes).toEqual([reason('LABEL_MISMATCH', { label: 'a crossbow' })]);
    expect(reasonSentence(selection.notes[0])).toBe('The wiki wrote this setup for a crossbow. None was found in your synced bank.');

    // A crossbow the list does not name is what the label asks for: it fills the slot, the
    // hint stays, and the blowpipe is the alternative.
    const filled = select(table, holding([TOXIC_BLOWPIPE, 21902, RUBY_BOLTS_E]));
    expect(filled.slots.weapon.pick).toMatchObject({ ownedId: 21902, name: 'Dragon crossbow', wikiRow: null });
    expect(filled.slots.weapon.reason.code).toBe('FILL_STAT');
    expect(filled.slots.weapon.alternative.reason).toEqual(reason('ALTERNATIVE', { item: 'Toxic blowpipe', kind: 'notLabel', row: 1, of: 2 }));
    expect(filled.notes).toEqual([]);
  });

  it('no listed weapon gives a FILL_STAT weapon with OTHER_CANDIDATES', () => {
    // A melee table that names none of the mid bank's weapons. Its melee weapons compete, less
    // the greataxe of the Dharok set, which is not worn without its set: whip, scimitar, dagger,
    // maul, in the order of fill.test.js. The whip stands above the scimitar on 17 lists.
    const table = syntheticActivity({ weapon: ['Emberlight'] });
    expect(table.variants[0].combatClass).toBe('melee');
    const selection = select(table, ofBank('mid'));
    const { weapon } = selection.slots;

    expect(weapon.pick).toEqual({
      itemId: ABYSSAL_WHIP,
      name: 'Abyssal whip',
      image: index().imageOf(ABYSSAL_WHIP),
      ownedId: ABYSSAL_WHIP,
      ownedVariant: 'usable',
      wikiRow: null,
      wikiTier: null,
      rows: null,
    });
    expect(weapon.reason).toEqual(reason('FILL_STAT', { basis: 'wikiOrder', other: 'Dragon scimitar', lists: 17 }));
    expect(weapon.details).toEqual([reason('OTHER_CANDIDATES', { items: ['Dragon scimitar', 'Dragon dagger'] })]);
    expect(weapon.skipped).toEqual([{ ref: expect.objectContaining({ wikiName: 'Emberlight' }), reason: reason('NOT_FOUND', { item: 'Emberlight' }) }]);
    expect(selection.weaponFill).toBe(true);
    expect(selection.weaponRow).toBeNull();

    // One candidate: by the index, and no others to name.
    const alone = select(table, holding([DRAGON_DAGGER_PP])).slots.weapon;
    expect(alone.pick).toMatchObject({ ownedId: DRAGON_DAGGER_PP, name: 'Dragon dagger(p++)' });
    expect(alone.reason).toMatchObject({ code: 'FILL_STAT', params: { basis: 'index', cls: 'melee' } });
    expect(alone.details).toEqual([]);
    // A ranged table lets no melee weapon fill the slot, and a table of no class every weapon.
    expect(select(syntheticActivity({ weapon: ['Twisted bow'] }), holding([ABYSSAL_WHIP])).slots.weapon.pick).toBeNull();
    expect(select(syntheticActivity({ head: ['Helm of Neitiznot'] }), holding([ABYSSAL_WHIP])).slots.weapon.pick).toMatchObject({ ownedId: ABYSSAL_WHIP });
  });

  it('a weapon the wiki writes behind a "+" is picked when no weapon of a first part is', () => {
    // Fortis Colosseum "Budget", row 1, with a second row written for this test.
    const table = syntheticActivity({
      weapon: [
        "Osmumten's fang / Noxious halberd + Bow of Faerdhinen + Sanguinesti staff / Trident of the Swamp + Venator bow / Toxic blowpipe",
        'Abyssal whip > Dragon scimitar + Rune crossbow',
      ],
    });
    const MAGIC_SHORTBOW_I = 12788;
    const named = (slot) => slot.switches.map((entry) => [entry.ref.wikiName, entry.owned]);

    // The blowpipe stands in the fourth part of row 1. It is the wiki's weapon, not a fill, and
    // the shortbow the lists do not name stays where it is.
    const { weapon } = select(table, holding([TOXIC_BLOWPIPE, MAGIC_SHORTBOW_I])).slots;
    expect(weapon.pick).toMatchObject({ ownedId: TOXIC_BLOWPIPE, wikiRow: 1, wikiTier: 1, rows: 2 });
    expect(weapon.reason).toEqual(reason('WIKI_TOP'));
    expect(weapon.details).toContainEqual(reason('WIKI_EQUAL_ALT', { others: ['Venator bow'] }));
    // The other parts of the cell are its switches, the first part among them.
    expect(named(weapon)).toEqual([["Osmumten's fang", false], ['Bow of Faerdhinen', false], ['Sanguinesti staff', false]]);
    // What was passed over on the way: the weapons of the first parts, then those written before it.
    expect(skips(weapon)).toEqual([["Osmumten's fang", 'NOT_FOUND'], ['Noxious halberd', 'NOT_FOUND'], ['Abyssal whip', 'NOT_FOUND']]);

    // A weapon of a first part is the weapon to wear, also from a lower row: the scimitar of
    // row 2, tier 2, before the blowpipe of row 1.
    const first = select(table, holding([TOXIC_BLOWPIPE, DRAGON_SCIMITAR])).slots.weapon;
    expect(first.pick).toMatchObject({ ownedId: DRAGON_SCIMITAR, wikiRow: 2, wikiTier: 2 });
    expect(first.reason).toEqual(reason('WIKI_RANK', { row: 2, of: 2, tier: 2, betterNotFound: ["Osmumten's fang", 'Noxious halberd'] }));
    // Among the later parts: by row, then tier, then as written. The crossbow of row 2 comes
    // after the blowpipe of row 1, and is picked without it.
    expect(select(table, holding([TOXIC_BLOWPIPE, RUNE_CROSSBOW])).slots.weapon.pick).toMatchObject({ ownedId: TOXIC_BLOWPIPE, wikiRow: 1 });
    const second = select(table, holding([RUNE_CROSSBOW, MAGIC_SHORTBOW_I])).slots.weapon;
    expect(second.pick).toMatchObject({ ownedId: RUNE_CROSSBOW, wikiRow: 2, wikiTier: 1 });
    expect(second.reason.code).toBe('WIKI_RANK');
    expect(named(second)).toEqual([['Abyssal whip', false]]);
    // Nothing of any part: the fill, as before. The first part of row 1 makes it a melee table.
    const fill = select(table, holding([MAGIC_SHORTBOW_I, GRANITE_MAUL])).slots.weapon;
    expect(fill.pick).toMatchObject({ ownedId: GRANITE_MAUL, wikiRow: null });
    expect(fill.reason.code).toBe('FILL_STAT');

    // The table is a melee one by its first parts. With the blowpipe of a later part in hand
    // the setup is worn for Ranged, and the slots the lists leave open are filled for that:
    // the Archers ring (ranged attack 4), not the Berserker ring (strength bonus 4).
    expect(table.variants[0].combatClass).toBe('melee');
    const ARCHERS_RING = 6733;
    const rings = [BERSERKER_RING, ARCHERS_RING];
    const switched = select(table, holding([TOXIC_BLOWPIPE, ...rings])).slots;
    expect(switched.weapon.pick).toMatchObject({ ownedId: TOXIC_BLOWPIPE, wikiRow: 1 });
    expect(switched.ring.pick).toMatchObject({ ownedId: ARCHERS_RING });
    expect(switched.ring.reason).toEqual(reason('FILL_STAT', { basis: 'slotStat', metric: 'ranged attack', value: 4 }));
    // With a weapon of a first part, and with a melee fill, they are filled for melee as before.
    expect(select(table, holding([DRAGON_SCIMITAR, TOXIC_BLOWPIPE, ...rings])).slots.ring.pick).toMatchObject({ ownedId: BERSERKER_RING });
    expect(select(table, holding([GRANITE_MAUL, ...rings])).slots.ring.pick).toMatchObject({ ownedId: BERSERKER_RING });

    // A weapon that stands first in several rows is passed over once (Fortis Colosseum "Magic").
    const staves = syntheticActivity({ weapon: ["Tumeken's shadow + Scythe of Vitur", "Tumeken's shadow + Soulreaper axe + Toxic blowpipe"] });
    const repeated = select(staves, holding([TOXIC_BLOWPIPE])).slots.weapon;
    expect(repeated.pick).toMatchObject({ ownedId: TOXIC_BLOWPIPE, wikiRow: 2 });
    expect(repeated.reason).toEqual(reason('WIKI_RANK', { row: 2, of: 2, tier: 1, betterNotFound: ["Tumeken's shadow", 'Scythe of Vitur'] }));
    expect(skips(repeated)).toEqual([["Tumeken's shadow", 'NOT_FOUND'], ['Scythe of Vitur', 'NOT_FOUND'], ['Soulreaper axe', 'NOT_FOUND']]);

    // The label hint is asked of a later part as of a first one.
    const crossbows = syntheticActivity({ weapon: ['Twisted bow + Toxic blowpipe', 'Armadyl crossbow + Rune crossbow'] }, { style: 'Ranged (crossbow)' });
    const hinted = select(crossbows, holding([TOXIC_BLOWPIPE, RUNE_CROSSBOW, RUBY_BOLTS_E])).slots.weapon;
    expect(hinted.pick).toMatchObject({ ownedId: RUNE_CROSSBOW, wikiRow: 2 });
    expect(hinted.alternative.reason).toEqual(reason('ALTERNATIVE', { item: 'Toxic blowpipe', kind: 'notLabel', row: 1, of: 2 }));
  });

  it('The Whisperer "Magic" — the label names the class where row 1 names two', () => {
    // The weapon rows of the wiki's table: "Tumeken's shadow / Venator bow (for souls)" in row
    // 1, staves below it, the Trident of the Swamp in row 5. The Trident of the Seas is not listed.
    const table = weaponListActivity('The Whisperer/Strategies');
    const [variant] = table.variants;
    expect(variant).toMatchObject({ label: 'Magic', style: 'Magic', combatClass: 'mixed' });
    expect(altsOf(variant.gear.slots.weapon.filter((cell) => cell.row === 1)).map((alt) => alt.ref.wikiName)).toEqual(["Tumeken's shadow", 'Venator bow']);
    expect(altsOf(variant.gear.slots.weapon).map((alt) => alt.ref.wikiName)).not.toContain('Trident of the Seas');

    // The mid bank holds none of the listed weapons, a blowpipe and a Trident of the Seas. The
    // setup is written for Magic: only the bank's magic weapons compete for the slot.
    const { slots } = select(table, ofBank('mid'));
    expect(slots.weapon.pick).toMatchObject({ name: 'Trident of the Seas (full)', wikiRow: null });
    expect(slots.weapon.reason).toEqual(reason('FILL_STAT', { basis: 'magicOrder' }));
    expect(detail(slots.weapon, 'OTHER_CANDIDATES').params.items).not.toContain('Toxic blowpipe');
    // The open slots are filled for Magic too: no ranged cape, boots or ring.
    const metrics = WORN_SLOTS.map((slot) => slots[slot].reason).filter((why) => why.code === 'FILL_STAT' && why.params.basis === 'slotStat').map((why) => why.params.metric);
    expect(metrics.length).toBeGreaterThan(5);
    expect(metrics.filter((metric) => metric.startsWith('ranged') || metric === 'strength bonus' || metric === 'attack bonus')).toEqual([]);
    expect(metrics).toContain('magic attack');
    expect(slots.cape.pick?.name).not.toBe("Ava's accumulator");
    expect(slots.ring.pick).toMatchObject({ name: 'Seers ring' });
  });

  it('The Whisperer — the blessing is worn with a staff, and arrows with the Venator bow', () => {
    // The ammunition list of the wiki's table, as the bucket holds its two cells: "Rada's
    // blessing 4 / Any arrow (if using Venator bow)", then "God blessing / Rada's blessing 3 /
    // Rada's blessing 2". The bracket speaks of the arrows: the blessing is the first choice
    // for the staves of the weapon list, and the Venator bow of row 1 fires arrows.
    const pictured = (name) => `<span class="plink-template">[[File:${name}.png|link=${name}]]</span>[[${name}]]`;
    const ammo = [
      `${pictured("Rada's blessing 4")} / <br>Any [[arrow]] (if using Venator bow)`,
      `${pictured('God blessing')} / ${pictured("Rada's blessing 3")} / ${pictured("Rada's blessing 2")}`,
    ];
    const table = weaponListActivity('The Whisperer/Strategies', undefined, { ammo });
    const [first] = altsOf(table.variants[0].gear.slots.ammo);
    expect(first).toMatchObject({ wikiName: "Rada's blessing 4", annotations: ['/ Any arrow (if using Venator bow)'] });
    // What begins with a sign is the rest of the cell: it is shown, and is no condition.
    expect(first.conditions).toEqual([{ t: 'text', source: 'annotation', text: '/ Any arrow (if using Venator bow)' }]);
    const [RADAS_BLESSING_4] = index().equipmentIdsOfName("Rada's blessing 4");
    const [VENATOR_BOW, TUMEKENS_SHADOW] = [27610, 27275];

    // The late bank wears Tumeken's shadow and holds the blessing: the wiki's first choice.
    const late = select(table, ofBank('late')).slots;
    expect(late.weapon.pick).toMatchObject({ ownedId: TUMEKENS_SHADOW, wikiRow: 1 });
    expect(late.ammo.pick).toMatchObject({ ownedId: RADAS_BLESSING_4, wikiRow: 1 });
    expect(late.ammo.reason).toEqual(reason('WIKI_TOP'));
    expect(late.ammo.details).toContainEqual(reason('NOTE_WIKI', { text: '/ Any arrow (if using Venator bow)' }));
    // The mid bank, a trident in hand: the blessing of row 1 is not found, and that is all
    // that is said of it. Its Holy blessing is a God blessing of row 2.
    const mid = select(table, ofBank('mid')).slots.ammo;
    expect(skips(mid)).toEqual([["Rada's blessing 4", 'NOT_FOUND']]);
    expect(mid.pick).toMatchObject({ ownedId: HOLY_BLESSING, wikiRow: 2 });

    // With the Venator bow and no staff: the bow is a weapon of row 1, and it fires arrows
    // (Fortis Colosseum: "Dragon arrow (if using a venator bow)"). The blessing gives way
    // without a word; the arrows the wiki leaves open ("any arrow") are the best found.
    const bow = select(table, holding([VENATOR_BOW, RADAS_BLESSING_4, { id: DRAGON_ARROW, qty: 500 }])).slots;
    expect(index().equipmentFor(VENATOR_BOW)).toMatchObject({ name: 'Venator bow', category: 'Bow' });
    expect(bow.weapon.pick).toMatchObject({ ownedId: VENATOR_BOW, wikiRow: 1 });
    expect(bow.ammo.pick).toMatchObject({ ownedId: DRAGON_ARROW, wikiRow: null });
    expect(bow.ammo.reason).toEqual(reason('FILL_STAT', { basis: 'slotStat', metric: 'ranged strength', value: 60 }));
    // The wiki's page of the arrows names the Venator bow among those that fire dragon arrows.
    expect(bow.ammo.warnings).toEqual([]);
    expect(bow.ammo.skipped).toEqual([]);
    // Without arrows in the bank the slot is empty; the blessing is no ammunition for a bow.
    expect(select(table, holding([VENATOR_BOW, RADAS_BLESSING_4])).slots.ammo).toMatchObject({ pick: null, reason: reason('KEEP_EMPTY', { why: 'noAmmo', weapon: 'Venator bow' }) });
  });

  it('a label that names a class restricts the fill only while a weapon of that class is found', () => {
    // Row 1 names a staff and a bow as equals: the table has no class of its own.
    const rows = { weapon: ["Tumeken's shadow / Twisted bow"] };
    const magic = syntheticActivity(rows, { tabLabel: 'Magic' });
    expect(magic.variants[0].combatClass).toBe('mixed');
    const TRIDENT = 11905;

    // With a trident found, the whip and the blowpipe do not compete.
    expect(select(magic, holding([ABYSSAL_WHIP, TOXIC_BLOWPIPE, TRIDENT])).slots.weapon.pick).toMatchObject({ ownedId: TRIDENT, wikiRow: null });
    // Without any magic weapon the label has nothing to choose among, and every class competes
    // (amendment 8.3 step 5): the whip, which stands before a blowpipe without darts. The open
    // slots go with the whip that is fought with: the Berserker ring, not the Seers ring.
    const SEERS_RING = 6731;
    const rings = [SEERS_RING, BERSERKER_RING];
    const none = select(magic, holding([ABYSSAL_WHIP, TOXIC_BLOWPIPE, ...rings])).slots;
    expect(none.weapon.pick).toMatchObject({ ownedId: ABYSSAL_WHIP, wikiRow: null });
    expect(none.ring.pick).toMatchObject({ ownedId: BERSERKER_RING, name: 'Berserker ring' });

    // A label without a class word leaves every class in, and the open slots follow the
    // weapon in hand, as before.
    const plain = syntheticActivity(rows, { tabLabel: 'Budget' });
    const budget = select(plain, holding([ABYSSAL_WHIP, TOXIC_BLOWPIPE, TRIDENT, ...rings])).slots;
    expect(budget.weapon.pick).toMatchObject({ ownedId: ABYSSAL_WHIP });
    expect(budget.ring.pick).toMatchObject({ ownedId: BERSERKER_RING });
    // A table with a class of its own does not ask the label: the tab of a melee table may be
    // called "Ranged" (Fortis Colosseum), and a ranged weapon still fills nothing there.
    const melee = syntheticActivity({ weapon: ['Scythe of Vitur + Twisted bow'] }, { tabLabel: 'Ranged' });
    expect(melee.variants[0].combatClass).toBe('melee');
    expect(select(melee, holding([ABYSSAL_WHIP, TOXIC_BLOWPIPE])).slots.weapon.pick).toMatchObject({ ownedId: ABYSSAL_WHIP });
    // A listed weapon of the other class is still the wiki's pick: the label decides fills only.
    expect(select(magic, holding([TWISTED_BOW, TRIDENT, DRAGON_ARROW])).slots.weapon.pick).toMatchObject({ ownedId: TWISTED_BOW, wikiRow: 1 });
  });

  it("a fill is never an item of the slot's wiki list", () => {
    const table = syntheticActivity({ weapon: ['Abyssal whip'], body: ["Karil's leathertop {only if using a crossbow}"] });
    const top = table.variants[0].gear.slots.body[0].parts[0].tiers[0].alts[0];
    expect(top.conditions).toEqual([{ t: 'withWeapon', category: ['Crossbow'], source: 'annotation', text: 'only if using a crossbow' }]);

    const said = reason('SKIP_CONDITION', { item: "Karil's leathertop", text: 'only if using a crossbow' });
    expect(reasonSentence(said)).toBe(
      "Karil's leathertop: the wiki lists it with the note \u201conly if using a crossbow\u201d, which does not apply to this setup.",
    );
    // The leathertop is the only body the account holds: the slot stays empty.
    const alone = select(table, holding([ABYSSAL_WHIP, KARILS_LEATHERTOP])).slots.body;
    expect(alone.skipped).toEqual([{ ref: expect.objectContaining({ wikiName: "Karil's leathertop" }), reason: said }]);
    expect(alone.pick).toBeNull();
    expect(alone.reason).toEqual(reason('KEEP_EMPTY', { why: 'nothingUseful' }));
    // With another body the fill is that one.
    const other = select(table, holding([ABYSSAL_WHIP, KARILS_LEATHERTOP, RUNE_PLATEBODY])).slots.body;
    expect(other.pick).toMatchObject({ ownedId: RUNE_PLATEBODY, wikiRow: null });
    expect(other.reason.code).toBe('FILL_STAT');
    // With a crossbow the note applies and the leathertop is the wiki's pick.
    const crossbow = syntheticActivity({ weapon: ['Rune crossbow'], body: ["Karil's leathertop {only if using a crossbow}"] });
    expect(select(crossbow, holding([RUNE_CROSSBOW, KARILS_LEATHERTOP])).slots.body.pick).toMatchObject({ ownedId: KARILS_LEATHERTOP, wikiRow: 1 });

    // The same for a weapon. The wiki lists the bow with the note of the crystal set; without
    // the armour it is passed over for the next weapon of the list.
    const bows = syntheticActivity({ weapon: ['Twisted bow', 'Bow of Faerdhinen [With full crystal armour and Bow of Faerdhinen]', 'Toxic blowpipe'] });
    const { weapon } = select(bows, holding([BOW_OF_FAERDHINEN, TOXIC_BLOWPIPE])).slots;
    expect(weapon.pick).toMatchObject({ ownedId: TOXIC_BLOWPIPE, wikiRow: 3 });
    expect(skips(weapon)).toEqual([['Twisted bow', 'NOT_FOUND'], ['Bow of Faerdhinen', 'SKIP_CONDITION']]);
    expect(weapon.skipped[1].reason.params.text).toBe('With full crystal armour and Bow of Faerdhinen');
    // Where the bank holds no other weapon of the list, the bow is worn as the list has it: it is stronger
    // than a Magic shortbow (i), which the list does not name, and better than an empty hand.
    for (const held of [[BOW_OF_FAERDHINEN], [BOW_OF_FAERDHINEN, 12788]]) {
      const alone = select(bows, holding(held)).slots.weapon;
      expect(alone.pick).toMatchObject({ ownedId: BOW_OF_FAERDHINEN, wikiRow: 2 });
      expect(skips(alone)).toEqual([['Twisted bow', 'NOT_FOUND']]);
    }
    // A bow that is not held is not found, whatever its note asks for.
    expect(skips(select(bows, holding([TOXIC_BLOWPIPE])).slots.weapon)).toEqual([['Twisted bow', 'NOT_FOUND'], ['Bow of Faerdhinen', 'NOT_FOUND']]);
  });

  it("select: Karil's leathertop is still a fill at Zulrah with the mid bank", () => {
    // Karil's is a bonus set of the sets table (D12): its pieces stay items of their own, ranked
    // where the wiki lists them and fills where it does not. The mid bank holds the leathertop and
    // the leatherskirt, and no other piece of the set.
    const zulrah = activity('Zulrah/Strategies');
    const mid = ofBank('mid');
    expect(conditionIndex().setsOf(KARILS_LEATHERTOP)).toEqual(['karil']);
    expect(conditionIndex().setOf(KARILS_LEATHERTOP)).toBeNull();

    // "Ranged Only" is an example without a gear table: every slot is a fill.
    const only = variantNamed(zulrah, 'Ranged Only');
    const fills = select(zulrah, mid, { onTask: false }, only);
    expect(fills.usedSets).toEqual([]);
    expect(fills.slots.body).toMatchObject({ pick: { ownedId: KARILS_LEATHERTOP, wikiRow: null }, reason: { code: 'FILL_STAT' } });
    expect(fills.slots.legs).toMatchObject({ pick: { ownedId: KARILS_LEATHERSKIRT, wikiRow: null }, reason: { code: 'FILL_STAT' } });
    expect([...fillCandidates(mid, callFor(zulrah, only), 'body').values()]).toContain(KARILS_LEATHERTOP);
    // The "Ranged" table lists them, and they are worn from its list.
    const listed = select(zulrah, mid, { onTask: false }, variantNamed(zulrah, 'Ranged'));
    expect(listed.slots.body).toMatchObject({ pick: { ownedId: KARILS_LEATHERTOP }, reason: { code: 'WIKI_RANK' } });
    expect(listed.slots.legs).toMatchObject({ pick: { ownedId: KARILS_LEATHERSKIRT }, reason: { code: 'WIKI_RANK' } });
  });

  it('select: every pick of the thirteen golden pages and four banks is as before', () => {
    // test/fixtures/sets/golden-picks.json is goldenPicks() at 18cba0a, before the sets moved from
    // item-conditions.json to equipment-sets.json (the set alternative plan, task 5): every variant
    // of the thirteen golden pages, off task, with each of the four banks of stage 2a and the two
    // of task 4, as "slot=ownedId:reason" for the eleven worn slots, the sets worn and the
    // special-attack weapons carried. 91 variants, six banks. One of them was changed since: the open
    // slots of a ranged table go with the staff in hand (inHand.test.js).
    const before = JSON.parse(readFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../fixtures/sets/golden-picks.json'), 'utf8'));
    expect(PICK_BANKS).toEqual(['early', 'mid', 'late', 'edge', 'void', 'sets']);
    expect(Object.keys(before)).toEqual(GOLDEN);
    expect(Object.values(before).reduce((sum, page) => sum + Object.keys(page).length, 0)).toBe(91);
    expect(goldenPicks()).toEqual(before);
  });

  it('select: a bonus set is free: a row that asks for it passes none of its pieces over', () => {
    // No row of the shipped table asks for a bonus set (the validator refuses one). Planted here,
    // a row asking for the full Karil's on the leathertop: the set is incomplete with the
    // leathertop alone, and its piece is still worn as the item it is (the mode `free`).
    const rows = [...tables().itemConditions.rows, {
      id: 15, items: ["Karil's leathertop"], withAliases: true, rule: "Karil's armour only pays off in full.", condition: { t: 'setComplete', set: 'karil' }, effect: null, validated: true, source: 'https://oldschool.runescape.wiki/w/Barrows_equipment',
    }];
    const planted = buildConditionIndex({ ...tables().itemConditions, rows }, index(), tables().equipmentSets, groups());
    expect(planted.rowsOf(KARILS_LEATHERTOP).map((row) => row.condition.set)).toEqual(['karil']);
    const table = syntheticActivity({ body: ["Karil's leathertop"] });
    const body = select(table, holdingUnder(planted, [KARILS_LEATHERTOP])).slots.body;
    expect(body.pick).toMatchObject({ ownedId: KARILS_LEATHERTOP, wikiRow: 1 });
    expect(body.reason).toEqual(reason('WIKI_TOP'));
    expect(codes(body.skipped.map((entry) => entry.reason))).toEqual([]);
  });

  it('a piece of a set that is off is never a fill', () => {
    // The late bank holds the whole Void set. The table lists its top below the Masori body and
    // has no hands list, so the set cannot be worn from the wiki's lists and stays off.
    const ranged = syntheticActivity({ weapon: ['Twisted bow'], body: ['Masori body (f)', 'Elite void top'] });
    const late = select(ranged, ofBank('late'));

    expect(late.usedSets).toEqual([]);
    expect(late.slots.body.pick).toMatchObject({ name: 'Masori body (f)', wikiRow: 1 });
    // Of the gloves the bank holds, the Zaryte vambraces have the highest ranged strength (2).
    expect(late.slots.hands.pick).toMatchObject({ ownedId: ZARYTE_VAMBRACES, wikiRow: null });
    expect(late.slots.hands.reason).toEqual(reason('FILL_STAT', { basis: 'slotStat', metric: 'ranged strength', value: 2 }));
    for (const slot of WORN_SLOTS) expect(conditionIndex().setOf(late.slots[slot].pick?.ownedId ?? 0), slot).toBeNull();
    // With nothing but the set in the bank the slots stay empty.
    const onlyVoid = select(ranged, holding([VOID_KNIGHT_GLOVES, 13072, 13073, 11664, TWISTED_BOW]));
    expect(onlyVoid.slots.hands.pick).toBeNull();
    expect(onlyVoid.slots.hands.reason).toEqual(reason('KEEP_EMPTY', { why: 'nothingUseful' }));
    expect(onlyVoid.slots.head.pick).toBeNull();
    expect(onlyVoid.slots.legs.pick).toBeNull();
    expect(onlyVoid.slots.body.pick).toBeNull();

    // The edge bank holds three of the five tier-5 Shayzien pieces, and no other helm it may wear.
    const noHead = syntheticActivity({ weapon: ['Abyssal whip'], body: ['Rune platebody'] });
    const edge = select(noHead, ofBank('edge'));
    expect(ofBank('edge').ownership.qty(SHAYZIEN_HELM_5)).toBe(1);
    expect(edge.slots.head.pick).toBeNull();
    expect(edge.slots.head.reason).toEqual(reason('KEEP_EMPTY', { why: 'nothingUseful' }));
    expect(edge.slots.legs.pick).toBeNull();
    // Its one body item outside the set is the Fighter torso (or) (Wilderness plan D25): that is
    // the fill, not the Shayzien body (5).
    expect(edge.slots.body.pick).toMatchObject({ ownedId: 28067, wikiRow: null });
    expect(conditionIndex().setOf(edge.slots.body.pick.ownedId)).toBeNull();
  });

  it('the row and "of" of a weapon reason are those of its own list', () => {
    // Three one-handed rows and five two-handed rows. The maul stands in row 2 of its list and
    // the scimitar in row 3 of the other: the maul wins, and each is counted in its own list.
    const table = syntheticActivity({
      weapon: ['Emberlight', "Osmumten's fang", 'Dragon scimitar'],
      twoHanded: ['Scythe of Vitur', 'Granite maul', 'Twisted bow', 'Toxic blowpipe', 'Rune 2h sword'],
    });
    const selection = select(table, holding([DRAGON_SCIMITAR, GRANITE_MAUL]));
    const { weapon } = selection.slots;

    expect(weapon.pick).toMatchObject({ ownedId: GRANITE_MAUL, wikiRow: 2, wikiTier: 1, rows: 5 });
    // The two rows above it, in the merged order: Emberlight and the Scythe of row 1.
    expect(weapon.reason).toEqual(reason('WIKI_RANK', { row: 2, of: 5, tier: 1, betterNotFound: ['Emberlight', 'Scythe of Vitur'] }));
    expect(skips(weapon)).toEqual([['Emberlight', 'NOT_FOUND'], ['Scythe of Vitur', 'NOT_FOUND'], ["Osmumten's fang", 'NOT_FOUND']]);
    expect(weapon.alternative).toEqual({
      pick: expect.objectContaining({ ownedId: DRAGON_SCIMITAR, wikiRow: 3, rows: 3 }),
      reason: reason('ALTERNATIVE', { item: 'Dragon scimitar', kind: 'oneHanded', row: 3, of: 3 }),
    });
    expect(selection.weaponRow).toBe(2);
    expect(selection.weaponFill).toBe(false);

    // A two-handed pick from row 4 of the five.
    const low = select(table, holding([TOXIC_BLOWPIPE])).slots.weapon;
    expect(low.pick).toMatchObject({ ownedId: TOXIC_BLOWPIPE, wikiRow: 4, rows: 5 });
    expect(low.reason).toMatchObject({ code: 'WIKI_RANK', params: { row: 4, of: 5 } });
    // Ammunition names the weapon's list too: here there is no ammo list.
    expect(low.alternative).toBeNull();
  });

  it("the pick names the held id and the page's display id", () => {
    // The page "Toxic blowpipe" is shown by its charged version, 12926.
    expect(index().displayId('Toxic blowpipe')).toBe(TOXIC_BLOWPIPE);
    const listed = select(syntheticActivity({ weapon: ['Toxic blowpipe'] }), holding([TOXIC_BLOWPIPE_EMPTY])).slots.weapon;

    expect(listed.pick).toEqual({
      itemId: TOXIC_BLOWPIPE,
      name: 'Toxic blowpipe (empty)',
      image: index().imageOf(TOXIC_BLOWPIPE),
      ownedId: TOXIC_BLOWPIPE_EMPTY,
      ownedVariant: 'uncharged',
      wikiRow: 1,
      wikiTier: 1,
      rows: 1,
    });

    // A fill has no place on a list.
    const fill = select(syntheticActivity({ weapon: ['Twisted bow'] }), holding([TOXIC_BLOWPIPE_EMPTY])).slots.weapon;
    expect(fill.reason.code).toBe('FILL_STAT');
    expect(fill.pick).toMatchObject({ itemId: TOXIC_BLOWPIPE, ownedId: TOXIC_BLOWPIPE_EMPTY, ownedVariant: 'uncharged', wikiRow: null, wikiTier: null, rows: null });
    expect(fill.warnings).toEqual([reason('VARIANT_UNCHARGED', { item: 'Toxic blowpipe (empty)', version: 'Empty' })]);
  });

  it('no weapon at all gives KEEP_EMPTY noneFound', () => {
    const table = syntheticActivity({ weapon: ['Abyssal whip'], shield: ['Dragon defender'], ammo: ['God blessing'] });
    const selection = select(table, holding([DRAGON_DEFENDER, HELM_OF_NEITIZNOT]));

    expect(selection.slots.weapon).toMatchObject({ pick: null, reason: reason('KEEP_EMPTY', { why: 'noneFound' }), alternative: null });
    expect(selection.twoHanded).toBe(false);
    expect(selection.weaponRow).toBeNull();
    expect(selection.weaponFill).toBe(false);
    // The shield is worn all the same, and without a weapon no blessing is "not needed".
    expect(selection.slots.shield.pick).toMatchObject({ ownedId: DRAGON_DEFENDER });
    expect(selection.slots.ammo.reason).toEqual(reason('KEEP_EMPTY', { why: 'noneFound' }));
  });

  it('ammunition must fit the weapon', () => {
    const table = syntheticActivity({ weapon: ['Rune crossbow'], ammo: ['Rune arrow', 'God blessing', 'Ruby bolts (e)'] });
    const arrows = { id: RUNE_ARROW, qty: 2000 };
    const bolts = { id: RUBY_BOLTS_E, qty: 2000 };

    const { ammo } = select(table, holding([RUNE_CROSSBOW, arrows, bolts, HOLY_BLESSING])).slots;
    expect(ammo.pick).toMatchObject({ ownedId: RUBY_BOLTS_E, name: 'Ruby bolts (e)', wikiRow: 3, rows: 3 });
    expect(ammo.reason).toEqual(reason('AMMO_FOR_WEAPON', { weapon: 'Rune crossbow', row: 3, of: 3 }));
    // The arrows are said to be of no use; the blessing is passed over without a word.
    expect(ammo.skipped).toEqual([{ ref: expect.objectContaining({ wikiName: 'Rune arrow' }), reason: reason('SKIP_AMMO_KIND', { item: 'Rune arrow', weapon: 'Rune crossbow' }) }]);
    expect(ammo.warnings).toEqual([]);

    // The kind is a fact of the item, not of the bank: arrows that are not found are no better.
    const noArrows = select(table, holding([RUNE_CROSSBOW, bolts])).slots.ammo;
    expect(skips(noArrows)).toEqual([['Rune arrow', 'SKIP_AMMO_KIND']]);

    // Nothing listed fits: the best bolts found fill the slot, by ranged strength.
    const filled = select(syntheticActivity({ weapon: ['Rune crossbow'], ammo: ['Rune arrow'] }), holding([RUNE_CROSSBOW, arrows, bolts, { id: DIAMOND_BOLTS_E, qty: 2000 }])).slots.ammo;
    expect(filled.pick).toMatchObject({ ownedId: DIAMOND_BOLTS_E, wikiRow: null });
    // Diamond bolts (e) have ranged strength 105, Ruby bolts (e) 103.
    expect(filled.reason).toEqual(reason('FILL_STAT', { basis: 'slotStat', metric: 'ranged strength', value: 105 }));
    expect(filled.warnings).toEqual([]);
    // Nothing of the kind at all.
    const none = select(table, holding([RUNE_CROSSBOW, arrows, HOLY_BLESSING])).slots.ammo;
    expect(none.pick).toBeNull();
    expect(none.reason).toEqual(reason('KEEP_EMPTY', { why: 'noAmmo', weapon: 'Rune crossbow' }));
  });

  it('a weapon without ammunition takes a blessing, and KEEP_EMPTY notNeeded without one', () => {
    const table = syntheticActivity({ weapon: ['Abyssal whip'], ammo: ['Rune arrow', 'God blessing'] });
    const arrows = { id: RUNE_ARROW, qty: 2000 };

    const { ammo } = select(table, holding([ABYSSAL_WHIP, arrows, HOLY_BLESSING])).slots;
    expect(ammo.pick).toMatchObject({ ownedId: HOLY_BLESSING, wikiRow: 2 });
    expect(ammo.reason).toEqual(reason('WIKI_RANK', { row: 2, of: 2, tier: 1 }));
    expect(ammo.skipped).toEqual([{ ref: expect.objectContaining({ wikiName: 'Rune arrow' }), reason: reason('SKIP_AMMO_KIND', { item: 'Rune arrow', weapon: 'Abyssal whip' }) }]);
    expect(ammo.warnings).toEqual([]);

    const without = select(table, holding([ABYSSAL_WHIP, arrows])).slots.ammo;
    expect(without.pick).toBeNull();
    expect(without.reason).toEqual(reason('KEEP_EMPTY', { why: 'notNeeded', weapon: 'Abyssal whip' }));
    expect(reasonSentence(without.reason)).toBe('Empty: Abyssal whip needs no ammunition, and no blessing was found in your synced bank.');

    // A blessing the list does not name fills the slot, by its prayer bonus.
    const unlisted = select(syntheticActivity({ weapon: ['Abyssal whip'], ammo: ['Rune arrow'] }), holding([ABYSSAL_WHIP, arrows, HOLY_BLESSING])).slots.ammo;
    expect(unlisted.pick).toMatchObject({ ownedId: HOLY_BLESSING, wikiRow: null });
    expect(unlisted.reason).toEqual(reason('FILL_STAT', { basis: 'slotStat', metric: 'prayer bonus', value: 1 }));
    expect(unlisted.warnings).toEqual([]);
  });

  it('LOW_QTY under 100', () => {
    const table = syntheticActivity({ weapon: ['Rune crossbow'], ammo: ['Ruby bolts (e)'] });
    const ammoWith = (qty) => select(table, holding([RUNE_CROSSBOW, { id: RUBY_BOLTS_E, qty }])).slots.ammo;

    expect(ammoWith(99).warnings).toEqual([reason('LOW_QTY', { item: 'Ruby bolts (e)', qty: 99 })]);
    expect(reasonSentence(ammoWith(99).warnings[0])).toBe('Only 99 Ruby bolts (e) found in your synced bank.');
    expect(ammoWith(100).warnings).toEqual([]);
    // One blessing is all there is to a blessing.
    const blessing = select(syntheticActivity({ weapon: ['Abyssal whip'], ammo: ['God blessing'] }), holding([ABYSSAL_WHIP, HOLY_BLESSING])).slots.ammo;
    expect(blessing.warnings).toEqual([]);
  });

  it('a bow or a crossbow wears no ammunition above what it fires', () => {
    const table = syntheticActivity({ weapon: ['Dragon hunter crossbow', 'Rune crossbow'], ammo: ['Ruby dragon bolts (e)', 'Ruby bolts (e)'] });
    const bolts = (id) => ({ id, qty: 2000 });

    // A Rune crossbow fires up to runite bolts: the dragon bolts of row 1 are for the one above it.
    const alone = select(table, holding([RUNE_CROSSBOW, bolts(21944)])).slots.ammo;
    expect(alone.pick).toBeNull();
    expect(skips(alone)).toEqual([['Ruby dragon bolts (e)', 'SKIP_AMMO_KIND'], ['Ruby bolts (e)', 'NOT_FOUND']]);
    const both = select(table, holding([RUNE_CROSSBOW, bolts(21944), bolts(RUBY_BOLTS_E)])).slots.ammo;
    expect(both.pick).toMatchObject({ ownedId: RUBY_BOLTS_E, wikiRow: 2 });
    expect(both.warnings).toEqual([]);
    // A Dragon hunter crossbow fires them.
    expect(select(table, holding([21012, bolts(21944), bolts(RUBY_BOLTS_E)])).slots.ammo.pick).toMatchObject({ ownedId: 21944, wikiRow: 1 });
    // The same for arrows, and for a fill: a Magic shortbow fires up to amethyst arrows.
    const bow = select(syntheticActivity({ weapon: ['Magic shortbow'] }), holding([861, bolts(DRAGON_ARROW), bolts(RUNE_ARROW)])).slots.ammo;
    expect(bow.pick).toMatchObject({ ownedId: RUNE_ARROW, wikiRow: null });
  });

  it('AMMO_TIER_UNVERIFIED when the ammunition is listed above a weapon whose ammunition is not known', () => {
    // What a Phoenix crossbow fires is in no table of weapons.js.
    const table = syntheticActivity({ weapon: ['Dragon hunter crossbow', 'Phoenix crossbow'], ammo: ['Ruby dragon bolts (e)', 'Ruby bolts (e)'] });
    const bolts = (id) => ({ id, qty: 2000 });
    const warning = (ammo) => reason('AMMO_TIER_UNVERIFIED', { ammo, weapon: 'Phoenix crossbow' });
    const PHOENIX_CROSSBOW = 767;

    // The weapon of row 2 with the bolts of row 1: the wiki wrote those for the crossbow above.
    expect(select(table, holding([PHOENIX_CROSSBOW, bolts(21944)])).slots.ammo.warnings).toEqual([warning('Ruby dragon bolts (e)')]);
    // Row 2 with row 2.
    expect(select(table, holding([PHOENIX_CROSSBOW, bolts(RUBY_BOLTS_E)])).slots.ammo.warnings).toEqual([]);
    // A weapon the list does not name: nothing says the listed bolts are its bolts.
    const fill = select(syntheticActivity({ weapon: ['Dragon hunter crossbow'], ammo: ['Ruby bolts (e)'] }), holding([PHOENIX_CROSSBOW, bolts(RUBY_BOLTS_E)])).slots;
    expect(fill.weapon.reason.code).toBe('FILL_STAT');
    expect(fill.ammo.reason).toEqual(reason('AMMO_FOR_WEAPON', { weapon: 'Phoenix crossbow', row: 1, of: 1 }));
    expect(fill.ammo.warnings).toEqual([warning('Ruby bolts (e)')]);
  });

  it('the second part of an ammo cell is a switch', () => {
    const table = syntheticActivity({ weapon: ['Rune crossbow'], ammo: ['Ruby bolts (e) + Diamond bolts (e) + Ruby dragon bolts (e) / Diamond dragon bolts (e)'] });
    const { ammo } = select(table, holding([RUNE_CROSSBOW, { id: RUBY_BOLTS_E, qty: 2000 }, { id: DIAMOND_BOLTS_E, qty: 2000 }])).slots;

    expect(ammo.pick).toMatchObject({ ownedId: RUBY_BOLTS_E, wikiRow: 1 });
    // A found switch is named; of a part with nothing found, the item written first.
    expect(ammo.switches).toEqual([
      { ref: { wikiName: 'Diamond bolts (e)', kind: 'item', id: DIAMOND_BOLTS_E, image: index().imageOf(DIAMOND_BOLTS_E) }, owned: true },
      { ref: { wikiName: 'Ruby dragon bolts (e)', kind: 'item', id: 21944, image: index().imageOf(21944) }, owned: false },
    ]);
  });

  it("a multi-style cell wears the part of the weapon's class and lists the others as switches", () => {
    const table = syntheticActivity({
      weapon: ['Toxic blowpipe + Abyssal whip'],
      head: ["Helm of Neitiznot + Karil's coif"],
      body: ["Fighter torso + Karil's leathertop"],
      legs: ["Dragon platelegs + Karil's leatherskirt"],
    });
    // The class is that of the first part, which is the one worn.
    expect(table.variants[0]).toMatchObject({ multiStyle: true, combatClass: 'ranged' });
    const { weapon, head, body, legs } = select(table, ofBank('mid')).slots;
    const named = (slot) => slot.switches.map((entry) => [entry.ref.wikiName, entry.owned]);

    // The blowpipe is a ranged weapon. Where a part holds ranged gear that is found, it is worn.
    expect(weapon.pick).toMatchObject({ ownedId: TOXIC_BLOWPIPE });
    expect(named(weapon)).toEqual([['Abyssal whip', true]]);
    expect(body.pick).toMatchObject({ ownedId: KARILS_LEATHERTOP, wikiRow: 1 });
    expect(named(body)).toEqual([['Fighter torso', true]]);
    expect(legs.pick).toMatchObject({ ownedId: KARILS_LEATHERSKIRT, wikiRow: 1 });
    expect(named(legs)).toEqual([['Dragon platelegs', true]]);
    // The bank has no Karil's coif: the first part is worn, and the coif is the switch not found.
    expect(head.pick).toMatchObject({ ownedId: HELM_OF_NEITIZNOT, wikiRow: 1 });
    expect(named(head)).toEqual([["Karil's coif", false]]);

    // A table that is not written for switching wears the first part whatever its class.
    const plain = syntheticActivity({ weapon: ['Toxic blowpipe'], body: ["Fighter torso + Karil's leathertop"] });
    expect(plain.variants[0].multiStyle).toBe(false);
    const worn = select(plain, ofBank('mid')).slots.body;
    expect(worn.pick).toMatchObject({ ownedId: FIGHTER_TORSO });
    expect(named(worn)).toEqual([["Karil's leathertop", true]]);
  });

  it('a fill is the best item the setup can use, and its sentence speaks of those items alone', () => {
    // The mid bank on a ranged table without a head list. Its helms: the Slayer helmet (i)
    // (ranged attack 3, task-only), Dharok's helm (defences 187, a piece of a set), the Helm of
    // Neitiznot (prayer 3, defences 127) and the Proselyte sallet (prayer 4, ranged attack −3).
    // Off task the setup can use the last two (and Ahrim's hood, which lowers the ranged
    // attack). The Helm of Neitiznot is the best of them by the ordered bonuses: no ranged
    // penalty. It is worn, not the sallet, whose prayer bonus is one point higher.
    const table = syntheticActivity({ weapon: ['Toxic blowpipe'] });
    const mid = select(table, ofBank('mid')).slots.head;
    expect(mid.pick).toMatchObject({ name: 'Helm of Neitiznot', ownedId: HELM_OF_NEITIZNOT, wikiRow: null });
    expect(mid.reason).toEqual(reason('FILL_STAT', { basis: 'slotStat', metric: 'total defence bonus', value: 127 }));
    expect(reasonSentence(mid.reason)).toBe(
      "Not on the wiki's list for this setup. Highest total defence bonus among the items found in your synced bank that this setup can use (127).",
    );
    // Dharok's helm has defences of 187 and the Slayer helmet (i) of 129. Neither can be used
    // here, so the sentence, which speaks of what can, is true.
    expect(mid.skipped).toEqual([]);
    const NEITIZNOT_ALONE = [TOXIC_BLOWPIPE, HELM_OF_NEITIZNOT, SLAYER_HELMET_I];
    const alone = select(table, holding(NEITIZNOT_ALONE)).slots.head;
    expect(alone.pick).toMatchObject({ ownedId: HELM_OF_NEITIZNOT });
    // The only helm the setup can use: the first bonus it has is named.
    expect(alone.reason).toEqual(reason('FILL_STAT', { basis: 'slotStat', metric: 'prayer bonus', value: 3 }));
    // On task the helmet may fill the slot, and is the highest in ranged attack.
    const onTask = select(table, holding(NEITIZNOT_ALONE), { onTask: true, taskName: 'Synthetic' }).slots.head;
    expect(onTask.pick).toMatchObject({ ownedId: SLAYER_HELMET_I });
    expect(onTask.reason).toEqual(reason('FILL_STAT', { basis: 'slotStat', metric: 'ranged attack', value: 3 }));

    // Ammunition is compared with what the setup can use of its kind. The wiki lists the
    // dragon arrows for another weapon, and the bow does not fire them: they are passed over. The
    // rune arrows (ranged strength 49) are the best arrows this setup can use, and are worn.
    const bow = syntheticActivity({ weapon: ['Magic shortbow (i)'], ammo: ['Dragon arrow {only if using a crossbow}'] });
    const MAGIC_SHORTBOW_I = 12788;
    const arrows = (id) => ({ id, qty: 500 });
    const weaker = select(bow, holding([MAGIC_SHORTBOW_I, arrows(DRAGON_ARROW), arrows(RUNE_ARROW)])).slots.ammo;
    expect(skips(weaker)).toEqual([['Dragon arrow', 'SKIP_AMMO_KIND']]);
    expect(weaker.pick).toMatchObject({ ownedId: RUNE_ARROW, wikiRow: null });
    expect(weaker.reason).toEqual(reason('FILL_STAT', { basis: 'slotStat', metric: 'ranged strength', value: 49 }));
    expect(reasonSentence(weaker.reason)).toBe("Not on the wiki's list for this setup. Highest ranged strength among the items found in your synced bank that this setup can use (49).");
    // Without the dragon arrows in the bank nothing changes for the rune arrows.
    const only = select(bow, holding([MAGIC_SHORTBOW_I, arrows(RUNE_ARROW)])).slots.ammo;
    expect(only.pick).toMatchObject({ ownedId: RUNE_ARROW, wikiRow: null });
    expect(only.reason).toEqual(reason('FILL_STAT', { basis: 'slotStat', metric: 'ranged strength', value: 49 }));
    // Bolts are no arrows: stronger bolts in the bank change nothing for a bow.
    const withBolts = select(bow, holding([MAGIC_SHORTBOW_I, arrows(RUNE_ARROW), arrows(RUBY_BOLTS_E)])).slots.ammo;
    expect(withBolts.reason).toEqual(reason('FILL_STAT', { basis: 'slotStat', metric: 'ranged strength', value: 49 }));
  });

  it('a table without a weapon list gets the best weapon found of its class, and says that it lists none (R2)', () => {
    // The armour table of the Moons of Peril: melee armour in every worn list, and no weapon
    // list at all. A bank with a Ghrazi rapier, an Abyssal whip, a Dragon hunter lance, a Bow
    // of Faerdhinen and three greegrees.
    const armour = syntheticActivity({
      head: ['Torva full helm'], neck: ['Amulet of torture'], cape: ['Infernal cape'], body: ['Torva platebody'], legs: ['Torva platelegs'],
      shield: ['Avernic defender'], hands: ['Ferocious gloves'], feet: ['Primordial boots'], ring: ['Ultor ring'],
    });
    const [variant] = armour.variants;
    expect(Object.keys(variant.gear.slots)).not.toContain('weapon');
    expect(variant.combatClass).toBe('melee');
    const GREEGREES = [4024, 4025, 19525];
    const { weapon } = select(armour, holding([...GREEGREES, GHRAZI_RAPIER, ABYSSAL_WHIP, DRAGON_HUNTER_LANCE, BOW_OF_FAERDHINEN])).slots;

    // The wiki's own weapon lists place the rapier above the whip, so the rapier it is. They
    // place the lance above the rapier too, on their tables for dragons. This table names no
    // monster, and the lance is not worn on a guess (it was, before stage 3a).
    expect(weapon.pick).toMatchObject({ ownedId: GHRAZI_RAPIER, name: 'Ghrazi rapier', wikiRow: null });
    expect(weapon.reason).toMatchObject({ code: 'FILL_STAT', params: { basis: 'wikiOrder', other: 'Abyssal whip', noList: true } });
    expect(reasonSentence(weapon.reason)).toMatch(/^The wiki lists no weapon for this setup\. Chosen because the wiki places it above Abyssal whip /);
    expect(reasonSentence(weapon.reason)).not.toContain("Not on the wiki's list");
    // The other candidate is a weapon of the class too: the whip, and no greegree and no bow.
    expect(detail(weapon, 'OTHER_CANDIDATES')).toEqual(reason('OTHER_CANDIDATES', { items: ['Abyssal whip'] }));
    // The lance is named under the slot with the rule of its row, which its item page states.
    expect(skips(weapon)).toEqual([['Dragon hunter lance', 'SKIP_RULE']]);

    // Greegrees alone: nothing found would help, and the slot stays empty. It is not said that
    // nothing for the slot was found: a greegree is worn there.
    const greegrees = select(armour, holding(GREEGREES)).slots.weapon;
    expect(greegrees.pick).toBeNull();
    expect(greegrees.reason).toEqual(reason('KEEP_EMPTY', { why: 'nothingUseful' }));
    // No weapon-slot item at all: nothing for the slot was found.
    expect(select(armour, holding([HELM_OF_NEITIZNOT])).slots.weapon.reason).toEqual(reason('KEEP_EMPTY', { why: 'noneFound' }));

    // A table that does list weapons keeps the sentence about the list.
    const listed = syntheticActivity({ weapon: ['Scythe of Vitur'], body: ['Torva platebody'] });
    const fill = select(listed, holding([...GREEGREES, GHRAZI_RAPIER])).slots.weapon;
    expect(fill.pick).toMatchObject({ ownedId: GHRAZI_RAPIER });
    expect(fill.reason.params.noList).toBeUndefined();
    expect(reasonSentence(fill.reason)).toMatch(/^Not on the wiki's list for this setup\. /);
  });

  it('a weapon of the special-attack list that is worn as the main weapon is called that (R6)', () => {
    // The wiki lists a Twisted bow as the weapon and a Toxic blowpipe and a Dragon dagger for
    // their special attacks. The mid bank holds the blowpipe and the dagger, and no Twisted bow.
    const table = syntheticActivity({ weapon: ['Twisted bow'], special: ['Toxic blowpipe', 'Dragon dagger'] });
    const mid = select(table, ofBank('mid'));

    expect(mid.slots.weapon.pick).toMatchObject({ name: 'Toxic blowpipe', wikiRow: null });
    expect(mid.slots.weapon.reason).toEqual(reason('SPECIAL_MAIN', { why: 'noneFound' }));
    expect(reasonSentence(mid.slots.weapon.reason)).toBe("On the wiki's special-attack list for this setup. Worn as the main weapon because none of the listed main weapons was found in your synced bank.");
    // It is not said to be off the wiki's list, and nothing is named "by the same estimate".
    expect(reasonSentence(mid.slots.weapon.reason)).not.toContain("Not on the wiki's list");
    expect(codes(mid.slots.weapon.details)).not.toContain('OTHER_CANDIDATES');
    expect(skips(mid.slots.weapon)).toEqual([['Twisted bow', 'NOT_FOUND']]);
    // It is still no pick of a weapon list: no wiki row, and it counts as a fill.
    expect(mid.weaponRow).toBeNull();
    expect(mid.weaponFill).toBe(true);
    // The one blowpipe is in hand, so it is not carried as well; the dagger is.
    expect(mid.special.map((entry) => entry.ref.wikiName)).toEqual(['Dragon dagger']);

    // A listed main weapon that was found and passed over: "none was found" would be false.
    const two = syntheticActivity({ weapon: ['Twisted bow', 'Rune crossbow'], special: ['Toxic blowpipe'] });
    const marked = select(two, holding([TOXIC_BLOWPIPE, RUNE_CROSSBOW, { id: RUBY_BOLTS_E, qty: 500 }], { manual: { unusable: [RUNE_CROSSBOW] } })).slots.weapon;
    expect(marked.pick).toMatchObject({ ownedId: TOXIC_BLOWPIPE });
    expect(skips(marked)).toEqual([['Twisted bow', 'NOT_FOUND'], ['Rune crossbow', 'SKIP_MARKED_UNUSABLE']]);
    expect(marked.reason).toEqual(reason('SPECIAL_MAIN', { why: 'passedOver' }));
    expect(reasonSentence(marked.reason)).toBe("On the wiki's special-attack list for this setup. Worn as the main weapon because the listed main weapons found in your synced bank were passed over.");

    // A weapon that is on neither list is a fill as before, also when a special-attack weapon
    // of another class is found: the dagger is no ranged weapon.
    const off = select(table, holding([RUNE_CROSSBOW, DRAGON_DAGGER_PP, { id: RUBY_BOLTS_E, qty: 500 }]));
    expect(off.slots.weapon.pick).toMatchObject({ ownedId: RUNE_CROSSBOW });
    expect(off.slots.weapon.reason.code).toBe('FILL_STAT');
    expect(off.special.map((entry) => entry.ref.wikiName)).toEqual(['Dragon dagger']);
    // A listed main weapon that is found is the wiki's pick, whatever the special list holds.
    const listed = select(table, holding([TWISTED_BOW, TOXIC_BLOWPIPE, { id: DRAGON_ARROW, qty: 500 }]));
    expect(listed.slots.weapon.reason).toEqual(reason('WIKI_TOP'));
    expect(listed.special.map((entry) => entry.ref.wikiName)).toEqual(['Toxic blowpipe']);
  });

  it('an item that counts as a listed one is found for it, and named as what it is', () => {
    const BOW_C = 25867;
    const SALVE_E = 10588;
    const SALVE_EI = 26782;
    const table = syntheticActivity({ weapon: ['Twisted bow', 'Bow of Faerdhinen'], neck: ['Salve amulet (e)', 'Amulet of fury'] });

    // The corrupted bow is the wiki's Bow of Faerdhinen of row 2; the imbued amulet its Salve amulet (e).
    const { weapon, neck, ammo } = select(table, holding([BOW_C, SALVE_EI])).slots;
    expect(weapon.pick).toMatchObject({ ownedId: BOW_C, name: 'Bow of Faerdhinen (c)', wikiRow: 2 });
    expect(weapon.reason).toEqual(reason('WIKI_RANK', { row: 2, of: 2, tier: 1, betterNotFound: ['Twisted bow'] }));
    expect(detail(weapon, 'WIKI_EQUIVALENT')).toEqual(reason('WIKI_EQUIVALENT', { ownedName: 'Bow of Faerdhinen (c)', wikiName: 'Bow of Faerdhinen' }));
    expect(neck.pick).toMatchObject({ ownedId: SALVE_EI, name: 'Salve amulet(ei)', wikiRow: 1 });
    expect(neck.reason).toEqual(reason('WIKI_TOP'));
    expect(detail(neck, 'WIKI_EQUIVALENT')).toEqual(reason('WIKI_EQUIVALENT', { ownedName: 'Salve amulet(ei)', wikiName: 'Salve amulet (e)' }));
    // The corrupted bow makes its own arrows like the bow it counts as.
    expect(ammo.reason).toEqual(reason('KEEP_EMPTY', { why: 'notNeeded', weapon: 'Bow of Faerdhinen (c)' }));
    // The amulet under its own name is preferred when both are held.
    expect(select(table, holding([BOW_C, SALVE_E, SALVE_EI])).slots.neck.pick).toMatchObject({ ownedId: SALVE_E });
    // It goes one way: the plain (e) is no Salve amulet(ei). In melee alone it does the same (lesserForms.js).
    const imbued = syntheticActivity({ weapon: ['Abyssal whip'], neck: ['Salve amulet(ei)', 'Amulet of fury'] });
    const plain = select(imbued, holding([ABYSSAL_WHIP, SALVE_E])).slots.neck;
    expect(plain.pick).toMatchObject({ ownedId: SALVE_E, wikiRow: 1 });
    expect(detail(plain, 'WIKI_EQUIVALENT')).toBeUndefined();
    expect(detail(plain, 'SAME_FORM').params).toEqual({ ownedName: 'Salve amulet (e)', wikiName: 'Salve amulet(ei)', cls: 'melee', where: 'undead' });
    const ranged = syntheticActivity({ weapon: ['Toxic blowpipe'], neck: ['Salve amulet(ei)', 'Amulet of fury'] });
    expect(skips(select(ranged, holding([TOXIC_BLOWPIPE, SALVE_E])).slots.neck)).toEqual([['Salve amulet(ei)', 'NOT_FOUND'], ['Amulet of fury', 'NOT_FOUND']]);
  });

  it('the crystal set is worn with the corrupted bow', () => {
    const BOW_C = 25867;
    const kril = activity("K'ril Tsutsaroth/Strategies");
    const ranged = variantNamed(kril, 'Ranged');

    const corrupted = select(kril, holding([CRYSTAL_HELM, CRYSTAL_BODY, CRYSTAL_LEGS, BOW_C]), { onTask: false }, ranged);
    expect(corrupted.usedSets).toEqual(['crystal']);
    expect(corrupted.slots.weapon.pick).toMatchObject({ ownedId: BOW_C, name: 'Bow of Faerdhinen (c)', wikiRow: 3 });
    expect(corrupted.slots.body).toMatchObject({ pick: { ownedId: CRYSTAL_BODY }, reason: reason('SET_PIECE', { set: 'crystal armour' }) });
    expect(codes(corrupted.slots.body.skipped.map((entry) => entry.reason))).not.toContain('SKIP_CONDITION');
    // The condition table names the corrupted bow as a weapon of the set, recolours included.
    expect(conditionIndex().setWeaponOf(BOW_C)).toBe('crystal');
    expect(conditionIndex().setWeaponOf(25886)).toBe('crystal');
  });

  it('a "None" row keeps the slot empty with wikiNone', () => {
    const table = syntheticActivity({ weapon: ['Abyssal whip'], shield: ['Dragonfire shield', 'text: None', 'Rune kiteshield'] });

    const { shield } = select(table, holding([ABYSSAL_WHIP, RUNE_KITESHIELD])).slots;
    expect(shield.pick).toBeNull();
    expect(shield.reason).toEqual(reason('KEEP_EMPTY', { why: 'wikiNone' }));
    expect(skips(shield)).toEqual([['Dragonfire shield', 'NOT_FOUND']]);
    // An item found above the row is worn.
    expect(select(table, holding([ABYSSAL_WHIP, 11283])).slots.shield.pick).toMatchObject({ ownedId: 11283, wikiRow: 1 });
    // Any other text is no row to stop at.
    const words = syntheticActivity({ weapon: ['Abyssal whip'], shield: ['text: Any defender', 'Rune kiteshield'] });
    expect(select(words, holding([ABYSSAL_WHIP, RUNE_KITESHIELD])).slots.shield.pick).toMatchObject({ ownedId: RUNE_KITESHIELD, wikiRow: 2 });
    // "None if using a two-handed weapon" (five shield lists of the wiki say so) leaves nothing
    // empty for the whip, which takes one hand: the walk goes on.
    const conditional = syntheticActivity({ weapon: ['Abyssal whip'], shield: ['Dragonfire shield', 'text: None if using a two-handed weapon', 'Rune kiteshield'] });
    expect(select(conditional, holding([ABYSSAL_WHIP, RUNE_KITESHIELD])).slots.shield.pick).toMatchObject({ ownedId: RUNE_KITESHIELD, wikiRow: 3 });
    expect(select(syntheticActivity({ shield: ['text: none.'] }), holding([ABYSSAL_WHIP, RUNE_KITESHIELD])).slots.shield.reason).toEqual(reason('KEEP_EMPTY', { why: 'wikiNone' }));
  });

  it('an unlisted slot is filled by FILL_STAT or kept empty with nothingUseful', () => {
    const table = syntheticActivity({ weapon: ['Abyssal whip'] });
    const { slots } = select(table, ofBank('mid'));

    // Of the five rings of the mid bank the Berserker ring alone has a strength bonus (4).
    expect(slots.ring.pick).toMatchObject({ ownedId: BERSERKER_RING, name: 'Berserker ring', wikiRow: null, wikiTier: null, rows: null });
    expect(slots.ring.reason).toEqual(reason('FILL_STAT', { basis: 'slotStat', metric: 'strength bonus', value: 4 }));
    expect(reasonSentence(slots.ring.reason)).toBe("Not on the wiki's list for this setup. Highest strength bonus among the items found in your synced bank that this setup can use (4).");
    expect(slots.ring.skipped).toEqual([]);
    // The Dharok's pieces of the bank fill nothing, and off task the Slayer helmet does not either.
    for (const slot of WORN_SLOTS) {
      const id = slots[slot].pick?.ownedId ?? 0;
      expect(conditionIndex().setOf(id), slot).toBeNull();
      expect(conditionIndex().isTaskHeadgear(id), slot).toBe(false);
    }
    expect(slots.head.pick).toMatchObject({ ownedId: HELM_OF_NEITIZNOT });

    const bare = select(table, holding([ABYSSAL_WHIP])).slots;
    for (const slot of WORN_SLOTS.filter((name) => !['weapon', 'ammo'].includes(name))) {
      expect(bare[slot], slot).toMatchObject({ pick: null, reason: reason('KEEP_EMPTY', { why: 'nothingUseful' }) });
    }
    // A ring without a bonus helps nobody. 2550 is the Ring of recoil.
    expect(select(table, holding([ABYSSAL_WHIP, 2550])).slots.ring.reason).toEqual(reason('KEEP_EMPTY', { why: 'nothingUseful' }));
  });

  it("an incomplete set's pieces are skipped with the missing pieces named", () => {
    // Vorkath "Ranged", head row 1: Masori mask (f) / Void ranger helm. The mid bank has no Void.
    const vorkath = activity('Vorkath/Strategies');
    const { head } = select(vorkath, ofBank('mid'), { onTask: false }, variantNamed(vorkath, 'Ranged')).slots;
    const missing = ['Void knight gloves', 'Void knight top', 'Void knight robe', 'Void ranger helm'];

    expect(skips(head).slice(0, 2)).toEqual([['Masori mask (f)', 'NOT_FOUND'], ['Void ranger helm', 'SKIP_SET_INCOMPLETE']]);
    expect(head.skipped[1].reason).toEqual(reason('SKIP_SET_INCOMPLETE', { item: 'Void ranger helm', set: 'Void Knight', missing }));
    expect(reasonSentence(head.skipped[1].reason)).toBe(
      'Void ranger helm: only useful with the full Void Knight set. Not found in your synced bank:' +
      ' Void knight gloves, Void knight top, Void knight robe, Void ranger helm.',
    );

    // A helm alone is no set, and it is not worn for its own bonuses either.
    const table = syntheticActivity({ head: ["Dharok's helm"] });
    const alone = select(table, holding([DHAROKS_HELM])).slots.head;
    expect(alone.pick).toBeNull();
    expect(alone.skipped[0].reason).toEqual(reason('SKIP_SET_INCOMPLETE', {
      item: "Dharok's helm",
      set: 'Dharok',
      missing: ["Dharok's platebody", "Dharok's platelegs", "Dharok's greataxe"],
    }));
  });

  it('a complete set is kept only when it raises the coverage', () => {
    const dharok = [DHAROKS_HELM, DHAROKS_PLATEBODY, DHAROKS_PLATELEGS, DHAROKS_GREATAXE];
    const others = [ABYSSAL_WHIP, HELM_OF_NEITIZNOT, FIGHTER_TORSO, DRAGON_PLATELEGS];
    const setPiece = reason('SET_PIECE', { set: 'Dharok' });

    // The set stands a row above everything else that is found. Without it: the weapon of row 2
    // (3 × 0.8) and three slots of row 2 (3 × 0.8), 4.8 of 6. With it: 6 of 6.
    const above = syntheticActivity({
      weapon: ["Dharok's greataxe", 'Abyssal whip'],
      head: ["Dharok's helm", 'Helm of Neitiznot'],
      body: ["Dharok's platebody", 'Fighter torso'],
      legs: ["Dharok's platelegs", 'Dragon platelegs'],
    });
    const kept = select(above, holding([...dharok, ...others]));
    expect(kept.usedSets).toEqual(['dharok']);
    for (const slot of ['weapon', 'head', 'body', 'legs']) {
      expect(kept.slots[slot].reason, slot).toEqual(setPiece);
      expect(kept.slots[slot].pick.wikiRow, slot).toBe(1);
    }
    expect(reasonSentence(setPiece)).toBe('Part of the Dharok set, which was found complete in your synced bank.');
    expect(kept.slots.head.pick.ownedId).toBe(DHAROKS_HELM);
    expect(kept.twoHanded).toBe(true);

    // The set as an equal alternative of what is found anyway: 6 of 6 either way. A tie leaves
    // the set off, and its pieces are passed over where the walk meets them.
    const level = syntheticActivity({
      weapon: ["Dharok's greataxe / Abyssal whip"],
      head: ["Dharok's helm / Helm of Neitiznot"],
      body: ["Dharok's platebody / Fighter torso"],
      legs: ["Dharok's platelegs / Dragon platelegs"],
    });
    const left = select(level, holding([...dharok, ...others]));
    const notUsed = (item) => reason('SKIP_SET_NOT_USED', { item, set: 'Dharok' });
    expect(left.usedSets).toEqual([]);
    expect(left.slots.weapon.pick).toMatchObject({ ownedId: ABYSSAL_WHIP, wikiRow: 1 });
    expect(left.slots.weapon.skipped.map((entry) => entry.reason)).toEqual([notUsed("Dharok's greataxe")]);
    expect(left.slots.head.pick).toMatchObject({ ownedId: HELM_OF_NEITIZNOT, wikiRow: 1 });
    expect(left.slots.head.skipped.map((entry) => entry.reason)).toEqual([notUsed("Dharok's helm")]);
    expect(left.slots.body.pick).toMatchObject({ ownedId: FIGHTER_TORSO });
    expect(left.slots.legs.pick).toMatchObject({ ownedId: DRAGON_PLATELEGS });
    // The wording of the set alternative plan's 5.7 (task 7): true of a tie, as here.
    expect(reasonSentence(notUsed("Dharok's helm"))).toBe("Dharok's helm: with the Dharok set the wiki's list is covered no better than with the items chosen here.");

    // A set the lists do not hold in full cannot be worn from them: the three pieces that are
    // listed are passed over, and nothing is said that was not worked out.
    const partly = syntheticActivity({
      weapon: ['Abyssal whip'],
      head: ["Dharok's helm", 'Helm of Neitiznot'],
      body: ["Dharok's platebody", 'Fighter torso'],
      legs: ["Dharok's platelegs", 'Dragon platelegs'],
    });
    const off = select(partly, holding([...dharok, ...others]));
    expect(off.usedSets).toEqual([]);
    expect(off.slots.head.pick).toMatchObject({ ownedId: HELM_OF_NEITIZNOT, wikiRow: 2 });
    expect(off.slots.head.skipped).toEqual([]);
    expect(off.slots.head.reason).toEqual(reason('WIKI_RANK', { row: 2, of: 2, tier: 1 }));
  });

  it('the crystal set needs the bow', () => {
    const crystal = [CRYSTAL_HELM, CRYSTAL_BODY, CRYSTAL_LEGS];
    const kril = activity("K'ril Tsutsaroth/Strategies");
    const ranged = variantNamed(kril, 'Ranged');
    const note = 'With Bow of Faerdhinen and full crystal armour';
    expect(altsOf(ranged.gear.slots.body.filter((cell) => cell.row === 3)).map((alt) => [alt.ref.wikiName, alt.notes.map((entry) => entry.text)]))
      .toEqual([['Crystal body', [note]]]);

    // The whole armour and a Twisted bow, which the weapon list ranks above the crystal bow. The
    // wiki's footnote names the bow, and that is what does not apply.
    const twisted = select(kril, holding([...crystal, TWISTED_BOW, { id: DRAGON_ARROW, qty: 2000 }]), { onTask: false }, ranged);
    expect(twisted.usedSets).toEqual([]);
    expect(twisted.slots.weapon.pick).toMatchObject({ ownedId: TWISTED_BOW, wikiRow: 2 });
    expect(skips(twisted.slots.body)).toEqual([['Masori body (f)', 'NOT_FOUND'], ['Armadyl chestplate', 'NOT_FOUND'], ['Crystal body', 'SKIP_CONDITION']]);
    expect(twisted.slots.body.skipped[2].reason).toEqual(reason('SKIP_CONDITION', { item: 'Crystal body', text: note }));
    for (const slot of ['head', 'body', 'legs']) {
      expect(conditionIndex().setOf(twisted.slots[slot].pick?.ownedId ?? 0), slot).toBeNull();
      expect(codes(twisted.slots[slot].skipped.map((entry) => entry.reason)), slot).not.toContain('SKIP_SET_INCOMPLETE');
      expect(codes(twisted.slots[slot].skipped.map((entry) => entry.reason)), slot).not.toContain('SKIP_SET_NOT_USED');
    }

    // With the bow the set is worn: three slots of rows 4, 3 and 3 instead of none.
    const bow = select(kril, holding([...crystal, BOW_OF_FAERDHINEN]), { onTask: false }, ranged);
    expect(bow.usedSets).toEqual(['crystal']);
    expect(bow.slots.weapon.pick).toMatchObject({ ownedId: BOW_OF_FAERDHINEN, wikiRow: 3 });
    expect(bow.slots.head).toMatchObject({ pick: { ownedId: CRYSTAL_HELM, wikiRow: 4 }, reason: reason('SET_PIECE', { set: 'crystal armour' }) });
    expect(bow.slots.body).toMatchObject({ pick: { ownedId: CRYSTAL_BODY, wikiRow: 3 }, reason: reason('SET_PIECE', { set: 'crystal armour' }) });
    expect(bow.slots.legs).toMatchObject({ pick: { ownedId: CRYSTAL_LEGS, wikiRow: 3 }, reason: reason('SET_PIECE', { set: 'crystal armour' }) });
    // The bow makes its own arrows: the ammo slot is free for a blessing.
    expect(bow.slots.ammo.reason).toEqual(reason('KEEP_EMPTY', { why: 'notNeeded', weapon: 'Bow of Faerdhinen' }));

    // A table that lists the armour without a footnote, and no crystal weapon. The late bank
    // holds the armour and the bow; the bow is not on the list. The wiki wrote no note that
    // could be quoted, so the armour is passed over with the rule of its row of the condition
    // table, marked as a rule and with the page the rule was read on.
    const rule = 'Crystal armour only adds its bonus with the Bow of Faerdhinen or a crystal bow.';
    const plain = syntheticActivity({ weapon: ['Twisted bow'], head: ['Crystal helm'], body: ['Crystal body'], legs: ['Crystal legs'] });
    const late = select(plain, ofBank('late'));
    expect(late.usedSets).toEqual([]);
    expect(late.slots.weapon.pick).toMatchObject({ ownedId: TWISTED_BOW });
    for (const [slot, item] of [['head', 'Crystal helm'], ['body', 'Crystal body'], ['legs', 'Crystal legs']]) {
      expect(late.slots[slot].skipped, slot).toEqual([{
        ref: expect.objectContaining({ wikiName: item, kind: 'item' }),
        reason: reason('SKIP_RULE', { item, rule }, 'https://oldschool.runescape.wiki/w/Crystal_armour'),
      }]);
      expect(reasonSentence(late.slots[slot].skipped[0].reason), slot).toBe(`${item}: ${rule}`);
      expect(late.slots[slot].skipped[0].reason.provenance, slot).toBe('RULE');
      expect(conditionIndex().setOf(late.slots[slot].pick?.ownedId ?? 0), slot).toBeNull();
      expect(late.slots[slot].reason.code, slot).toBe('FILL_STAT');
    }

    // The same when a crystal bow is listed and a weapon of a row above it is found: the bow is
    // not the weapon in hand, and the rule says why the armour is left out.
    const both = syntheticActivity({ weapon: ['Twisted bow', 'Bow of Faerdhinen'], head: ['Crystal helm'], body: ['Crystal body'], legs: ['Crystal legs'] });
    const twistedFirst = select(both, ofBank('late'));
    expect(twistedFirst.slots.weapon.pick).toMatchObject({ ownedId: TWISTED_BOW, wikiRow: 1 });
    expect(skips(twistedFirst.slots.body)).toEqual([['Crystal body', 'SKIP_RULE']]);
    // With the bow as the best listed weapon found, the set is worn and nothing is passed over.
    const bowOnly = select(both, holding([CRYSTAL_HELM, CRYSTAL_BODY, CRYSTAL_LEGS, BOW_OF_FAERDHINEN]));
    expect(bowOnly.usedSets).toEqual(['crystal']);
    expect(bowOnly.slots.body.skipped).toEqual([]);
  });

  it('a piece of a complete set that the lists cannot hold in full is passed over without a sentence', () => {
    // The mid bank holds all four Dharok's pieces. The table lists the body by itself: the set
    // cannot be worn from these lists, and no sentence of the catalogue says that.
    const table = syntheticActivity({ weapon: ['Abyssal whip'], body: ["Dharok's platebody", 'Rune platebody'] });
    const body = select(table, holding([ABYSSAL_WHIP, DHAROKS_HELM, DHAROKS_PLATEBODY, DHAROKS_PLATELEGS, DHAROKS_GREATAXE, RUNE_PLATEBODY])).slots.body;

    expect(body.pick).toMatchObject({ ownedId: RUNE_PLATEBODY, wikiRow: 2 });
    expect(body.skipped).toEqual([]);
  });

  it('a member of a group that fails its own condition gives way to another member', () => {
    // "Barrows platebody" is any of four. A Dharok's platebody is worn with its set only.
    const table = syntheticActivity({ weapon: ['Abyssal whip'], body: ['Barrows platebody', 'Rune platebody'] });
    expect(table.variants[0].gear.slots.body[0].parts[0].tiers[0].alts[0].ref.kind).toBe('group');
    expect(table.variants[0].gear.slots.body[0].parts[0].tiers[0].alts[0].conditions).toEqual([]);

    const both = select(table, holding([ABYSSAL_WHIP, DHAROKS_PLATEBODY, TORAGS_PLATEBODY, RUNE_PLATEBODY])).slots.body;
    expect(both.pick).toMatchObject({ ownedId: TORAGS_PLATEBODY, name: "Torag's platebody", wikiRow: 1 });
    expect(both.skipped).toEqual([]);

    // The Dharok's platebody alone: what is said is said of the copy, not of every Barrows body.
    const alone = select(table, holding([ABYSSAL_WHIP, DHAROKS_PLATEBODY, RUNE_PLATEBODY])).slots.body;
    expect(alone.pick).toMatchObject({ ownedId: RUNE_PLATEBODY, wikiRow: 2 });
    expect(alone.skipped).toEqual([{
      ref: expect.objectContaining({ wikiName: 'Barrows platebody', kind: 'group' }),
      reason: reason('SKIP_SET_INCOMPLETE', { item: "Dharok's platebody", set: 'Dharok', missing: ["Dharok's helm", "Dharok's platelegs", "Dharok's greataxe"] }),
    }]);
    // It is passed over, so the row below is not called a choice "not found".
    expect(alone.reason).toEqual(reason('WIKI_RANK', { row: 2, of: 2, tier: 1 }));
  });

  it('every found special-attack weapon is carried', () => {
    const vorkath = activity('Vorkath/Strategies');
    // "Ranged": Zaryte crossbow, Toxic blowpipe, Armadyl crossbow. The mid bank has the blowpipe.
    const mid = select(vorkath, ofBank('mid'), { onTask: false }, variantNamed(vorkath, 'Ranged'));
    expect(mid.special).toEqual([
      { ref: { wikiName: 'Toxic blowpipe', kind: 'item', id: TOXIC_BLOWPIPE, image: index().imageOf(TOXIC_BLOWPIPE) }, owned: true, ownedId: TOXIC_BLOWPIPE },
    ]);
    // "Melee" with the late bank: Voidwaker, Dragon claws, Bandos godsword, Dragon warhammer.
    const late = select(vorkath, ofBank('late'), { onTask: false }, variantNamed(vorkath, 'Melee'));
    expect(late.special.map((entry) => entry.ref.wikiName)).toEqual(['Voidwaker', 'Dragon claws', 'Bandos godsword', 'Dragon warhammer']);
    expect(late.special.every((entry) => entry.owned === true && ofBank('late').ownership.qty(entry.ownedId) > 0)).toBe(true);
    // A table without the list, and a broken or marked copy.
    expect(select(syntheticActivity({ weapon: ['Abyssal whip'] }), ofBank('mid')).special).toEqual([]);
    const carried = syntheticActivity({ special: ["Dharok's greataxe", 'Granite maul'] });
    expect(select(carried, holding([4890, GRANITE_MAUL], { manual: { unusable: [GRANITE_MAUL] } })).special).toEqual([]);
  });

  it('the weapon in hand is not carried as well, unless another copy is held', () => {
    // Zulrah "Ranged": the weapon list has the Toxic blowpipe in row 1, and the special-attack
    // list names it in row 2. The mid bank holds one blowpipe, which is worn.
    const zulrah = activity('Zulrah/Strategies');
    const ranged = variantNamed(zulrah, 'Ranged');
    expect(altsOf(ranged.gear.slots.special).map((alt) => alt.ref.wikiName)).toContain('Toxic blowpipe');
    expect(ofBank('mid').ownership.qty(TOXIC_BLOWPIPE)).toBe(1);

    const mid = select(zulrah, ofBank('mid'), { onTask: false }, ranged);
    expect(mid.slots.weapon.pick).toMatchObject({ ownedId: TOXIC_BLOWPIPE, wikiRow: 1 });
    expect(mid.special).toEqual([]);
    // The same with the explanations left out: the special list of a summary is the setup's.
    expect(selectSlots(ofBank('mid'), callFor(zulrah, ranged), { explain: false }).special).toEqual([]);

    // One item in one place. On a table written by hand: the whip is worn and stays out of
    // the carried weapons; the dagger of the same list is carried.
    const table = syntheticActivity({ weapon: ['Abyssal whip'], special: ['Abyssal whip', 'Dragon dagger'] });
    const carried = (held) => select(table, holding(held)).special.map((entry) => [entry.ref.wikiName, entry.ownedId]);
    expect(carried([ABYSSAL_WHIP, DRAGON_DAGGER_PP])).toEqual([['Dragon dagger', DRAGON_DAGGER_PP]]);
    expect(carried([ABYSSAL_WHIP])).toEqual([]);
    // A second whip can be carried next to the one in hand.
    expect(carried([{ id: ABYSSAL_WHIP, qty: 2 }])).toEqual([['Abyssal whip', ABYSSAL_WHIP]]);
    // And so can another copy of the item: the empty blowpipe beside the loaded one that is worn.
    const pipes = syntheticActivity({ weapon: ['Toxic blowpipe'], special: ['Toxic blowpipe'] });
    const both = select(pipes, holding([TOXIC_BLOWPIPE, TOXIC_BLOWPIPE_EMPTY]));
    expect(both.slots.weapon.pick).toMatchObject({ ownedId: TOXIC_BLOWPIPE });
    expect(both.special.map((entry) => entry.ownedId)).toEqual([TOXIC_BLOWPIPE_EMPTY]);
    expect(select(pipes, holding([TOXIC_BLOWPIPE])).special).toEqual([]);
    // A weapon that is not worn is carried as before: the whip is not the pick of this table.
    const other = syntheticActivity({ weapon: ['Dragon scimitar'], special: ['Abyssal whip'] });
    expect(select(other, holding([DRAGON_SCIMITAR, ABYSSAL_WHIP])).special.map((entry) => entry.ownedId)).toEqual([ABYSSAL_WHIP]);
  });

  it('one held copy is carried once when the special-attack list names its item twice', () => {
    // "Skeletal Wyvern/Strategies" lists the Dragon dagger(p++) and then the Dragon dagger. Both
    // names stand for the daggers of the one item page, whatever their poison. One held copy
    // stands for the first name; a second copy, of whatever kind, for the second.
    const table = syntheticActivity({ weapon: ['Abyssal whip'], special: ['Dragon dagger(p++)', 'Dragon dagger'] });
    const carried = (held) => select(table, holding([ABYSSAL_WHIP, ...held])).special.map((entry) => [entry.ref.wikiName, entry.ownedId]);
    const UNPOISONED = 1215;

    expect(carried([DRAGON_DAGGER_PP])).toEqual([['Dragon dagger(p++)', DRAGON_DAGGER_PP]]);
    expect(carried([UNPOISONED])).toEqual([['Dragon dagger(p++)', UNPOISONED]]);
    expect(carried([{ id: DRAGON_DAGGER_PP, qty: 2 }])).toEqual([['Dragon dagger(p++)', DRAGON_DAGGER_PP], ['Dragon dagger', DRAGON_DAGGER_PP]]);
    // Two daggers of different kinds: each name has a copy of its own.
    const both = carried([DRAGON_DAGGER_PP, UNPOISONED]);
    expect(both.map(([name]) => name)).toEqual(['Dragon dagger(p++)', 'Dragon dagger']);
    expect(both.map(([, id]) => id).sort((a, b) => a - b)).toEqual([UNPOISONED, DRAGON_DAGGER_PP]);
    // In the other order the one copy stands for the first name as well.
    const reversed = syntheticActivity({ weapon: ['Abyssal whip'], special: ['Dragon dagger', 'Dragon dagger(p++)'] });
    expect(select(reversed, holding([ABYSSAL_WHIP, DRAGON_DAGGER_PP])).special.map((entry) => entry.ref.wikiName)).toEqual(['Dragon dagger']);
    // The copy in hand counts as well: worn as the weapon, it is carried under neither name.
    const inHand = syntheticActivity({ weapon: ['Dragon dagger'], special: ['Dragon dagger(p++)', 'Dragon dagger'] });
    expect(select(inHand, holding([DRAGON_DAGGER_PP])).special).toEqual([]);
  });

  it('a skilling activity is never filled: a slot without a found listed item stays empty', () => {
    // The weapon and ammunition lists of the wiki's Wintertodt table: an axe in row 1, "Dragon
    // axe / Bruma torch / Imcando hammer" in row 2. Its other lists name warm clothing, which
    // the item slice does not hold; lists of items no bank of the test holds stand in for them.
    const slots = {
      weapon: ['Infernal axe', 'Dragon axe / Bruma torch / Imcando hammer'],
      head: ['Torva full helm'],
      body: ['Torva platebody'],
      legs: ['Torva platelegs'],
      ammo: ["Rada's blessing 4", 'God blessing'],
      ring: ['Ultor ring'],
    };
    const page = syntheticPage(slots, { style: 'Solo' });
    const spec = { id: 'boss:wintertodt', kind: 'boss', title: 'Wintertodt', pages: [{ page, role: 'strategy' }], monsters: [], slayer: null };
    // Without the skilling table; what a setup wears with it is in skillingSetup.test.js.
    const plain = (items) => contextFor(accountWith({ bank: items }), { skilling: null });
    const early = plain(bank('early'));
    const heldOnly = (ids) => plain(ids.map((id) => ({ id, qty: 1 })));
    const skilling = buildActivity({ ...spec, skilling: true }, activityEnv());
    const combat = buildActivity(spec, activityEnv());
    expect([skilling.skilling, combat.skilling]).toEqual([true, false]);
    const empty = reason('KEEP_EMPTY', { why: 'noneFound' });
    const DRAGON_AXE = 6739;

    // The early bank holds a Rune scimitar, a Rune axe, rune armour and no item of these lists.
    // As a combat table it would be filled with them.
    const filled = select(combat, early).slots;
    expect(filled.weapon.pick).toMatchObject({ name: 'Rune scimitar', wikiRow: null });
    expect(filled.head.reason.code).toBe('FILL_STAT');
    // As the table of a skilling boss nothing is estimated: every slot is empty, and each
    // says that nothing listed for it was found.
    const left = select(skilling, early);
    for (const slot of WORN_SLOTS) expect(left.slots[slot], slot).toMatchObject({ pick: null, reason: empty });
    expect(left.weaponFill).toBe(false);
    expect(skips(left.slots.weapon)).toEqual([['Infernal axe', 'NOT_FOUND'], ['Dragon axe', 'NOT_FOUND'], ['Bruma torch', 'NOT_FOUND']]);
    // The same in the summaries of the strip and the boss list.
    const brief = selectSlots(early, callFor(skilling, skilling.variants[0]), { explain: false });
    for (const slot of WORN_SLOTS) expect(brief.slots[slot].reason, slot).toEqual(empty);

    // A listed item that is found is worn as on any table; the slots around it stay empty.
    const axe = select(skilling, heldOnly([DRAGON_AXE, ABYSSAL_WHIP, HELM_OF_NEITIZNOT, HOLY_BLESSING, BERSERKER_RING]));
    expect(axe.slots.weapon.pick).toMatchObject({ ownedId: DRAGON_AXE, wikiRow: 2 });
    expect(axe.slots.weapon.reason).toEqual(reason('WIKI_RANK', { row: 2, of: 2, tier: 1, betterNotFound: ['Infernal axe'] }));
    expect(axe.slots.ammo.pick).toMatchObject({ ownedId: HOLY_BLESSING, wikiRow: 2 });
    expect(axe.slots.head).toMatchObject({ pick: null, reason: empty });
    expect(axe.slots.ring).toMatchObject({ pick: null, reason: empty });
    // An unlisted blessing is no fill either, and "no blessing was found" is not said of it.
    const noList = buildActivity({ ...spec, pages: [{ page: syntheticPage({ weapon: ['Dragon axe'] }), role: 'strategy' }], skilling: true }, activityEnv());
    const blessed = select(noList, heldOnly([DRAGON_AXE, HOLY_BLESSING])).slots;
    expect(blessed.weapon.pick).toMatchObject({ ownedId: DRAGON_AXE });
    expect(blessed.ammo).toMatchObject({ pick: null, reason: empty });
  });

  it('says what the wiki says of the pick: equal alternatives, notes and the effect', () => {
    const vorkath = activity('Vorkath/Strategies');
    const melee = variantNamed(vorkath, 'Melee');
    const text = melee.gear.slots.head[0].parts[0].tiers[0].alts[1].notes[0].text;

    const { head } = select(vorkath, ofBank('mid'), { onTask: true, taskName: 'Vorkath' }, melee).slots;
    expect(head.pick).toMatchObject({ ownedId: SLAYER_HELMET_I, wikiRow: 1 });
    expect(head.details).toEqual([
      reason('WIKI_EQUAL_ALT', { others: ['Torva full helm'] }),
      // The sentence of the condition table's row, with the page it was read on.
      reason('EFFECT', { effectText: 'On your Slayer task this gives 16.67% accuracy and damage with melee.' }, SLAYER_HELMET_PAGE),
      reason('NOTE_WIKI', { text }),
    ]);
    // A ranged setup gets the sentence of the imbued helmet.
    const zulrah = activity('Zulrah/Strategies');
    const ranged = select(zulrah, ofBank('mid'), ON_ZULRAH, variantNamed(zulrah, 'Ranged')).slots.head;
    expect(detail(ranged, 'EFFECT')).toEqual(reason('EFFECT', { effectText: 'On your Slayer task this gives 15% accuracy and damage with Ranged and Magic.' }, SLAYER_HELMET_PAGE));
    // Off task there is no effect to speak of, and a setup of no class is told nothing.
    const untasked = select(zulrah, ofBank('mid'), { onTask: false }, variantNamed(zulrah, 'Ranged')).slots.head;
    expect(detail(untasked, 'EFFECT')).toBeUndefined();
    // One helm is too little to give a table without a weapon list a class.
    const classless = syntheticActivity({ head: ['Slayer helmet (i)'] });
    expect(classless.variants[0].combatClass).toBeNull();
    expect(detail(select(classless, ofBank('mid'), ON_ZULRAH).slots.head, 'EFFECT')).toBeUndefined();
    // A note that is also a remark of the same words is said once.
    const twice = syntheticActivity({ head: ['Helm of Neitiznot [Good defence] {Good defence}'] });
    expect(select(twice, holding([HELM_OF_NEITIZNOT])).slots.head.details).toEqual([reason('NOTE_WIKI', { text: 'Good defence' })]);
  });

  it('fillCandidates: a weapon with an attribute row is a candidate only where every monster has the attribute', () => {
    // The late bank holds the lance and the crossbow of the dragon hunter, Emberlight and the
    // Salve amulet(ei). The table lists none of them.
    const table = syntheticActivity({ weapon: ['Scythe of Vitur'] });
    const late = ofBank('late');
    const candidates = (anActivity, slot = 'weapon', ctx = late) => [...fillCandidates(ctx, callFor(anActivity, anActivity.variants[0]), slot).values()];
    for (const id of [DRAGON_HUNTER_LANCE, DRAGON_HUNTER_CROSSBOW, EMBERLIGHT, GHRAZI_RAPIER, SALVE_AMULET_EI]) expect(late.ownership.qty(id), String(id)).toBe(1);
    const hunters = [DRAGON_HUNTER_LANCE, DRAGON_HUNTER_CROSSBOW];
    const without = (ids, unwanted) => unwanted.every((id) => !ids.includes(id));

    // Monsters without an attribute of that kind: Zulrah has none at all.
    const atZulrah = candidates(against(table, ZULRAH));
    expect(atZulrah).toContain(GHRAZI_RAPIER);
    expect(without(atZulrah, [...hunters, EMBERLIGHT])).toBe(true);
    // An activity that names no monster, as a raid: nothing is known, and nothing is worn on a guess.
    expect(table.monsters).toEqual([]);
    expect(candidates(table)).toContain(GHRAZI_RAPIER);
    expect(without(candidates(table), [...hunters, EMBERLIGHT])).toBe(true);

    // Every row of the category Blue Dragons is a dragon, and every one of Greater Demons a demon.
    const amongDragons = candidates(against(table, monstersOf('Blue Dragons')));
    expect(amongDragons).toEqual(expect.arrayContaining([...hunters, GHRAZI_RAPIER]));
    expect(amongDragons).not.toContain(EMBERLIGHT);
    const amongDemons = candidates(against(table, monstersOf('Greater Demons')));
    expect(amongDemons).toEqual(expect.arrayContaining([EMBERLIGHT, GHRAZI_RAPIER]));
    expect(without(amongDemons, hunters)).toBe(true);

    // Some of the monsters are dragons, or the attributes of one row are not known: no.
    expect(without(candidates(against(table, [...monstersOf('Blue Dragons'), ...ZULRAH])), hunters)).toBe(true);
    const oneUnknown = monsterRows().map((row, i, rows) => (i === rows.findIndex((each) => each.page === 'Blue dragon') ? { ...row, attributes: null } : row));
    const notKnown = contextFor(accountWith({ bank: bank('late') }), { monsters: oneUnknown });
    expect(without(candidates(against(table, monstersOf('Blue Dragons')), 'weapon', notKnown), hunters)).toBe(true);

    // The Salve amulet as a neck fill, by the same rule: Vorkath is undead.
    expect(candidates(against(table, [{ name: 'Vorkath', page: 'Vorkath' }]), 'neck')).toContain(SALVE_AMULET_EI);
    expect(candidates(against(table, ZULRAH), 'neck')).not.toContain(SALVE_AMULET_EI);
    expect(candidates(table, 'neck')).not.toContain(SALVE_AMULET_EI);

    // Any other condition that cannot be judged keeps the item, as before. 25641 is the Barronite mace.
    const byQuest = conditionsWith({ 13: { condition: { t: 'quest', quest: 'Below Ice Mountain' } } });
    expect(candidates(table, 'weapon', holdingUnder(byQuest, [25641]))).toEqual([25641]);
    expect(candidates(table, 'weapon', holdingUnder(conditionIndex(), [25641]))).toEqual([]);
  });

  it('select: a dragonbane weapon does not fill the weapon slot where no monster is a dragon', () => {
    // A melee table of which no listed weapon is in the bank.
    const table = syntheticActivity({ weapon: ['Scythe of Vitur'] });
    expect(table.variants[0].combatClass).toBe('melee');
    const atZulrah = against(table, ZULRAH);
    expect(contextFor(accountWith({})).monstersOf(atZulrah).map((row) => row.attributes)).toEqual([[], [], []]);
    const held = [DRAGON_HUNTER_LANCE, GHRAZI_RAPIER];
    const scythe = { ref: expect.objectContaining({ wikiName: 'Scythe of Vitur' }), reason: reason('NOT_FOUND', { item: 'Scythe of Vitur' }) };

    // A row that is not validated passes the lance over, and nothing is said of it.
    const unvalidated = conditionsWith({ 9: { validated: false, effect: null } });
    const shipped = select(atZulrah, holdingUnder(unvalidated, held)).slots.weapon;
    expect(shipped.pick).toMatchObject({ ownedId: GHRAZI_RAPIER, name: 'Ghrazi rapier', wikiRow: null });
    expect(shipped.reason).toMatchObject({ code: 'FILL_STAT', params: { basis: 'index', cls: 'melee' } });
    // The rapier is the only candidate: there is no next one to name.
    expect(shipped.details).toEqual([]);
    expect(shipped.skipped).toEqual([scythe]);

    // Validated, as the shipped row is, its rule is said under the slot, behind the listed weapons.
    const validated = conditionIndex();
    expect(select(atZulrah, holding(held)).slots.weapon.skipped).toHaveLength(2);
    const lance = {
      ref: { wikiName: 'Dragon hunter lance', kind: 'item', id: DRAGON_HUNTER_LANCE, image: index().imageOf(DRAGON_HUNTER_LANCE) },
      reason: reason('SKIP_RULE', { item: 'Dragon hunter lance', rule: DRAGON_RULE }, LANCE_PAGE),
    };
    const said = select(atZulrah, holdingUnder(validated, held)).slots.weapon;
    expect(said.pick).toMatchObject({ ownedId: GHRAZI_RAPIER, wikiRow: null });
    expect(said.reason).toEqual(shipped.reason);
    expect(said.skipped).toEqual([scythe, lance]);
    expect(reasonSentence(lance.reason)).toBe('Dragon hunter lance: A dragon hunter weapon only gives its bonus against dragons.');
    expect(lance.reason).toMatchObject({ provenance: 'RULE', sourceUrl: LANCE_PAGE });

    // Where the slot stays empty the same is said: the lance alone is no weapon here.
    const alone = select(atZulrah, holdingUnder(validated, [DRAGON_HUNTER_LANCE])).slots.weapon;
    expect(alone.pick).toBeNull();
    expect(alone.reason).toEqual(reason('KEEP_EMPTY', { why: 'nothingUseful' }));
    expect(alone.skipped).toEqual([scythe, lance]);
    expect(select(atZulrah, holdingUnder(unvalidated, [DRAGON_HUNTER_LANCE])).slots.weapon).toMatchObject({ pick: null, skipped: [scythe] });
    // And where no monster is named at all.
    expect(select(table, holdingUnder(validated, held)).slots.weapon).toMatchObject({ pick: { ownedId: GHRAZI_RAPIER }, skipped: [scythe, lance] });
    // The lance alone there: what the monsters are is not known, so the lance may help, and the
    // empty slot does not say that nothing would.
    const unnamed = select(table, holdingUnder(validated, [DRAGON_HUNTER_LANCE])).slots.weapon;
    expect(unnamed.pick).toBeNull();
    expect(unnamed.reason).toEqual(reason('KEEP_EMPTY', { why: 'notKnown' }));
    expect(unnamed.skipped).toEqual([scythe, lance]);
    expect(reasonSentence(unnamed.reason)).toBe('Empty: nothing found in your synced bank is known to help in this slot.');

    // Only a weapon the attribute alone kept out is named: one of the table's class that is held
    // whole and is not marked. A ranged table says nothing of the lance.
    const ranged = against(syntheticActivity({ weapon: ['Twisted bow'] }), ZULRAH);
    const bows = select(ranged, holdingUnder(validated, [...held, DRAGON_HUNTER_CROSSBOW, RUNE_CROSSBOW])).slots.weapon;
    expect(bows.pick).toMatchObject({ ownedId: RUNE_CROSSBOW, wikiRow: null });
    expect(skips(bows)).toEqual([['Twisted bow', 'NOT_FOUND'], ['Dragon hunter crossbow', 'SKIP_RULE']]);
    const marked = { manual: { unusable: [DRAGON_HUNTER_LANCE] } };
    expect(select(atZulrah, holdingUnder(validated, held, marked)).slots.weapon.skipped).toEqual([scythe]);
    // A table without a class lets every class compete: both are named, in the order of their ids.
    const classless = against(syntheticActivity({ head: ['Helm of Neitiznot'] }), ZULRAH);
    const any = select(classless, holdingUnder(validated, [...held, DRAGON_HUNTER_CROSSBOW])).slots.weapon;
    expect(any.pick).toMatchObject({ ownedId: GHRAZI_RAPIER });
    expect(skips(any)).toEqual([['Dragon hunter crossbow', 'SKIP_RULE'], ['Dragon hunter lance', 'SKIP_RULE']]);

    // A slot keeps three passed-over items, and the wiki's own come first.
    const three = against(syntheticActivity({ weapon: ['Scythe of Vitur', 'Soulreaper axe', "Osmumten's fang"] }), ZULRAH);
    expect(skips(select(three, holdingUnder(validated, held)).slots.weapon)).toEqual([
      ['Scythe of Vitur', 'NOT_FOUND'], ['Soulreaper axe', 'NOT_FOUND'], ["Osmumten's fang", 'NOT_FOUND'],
    ]);
    const two = against(syntheticActivity({ weapon: ['Scythe of Vitur', 'Soulreaper axe'] }), ZULRAH);
    expect(skips(select(two, holdingUnder(validated, [...held, DRAGON_HUNTER_CROSSBOW])).slots.weapon)).toEqual([
      ['Scythe of Vitur', 'NOT_FOUND'], ['Soulreaper axe', 'NOT_FOUND'], ['Dragon hunter lance', 'SKIP_RULE'],
    ]);

    // The summaries are built without explanations: the pick is the same.
    const lean = selectSlots(holdingUnder(validated, held), callFor(atZulrah, atZulrah.variants[0]), { explain: false }).slots.weapon;
    expect(lean).toMatchObject({ pick: said.pick, reason: said.reason, skipped: [] });
  });

  it('select: it fills the slot where every monster is a dragon', () => {
    const table = against(syntheticActivity({ weapon: ['Scythe of Vitur'] }), monstersOf('Blue Dragons'));
    expect(table.monsters.map((monster) => monster.page)).toEqual(['Blue dragon', 'Baby blue dragon', 'Brutal blue dragon', 'Vorkath']);

    const { weapon } = select(table, holding([DRAGON_HUNTER_LANCE, GHRAZI_RAPIER])).slots;
    expect(weapon.pick).toMatchObject({ ownedId: DRAGON_HUNTER_LANCE, name: 'Dragon hunter lance', wikiRow: null });
    // weapon-lists.json has 23 weapon lists that name both. The lance stands higher in 20: King
    // Black Dragon 2, Mithril dragon 2, Metal dragons 1, Chambers of Xeric 2 ("Melee" and the
    // left claw of the Great Olm), Fossil Island Wyverns 2, Vorkath 1, Rune dragon 1, Chambers
    // of Xeric/Challenge Mode 1, Alchemical Hydra 1, Slayer task/Drakes 1, Slayer task/Fossil
    // Island wyverns 2, Adamant dragon 1, Galvek Speed-Trialist 1, Slayer task/Wyrms 1, Frost
    // dragon 1. The rapier stands higher in 3: "Crystals" and "Range Vanguard" of the Chambers
    // of Xeric and "crystals" of its Challenge Mode strategies.
    expect(weaponOrder().compare(DRAGON_HUNTER_LANCE, GHRAZI_RAPIER)).toEqual({ shared: 23, aAbove: 20, bAbove: 3 });
    expect(weapon.reason).toEqual(reason('FILL_STAT', { basis: 'wikiOrder', other: 'Ghrazi rapier', lists: 20 }));
    // The row is validated: among dragons it says what the lance gives.
    expect(weapon.details).toEqual([
      reason('OTHER_CANDIDATES', { items: ['Ghrazi rapier'] }),
      reason('EFFECT', { effectText: 'Against dragons this gives extra accuracy and damage.' }, LANCE_PAGE),
    ]);
    // It competes: nothing is said of a rule that did not pass it over.
    expect(skips(weapon)).toEqual([['Scythe of Vitur', 'NOT_FOUND']]);
  });

  it('select: a validated row gives its effect sentence where the attribute is met, and none where it is not validated', () => {
    // A sentence made up for this test, in place of the shipped one.
    const effect = { any: 'Against dragons this gives more accuracy and damage.' };
    const said = reason('EFFECT', { effectText: effect.any }, LANCE_PAGE);
    const validated = conditionsWith({ 9: { validated: true, effect } });
    const dragons = monstersOf('Blue Dragons');
    const held = [DRAGON_HUNTER_LANCE, DRAGON_HUNTER_CROSSBOW, GHRAZI_RAPIER];
    const weaponOf = (anActivity, conditions) => select(anActivity, holdingUnder(conditions, held)).slots.weapon;

    // Worn as a fill among dragons.
    const unlisted = syntheticActivity({ weapon: ['Scythe of Vitur'] });
    const fill = weaponOf(against(unlisted, dragons), validated);
    expect(fill.pick).toMatchObject({ ownedId: DRAGON_HUNTER_LANCE, wikiRow: null });
    expect(fill.details).toEqual([reason('OTHER_CANDIDATES', { items: ['Ghrazi rapier'] }), said]);

    // Worn from the wiki's list, whatever the class of the table: melee, ranged, or none.
    const melee = syntheticActivity({ weapon: ['Dragon hunter lance'] });
    const picked = weaponOf(against(melee, dragons), validated);
    expect(picked.pick).toMatchObject({ ownedId: DRAGON_HUNTER_LANCE, wikiRow: 1 });
    expect(picked.details).toEqual([said]);
    const ranged = syntheticActivity({ weapon: ['Dragon hunter crossbow'] });
    expect(ranged.variants[0].combatClass).toBe('ranged');
    expect(weaponOf(against(ranged, dragons), validated).details).toEqual([said]);
    const mixed = syntheticActivity({ weapon: ['Dragon hunter lance / Dragon hunter crossbow'] });
    expect(mixed.variants[0].combatClass).toBe('mixed');
    expect(detail(weaponOf(against(mixed, dragons), validated), 'EFFECT')).toEqual(said);

    // The wiki lists the lance for a setup whose monsters are not known to be dragons: it is
    // worn, as the wiki says, and nothing is said of a bonus.
    expect(weaponOf(melee, validated)).toMatchObject({ pick: { ownedId: DRAGON_HUNTER_LANCE, wikiRow: 1 }, details: [] });
    expect(weaponOf(against(melee, ZULRAH), validated)).toMatchObject({ pick: { ownedId: DRAGON_HUNTER_LANCE, wikiRow: 1 }, details: [] });

    // Not validated: no sentence, also with a sentence slipped into the row.
    const unvalidated = conditionsWith({ 9: { validated: false, effect: null } });
    expect(detail(weaponOf(against(melee, dragons), unvalidated), 'EFFECT')).toBeUndefined();
    expect(detail(weaponOf(against(unlisted, dragons), unvalidated), 'EFFECT')).toBeUndefined();
    expect(detail(weaponOf(against(melee, dragons), conditionsWith({ 9: { validated: false, effect } })), 'EFFECT')).toBeUndefined();
    // The shipped row is validated and has its own sentence.
    expect(detail(weaponOf(against(melee, dragons), conditionIndex()), 'EFFECT')).toEqual(reason('EFFECT', { effectText: 'Against dragons this gives extra accuracy and damage.' }, LANCE_PAGE));
    // A validated row without a sentence has nothing to say either.
    expect(detail(weaponOf(against(melee, dragons), conditionsWith({ 9: { validated: true, effect: null } })), 'EFFECT')).toBeUndefined();
  });

  it("select: on the wiki's general setup a listed weapon is passed over where the monsters lack what it is strong against", () => {
    // The general Slayer setup is one table for every task (D11): what it lists says nothing of
    // the monsters of this one.
    const rows = { weapon: ['Dragon hunter lance', 'Abyssal whip'] };
    const general = (monsters) => generalOf(syntheticPage(rows), monsters);
    expect(general([]).variants[0].source).toBe('wikiGeneric');
    const held = [DRAGON_HUNTER_LANCE, ABYSSAL_WHIP];
    const trolls = monstersOf('Trolls');
    expect(trolls).toHaveLength(34);

    // No troll is a dragon. A row that is not validated passes the lance over in silence: it is
    // no "not found" either.
    const unvalidated = conditionsWith({ 9: { validated: false, effect: null } });
    const shipped = select(general(trolls), holdingUnder(unvalidated, held)).slots.weapon;
    expect(shipped.pick).toMatchObject({ ownedId: ABYSSAL_WHIP, wikiRow: 2 });
    expect(shipped.reason).toEqual(reason('WIKI_RANK', { row: 2, of: 2, tier: 1 }));
    expect(shipped.skipped).toEqual([]);
    // Validated, as the shipped row is, the row's rule is the reason.
    const said = select(general(trolls), holding(held)).slots.weapon;
    expect(said.pick).toMatchObject({ ownedId: ABYSSAL_WHIP, wikiRow: 2 });
    expect(said.skipped).toEqual([{
      ref: expect.objectContaining({ wikiName: 'Dragon hunter lance' }),
      reason: reason('SKIP_RULE', { item: 'Dragon hunter lance', rule: DRAGON_RULE }, LANCE_PAGE),
    }]);
    // It does not come back as a fill where it is the only listed weapon: the rapier fills the slot.
    const only = generalOf(syntheticPage({ weapon: ['Dragon hunter lance'] }), trolls);
    expect(select(only, holding([DRAGON_HUNTER_LANCE, GHRAZI_RAPIER])).slots.weapon.pick).toMatchObject({ ownedId: GHRAZI_RAPIER, wikiRow: null });

    // Among dragons it is the wiki's first choice, and where the monsters are not known the
    // wiki's order stands (amendment 7.4: only a condition that fails takes an item out).
    expect(select(general(monstersOf('Blue Dragons')), holding(held)).slots.weapon).toMatchObject({
      pick: { ownedId: DRAGON_HUNTER_LANCE, wikiRow: 1 }, reason: reason('WIKI_TOP'),
    });
    expect(select(general([]), holding(held)).slots.weapon.pick).toMatchObject({ ownedId: DRAGON_HUNTER_LANCE, wikiRow: 1 });
    // The same table as the wiki's own for the monster: the wiki knows what is fought there.
    const own = against(syntheticActivity(rows), trolls);
    expect(own.variants[0].source).toBe('wiki');
    expect(select(own, holding(held)).slots.weapon.pick).toMatchObject({ ownedId: DRAGON_HUNTER_LANCE, wikiRow: 1 });

    // The table that raised the point: "Magic (Barrage)" of Slayer training names the Dragon
    // hunter wand in row 2 and the Ancient staff in row 4.
    const training = (monsters) => generalOf(slayerParsedPage('Slayer training'), monsters);
    const barrage = (monsters) => {
      const anActivity = training(monsters);
      return select(anActivity, holding([DRAGON_HUNTER_WAND, ANCIENT_STAFF]), undefined, variantNamed(anActivity, 'Magic (Barrage)')).slots.weapon;
    };
    expect(barrage(trolls).pick).toMatchObject({ ownedId: ANCIENT_STAFF, wikiRow: 4 });
    expect(barrage(trolls).skipped.map((entry) => entry.ref.wikiName)).not.toContain('Dragon hunter wand');
    expect(barrage(monstersOf('Blue Dragons')).pick).toMatchObject({ ownedId: DRAGON_HUNTER_WAND, wikiRow: 2 });
  });

  it('explain false gives the same picks', () => {
    const ctx = ofBank('mid');
    let compared = 0;
    for (const title of GOLDEN) {
      for (const variant of tableVariants(title)) {
        const call = callFor(activity(title), variant, { onTask: false });
        const full = selectSlots(ctx, call, { explain: true });
        const lean = selectSlots(ctx, call, { explain: false });

        expect(Object.keys(lean.slots), variant.id).toEqual(Object.keys(full.slots));
        for (const slot of WORN_SLOTS) {
          expect(lean.slots[slot], `${variant.id} ${slot}`).toEqual({
            pick: full.slots[slot].pick,
            reason: full.slots[slot].reason,
            details: [],
            warnings: [],
            skipped: [],
            switches: [],
            alternative: null,
          });
        }
        const { slots: fullSlots, ...fullRest } = full;
        const { slots: leanSlots, ...leanRest } = lean;
        expect(leanRest, variant.id).toEqual(fullRest);
        compared += 1;
      }
    }
    // The thirteen pages have 61 gear tables: 53 of stage 2a and the Abyssal Sire's 8.
    expect(compared).toBe(61);
  });

  it('gives every worn slot one entry, whatever the table lists', () => {
    const shapeOf = (selection) => {
      expect(Object.keys(selection)).toEqual(['slots', 'special', 'twoHanded', 'notes', 'weaponRow', 'weaponFill', 'usedSets']);
      expect(Object.keys(selection.slots)).toEqual([...WORN_SLOTS]);
      for (const slot of WORN_SLOTS) {
        expect(Object.keys(selection.slots[slot]), slot).toEqual(['pick', 'reason', 'details', 'warnings', 'skipped', 'switches', 'alternative']);
      }
    };
    shapeOf(select(syntheticActivity({ head: ['Helm of Neitiznot'] }), holding([])));
    const zulrah = activity('Zulrah/Strategies');
    shapeOf(select(zulrah, ofBank('late'), ON_ZULRAH, variantNamed(zulrah, 'Melee')));
    // An example loadout has no lists: every slot is then filled from what is found, or empty.
    const example = zulrah.variants.find((variant) => variant.kind === 'example');
    const loose = select(zulrah, ofBank('mid'), { onTask: false }, example);
    shapeOf(loose);
    expect(loose.slots.weapon.pick.wikiRow).toBeNull();
    // An account without a bank section, an account that is none, and a call without a task:
    // the walk answers for what little is known and throws nothing. (buildSetup() does not
    // ask it while the bank is unknown.)
    const worn = contextFor(accountWith({ equipment: [{ id: CRYSTAL_HELM, qty: 1 }, { id: ABYSSAL_WHIP, qty: 1 }] }));
    const unknown = select(zulrah, worn, { onTask: 'unknown' }, variantNamed(zulrah, 'Ranged'));
    shapeOf(unknown);
    // Nothing is called missing in a bank that was not looked at: the helm is passed over in silence.
    expect(unknown.slots.head.skipped.map((entry) => entry.reason.code)).not.toContain('SKIP_SET_INCOMPLETE');
    expect(unknown.slots.head.pick?.ownedId).not.toBe(CRYSTAL_HELM);
    shapeOf(select(zulrah, contextFor(null), undefined, variantNamed(zulrah, 'Ranged')));
    shapeOf(selectSlots(contextFor(null), { activity: zulrah, variant: variantNamed(zulrah, 'Melee') }, { explain: false }));
  });

  it('takes the pair of 5.10', () => {
    const zulrah = activity('Zulrah/Strategies');
    const ctx = ofBank('mid');
    const variant = variantNamed(zulrah, 'Magic');
    const offTask = callFor(zulrah, variant, { onTask: false });
    const onTask = { ...offTask, taskCtx: { onTask: true, taskName: 'Zulrah', category: null } };

    // The two calls differ in the task alone, and nothing but the context and the call goes in
    // (the third argument is the option that leaves the explanations out).
    expect(selectSlots.length).toBe(2);
    expect(selectSlots(ctx, offTask, { explain: true }).slots.head.pick.name).toBe("Ahrim's hood");
    expect(selectSlots(ctx, onTask, { explain: true }).slots.head.pick.name).toBe('Slayer helmet (i)');
    // Neither the activity nor the context is written into: both are used again here, and the
    // activity is frozen.
    expect(Object.isFrozen(zulrah)).toBe(true);
    expect(selectSlots(ctx, offTask, { explain: true })).toEqual(selectSlots(ctx, offTask, { explain: true }));
  });
});

// Step 3 of 8.3: what a Slayer task asks for comes before every other pick. The rules run on
// tables written by hand for one category; the setups of whole tasks are in slayerSetup.test.js.
describe('select: the rows of required items', () => {
  const EARMUFFS = 4166;
  const MIRROR_SHIELD = 4156;
  const IVANDIS_FLAIL = 22398;
  const SUNSPEAR = 33722;

  // One gear table written by hand, as the wiki's own table for a task of a category, or as
  // the strategy page of one of its monsters.
  const tableFor = (category, slots, { monster = null, role = 'taskPage' } = {}) => buildActivity({
    id: monster === null ? `slayer:${category.toLowerCase()}` : 'monster:test',
    kind: monster === null ? 'slayerTask' : 'monster',
    title: monster ?? category,
    pages: [{ page: syntheticPage(slots), role }],
    monsters: monster === null ? [] : [{ name: monster, version: '', page: monster }],
    categories: [category],
    slayer: null,
  }, activityEnv());
  const required = (against, strength = 'required') => reason('REQUIRED', { against, strength });

  it('a locked slot wears the item of its row whatever the list ranks above it, and records nothing as passed over', () => {
    // Row 1: a Slayer helmet (i), a Slayer helmet or Earmuffs against Banshees.
    const table = tableFor('Banshees', { head: ['Torva full helm', 'Helm of Neitiznot', 'Earmuffs'], weapon: ['Abyssal whip'] });
    const { head, weapon } = select(table, holding([TORVA_FULL_HELM, HELM_OF_NEITIZNOT, EARMUFFS, ABYSSAL_WHIP])).slots;

    // The two helms the wiki ranks above are held, and are not worn.
    expect(head.pick).toMatchObject({ ownedId: EARMUFFS, wikiRow: 3, wikiTier: 1, rows: 3 });
    expect(head.reason).toEqual(required('Banshees'));
    expect(head.skipped).toEqual([]);
    expect(head.alternative).toBeNull();
    // The rest of the walk is untouched.
    expect(weapon.pick).toMatchObject({ ownedId: ABYSSAL_WHIP, wikiRow: 1 });
    expect(weapon.reason).toEqual(reason('WIKI_TOP'));

    // Of two found items of the row, the one the wiki's list places best; where the list names
    // neither, the first in the row's order. But a Slayer helmet before the plain item (the rulings of
    // the full trip, A3), with the place the list gives it.
    const both = holding([EARMUFFS, SLAYER_HELMET_I]);
    expect(select(tableFor('Banshees', { head: ['Earmuffs', 'Slayer helmet (i)'] }), both).slots.head.pick).toMatchObject({ ownedId: SLAYER_HELMET_I, wikiRow: 2 });
    expect(select(tableFor('Banshees', { head: ['Helm of Neitiznot'] }), both).slots.head.pick).toMatchObject({ ownedId: SLAYER_HELMET_I, wikiRow: null, rows: null });
    // In any part of a cell, and in a tier below the first.
    const later = select(tableFor('Banshees', { head: ['Helm of Neitiznot > Torva full helm + Earmuffs'] }), holding([HELM_OF_NEITIZNOT, EARMUFFS])).slots.head;
    expect(later.pick).toMatchObject({ ownedId: EARMUFFS, wikiRow: 1, wikiTier: 1 });
    expect(later.reason).toEqual(required('Banshees'));
    // A table without a head list.
    expect(select(tableFor('Banshees', { weapon: ['Abyssal whip'] }), both).slots.head).toMatchObject({ pick: { ownedId: SLAYER_HELMET_I, wikiRow: null }, reason: required('Banshees') });
  });

  it('the answer of requiredFor() may be handed over, and is asked for when it is not', () => {
    const table = tableFor('Banshees', { head: ['Helm of Neitiznot'], weapon: ['Abyssal whip'] });
    const ctx = holding([HELM_OF_NEITIZNOT, EARMUFFS, ABYSSAL_WHIP]);
    const call = callFor(table, table.variants[0]);

    const asked = selectSlots(ctx, call, { explain: true });
    expect(asked.slots.head.pick.ownedId).toBe(EARMUFFS);
    expect(selectSlots(ctx, call, { explain: true, required: requiredFor(ctx, call) })).toEqual(asked);
    expect(selectSlots(ctx, call, { explain: true, required: null })).toEqual(asked);
    // The walk acts on the answer it is given: with none of the rows, nothing is locked.
    const none = { rows: [], worn: {}, set: null, weapon: null, twoWay: null, inventory: [], missing: [] };
    expect(selectSlots(ctx, call, { explain: true, required: none }).slots.head).toMatchObject({ pick: { ownedId: HELM_OF_NEITIZNOT, wikiRow: 1 }, reason: reason('WIKI_TOP') });
    // A context without the table asks for nothing.
    const bare = contextFor(accountWith({ bank: [HELM_OF_NEITIZNOT, EARMUFFS].map((id) => ({ id, qty: 1 })) }), { requiredIndex: null });
    expect(selectSlots(bare, call, { explain: true }).slots.head.pick.ownedId).toBe(HELM_OF_NEITIZNOT);
    // The walk reports nothing as missing itself: a selection has no blocker and no note of a row.
    expect(Object.keys(asked)).toEqual(['slots', 'special', 'twoHanded', 'notes', 'weaponRow', 'weaponFill', 'usedSets']);
    expect(selectSlots(holding([ABYSSAL_WHIP]), call, { explain: true }).notes).toEqual([]);
  });

  it('a set one of whose slots a row locks is not tried', () => {
    // The mid bank holds Dharok's set, and this table lists its four pieces first.
    const slots = {
      head: ["Dharok's helm", 'Slayer helmet (i)'],
      body: ["Dharok's platebody", 'Fighter torso'],
      legs: ["Dharok's platelegs", 'Dragon platelegs'],
      twoHanded: ["Dharok's greataxe"],
      weapon: ['Abyssal whip'],
    };
    // On a task that asks for nothing the set is worn.
    const free = select(tableFor('Trolls', slots), ofBank('mid'));
    expect(free.usedSets).toEqual(['dharok']);
    expect(['head', 'body', 'legs', 'weapon'].map((slot) => free.slots[slot].reason.code)).toEqual(['SET_PIECE', 'SET_PIECE', 'SET_PIECE', 'SET_PIECE']);

    // Banshees: the head is the row's, so the set cannot be worn whole and is left off.
    const locked = select(tableFor('Banshees', slots), ofBank('mid'));
    expect(locked.usedSets).toEqual([]);
    expect(locked.slots.head.pick).toMatchObject({ ownedId: SLAYER_HELMET_I, wikiRow: 2 });
    expect(locked.slots.head.reason).toEqual(required('Banshees'));
    expect(locked.slots.body.pick).toMatchObject({ ownedId: FIGHTER_TORSO, wikiRow: 2 });
    expect(locked.slots.legs.pick).toMatchObject({ ownedId: DRAGON_PLATELEGS, wikiRow: 2 });
    expect(locked.slots.weapon.pick).toMatchObject({ ownedId: ABYSSAL_WHIP, wikiRow: 1 });
    // The pieces are passed over without a word: no sentence of the catalogue is true of them.
    for (const slot of ['body', 'legs', 'weapon']) expect(skips(locked.slots[slot]), slot).toEqual([]);
    for (const slot of WORN_SLOTS) expect(conditionIndex().setOf(locked.slots[slot].pick?.ownedId ?? 0), slot).toBeNull();
  });

  it('with the shield locked no weapon that takes both hands is worn: listed, of a set, or as a fill', () => {
    // Row 7: a Mirror shield against Basilisks. The mid bank holds one.
    const listed = tableFor('Basilisks', { twoHanded: ['Toxic blowpipe', "Dharok's greataxe"], weapon: ['Ghrazi rapier', 'Abyssal whip'], shield: ['Dragon defender'] });
    const selection = select(listed, ofBank('mid'));

    expect(selection.slots.shield.pick).toMatchObject({ ownedId: MIRROR_SHIELD, wikiRow: null });
    expect(selection.slots.shield.reason).toEqual(required('Basilisks'));
    expect(selection.slots.weapon.pick).toMatchObject({ ownedId: ABYSSAL_WHIP, wikiRow: 2 });
    expect(selection.twoHanded).toBe(false);
    // The blowpipe of row 1 is held, and is passed over for the shield, by its own name. (The
    // greataxe stands in the row of the whip that is worn: what comes behind a pick is not listed.)
    expect(skips(selection.slots.weapon)).toEqual([['Ghrazi rapier', 'NOT_FOUND'], ['Toxic blowpipe', 'SKIP_TWO_HANDED']]);
    expect(reasonSentence(selection.slots.weapon.skipped[1].reason)).toBe('Toxic blowpipe: two-handed, and Mirror shield is needed against Basilisks.');
    // No "alternative: two-handed" is offered next to a shield that must be worn.
    expect(selection.slots.weapon.alternative).toBeNull();

    // A set whose weapon takes both hands is not worn next to the locked shield.
    const dharok = { head: ["Dharok's helm"], body: ["Dharok's platebody"], legs: ["Dharok's platelegs"], twoHanded: ["Dharok's greataxe"] };
    expect(select(tableFor('Trolls', dharok), ofBank('mid')).usedSets).toEqual(['dharok']);
    const noSet = select(tableFor('Basilisks', dharok), ofBank('mid'));
    expect(noSet.usedSets).toEqual([]);
    expect(noSet.slots.shield.pick.ownedId).toBe(MIRROR_SHIELD);
    expect(noSet.slots.weapon.pick).toMatchObject({ ownedId: ABYSSAL_WHIP, wikiRow: null });
    expect(noSet.twoHanded).toBe(false);

    // As a fill: the bank's only weapons take both hands, so the slot stays empty. The one that
    // would have filled it, the melee weapon of a melee table, is named with why it is not worn.
    const twoHandedOnly = holding([MIRROR_SHIELD, TOXIC_BLOWPIPE, GRANITE_MAUL, TWISTED_BOW]);
    const empty = select(tableFor('Basilisks', { weapon: ['Ghrazi rapier'], body: ["Black d'hide body"] }), twoHandedOnly).slots;
    expect(empty.weapon.pick).toBeNull();
    expect(empty.weapon.reason).toEqual(reason('KEEP_EMPTY', { why: 'nothingUseful' }));
    expect(empty.shield.pick.ownedId).toBe(MIRROR_SHIELD);
    expect(skips(empty.weapon)).toEqual([['Ghrazi rapier', 'NOT_FOUND'], ['Granite maul', 'SKIP_TWO_HANDED']]);
    expect(empty.weapon.skipped[1]).toEqual({
      ref: { wikiName: 'Granite maul', kind: 'item', id: GRANITE_MAUL, image: index().imageOf(GRANITE_MAUL) },
      reason: reason('SKIP_TWO_HANDED', { item: 'Granite maul', shield: 'Mirror shield', against: 'Basilisks' }),
    });
    // On a table for every class all three would compete. A slot keeps three passed-over
    // items: behind the two listed ones the best of the three takes the place that is left.
    const mixed = select(tableFor('Basilisks', { weapon: ['Ghrazi rapier / Venator bow'] }), twoHandedOnly).slots.weapon;
    expect(mixed.pick).toBeNull();
    expect(skips(mixed)).toEqual([['Ghrazi rapier', 'NOT_FOUND'], ['Venator bow', 'NOT_FOUND'], ['Twisted bow', 'SKIP_TWO_HANDED']]);
    // Without its explanations the walk picks the same.
    expect(selectSlots(twoHandedOnly, callFor(listed, listed.variants[0]), { explain: false }).slots.weapon.pick).toBeNull();
  });

  it('a weapon row that names its weapons leaves only those in the weapon slot', () => {
    // Row 19: only five weapons harm a Vyrewatch.
    const vyrewatch = (slots) => tableFor('Vampyres', slots, { monster: 'Vyrewatch', role: 'strategy' });
    const both = holding([ABYSSAL_WHIP, IVANDIS_FLAIL, DRAGON_DEFENDER]);

    // The wiki lists a flail below a whip: the whip is passed over without a word, and the
    // flail is worn for its place in the list.
    const ranked = select(vyrewatch({ weapon: ['Abyssal whip', 'Ivandis flail'], shield: ['Dragon defender'] }), both).slots;
    expect(ranked.weapon.pick).toMatchObject({ ownedId: IVANDIS_FLAIL, wikiRow: 2 });
    expect(ranked.weapon.reason).toEqual(reason('WIKI_RANK', { row: 2, of: 2, tier: 1 }));
    expect(ranked.weapon.skipped).toEqual([]);
    expect(ranked.shield.pick.ownedId).toBe(DRAGON_DEFENDER);

    // A list that names none of the five: the flail is worn as what the task asks for.
    const unlisted = select(vyrewatch({ weapon: ['Abyssal whip', 'Dragon scimitar'] }), both).slots.weapon;
    expect(unlisted.pick).toMatchObject({ ownedId: IVANDIS_FLAIL, wikiRow: null });
    expect(unlisted.reason).toEqual(required('Vyrewatch'));
    expect(unlisted.skipped).toEqual([]);
    // Of two found, the first in the row's order: the Ivandis flail stands before the Sunspear.
    expect(select(vyrewatch({ weapon: ['Abyssal whip'] }), holding([SUNSPEAR, IVANDIS_FLAIL, ABYSSAL_WHIP])).slots.weapon.pick.ownedId).toBe(IVANDIS_FLAIL);
    // A listed weapon of the row that is not found is said to be that.
    expect(skips(select(vyrewatch({ weapon: ['Blisterwood flail', 'Abyssal whip'] }), both).slots.weapon)).toEqual([['Blisterwood flail', 'NOT_FOUND']]);

    // Nothing of the row found: the slot is picked as on any table. The setup reports the row.
    const none = select(vyrewatch({ weapon: ['Abyssal whip', 'Ivandis flail'] }), holding([ABYSSAL_WHIP])).slots.weapon;
    expect(none.pick).toMatchObject({ ownedId: ABYSSAL_WHIP, wikiRow: 1 });
    expect(none.reason).toEqual(reason('WIKI_TOP'));
    // On a task of the category the row waits for its monster, and restricts nothing.
    const onTask = tableFor('Vampyres', { weapon: ['Abyssal whip', 'Ivandis flail'] });
    expect(select(onTask, both).slots.weapon.pick).toMatchObject({ ownedId: ABYSSAL_WHIP, wikiRow: 1 });
  });
});

// The set alternative plan, task 6 (5.4, D14, D17): a table walked with one set forced on.
describe('select: the forced walk', () => {
  const VOID_KNIGHT_TOP = 8839;
  const VOID_KNIGHT_ROBE = 8840;
  const ELITE_VOID_TOP = 13072;
  const ELITE_VOID_ROBE = 13073;
  const VOID_RANGER_HELM = 11664;
  const KARILS_COIF = 4732;
  const KARILS_CROSSBOW = 4734;
  const BOLT_RACK = 4740;
  const AMULET_OF_THE_DAMNED = 12851;
  // The crystal pieces and the bow of the sets bank are the inactive ones.
  const CRYSTAL_HELM_INACTIVE = 23973;
  const CRYSTAL_BODY_INACTIVE = 23977;
  const CRYSTAL_LEGS_INACTIVE = 23981;
  const BOW_OF_FAERDHINEN_INACTIVE = 25862;
  const OBSIDIAN_HELMET = 21298;
  const OBSIDIAN_PLATEBODY = 21301;
  const OBSIDIAN_PLATELEGS = 21304;
  const TZHAAR_KET_OM = 6528;
  // The slots a set of three pieces with a companion leaves to the normal walk.
  const OPEN_SLOTS = ['cape', 'neck', 'hands', 'feet', 'ring'];

  const forced = (anActivity, ctx, variant, setId, { pieceFallback = true, task = { onTask: false } } = {}) =>
    selectSlots(ctx, callFor(anActivity, variant, task), { explain: true, force: { setId, pieceFallback } });
  const zulrah = () => activity('Zulrah/Strategies');
  const ranged = () => variantNamed(zulrah(), 'Ranged');
  const picks = (selection) => Object.fromEntries(WORN_SLOTS.map((slot) => [slot, selection.slots[slot].pick?.ownedId ?? null]));

  it('select: the forced walk wears every piece, the companion with SET_COMPANION, and the other slots by the normal walk', () => {
    const sets = ofBank('sets');
    // Without a force the sets bank wears Karil's crossbow and leaves crystal off: the Twisted bow (Zulrah
    // Ranged weapon row 1) has no arrows there, and the Bow of Faerdhinen no charges.
    const plain = select(zulrah(), sets, { onTask: false }, ranged());
    expect(plain.usedSets).toEqual([]);
    expect(plain.slots.weapon.pick.ownedId).toBe(KARILS_CROSSBOW);
    expect(skips(plain.slots.weapon)).toContainEqual(['Twisted bow', 'SKIP_NOT_READY']);
    expect(plain).not.toHaveProperty('forced');

    const crystal = forced(zulrah(), sets, ranged(), 'crystal');
    expect(crystal.usedSets).toEqual(['crystal']);
    expect(crystal.forced).toBe('crystal');
    expect(crystal.enhancer).toBeNull();
    // The three pieces, each from row 2 of its list, the place of the wiki's crystal piece.
    for (const [slot, id] of [['head', CRYSTAL_HELM_INACTIVE], ['body', CRYSTAL_BODY_INACTIVE], ['legs', CRYSTAL_LEGS_INACTIVE]]) {
      expect(crystal.slots[slot].pick, slot).toMatchObject({ ownedId: id, wikiRow: 2 });
      expect(crystal.slots[slot].reason, slot).toEqual(reason('SET_PIECE', { set: 'crystal armour' }));
    }
    // The companion is the Bow of Faerdhinen of weapon row 2, picked as a listed weapon is: the
    // Twisted bow above it was found, the Toxic blowpipe beside it (row 1) was not.
    const { weapon } = crystal.slots;
    expect(weapon.pick).toMatchObject({ ownedId: BOW_OF_FAERDHINEN_INACTIVE, wikiRow: 2, wikiTier: 1 });
    expect(weapon.reason).toEqual(reason('WIKI_RANK', { row: 2, of: 5, tier: 1, betterNotFound: ['Toxic blowpipe'] }));
    expect(detail(weapon, 'SET_COMPANION')).toEqual(reason('SET_COMPANION', { set: 'crystal armour', need: 'weapon' }));
    expect(codes(weapon.warnings)).toContain('VARIANT_UNCHARGED');
    // The bow takes no ammunition and both hands.
    expect(crystal.slots.shield.reason.params.why).toBe('twoHanded');
    expect(crystal.slots.ammo.pick).toBeNull();
    // Every slot the set leaves open is the normal walk: the same picks for the same reasons.
    for (const slot of OPEN_SLOTS) {
      expect(crystal.slots[slot].pick?.ownedId ?? null, slot).toBe(plain.slots[slot].pick?.ownedId ?? null);
      expect(crystal.slots[slot].reason, slot).toEqual(plain.slots[slot].reason);
    }

    // A bonus set with a companion: the Obsidian pieces are items of their own in the default
    // walk, which wears the whip of row 1; forced, the Tzhaar-ket-om of row 2 is the weapon.
    const obsidian = syntheticActivity({
      weapon: ['Abyssal whip', 'Tzhaar-ket-om'], head: ['Obsidian helmet'], body: ['Obsidian platebody'], legs: ['Obsidian platelegs'],
    });
    const voidBank = ofBank('void');
    const free = select(obsidian, voidBank);
    expect(free.usedSets).toEqual([]);
    expect(picks(free)).toMatchObject({ weapon: ABYSSAL_WHIP, head: OBSIDIAN_HELMET, body: OBSIDIAN_PLATEBODY, legs: OBSIDIAN_PLATELEGS });
    expect(free.slots.head.reason).toEqual(reason('WIKI_TOP'));
    const tab = forced(obsidian, voidBank, obsidian.variants[0], 'obsidian');
    expect(tab.usedSets).toEqual(['obsidian']);
    expect(picks(tab)).toMatchObject({ weapon: TZHAAR_KET_OM, head: OBSIDIAN_HELMET, body: OBSIDIAN_PLATEBODY, legs: OBSIDIAN_PLATELEGS });
    expect(tab.slots.weapon.reason).toEqual(reason('WIKI_RANK', { row: 2, of: 2, tier: 1 }));
    expect(detail(tab.slots.weapon, 'SET_COMPANION')).toEqual(reason('SET_COMPANION', { set: 'obsidian armour', need: 'weapon' }));
    expect(tab.slots.head.reason).toEqual(reason('SET_PIECE', { set: 'obsidian armour' }));
    // A companion the weapon lists do not name is not worn: the walk has the whip in hand.
    const unnamed = syntheticActivity({ weapon: ['Abyssal whip'], head: ['Obsidian helmet'], body: ['Obsidian platebody'], legs: ['Obsidian platelegs'] });
    expect(forced(unnamed, voidBank, unnamed.variants[0], 'obsidian').slots.weapon.pick.ownedId).toBe(ABYSSAL_WHIP);
  });

  it('select: a plain Void knight top is worn where Zulrah lists only the Elite one, with SET_PIECE_FOR', () => {
    // The void bank holds the plain Void knight top, robe and gloves and the ranger helm. Zulrah's
    // Ranged table lists the Elite void top (body row 5) and the Elite void robe (legs row 5) alone.
    const voidBank = ofBank('void');
    const tab = forced(zulrah(), voidBank, ranged(), 'void');
    expect(tab.usedSets).toEqual(['void']);
    expect(tab.slots.body.pick).toMatchObject({ ownedId: VOID_KNIGHT_TOP, wikiRow: 5, wikiTier: 1 });
    expect(tab.slots.body.reason).toEqual(reason('SET_PIECE', { set: 'Void Knight' }));
    expect(detail(tab.slots.body, 'SET_PIECE_FOR')).toEqual(reason('SET_PIECE_FOR', { ownedName: 'Void knight top', wikiName: 'Elite void top', set: 'Void Knight' }));
    // The piece counts for the set; it is not said to be the wiki's item.
    expect(detail(tab.slots.body, 'WIKI_EQUIVALENT')).toBeUndefined();
    expect(tab.slots.legs.pick).toMatchObject({ ownedId: VOID_KNIGHT_ROBE, wikiRow: 5 });
    expect(detail(tab.slots.legs, 'SET_PIECE_FOR')).toEqual(reason('SET_PIECE_FOR', { ownedName: 'Void knight robe', wikiName: 'Elite void robe', set: 'Void Knight' }));
    // A piece the list names itself needs no such word.
    expect(tab.slots.hands.pick).toMatchObject({ ownedId: VOID_KNIGHT_GLOVES, wikiRow: 5 });
    expect(tab.slots.head.pick).toMatchObject({ ownedId: VOID_RANGER_HELM, wikiRow: 5 });
    for (const slot of ['hands', 'head']) expect(detail(tab.slots[slot], 'SET_PIECE_FOR'), slot).toBeUndefined();

    // The fallback is the tab's alone (Q6): the default walk cannot wear Void here, and neither can
    // a forced walk without it, whose body slot is walked as on any table.
    const plain = select(zulrah(), voidBank, { onTask: false }, ranged());
    expect(plain.usedSets).toEqual([]);
    expect(plain.slots.body.pick?.ownedId ?? null).not.toBe(VOID_KNIGHT_TOP);
    expect(forced(zulrah(), voidBank, ranged(), 'void', { pieceFallback: false }).slots.body.pick?.ownedId ?? null).not.toBe(VOID_KNIGHT_TOP);
  });

  it('select: Elite before plain where the table lists both in one tier', () => {
    // The plain pieces stand first in their tier; the sets table puts the Elite ones first.
    const both = syntheticActivity({
      weapon: ['Twisted bow'],
      head: ['Void ranger helm'],
      body: ['Void knight top / Elite void top'],
      legs: ['Void knight robe / Elite void robe'],
      hands: ['Void knight gloves'],
    });
    const ctx = holding([VOID_KNIGHT_TOP, ELITE_VOID_TOP, VOID_KNIGHT_ROBE, ELITE_VOID_ROBE, VOID_KNIGHT_GLOVES, VOID_RANGER_HELM, TWISTED_BOW]);
    const tab = forced(both, ctx, both.variants[0], 'void');
    expect(tab.slots.body.pick).toMatchObject({ ownedId: ELITE_VOID_TOP, wikiRow: 1, wikiTier: 1 });
    expect(tab.slots.legs.pick).toMatchObject({ ownedId: ELITE_VOID_ROBE, wikiRow: 1, wikiTier: 1 });
    expect(detail(tab.slots.body, 'WIKI_EQUAL_ALT')).toEqual(reason('WIKI_EQUAL_ALT', { others: ['Void knight top'] }));
    expect(detail(tab.slots.body, 'SET_PIECE_FOR')).toBeUndefined();
    // The default walk keeps today's order: the set raises the coverage and is worn, with the
    // pieces as the wiki writes them.
    const plain = select(both, ctx);
    expect(plain.usedSets).toEqual(['void']);
    expect(plain.slots.body.pick.ownedId).toBe(VOID_KNIGHT_TOP);
  });

  it("select: the forced Karil's walk at Zulrah Ranged wears the Amulet of the Damned with SET_COMPANION noted, and bolt racks", () => {
    // The sets bank holds the full Karil's with its crossbow and 500 bolt racks, without the
    // amulet; here it is added. It also holds a complete Void set, which stays off: Karil's takes
    // its body slot.
    const sets = holding([...bank('sets'), { id: AMULET_OF_THE_DAMNED, qty: 1 }]);
    const tab = forced(zulrah(), sets, ranged(), 'karil');
    expect(tab.usedSets).toEqual(['karil']);
    expect(tab.forced).toBe('karil');
    expect(tab.enhancer).toBe(AMULET_OF_THE_DAMNED);
    // The four pieces: row 4 of head, body, legs and weapon.
    for (const [slot, id] of [['head', KARILS_COIF], ['body', KARILS_LEATHERTOP], ['legs', KARILS_LEATHERSKIRT], ['weapon', KARILS_CROSSBOW]]) {
      expect(tab.slots[slot].pick, slot).toMatchObject({ ownedId: id, wikiRow: 4 });
      expect(tab.slots[slot].reason, slot).toEqual(reason('SET_PIECE', { set: 'Karil' }));
    }
    // The amulet stands in neck row 3 ("Amulet of fury / Amulet of glory / Amulet of the Damned"),
    // with the two necklaces of rows 1 and 2 not found ahead of it.
    const { neck } = tab.slots;
    expect(neck.pick).toMatchObject({ ownedId: AMULET_OF_THE_DAMNED, wikiRow: 3 });
    expect(neck.reason).toEqual(reason('WIKI_RANK', { row: 3, of: 4, tier: 1, betterNotFound: ['Necklace of rupture', 'Necklace of anguish'] }));
    expect(detail(neck, 'SET_COMPANION')).toEqual(reason('SET_COMPANION', { set: 'Karil', need: 'noted', item: "Karil's crossbow" }));
    // The crossbow fires bolt racks: ammunition row 4 of 4.
    expect(tab.slots.ammo.pick).toMatchObject({ ownedId: BOLT_RACK, wikiRow: 4 });
    expect(tab.slots.ammo.reason).toEqual(reason('AMMO_FOR_WEAPON', { weapon: "Karil's crossbow", row: 4, of: 4 }));

    // Without the amulet the note asks for what is not found: the neck is walked as on any table.
    const without = forced(zulrah(), ofBank('sets'), ranged(), 'karil');
    expect(without.enhancer).toBeNull();
    expect(without.slots.neck.pick?.ownedId ?? null).not.toBe(AMULET_OF_THE_DAMNED);
    expect(detail(without.slots.neck, 'SET_COMPANION')).toBeUndefined();
  });

  it('select: a force with a risk profile throws', () => {
    // Callisto is fought in the Wilderness: its calls carry a risk profile, with the switch on or off.
    const callisto = wildernessActivity('Callisto/Strategies');
    const call = callFor(callisto, variantNamed(callisto, 'Ranged'));
    const late = ofBank('late');
    for (const on of [true, false]) {
      const risky = { ...call, risk: riskProfile(call, { wildernessRiskOff: on ? [] : [callisto.id] }) };
      expect(risky.risk.on).toBe(on);
      expect(() => selectSlots(late, risky, { force: { setId: 'crystal', pieceFallback: true } })).toThrow(RangeError);
      expect(() => selectSlots(late, risky, { explain: false })).not.toThrow();
    }
    // A set the sets table does not hold is no force either.
    expect(() => forced(zulrah(), late, ranged(), 'inquisitor')).toThrow(RangeError);
  });
});
