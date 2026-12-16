// The curated item tables under src/shared/data, their validators and the two scripts that
// build and check them. The tables are typed from the amendment (sections 6.4, 7.1, 7.2, 8.2,
// 8.5 and 10.4); what is pinned here is what those sections say, so a slip of the hand in a
// table fails here. The validators run against the fixture slices in these tests;
// scripts/data/validate-curated.mjs runs the same ones against the whole saved wiki data.
import { describe, expect, it } from 'vitest';
import { buildItemSets, itemSetRows } from '../../../scripts/data/build-item-sets.mjs';
import { exporterUnlockNames } from '../../../scripts/data/saved.mjs';
import {
  curatedProblems, deathPageTexts, deathPagesLine, lesserFormProblems, milestoneLines, milestonePagesOf, milestoneQuestsOf, notValidatedLine, orderExceptionProblems, pageTexts, questListPagesOf,
  questNamesLine, questPagesOf, readTables, ruledTableProblems, setPagesLine, setQuotePages, skillingLines, skillingPagesOf, wearGaps, wearLines, wearPagesOf,
} from '../../../scripts/data/validate-curated.mjs';
import { tables as bundled } from '../../../src/shared/data/index.js';
import { LESSER_FORMS } from '../../../src/shared/data/lesser-forms.js';
import { GODS_AT, GOD_ITEMS, ONE_ELEMENT_ITEMS, WORN_AT } from '../../../src/shared/data/order-exceptions.js';
import {
  validateConsumableClasses,
  validateItemConditions,
  validateItemEquivalents,
  validateItemSets,
  validatePoweredStaffOrder,
  validateTravelPages,
  validateVariantRules,
  validateWikiGroups,
} from '../../../src/shared/data/validate.js';
import { resolveItemSets } from '../../../src/shared/items/ownership.js';
import { resolveGroups } from '../../../src/shared/items/wikiIndex.js';
import { milestoneLeads, questEnum, questListHtml, questRows, unlockableContent, unlocksPage } from '../progress/data.js';
import {
  SKILLING_GOLDEN, activityEnv, aliases, deathPages, equipment, index, questNames, setPages, skillingRawPage, syntheticActivity, toolPages, weaponLists,
} from '../setup/data.js';
import { fullTables } from './fullTables.js';

const WIKI = 'https://oldschool.runescape.wiki/w/';
const SOURCE = `${WIKI}Test_page`;
const GODS = ['Ancient', 'Armadyl', 'Bandos', 'Guthix', 'Saradomin', 'Zamorak'];

// The bundle ships the tables stripped of their wiki prose (licensing "2A"); the validators hold
// every quote, sentence and note to its saved page, so they run against the whole tables with the
// prose put back from the evidence sidecar. Only the readTables() check below wants the stripped
// files, and it reads them straight off disk against the stripped bundle (bundled).
const tables = fullTables();
const { wikiGroups, itemConditions, equipmentSets, itemEquivalents, variantRules, poweredStaffOrder, consumableClasses, itemSets } = tables;

const groupNamed = (name) => wikiGroups.groups.find((group) => group.names[0] === name);
const classOf = (id) => consumableClasses.classes.find((entry) => entry.id === id);
const pagesOf = (id) => classOf(id).members.map((member) => member.pages);

// The validators over the fixture slices, each with the data it reads.
const check = {
  groups: (table) => validateWikiGroups(table, { equipment: equipment() }),
  conditions: (table) => validateItemConditions(table, { equipment: equipment(), aliases: aliases(), equipmentSets }),
  equivalents: (table, groupTable = wikiGroups) => validateItemEquivalents(table, { equipment: equipment(), wikiGroups: groupTable }),
  rules: (table) => validateVariantRules(table, { questNames: questNames() }),
  staves: (table) => validatePoweredStaffOrder(table, { equipment: equipment() }),
  classes: (table) => validateConsumableClasses(table, { index: index() }),
  sets: (table, complete = false) => validateItemSets(table, { index: index(), complete }),
};

// A copy of a real table with some of its fields replaced.
const groupsOf = (...groups) => ({ ...wikiGroups, groups });
const conditionRow = (id, change) => ({
  ...itemConditions,
  rows: itemConditions.rows.map((row) => (row.id === id ? { ...row, ...change } : row)),
});
const setsOf = (...sets) => ({ ...itemSets, sets });

describe('curated', () => {
  it('every table is sound against the fixture slices', () => {
    expect(check.groups(wikiGroups)).toEqual([]);
    expect(check.conditions(itemConditions)).toEqual([]);
    expect(check.equivalents(itemEquivalents)).toEqual([]);
    expect(check.rules(variantRules)).toEqual([]);
    expect(check.staves(poweredStaffOrder)).toEqual([]);
    expect(check.classes(consumableClasses)).toEqual([]);
    expect(check.sets(itemSets, false)).toEqual([]);
  });

  it('validateItemSets checks only the sets the slice holds unless complete', () => {
    // The slices hold the set items of two sets, with every piece of both.
    const held = itemSets.sets.filter((row) => index().idsOfName(row.set).length > 0).map((row) => row.set);
    expect(held).toEqual(["Dharok's armour set", 'Super potion set']);

    expect(check.sets(itemSets, false)).toEqual([]);

    const complete = check.sets(itemSets, true);
    // One problem for each of the other sets: its set item is not in the slices.
    expect(complete).toHaveLength(itemSets.sets.length - 2);
    expect(complete).toContain('set "Bronze set (lg)": no item has this name');
    expect(complete.join('\n')).not.toMatch(/Dharok's armour set|Super potion set/);

    // A set item the slices hold is checked in full, complete or not.
    expect(index().idsOfName('Bronze platelegs')).toEqual([]);
    const half = setsOf({ set: "Dharok's armour set", pieces: ["Dharok's helm", 'Bronze platelegs'] });
    const problem = 'set "Dharok\'s armour set": the piece "Bronze platelegs" resolves to no item';
    expect(check.sets(half, false)).toEqual([problem]);
    expect(check.sets(half, true)).toEqual([problem]);
  });

  it.each([
    [
      'a member "Ancient blesing"',
      () => check.groups(groupsOf({ names: ['God blessing'], members: ['Holy blessing', 'Ancient blesing'], source: SOURCE })),
      ['group "God blessing": member "Ancient blesing" has no equipment row'],
    ],
    [
      'a spelling in two groups',
      () => check.groups(groupsOf(
        { names: ['Blessed chaps', "Blessed d'hide chaps"], members: ['Ancient chaps'], source: SOURCE },
        { names: ['Chaps', "blessed d'hide_chaps"], members: ['Ancient chaps'], source: SOURCE },
      )),
      ['group "Chaps": the spelling "blessed d\'hide_chaps" is also a spelling of the group "Blessed chaps"'],
    ],
    [
      'a sets block in the condition table',
      () => check.conditions({ ...itemConditions, sets: { dharok: { label: 'Dharok' } } }),
      ['sets: the sets live in equipment-sets.json, not in the condition table'],
    ],
    [
      'a staff of category Staff',
      () => check.staves({ ...poweredStaffOrder, order: [["Tumeken's shadow"], ['Ancient staff']] }),
      ['"Ancient staff" is not a Powered Staff (its category is Staff)'],
    ],
    [
      'a class page "Mantra ray"',
      () => check.classes({
        ...consumableClasses,
        classes: [{ ...classOf('food'), members: [{ pages: ['Mantra ray'] }, { pages: ['Shark'] }] }, ...consumableClasses.classes.slice(1)],
      }),
      ['class "food": no item page "Mantra ray"'],
    ],
    [
      'a fallback to a class that does not exist',
      () => check.classes({ ...consumableClasses, fallbacks: [{ from: 'antifire', to: 'hyperAntifire' }] }),
      ['fallback antifire → hyperAntifire: "hyperAntifire" is no class'],
    ],
    [
      'an item set with an unknown piece',
      () => check.sets(setsOf({ set: "Dharok's armour set", pieces: ["Dharok's helm", "Dharok's teapot"] })),
      ['set "Dharok\'s armour set": the piece "Dharok\'s teapot" resolves to no item'],
    ],
    [
      'an enabled rule for a quest that is not in the list',
      () => check.rules({
        ...variantRules,
        requires: [{ ...variantRules.requires[0], requires: { t: 'quest', quest: 'Desert Treasure 1', state: 'completed' } }],
      }),
      ['rule 1: the quest "Desert Treasure 1" is not in the quest list, so the rule must be disabled'],
    ],
  ])('each validator reports a planted fault: %s', (_fault, validate, problems) => {
    expect(validate()).toEqual(problems);
  });

  it('wiki-groups has the 30 rows of §6.4 and the four groups of clothing of the skilling pages', () => {
    expect(wikiGroups.groups).toHaveLength(34);
    expect(wikiGroups.groups.slice(30).map((group) => group.names)).toEqual([['Warm clothing'], ['Desert clothing'], ['Hunter camo top'], ['Hunter camo legs']]);
    expect(groupNamed('God blessing').names).toEqual(['God blessing', 'God blessings']);
    expect(groupNamed('Blessed chaps').names).toEqual(['Blessed chaps', "Blessed d'hide chaps", 'Blessed dragonhide chaps']);
    expect(groupNamed('God capes#Imbuing').names).toEqual(['God capes#Imbuing', 'Imbued god cape', 'Imbued god capes']);
    expect(groupNamed('Barrows equipment').names).toEqual(['Barrows equipment']);
    expect(groupNamed('Cape of Accomplishment (t)').names).toEqual(['Cape of Accomplishment (t)']);
    // Every spelling the amendment lists, counted row by row: 2+1+1+3+3+2+2+2+1+3+2 = 22 for the
    // first eleven rows, 6 for Mitre to Crozier, 2+1+1 = 4 for Halo, God book and Godsword, 3 for
    // the numbered series, 1+2 = 3 for the two capes, 1+4+2+1 = 8 for Barrows, 1 for Rune god
    // armour: 22+6+4+3+3+8+1 = 47; then one for each group of clothing.
    expect(wikiGroups.groups.flatMap((group) => group.names)).toHaveLength(51);
  });

  it('the six blessings are the members of God blessing', () => {
    const blessings = ['Ancient blessing', 'Holy blessing', 'Honourable blessing', 'Peaceful blessing', 'Unholy blessing', 'War blessing'];
    const rada = ["Rada's blessing 1", "Rada's blessing 2", "Rada's blessing 3", "Rada's blessing 4"];

    expect(groupNamed('God blessing').members).toEqual(blessings);
    expect(groupNamed('Blessing').members).toEqual([...blessings, ...rada]);
    expect(groupNamed("Rada's blessing").members).toEqual(rada);
  });

  it('"six gods" is written out as Ancient, Armadyl, Bandos, Guthix, Saradomin, Zamorak', () => {
    const suffixes = {
      'Blessed chaps': 'chaps',
      'Blessed body': "d'hide body",
      'Blessed boots': "d'hide boots",
      'Blessed coif': 'coif',
      'Blessed vambraces': 'bracers',
      'Blessed shield': "d'hide shield",
      Mitre: 'mitre',
      'Vestment cloak': 'cloak',
      Stole: 'stole',
      'Vestment robe top': 'robe top',
      'Vestment robe legs': 'robe legs',
      Crozier: 'crozier',
    };
    for (const [name, suffix] of Object.entries(suffixes)) {
      expect(groupNamed(name).members, name).toEqual(GODS.map((god) => `${god} ${suffix}`));
    }
    // Guthix has no godsword; Brassica and Seren have a halo.
    expect(groupNamed('Godsword').members).toEqual([
      'Ancient godsword', 'Armadyl godsword', 'Bandos godsword', 'Saradomin godsword', 'Zamorak godsword',
    ]);
    expect(groupNamed('Halo').members).toEqual([
      'Ancient halo', 'Armadyl halo', 'Bandos halo', 'Brassica halo', 'Guthix halo', 'Saradomin halo', 'Seren halo', 'Zamorak halo',
    ]);
    expect(groupNamed('God book').members).toEqual(['Holy book', 'Unholy book', 'Book of Balance', 'Book of War', 'Book of Law', 'Book of Darkness']);
    const capesOf = (imbued) => [' cape', ' max cape'].flatMap((cape) => ['Guthix', 'Saradomin', 'Zamorak'].map((god) => `${imbued}${god}${cape}`));
    expect(groupNamed('God capes').members).toEqual(capesOf(''));
    expect(groupNamed('God capes#Imbuing').members).toEqual(capesOf('Imbued '));
  });

  it('the two Cape of Accomplishment rows are rules, Barrows equipment and Rune god armour go by slot', () => {
    expect(groupNamed('Cape of Accomplishment (t)').rule).toEqual({ nameEndsWith: ' cape', versions: ['Trimmed'] });
    expect(groupNamed('Cape of Accomplishment').rule).toEqual({ nameEndsWith: ' cape', versions: ['Trimmed', 'Untrimmed'] });
    expect(groupNamed('Cape of Accomplishment').names).toEqual(['Cape of Accomplishment', 'Cape of accomplishment']);

    const barrows = groupNamed('Barrows equipment').bySlot;
    expect(barrows).toEqual({
      head: ["Dharok's helm", "Guthan's helm", "Torag's helm", "Verac's helm"],
      body: ["Dharok's platebody", "Guthan's platebody", "Torag's platebody", "Verac's brassard"],
      legs: ["Dharok's platelegs", "Guthan's chainskirt", "Torag's platelegs", "Verac's plateskirt"],
    });
    // The three plain Barrows rows are the same lists under other names.
    expect(groupNamed('Barrows body').members).toEqual(barrows.body);
    expect(groupNamed('Barrows legs').members).toEqual(barrows.legs);
    expect(groupNamed('Barrows helm').members).toEqual(barrows.head);

    expect(groupNamed('Rune god armour').bySlot).toEqual({
      head: GODS.map((god) => `${god} full helm`),
      body: GODS.map((god) => `${god} platebody`),
      legs: GODS.map((god) => `${god} platelegs`),
      shield: GODS.map((god) => `${god} kiteshield`),
    });
    expect(wikiGroups.groups.filter((group) => group.rule).length).toBe(2);
    expect(wikiGroups.groups.filter((group) => group.bySlot).map((group) => group.names[0])).toEqual(['Barrows equipment', 'Rune god armour', 'Warm clothing', 'Desert clothing']);
  });

  it('the group table resolves against the slices', () => {
    const groups = resolveGroups(wikiGroups, equipment());

    expect(groups.problems).toEqual([]);
    // Members in the order of the table: Ancient, Holy, Honourable, Peaceful, Unholy, War.
    expect(groups.lookup('God blessings').ids('ammo')).toEqual([20235, 20220, 20229, 20226, 20223, 20232]);
    expect(groups.lookup("blessed d'hide body").name).toBe('Blessed body');
    // A group is shown by its first spelling that is no link with an #anchor.
    expect(groups.lookup('God_capes#Imbuing').name).toBe('Imbued god cape');
    for (const group of wikiGroups.groups) expect(groups.lookup(group.names[0]).name, group.names[0]).not.toContain('#');
    expect(groups.lookup('God capes').name).toBe('God capes');
    expect(groups.lookup('Barrows equipment').slotDependent).toBe(true);
    // 9757 is the trimmed Ranging cape, 9756 the untrimmed one.
    expect(groups.lookup('Cape of Accomplishment (t)').ids('cape')).toContain(9757);
    expect(groups.lookup('Cape of Accomplishment (t)').ids('cape')).not.toContain(9756);
    expect(groups.lookup('Cape of accomplishment').ids('cape')).toEqual(expect.arrayContaining([9756, 9757]));
  });

  it('the equivalents are the items that count as another item of a gear list', () => {
    // The wiki's name, and the items that count as it besides its own versions and recolours.
    expect(itemEquivalents.rows.map((row) => [row.name, row.also ?? row.items])).toEqual([
      ['Bow of Faerdhinen', ['Bow of Faerdhinen (c)']],
      ['Blade of Saeldor', ['Blade of Saeldor (c)']],
      ['Trident of the Seas', ['Trident of the Seas (e)', 'Trident of the Seas (o)']],
      ['Trident of the Swamp', ['Trident of the Swamp (e)']],
      ["Iban's staff", ["Iban's staff (u)"]],
      ["Iban's staff (u)", ["Iban's staff"]],
      ['Magic shortbow', ['Magic shortbow (i)']],
      ["Slayer's staff", ["Slayer's staff (e)"]],
      ['Forestry kit', ['Forestry basket']],
      ['Infernal axe', ['Infernal axe (or)', 'Infernal axe (or) (Trailblazer Reloaded)']],
      ['Infernal pickaxe', ['Infernal pickaxe (or)', 'Infernal pickaxe (or) (Trailblazer Reloaded)']],
      ['Infernal harpoon', ['Infernal harpoon (or)', 'Infernal harpoon (or) (Trailblazer Reloaded)']],
      ['Salve amulet', ['Salve amulet (e)', 'Salve amulet(i)', 'Salve amulet(ei)']],
      ['Salve amulet (e)', ['Salve amulet(ei)']],
      ['Berserker ring', ['Berserker ring (i)']],
      ['Archers ring', ['Archers ring (i)']],
      ['Seers ring', ['Seers ring (i)']],
      ['Granite ring', ['Granite ring (i)']],
      ['Ring of the gods', ['Ring of the gods (i)']],
      ['Ring of suffering', ['Ring of suffering (i)']],
      ['Black mask', ['Black mask (i)']],
      ['Masori mask', ['Masori mask (f)']],
      ['Masori body', ['Masori body (f)']],
      ['Masori chaps', ['Masori chaps (f)']],
      ["Elidinis' ward", ["Elidinis' ward (f)"]],
      [
        'Avernic treads',
        [
          'Avernic treads (pr)', 'Avernic treads (pe)', 'Avernic treads (et)', 'Avernic treads (pr)(pe)', 'Avernic treads (pr)(et)',
          'Avernic treads (pe)(et)', 'Avernic treads (max)',
        ],
      ],
      ['Primordial boots', ['Avernic treads (pr)', 'Avernic treads (pr)(pe)', 'Avernic treads (pr)(et)', 'Avernic treads (max)']],
      ...['Pegasian boots', 'Eternal boots'].map((boots) => [
        boots,
        [
          'Avernic treads', 'Avernic treads (pr)', 'Avernic treads (pe)', 'Avernic treads (et)', 'Avernic treads (pr)(pe)', 'Avernic treads (pr)(et)',
          'Avernic treads (pe)(et)', 'Avernic treads (max)',
        ],
      ]),
      ['Slayer ring', ['Slayer ring (eternal)']],
      // Two that are not worn, by their item pages: one teleport, with charges and without end.
      ['Eternal teleport crystal', ['Teleport crystal']],
      ['Teleport crystal', ['Teleport crystal', 'Eternal teleport crystal']],
      ['Fire cape', ['Fire max cape']],
      ['Infernal cape', ['Infernal max cape']],
      ["Ava's accumulator", ['Accumulator max cape']],
      ["Ava's assembler", ['Masori assembler', 'Assembler max cape', 'Masori assembler max cape']],
      ['Ardougne cloak 4', ['Ardougne max cape']],
      ['Mythical cape', ['Mythical max cape']],
      ["Dizana's quiver", ["Blessed Dizana's quiver", "Dizana's max cape"]],
      ["Blessed Dizana's quiver", ["Dizana's max cape"]],
      ['Imbued Guthix cape', ['Imbued Guthix max cape']],
      ['Imbued Saradomin cape', ['Imbued Saradomin max cape']],
      ['Imbued Zamorak cape', ['Imbued Zamorak max cape']],
      ['Guthix cape', ['Guthix max cape']],
      ['Saradomin cape', ['Saradomin max cape']],
      ['Zamorak cape', ['Zamorak max cape']],
    ]);
    for (const row of itemEquivalents.rows) expect(row.note, row.name).toMatch(/\.$/);
  });

  it('the max capes are the cape they are made from, the god capes one cape in three colours, and blessed armour one in six', () => {
    // What the order of the wiki's lists takes for one item: a row or a group that says so.
    expect(itemEquivalents.rows.filter((row) => row.same === true).map((row) => row.name)).toEqual([
      'Fire cape', 'Infernal cape', "Ava's accumulator", "Ava's assembler", 'Ardougne cloak 4', 'Mythical cape', "Dizana's quiver",
    ]);
    expect(wikiGroups.groups.filter((group) => group.same === true).map((group) => group.names[0])).toEqual([
      'Blessed chaps', 'Blessed body', 'Blessed boots', 'Blessed coif', 'Blessed vambraces', 'Blessed shield', 'God capes#Imbuing', 'God capes',
    ]);
    for (const name of ['God capes#Imbuing', 'God capes']) {
      const { members } = groupNamed(name);
      expect(members.filter((member) => / max cape$/.test(member)), name).toEqual(members.filter((member) => !/ max cape$/.test(member)).map((member) => member.replace(/ cape$/, ' max cape')));
    }
    // The cloaks of a diary differ, so their group is no one item; the max cape of the fourth counts.
    expect(groupNamed('Ardougne cloak').members).toEqual(['Ardougne cloak 1', 'Ardougne cloak 2', 'Ardougne cloak 3', 'Ardougne cloak 4', 'Ardougne max cape']);
    // The plain max cape has bonuses of its own and is made from no cape.
    expect([...itemEquivalents.rows, ...wikiGroups.groups].flatMap((row) => row.also ?? row.members ?? [])).not.toContain('Max cape');
  });

  it('an equivalent is never weaker than the item it counts as', () => {
    // What the wiki means by "Magic shortbow" is satisfied by the imbued bow, not the other way
    // round. Checked on the bonuses of the slice: no offensive bonus, no strength bonus and no
    // prayer bonus of an equivalent is lower than that of a usable version of the named item.
    // (The imbued Granite ring doubles the ring's magic defence penalty with everything else;
    // the defences are left out for that.)
    const usable = (name) => equipment().filter((row) => row.name === name && !['Broken', '0', 'Uncharged', 'Empty', 'Inactive', 'Unlit'].includes(row.version));
    const values = (row) => [...Object.values(row.offensive), ...Object.values(row.bonuses)];
    let compared = 0;
    for (const row of itemEquivalents.rows.filter((each) => each.also !== undefined)) {
      const [named] = usable(row.name);
      expect(named, row.name).toBeDefined();
      for (const name of row.also) {
        const [other] = usable(name);
        expect(other, name).toBeDefined();
        expect(other.slot, name).toBe(named.slot);
        values(named).forEach((value, at) => expect(values(other)[at], `${name} against ${row.name}`).toBeGreaterThanOrEqual(value));
        compared += 1;
      }
    }
    expect(compared).toBeGreaterThan(30);
    // The wrapped gloves look like a recolour and are none: their defences are gone and their
    // attack bonuses higher. They are another item, and no row of the table.
    const [plain] = usable('Barrows gloves');
    const [wrapped] = usable('Barrows gloves (wrapped)');
    expect(wrapped.defensive.stab).toBeLessThan(plain.defensive.stab);
    expect(itemEquivalents.rows.flatMap((row) => row.also ?? [])).not.toContain('Barrows gloves (wrapped)');
  });

  it('the condition rows are rows 1 to 14 of §7.1', () => {
    expect(itemConditions.rows.map((row) => [row.id, row.items, row.condition])).toEqual([
      [1, ['Slayer helmet', 'Slayer helmet (i)'], { t: 'onTask' }],
      [2, ['Black mask', 'Black mask (i)'], { t: 'onTask' }],
      [3, ['Salve amulet', 'Salve amulet (e)', 'Salve amulet(i)', 'Salve amulet(ei)'], { t: 'targetAttribute', attr: 'undead' }],
      [
        4,
        [
          'Void knight top', 'Void knight robe', 'Void knight gloves', 'Void melee helm', 'Void ranger helm', 'Void mage helm',
          'Elite void top', 'Elite void robe',
        ],
        { t: 'setComplete', set: 'void' },
      ],
      [5, ['Crystal helm', 'Crystal body', 'Crystal legs'], { t: 'setComplete', set: 'crystal' }],
      [6, ["Dharok's helm", "Dharok's platebody", "Dharok's platelegs", "Dharok's greataxe"], { t: 'setComplete', set: 'dharok' }],
      [
        7,
        ['Shayzien helm (5)', 'Shayzien body (5)', 'Shayzien greaves (5)', 'Shayzien boots (5)', 'Shayzien gloves (5)'],
        { t: 'setComplete', set: 'shayzien5' },
      ],
      [
        8,
        ["Craw's bow", 'Webweaver bow', "Viggora's chainmace", 'Ursine chainmace', "Thammaron's sceptre", 'Accursed sceptre'],
        { t: 'location', area: 'wilderness' },
      ],
      [9, ['Dragon hunter lance', 'Dragon hunter crossbow', 'Dragon hunter wand'], { t: 'targetAttribute', attr: 'dragon' }],
      // The Purging staff was asked for with them and left out: its page gives it the highest magic
      // attack of any weapon and a bonus to demonbane spells, not a bonus that only demons feel.
      [10, ['Arclight', 'Emberlight', 'Darklight', 'Silverlight', 'Scorching bow'], { t: 'targetAttribute', attr: 'demon' }],
      [
        11,
        [
          'Keris', 'Keris partisan', 'Keris partisan of breaching', 'Keris partisan of corruption', 'Keris partisan of the sun',
          'Keris partisan of amascut',
        ],
        { t: 'targetAttribute', attr: 'kalphite' },
      ],
      [12, ['Bone mace', 'Bone shortbow', 'Bone staff'], { t: 'targetAttribute', attr: 'rat' }],
      [13, ['Barronite mace'], { t: 'targetAttribute', attr: 'golem' }],
      [14, ['Gadderhammer'], { t: 'targetAttribute', attr: 'shade' }],
    ]);
  });

  it('item conditions: rows 9 to 14 name weapons of the equipment data, each with one attribute', () => {
    const rows = itemConditions.rows.filter((row) => row.id >= 9);
    expect(rows.map((row) => row.id)).toEqual([9, 10, 11, 12, 13, 14]);
    // The attributes as the monster data writes them.
    expect(rows.map((row) => row.condition.attr)).toEqual(['dragon', 'demon', 'kalphite', 'rat', 'golem', 'shade']);

    const names = rows.flatMap((row) => row.items);
    // 3 + 5 + 6 + 3 + 1 + 1, and no weapon in two rows.
    expect(names).toHaveLength(19);
    expect(new Set(names).size).toBe(19);
    expect(names).not.toContain('Purging staff');
    for (const name of names) {
      const worn = equipment().filter((row) => row.name === name);
      expect(worn.length, name).toBeGreaterThan(0);
      expect(worn.every((row) => row.slot === 'weapon'), name).toBe(true);
    }
    // A row's source is the page of each of its items.
    for (const row of rows) expect([row.source].flat(), String(row.id)).toEqual(row.items.map((name) => `${WIKI}${name.replaceAll(' ', '_')}`));
    expect(check.conditions(itemConditions)).toEqual([]);
  });

  it('item conditions: every row is validated, and a row that hangs on the monster or the place quotes each item page', () => {
    // Rows 1 to 7 were read on their pages (§7.1), rows 3 and 8 to 14 on the item pages saved
    // for Q1 (3a plan, task 3 rule 10).
    expect(itemConditions.rows.filter((row) => row.validated).map((row) => row.id)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14]);
    expect(itemConditions.rows.every((row) => typeof row.validated === 'boolean')).toBe(true);
    // A row that hangs on the monster or on the place has a quote of the page of each of its
    // items, in the order of its items; validate-curated.mjs holds the quotes against the pages.
    const asksForEvidence = itemConditions.rows.filter((row) => ['targetAttribute', 'location'].includes(row.condition.t));
    expect(asksForEvidence.map((row) => row.id)).toEqual([3, 8, 9, 10, 11, 12, 13, 14]);
    for (const row of asksForEvidence) {
      expect(row.evidence.map((entry) => entry.page), String(row.id)).toEqual(row.items);
      for (const { quote } of row.evidence) expect(quote.trim().length, String(row.id)).toBeGreaterThan(20);
    }
    expect(itemConditions.rows.filter((row) => row.evidence !== undefined).map((row) => row.id)).toEqual([3, 8, 9, 10, 11, 12, 13, 14]);
    // §20.2: no sentence about a bonus ships for a row that is not validated.
    for (const row of itemConditions.rows.filter((each) => !each.validated)) expect(row.effect, String(row.id)).toBeNull();
  });

  it('every condition row says its rule in one sentence', () => {
    // What is shown when the row passes an item over and the wiki wrote no note of its own.
    expect(itemConditions.rows.map((row) => [row.id, row.rule])).toEqual([
      [1, 'A Slayer helmet only gives its bonus on a Slayer task.'],
      [2, 'A Black mask only gives its bonus on a Slayer task.'],
      [3, 'A Salve amulet only gives its bonus against undead monsters.'],
      [4, 'Void Knight equipment only gives its set bonus when the gloves, a top, a robe and a helm are all worn.'],
      [5, 'Crystal armour only adds its bonus with the Bow of Faerdhinen or a crystal bow.'],
      [6, "Dharok's equipment only gives its set effect when all four pieces are worn."],
      [7, 'Shayzien armour (5) only gives its protection when all five pieces are worn.'],
      [8, 'This weapon only gives its bonus in the Wilderness.'],
      [9, 'A dragon hunter weapon only gives its bonus against dragons.'],
      [10, 'A demonbane weapon only gives its bonus against demons.'],
      [11, 'A keris only gives its bonus against kalphites.'],
      // The page of each says more than a bonus: the weapon "cannot be used against any other type of monster".
      [12, 'A rat bone weapon can only be used against rats.'],
      [13, 'A Barronite mace only gives its bonus against golems.'],
      [14, 'A Gadderhammer only gives its bonus against shades.'],
    ]);
  });

  it('rows 1 and 2 carry the two effect sentences by class, rows 8 to 14 one for every class, the others none', () => {
    const effect = {
      melee: 'On your Slayer task this gives 16.67% accuracy and damage with melee.',
      rangedMagicImbued: 'On your Slayer task this gives 15% accuracy and damage with Ranged and Magic.',
    };

    // A figure stands only where the page of every item of the row gives that figure: the three
    // dragon hunter weapons give 20/20, 30/25 and 75/40, the demonbane weapons 70, 60 and 30, the
    // keris 33 or 15. Row 3 keeps none (§20.2: the Salve amulets differ by class and version).
    expect(itemConditions.rows.map((row) => row.effect)).toEqual([
      effect, effect, null, null, null, null, null,
      { any: 'In the Wilderness this gives 50% accuracy and damage while it is charged with revenant ether.' },
      { any: 'Against dragons this gives extra accuracy and damage.' },
      { any: 'Against demons this gives extra accuracy and damage.' },
      { any: 'Against kalphites this gives extra damage.' },
      { any: 'Against rats this adds 10 to your maximum hit.' },
      { any: 'Against golems this gives 15% accuracy and damage.' },
      { any: 'Against shades this gives 25% more damage.' },
    ]);
  });

  it('a row says withAliases where the alias file has recolours of its items', () => {
    // Rows 1 and 2 as the plan says; rows 4 and 5 because the alias file sends the ornamented
    // Void pieces and the recoloured crystal armour to their items, and row 9 because it sends
    // the two ornamented Dragon hunter crossbows to the crossbow (the validator insists).
    expect(itemConditions.rows.filter((row) => row.withAliases).map((row) => row.id)).toEqual([1, 2, 4, 5, 9]);
    expect(itemConditions.rows.every((row) => typeof row.withAliases === 'boolean')).toBe(true);
    // 25916 is the Dragon hunter crossbow (t), 25918 the (b).
    expect([aliases()[25916], aliases()[25918]]).toEqual([21012, 21012]);
    expect(check.conditions(conditionRow(9, { withAliases: false }))).toEqual([
      'row 9: the alias file sends 25916 to "Dragon hunter crossbow", so the row must say withAliases',
    ]);
  });

  it('item conditions: the table holds its rows alone, and rows 4 to 7 ask for the four gate sets of equipment-sets.json', () => {
    // The sets live in equipment-sets.json (the set alternative plan, task 5; its pieces, companions
    // and labels are pinned in equipmentSets.test.js). The rows that ask for a set stay here.
    expect(Object.keys(itemConditions)).toEqual(['generatedAt', 'rows']);
    const asking = itemConditions.rows.filter((row) => row.condition.t === 'setComplete');
    expect(asking.map((row) => [row.id, row.condition.set])).toEqual([[4, 'void'], [5, 'crystal'], [6, 'dharok'], [7, 'shayzien5']]);
    expect(asking.map((row) => equipmentSets.sets[row.condition.set].kind)).toEqual(['gate', 'gate', 'gate', 'gate']);
    // A label stands in "Part of the {set} set, …" and "… the full {set} set."
    expect(asking.map((row) => equipmentSets.sets[row.condition.set].label)).toEqual(['Void Knight', 'crystal armour', 'Dharok', 'tier-5 Shayzien']);
  });

  it('the special words are the fourteen of §8.2', () => {
    expect(variantRules.specialWords).toEqual([
      'diary', 'speed', 'speedrun', 'gm', 'grandmaster', 'flinch', 'flinching', 'safespot', 'pure', 'smuggle',
      'totems', 'phase', 'ranged switches', 'stat draining',
    ]);
  });

  it('variant rules: the words mark a table for one phase or one part of a fight', () => {
    // Whether the app marks a table with these two labels, read where the app reads it: from
    // the variant buildActivity() makes of a table that carries them.
    const isSpecial = (tabLabel, style) => syntheticActivity({ head: ['Rune full helm'] }, { tabLabel, style }).variants[0].special;
    const marked = weaponLists().filter((list) => isSpecial(list.tabLabel, list.style));
    const of = (page) => marked.filter((list) => list.page_name === page).map((list) => [list.tabLabel, list.style]);

    expect(of('The Nightmare/Strategies')).toEqual([['Totems', 'Mage']]);
    // Every table of the page is for one of the two phases.
    expect(of('Abyssal Sire/Strategies').map(([, style]) => style)).toEqual([
      'Phase 1 Melee', 'Phase 1 Magic', 'Phase 1 Ranged', 'Phase 1 Melee',
      'Phase 2 Melee - DPS', 'Phase 2 Other Melee Weapons', 'Phase 2 Magic', 'Phase 2 Ranged',
    ]);
    expect(weaponLists().filter((list) => list.page_name === 'Abyssal Sire/Strategies')).toHaveLength(8);
    expect(of('Grotesque Guardians/Strategies')).toEqual([['Ranged switches', 'Ranged switches']]);
    expect(of('Corporeal Beast/Strategies')).toEqual([['Stat Draining', 'Stat draining']]);
    // Tables of one room, which list a weapon and little else.
    expect(of('Tombs of Amascut/Strategies')).toEqual([[null, 'Wardens (Phase 2)'], [null, 'Core (Phase 2)'], [null, 'Wardens (Phase 3)']]);
    expect(of('Moons of Peril/Strategies')).toEqual([['Eclipse Moon weapon', 'Eclipse Clone phase']]);

    // A word of the list is a whole word, and "switches" alone is none: these are whole setups.
    const labelled = (text) => weaponLists().filter((list) => list.tabLabel === text || list.style === text);
    for (const label of ['Max Mage (0 switches)', 'Fewer stat drains', 'Melee switch', 'Ranged switch', 'Magic switch']) {
      expect(labelled(label).length, label).toBeGreaterThan(0);
      expect(labelled(label).filter((list) => marked.includes(list)), label).toEqual([]);
    }
    expect(labelled('Melee switch').map((list) => list.page_name)).toContain('Tombs of Amascut/Strategies');
    // The label of a table of the Royal Titans, which the file does not hold: it has no weapon list.
    expect(isSpecial('Minimal gear switching', 'Minimal gear switching')).toBe(false);
    expect(isSpecial(null, 'Phases')).toBe(false);
    expect(isSpecial('Ranged Switches (tank)', null)).toBe(true);

    // Counted in weapon-lists.json by searching its 435 tables for each word in the tab label
    // and the style. The ten words of stage 2a mark 8: TzHaar Fight Cave "Pure", King Black
    // Dragon 2 ("… BIS smuggle"), Kalphite Queen 2 ("Flinching"), Zulrah "Magic (Diary kill)",
    // Fortis Colosseum "GM time", Mad Angel "Melee (1 Defence Pure)". The four new words mark
    // 15: The Nightmare 1, Abyssal Sire 8, Grotesque Guardians 1, Corporeal Beast 1, Tombs of
    // Amascut 3, Moons of Peril 1. No table carries a word of both lists. 8 + 15 = 23.
    const before = ['diary', 'speed', 'speedrun', 'gm', 'grandmaster', 'flinch', 'flinching', 'safespot', 'pure', 'smuggle'];
    const byOldWords = weaponLists().filter((list) => syntheticActivity(
      { head: ['Rune full helm'] },
      { tabLabel: list.tabLabel, style: list.style },
      { ...activityEnv(), variantRules: { ...variantRules, specialWords: before } },
    ).variants[0].special);
    expect(weaponLists()).toHaveLength(435);
    expect(byOldWords).toHaveLength(8);
    expect(marked.filter((list) => !byOldWords.includes(list))).toHaveLength(15);
    expect(marked).toHaveLength(23);
  });

  it('the one label rule asks for Desert Treasure I and is enabled', () => {
    expect(variantRules.requires).toHaveLength(1);
    expect(variantRules.requires[0]).toMatchObject({
      words: ['barrage', 'burst', 'ancient'],
      requires: { t: 'quest', quest: 'Desert Treasure I', state: 'completed' },
      enabled: true,
    });
    expect(questNames()).toContain('Desert Treasure I');
  });

  it('the powered-staff order is the one of §8.5', () => {
    expect(poweredStaffOrder.order).toEqual([
      ["Tumeken's shadow"],
      ['Eye of Ayak'],
      ['Sanguinesti staff', 'Holy sanguinesti staff'],
      ['Trident of the Swamp', 'Trident of the Swamp (e)'],
      ['Trident of the Seas', 'Trident of the Seas (e)'],
      ['Warped sceptre'],
    ]);
    expect(poweredStaffOrder.wildernessFirst).toEqual(["Thammaron's sceptre", 'Accursed sceptre']);
  });

  it('the ten classes are those of §10.4, in its order', () => {
    expect(consumableClasses.classes.map((entry) => [entry.id, entry.text])).toEqual([
      ['food', 'any good food'],
      ['prayerRestore', 'a prayer restore'],
      ['meleeBoost', 'a melee boost'],
      ['rangedBoost', 'a Ranged boost'],
      ['magicBoost', 'a Magic boost'],
      ['superAntifire', 'dragonfire immunity'],
      ['antifire', 'an antifire potion'],
      ['antivenom', 'venom protection'],
      ['antipoison', 'poison protection'],
      ['stamina', 'run energy'],
    ]);
  });

  it('every class has a noun without an article, for the sentence "… is the best {noun} found there"', () => {
    expect(consumableClasses.classes.map((entry) => [entry.id, entry.noun])).toEqual([
      ['food', 'food'],
      ['prayerRestore', 'prayer restore'],
      ['meleeBoost', 'melee boost'],
      ['rangedBoost', 'Ranged boost'],
      ['magicBoost', 'Magic boost'],
      ['superAntifire', 'dragonfire immunity'],
      ['antifire', 'antifire potion'],
      ['antivenom', 'venom protection'],
      ['antipoison', 'poison protection'],
      ['stamina', 'run energy potion'],
    ]);
  });

  it('the food order is the one of §10.4', () => {
    expect(pagesOf('food')).toEqual([
      ['Manta ray'], ['Dark crab'], ['Tuna potato'], ['Bluefin'], ['Anglerfish'], ['Sea turtle'],
      ['Shark'], ['Monkfish'], ['Potato with cheese'], ['Swordfish'], ['Lobster'],
    ]);
  });

  it('prayerRestore is Super restore, Prayer potion, Sanfew serum', () => {
    expect(pagesOf('prayerRestore')).toEqual([['Super restore'], ['Prayer potion'], ['Sanfew serum']]);
  });

  it('the other classes list their members in the order of §10.4', () => {
    expect(classOf('meleeBoost').members).toEqual([
      { pages: ['Divine super combat potion'] },
      { pages: ['Super combat potion'] },
      // One member that needs both potions.
      { pages: ['Super attack', 'Super strength'], all: true },
      { pages: ['Combat potion'] },
    ]);
    expect(pagesOf('rangedBoost')).toEqual([['Divine ranging potion'], ['Divine bastion potion'], ['Ranging potion'], ['Bastion potion']]);
    expect(pagesOf('magicBoost')).toEqual([
      ['Saturated heart'], ['Imbued heart'], ['Forgotten brew'],
      ['Divine battlemage potion'], ['Divine magic potion'], ['Battlemage potion'], ['Magic potion'],
    ]);
    expect(pagesOf('superAntifire')).toEqual([['Extended super antifire'], ['Super antifire potion']]);
    expect(pagesOf('antifire')).toEqual([['Extended antifire'], ['Antifire potion']]);
    expect(pagesOf('antivenom')).toEqual([['Extended anti-venom+'], ['Anti-venom+'], ['Anti-venom']]);
    expect(pagesOf('antipoison')).toEqual([['Antidote++'], ['Antidote+'], ['Superantipoison'], ['Antipoison'], ['Sanfew serum']]);
    expect(pagesOf('stamina')).toEqual([['Extended stamina potion'], ['Stamina potion'], ['Extreme energy potion'], ['Super energy'], ['Energy potion']]);
    // Only the two-potion member says `all`.
    expect(consumableClasses.classes.flatMap((entry) => entry.members).filter((member) => member.all !== undefined)).toHaveLength(1);
  });

  it('placeholders, fallbacks and the blighted prefix are the rules of §10.4', () => {
    expect(consumableClasses.placeholders).toEqual({ 'Cheap food': 'food', 'Cheap prayer': 'prayerRestore' });
    expect(consumableClasses.fallbacks).toEqual([
      { from: 'superAntifire', to: 'antifire', warn: 'INV_NEEDS_SHIELD' },
      { from: 'antifire', to: 'superAntifire' },
      { from: 'antivenom', to: 'antipoison', warn: 'INV_VENOM_TO_POISON', enough: ['Antidote++'] },
      { from: 'antipoison', to: 'antivenom' },
    ]);
    expect(consumableClasses.blightedPrefix).toBe('Blighted ');
  });

  it("item-sets contains Dharok's armour set with its four pieces", () => {
    expect(itemSets.sets.find((row) => row.set === "Dharok's armour set")).toEqual({
      set: "Dharok's armour set",
      pieces: ["Dharok's helm", "Dharok's platebody", "Dharok's platelegs", "Dharok's greataxe"],
    });
  });

  it('item-sets is the Item set page of 16 September 2026, sorted by set name', () => {
    const names = itemSets.sets.map((row) => row.set);

    expect(itemSets.generatedAt).toBe('2026-09-16');
    expect(itemSets.source).toBe(`${WIKI}Item_set`);
    // The saved page has 132 rows under "Sets"; build-item-sets.mjs skipped none of them.
    expect(names).toHaveLength(132);
    expect(names).toEqual([...names].sort());
    expect(new Set(names).size).toBe(names.length);
    for (const row of itemSets.sets) {
      expect(row.pieces.length, row.set).toBeGreaterThanOrEqual(3);
      expect(row.pieces, row.set).not.toContain(row.set);
    }
  });

  it('the two sets of the slices resolve to their pieces', () => {
    const sets = resolveItemSets(itemSets, index());

    // Dharok's armour set, then the Super potion set, whose pieces are four-dose potions.
    expect([...sets]).toEqual([
      [12877, [4716, 4720, 4722, 4718]],
      [13066, [2436, 2440, 2442]],
    ]);
  });

  it('every row has a source on oldschool.runescape.wiki', () => {
    const sources = [
      ...wikiGroups.groups.map((group) => group.source),
      ...itemConditions.rows.map((row) => row.source),
      ...Object.values(equipmentSets.sets).map((set) => set.source),
      ...variantRules.requires.map((rule) => rule.source),
      poweredStaffOrder.source,
      ...consumableClasses.classes.map((entry) => entry.source),
      itemSets.source,
    ];

    // 34 groups, 14 rows, 14 sets, 1 rule, the staff order, 10 classes, the item sets.
    expect(sources).toHaveLength(75);
    for (const source of sources) {
      const urls = Array.isArray(source) ? source : [source];
      expect(urls.length).toBeGreaterThan(0);
      for (const url of urls) {
        expect(url).toMatch(/^https:\/\/oldschool\.runescape\.wiki\/w\/[^\s?]+$/);
        expect(new URL(url).hostname).toBe('oldschool.runescape.wiki');
      }
    }
    // A group's source is the page its first spelling links to.
    expect(groupNamed("Rada's blessing").source).toBe(`${WIKI}Rada's_blessing`);
    expect(groupNamed('God capes#Imbuing').source).toBe(`${WIKI}God_capes#Imbuing`);
    expect(classOf('food').source).toContain(`${WIKI}Template:Cheap_food`);
    expect(classOf('antipoison').source).toContain(`${WIKI}Antidote++`);
  });

  it('every table says when it was written', () => {
    for (const [name, table] of Object.entries(tables)) {
      expect(table.generatedAt, name).toMatch(/^\d{4}-\d\d-\d\d$/);
    }
  });
});

describe('tables', () => {
  it('has the boss table, the nine item tables, the quest names, the milestones, the skilling table, the boss prayers and the wear requirements, the ones the files hold', () => {
    // The boss table has tests of its own (bossKeys.test.js) and a script of its own, and so
    // have the Slayer tables (slayerTables.test.js, validate-slayer.mjs). The list of travel pages
    // is generated (build-travel-pages.mjs) and checked below; the table of transport methods has
    // tests of its own (transports.test.js) and a script of its own (validate-transports.mjs).
    const { bossKeys, slayerTaskAliases, slayerRequiredItems, slayerCombatClasses, travelPages, transports, ...itemTables } = bundled;
    expect(Object.keys(travelPages)).toEqual(['generatedAt', 'places', 'monsterPages', 'konarAreas', 'goneMonsterPages']);
    expect(Object.keys(transports)).toEqual(['generatedAt', 'fairyCodesFrom', 'fairyCodes', 'notWays', 'methods']);
    expect(bossKeys.rows).toHaveLength(71);
    expect([slayerTaskAliases.categories.length, slayerTaskAliases.pages.length]).toEqual([15, 8]);
    expect(slayerRequiredItems.rows).toHaveLength(30);
    expect(slayerCombatClasses.rows).toHaveLength(2);
    // The table of the game's quest names (questNames.test.js), the milestones (milestones.test.js),
    // the skilling table (skilling.test.js), the boss prayers (bossPrayers.test.js) and the wear
    // requirements (wearRequirements.test.js) are checked by validate-curated.mjs beside the item tables.
    expect(Object.keys(itemTables)).toEqual([
      'wikiGroups', 'itemConditions', 'equipmentSets', 'itemEquivalents', 'variantRules', 'poweredStaffOrder', 'consumableClasses', 'itemSets', 'deathItems', 'questNames',
      'milestones', 'skilling', 'bossPrayers', 'wearRequirements',
    ]);
    // The sets table (equipmentSets.test.js) is checked by validate-curated.mjs beside the others.
    // readTables is how a script gets them: with readFileSync, from the same thirteen files.
    expect(readTables()).toEqual(itemTables);
  });
});

describe('validators', () => {
  it('report a table or a row that is no object instead of throwing', () => {
    for (const validate of Object.values(check)) {
      expect(validate(null)).toEqual(['the table is not an object']);
      expect(validate([])).toEqual(['the table is not an object']);
      expect(validate('table')).toEqual(['the table is not an object']);
    }
    expect(check.groups(groupsOf(null, 7))).toEqual(['group 1: names must be a list of spellings', 'group 2: names must be a list of spellings']);
    expect(check.conditions({ ...itemConditions, rows: [...itemConditions.rows, null] })).toEqual([
      'rows: the row ids must be 1 to 14, each once',
      'row at position 15: is not an object',
    ]);
    expect(check.conditions({ ...itemConditions, sets: null })).toEqual(['sets: the sets live in equipment-sets.json, not in the condition table']);
    expect(validateItemConditions(itemConditions, { equipment: equipment(), aliases: aliases(), equipmentSets: [] })[0]).toBe('row 4: the sets table has no set "void"');
    expect(check.rules({ ...variantRules, requires: [null] })).toEqual(['rule 1: is not an object']);
    expect(check.staves({ ...poweredStaffOrder, order: [null], wildernessFirst: [null] })).toEqual([
      'order must be a list of ranks, each a list of equipment names',
      'wildernessFirst must be a list of equipment names',
    ]);
    expect(check.classes({ ...consumableClasses, classes: [null], placeholders: {}, fallbacks: [null] })).toEqual([
      'class 1: needs an id and a text',
      'fallback 1: needs from and to',
    ]);
    expect(check.sets(setsOf(null, 'Dharok'))).toEqual([
      'set 1: needs a set name and a list of piece names',
      'set 2: needs a set name and a list of piece names',
    ]);
  });

  it('report an empty table by its date and its missing lists', () => {
    expect(check.groups({})).toEqual(['generatedAt is not a date (YYYY-MM-DD)', 'groups must be a list']);
    expect(check.conditions({})).toEqual(['generatedAt is not a date (YYYY-MM-DD)', 'rows must be a list']);
    expect(check.rules({})).toEqual([
      'generatedAt is not a date (YYYY-MM-DD)',
      'specialWords must be a list of words',
      'modest must be a list of tables',
      'closed must be a list of tables',
      'requires must be a list of rules',
    ]);
    expect(check.staves({})).toEqual([
      'generatedAt is not a date (YYYY-MM-DD)',
      'the source is not a page of oldschool.runescape.wiki',
      'order must be a list of ranks, each a list of equipment names',
      'wildernessFirst must be a list of equipment names',
    ]);
    expect(check.classes({})).toEqual(['generatedAt is not a date (YYYY-MM-DD)', 'classes must be a list']);
    expect(check.sets({})).toEqual([
      'generatedAt is not a date (YYYY-MM-DD)',
      'the source is not a page of oldschool.runescape.wiki',
      'sets must be a list',
    ]);
  });
});

describe('validateWikiGroups', () => {
  const group = (change) => groupsOf({ names: ['God blessing'], members: ['Holy blessing'], source: SOURCE, ...change });

  it('wants exactly one of members, rule and bySlot', () => {
    const problem = ['group "God blessing": needs exactly one of members, rule and bySlot'];

    expect(check.groups(group({ members: undefined }))).toEqual(problem);
    expect(check.groups(group({ rule: { nameEndsWith: ' cape', versions: ['Trimmed'] } }))).toEqual(problem);
    expect(check.groups(group({ bySlot: { head: ["Dharok's helm"] } }))).toEqual(problem);
  });

  it('takes lists by slot for what is worn beside a weapon and ammunition only', () => {
    const problem = ['group "God blessing": bySlot takes lists of item names for the worn slots, without the weapon and the ammunition'];

    expect(check.groups(group({ members: undefined, bySlot: { head: ["Dharok's helm"], shield: ['Rune kiteshield'] } }))).toEqual([]);
    expect(check.groups(group({ members: undefined, bySlot: { weapon: ['Rune scimitar'] } }))).toEqual(problem);
    expect(check.groups(group({ members: undefined, bySlot: {} }))).toEqual(problem);
    expect(check.groups(group({ members: undefined, bySlot: { head: [] } }))).toEqual(problem);
    expect(check.groups(group({ items: { ammo: ['Polar camo top'] } }))).toEqual([problem[0].replace('bySlot', 'items')]);
  });

  it('takes items without an equipment row by slot, alone or beside the others, by their item page or their name', () => {
    const items = { body: ['Polar camo top'], shield: ['Lit bug lantern'] };
    const checked = (change) => validateWikiGroups(group(change), { equipment: equipment(), index: index() });

    expect(checked({ members: undefined, items })).toEqual([]);
    expect(checked({ items })).toEqual([]);
    expect(checked({ items: { body: ['Polar camo topp'] } })).toEqual(['group "God blessing": "Polar camo topp" is no item page']);
    // An item that has an equipment row stands among the others.
    expect(checked({ items: { body: ['Fighter torso'] } })).toEqual(['group "God blessing": "Fighter torso" has an equipment row and is no item without one']);
  });

  it('holds the groups of clothing to the wiki page they are read from', () => {
    const page = (text) => new Map([['Warmth', `=== Neck slot ===\n| {{plinkt|Gnome scarf}}\n${text}\n=== Ring slot ===\n| {{plinkt|Ring of the elements}}\n\n==Non-warm clothing==\n| {{plinkt|Burning amulet}}`]]);
    const warm = { names: ['Warm clothing'], bySlot: { neck: ['Gnome scarf'], ring: ['Ring of the elements'] }, source: 'https://oldschool.runescape.wiki/w/Warmth' };
    const checked = (pages, change = {}) => validateWikiGroups(groupsOf({ ...warm, ...change }), { equipment: equipment(), pages });

    expect(checked(page(''))).toEqual([]);
    expect(checked(page('| {{plinkt|Rainbow scarf}}'))).toEqual(['group "Warm clothing": the page "Warmth" names "Rainbow scarf" for the slot neck, and the group does not']);
    // A name of the page the app has no item for is left out, as the Graceful of Fremennik is.
    expect(checked(page('| {{plinkt|Scarf of nothing}}'))).toEqual([]);
    expect(checked(page(''), { bySlot: { neck: ['Gnome scarf', 'Burning amulet'], ring: ['Ring of the elements'] } })).toEqual([
      'group "Warm clothing": the page "Warmth" does not name "Burning amulet" for the slot neck',
    ]);
    const camo = { names: ['Hunter camo top'], bySlot: undefined, items: { body: ['Polar camo top'] }, source: 'https://oldschool.runescape.wiki/w/Hunter_camo_top' };
    expect(checked(new Map([['Hunter camo top', '{{CostLine|Polar camo top}}']]), camo)).toEqual([]);
    expect(checked(new Map([['Hunter camo top', '{{CostLine|Wood camo top}}']]), camo)).toEqual(['group "Hunter camo top": the page "Hunter camo top" does not name "Polar camo top"']);
  });

  it('reports a rule that is malformed or matches no row', () => {
    const rule = (value) => check.groups(group({ members: undefined, rule: value }));

    expect(rule({ nameEndsWith: ' cape', versions: ['Trimmed'] })).toEqual([]);
    expect(rule({ nameEndsWith: ' cape', versions: ['Gilded'] })).toEqual(['group "God blessing": the rule matches no equipment row']);
    expect(rule({ nameEndsWith: ' cape' })).toEqual(['group "God blessing": the rule needs nameEndsWith and a list of versions']);
    expect(rule({ versions: ['Trimmed'] })).toEqual(['group "God blessing": the rule needs nameEndsWith and a list of versions']);
  });

  it('reports members that are no list of names, and names that are no list of spellings', () => {
    expect(check.groups(group({ members: [] }))).toEqual(['group "God blessing": members must be a list of equipment names']);
    expect(check.groups(group({ members: ['Holy blessing', 7] }))).toEqual(['group "God blessing": members must be a list of equipment names']);
    expect(check.groups(group({ names: [] }))).toEqual(['group 1: names must be a list of spellings']);
    expect(check.groups(groupsOf(null))).toEqual(['group 1: names must be a list of spellings']);
  });

  it('takes a group for one item only where its members have the same bonuses', () => {
    const capes = (change) => check.groups(group({ names: ['God cape'], members: ['Guthix cape', 'Saradomin cape'], same: true, ...change }));
    expect(capes({})).toEqual([]);
    expect(capes({ same: 'yes' })).toEqual(['group "God cape": same must be true or left out']);
    expect(capes({ members: ['Guthix cape', 'Fire cape'] })).toEqual(['group "God cape": "Fire cape" does not have the bonuses of "Guthix cape", so they are not the same item']);
    expect(capes({ members: undefined, bySlot: { head: ["Dharok's helm"] } })).toEqual(['group "God cape": same belongs to a group with members']);
  });

  it('lets one group spell a name twice, in two cases', () => {
    // "Cape of Accomplishment" and "Cape of accomplishment" are both seen on the wiki.
    expect(check.groups(group({ names: ['God blessing', 'God Blessing'] }))).toEqual([]);
  });

  it('reports a missing date, a missing list and a source that is no wiki page', () => {
    expect(check.groups({ ...wikiGroups, generatedAt: 'yesterday' })).toEqual(['generatedAt is not a date (YYYY-MM-DD)']);
    expect(check.groups({ generatedAt: '2026-10-13' })).toEqual(['groups must be a list']);
    expect(check.groups(null)).toEqual(['the table is not an object']);
    const noPages = [
      undefined,
      '',
      [],
      'https://example.com/w/God_blessing',
      'http://oldschool.runescape.wiki/w/God_blessing',
      `${WIKI}God_blessing?action=edit`,
      [SOURCE, 'God blessing'],
    ];
    for (const source of noPages) {
      const problems = check.groups(group({ source }));
      expect(problems, String(source)).toEqual(['group "God blessing": the source is not a page of oldschool.runescape.wiki']);
    }
    expect(check.groups(group({ source: [SOURCE, `${WIKI}God_blessing`] }))).toEqual([]);
  });
});

describe('validateItemConditions', () => {
  it('wants the row ids 1 to 14, each once', () => {
    const problem = ['rows: the row ids must be 1 to 14, each once'];

    expect(check.conditions({ ...itemConditions, rows: itemConditions.rows.slice(0, 13) })).toEqual(problem);
    expect(check.conditions(conditionRow(14, { id: 13 }))).toEqual(problem);
    expect(check.conditions(conditionRow(14, { id: 15 }))).toEqual(problem);
    expect(check.conditions({ ...itemConditions, rows: null })).toEqual(['rows must be a list']);
  });

  it('reports an item without an equipment row', () => {
    // The wiki writes "Salve amulet (i)"; equipment.json has no space before the bracket.
    expect(check.conditions(conditionRow(3, { items: ['Salve amulet', 'Salve amulet (i)'] }))).toEqual([
      'row 3: "Salve amulet (i)" has no equipment row',
    ]);
    expect(check.conditions(conditionRow(3, { items: [] }))).toEqual(['row 3: items must be a list of equipment names']);
  });

  it('reports a condition that is no condition of the model', () => {
    const condition = (value) => check.conditions(conditionRow(3, { condition: value }));

    expect(condition({ t: 'undead' })).toEqual(['row 3: "undead" is no condition type']);
    expect(condition(null)).toEqual(['row 3: the condition is not an object']);
    expect(condition({ t: 'targetAttribute' })).toEqual(['row 3: the condition targetAttribute needs attr']);
    expect(condition({ t: 'skill', skill: 'slayer', level: '75' })).toEqual(['row 3: the condition skill needs level']);
    expect(condition({ t: 'all', of: [{ t: 'onTask' }, { t: 'quest' }] })).toEqual(['row 3: the condition quest needs quest']);
    expect(condition({ t: 'any', of: [] })).toEqual(['row 3: the condition any needs a list of conditions']);
    expect(condition({ t: 'not', of: { t: 'location' } })).toEqual(['row 3: the condition location needs area']);
    // The table is the source of its conditions; a row does not repeat that.
    expect(condition({ t: 'onTask', source: 'table' })).toEqual(['row 3: a condition of the table carries no source']);
  });

  it('accepts every condition type of the model', () => {
    const all = {
      t: 'all',
      of: [
        { t: 'onTask', category: 'Dragons' },
        { t: 'withWeapon', hands: 2 },
        { t: 'targetAttribute', attr: 'undead' },
        { t: 'location', area: 'wilderness' },
        { t: 'diary', area: 'Kourend & Kebos', tier: 'elite' },
        { t: 'quest', quest: 'Desert Treasure I' },
        { t: 'skill', skill: 'slayer', level: 75 },
        { t: 'unlock', id: 'slayerHelmet' },
        { t: 'text', text: 'Set to crush' },
        { t: 'not', of: { t: 'any', of: [{ t: 'onTask' }] } },
      ],
    };

    expect(check.conditions(conditionRow(3, { condition: all }))).toEqual([]);
  });

  it('validate: item-conditions without its sets block is sound; a setComplete of a bonus set, or of no set, is a problem', () => {
    // The table of 2026-10-16 has no sets block; the gate sets it asks for are those of the sets table.
    expect(Object.hasOwn(itemConditions, 'sets')).toBe(false);
    expect(check.conditions(itemConditions)).toEqual([]);
    // Row 6 asks for Dharok's, a gate set. Asked for Guthan's instead, a bonus set, or for a set
    // the sets table does not hold, the row is a problem, also inside a condition of several parts.
    expect(check.conditions(conditionRow(6, { condition: { t: 'setComplete', set: 'guthan' } }))).toEqual([
      'row 6: asks for the bonus set "guthan"; a condition row asks only for a gate set',
    ]);
    expect(check.conditions(conditionRow(6, { condition: { t: 'setComplete', set: 'elite' } }))).toEqual(['row 6: the sets table has no set "elite"']);
    expect(check.conditions(conditionRow(3, { condition: { t: 'all', of: [{ t: 'onTask' }, { t: 'setComplete', set: 'karil' }] } }))).toEqual([
      'row 3: asks for the bonus set "karil"; a condition row asks only for a gate set',
    ]);
    // Without the sets table no set is known, and every row that asks for one says so.
    expect(validateItemConditions(itemConditions, { equipment: equipment(), aliases: aliases() })).toEqual([
      'row 4: the sets table has no set "void"',
      'row 5: the sets table has no set "crystal"',
      'row 6: the sets table has no set "dharok"',
      'row 7: the sets table has no set "shayzien5"',
    ]);
    // The rows alone are checked here: whether a gate set's pieces are the items of its row is a
    // check of validateEquipmentSets (equipmentSets.test.js).
    expect(check.conditions(conditionRow(7, { items: itemConditions.rows[6].items.slice(0, 4) }))).toEqual([]);
  });

  it('insists on withAliases where the alias file sends other ids to an item of the row', () => {
    // 27705 is the Hefin recolour of the active Crystal helm (23971).
    expect(aliases()[27705]).toBe(23971);
    expect(check.conditions(conditionRow(5, { withAliases: false }))).toEqual([
      'row 5: the alias file sends 27705 to "Crystal helm", so the row must say withAliases',
    ]);
    expect(check.conditions(conditionRow(5, { withAliases: 'yes' }))).toEqual(['row 5: withAliases must be true or false']);
    // The charges of a Black mask are aliases of each other, all under the row's own names.
    expect(check.conditions(conditionRow(6, { withAliases: true }))).toEqual([]);
  });

  it('follows a chain of aliases to the row', () => {
    const chained = { ...aliases(), 900001: 900000, 900000: 13379 };

    expect(validateItemConditions(itemConditions, { equipment: equipment(), aliases: chained, equipmentSets })).toEqual([
      'row 7: the alias file sends 900000 to "Shayzien helm (5)", so the row must say withAliases',
    ]);
    expect(validateItemConditions(itemConditions, { equipment: equipment(), aliases: null, equipmentSets })).toEqual([]);
  });

  it('wants a rule on every row: one sentence that ends with a full stop', () => {
    const problem = ['row 5: the rule must be one sentence that ends with a full stop'];

    expect(check.conditions(conditionRow(5, { rule: undefined }))).toEqual(problem);
    expect(check.conditions(conditionRow(5, { rule: '' }))).toEqual(problem);
    expect(check.conditions(conditionRow(5, { rule: 'Crystal armour needs a crystal bow' }))).toEqual(problem);
    expect(check.conditions(conditionRow(5, { rule: ['Crystal armour needs a crystal bow.'] }))).toEqual(problem);
    expect(check.conditions(conditionRow(5, { rule: 'Crystal armour needs a crystal bow.' }))).toEqual([]);
  });

  it('wants an effect to be null, the sentence for every class, or the two sentences by class', () => {
    const problem = ['row 1: the effect must be null, or hold the sentence any, or the sentences melee and rangedMagicImbued'];

    expect(check.conditions(conditionRow(1, { effect: { melee: 'Text.' } }))).toEqual([]);
    expect(check.conditions(conditionRow(1, { effect: { any: 'Text.' } }))).toEqual([]);
    expect(check.conditions(conditionRow(1, { effect: {} }))).toEqual(problem);
    expect(check.conditions(conditionRow(1, { effect: { melee: 'Text.', magic: 'Text.' } }))).toEqual(problem);
    // One sentence for every class leaves nothing for a second one to say.
    expect(check.conditions(conditionRow(1, { effect: { any: 'Text.', melee: 'Text.' } }))).toEqual(problem);
    expect(check.conditions(conditionRow(1, { effect: { any: '' } }))).toEqual(problem);
    expect(check.conditions(conditionRow(1, { effect: 'Text.' }))).toEqual(problem);
    expect(check.conditions(conditionRow(1, { effect: undefined }))).toEqual(problem);
  });

  it('wants every row to say whether it is validated, and shows no effect of one that is not', () => {
    expect(check.conditions(conditionRow(9, { validated: undefined, effect: null }))).toEqual(['row 9: validated must be true or false']);
    expect(check.conditions(conditionRow(9, { validated: 'yes', effect: null }))).toEqual(['row 9: validated must be true or false']);
    // §20.2: no sentence about a bonus ships until the row is validated against its item pages.
    const effect = { any: 'Against dragons this gives more accuracy and damage.' };
    expect(check.conditions(conditionRow(9, { effect, validated: false }))).toEqual(['row 9: a row that is not validated cannot have an effect']);
    expect(check.conditions(conditionRow(9, { effect, validated: true }))).toEqual([]);
  });

  it('wants evidence to be a list of pages with a quote each', () => {
    const problem = ['row 9: evidence must be a list of { page, quote }'];

    expect(check.conditions(conditionRow(9, { evidence: [{ page: 'Dragon hunter lance', quote: 'Against dragons.' }] }))).toEqual([]);
    expect(check.conditions(conditionRow(9, { evidence: undefined }))).toEqual([]);
    expect(check.conditions(conditionRow(9, { evidence: 'Dragon hunter lance' }))).toEqual(problem);
    expect(check.conditions(conditionRow(9, { evidence: [{ page: 'Dragon hunter lance' }] }))).toEqual(problem);
    expect(check.conditions(conditionRow(9, { evidence: [{ page: '', quote: 'Against dragons.' }] }))).toEqual(problem);
    expect(check.conditions(conditionRow(9, { evidence: [null] }))).toEqual(problem);
  });

  describe('with the item pages at hand', () => {
    // Made-up pages, one for every item of rows 3 and 8 to 14: each says of its item what the
    // row's rule says, in the wiki's markup.
    const subject = {
      3: 'the [[undead]]',
      8: 'monsters in the [[Wilderness]]',
      9: '[[Dragon (attribute)|draconic]] monsters',
      10: '[[demon]]s',
      11: '[[Kalphite]]s',
      12: '[[rat]]s',
      13: '[[golem]]s',
      14: '[[Shade]]s',
    };
    const said = { 3: 'the undead', 8: 'monsters in the Wilderness', 9: 'draconic monsters', 10: 'demons', 11: 'Kalphites', 12: 'rats', 13: 'golems', 14: 'Shades' };
    const pageOf = (name, id) => `{{Infobox Item|name = ${name}}}\nThe '''${name}''' is an item.<ref>A note.</ref>\n\nIt   is only stronger against ${subject[id]}.`;
    const pages = () => new Map(itemConditions.rows
      .filter((row) => Object.hasOwn(subject, row.id))
      .flatMap((row) => row.items.map((name) => [name, pageOf(name, row.id)])));
    const withPages = (table, saved = pages()) => validateItemConditions(table, { equipment: equipment(), aliases: aliases(), pages: saved, equipmentSets });
    const quotesOf = (id, items = itemConditions.rows[id - 1].items) => items.map((page) => ({ page, quote: `It is only stronger against ${said[id]}.` }));
    const SALVES = ['Salve amulet', 'Salve amulet (e)', 'Salve amulet(i)', 'Salve amulet(ei)'];
    // The shipped table with the quotes of the made-up pages on every row that asks for them, and
    // one row changed, so that a test shows one fault.
    const proven = (id, change) => ({
      ...itemConditions,
      rows: itemConditions.rows.map((row) => {
        const quoted = Object.hasOwn(subject, row.id) ? { ...row, evidence: quotesOf(row.id) } : row;
        return row.id === id ? { ...quoted, ...change } : quoted;
      }),
    });

    it('item conditions: the Salve row needs evidence once item pages are at hand', () => {
      // Row 3 is validated and hangs on the monster: with the pages it is asked for a quote of each.
      expect(pages().size).toBe(4 + 6 + 19);
      expect(withPages(proven(3, { evidence: [] }))).toEqual(SALVES.map((name) => `row 3: no evidence for "${name}"`));
      expect(withPages(proven(3, {}))).toEqual([]);
      // Without the pages nothing can be held against them.
      expect(check.conditions(itemConditions)).toEqual([]);
      expect(validateItemConditions(itemConditions, { equipment: equipment(), aliases: aliases(), pages: null, equipmentSets })).toEqual([]);
    });

    it('item conditions: no row is validated without evidence its page holds', () => {
      // A quote the page holds, whatever the page's markup, its case and its spaces.
      expect(withPages(proven(13, { validated: true, evidence: quotesOf(13) }))).toEqual([]);
      const loose = [{ page: 'Barronite mace', quote: '  it is ONLY stronger   against golems. ' }];
      expect(withPages(proven(13, { validated: true, evidence: loose }))).toEqual([]);

      // A quote that is not there.
      const other = [{ page: 'Barronite mace', quote: 'It is only stronger against rats.' }];
      expect(withPages(proven(13, { validated: true, evidence: other }))).toEqual(['row 13: the page "Barronite mace" does not hold the quote given for it']);
      // A page that is not saved proves nothing.
      const unsaved = new Map([...pages()].filter(([title]) => title !== 'Barronite mace'));
      expect(withPages(proven(13, { validated: true, evidence: quotesOf(13) }), unsaved)).toEqual(['row 13: the page "Barronite mace" is not saved']);
      // An item of the row without evidence.
      expect(withPages(proven(9, { validated: true, evidence: quotesOf(9).slice(0, 2) }))).toEqual(['row 9: no evidence for "Dragon hunter wand"']);
      // A row marked false that every page proves: the flag is stale.
      const unproven = { validated: false, effect: null };
      expect(withPages(proven(9, unproven))).toEqual(['row 9: every item page holds its quote, so the row must say validated: true']);
      expect(withPages(proven(8, unproven))).toEqual(['row 8: every item page holds its quote, so the row must say validated: true']);
      // Proven in part it stays as it is.
      expect(withPages(proven(9, { ...unproven, evidence: quotesOf(9).slice(0, 2) }))).toEqual([]);
      expect(withPages(proven(9, { ...unproven, evidence: [...quotesOf(9).slice(0, 2), { page: 'Dragon hunter wand', quote: 'It is only stronger against rats.' }] }))).toEqual([]);

      // A row that hangs neither on the monster nor on the place is asked for nothing.
      expect(withPages(proven(1, {}))).toEqual([]);
      // With pages: null nothing of this is checked.
      for (const change of [{ validated: true, evidence: other }, { validated: true, evidence: [] }, { validated: false, effect: null, evidence: quotesOf(13) }]) {
        expect(check.conditions(conditionRow(13, change))).toEqual([]);
      }
      expect(check.conditions(conditionRow(3, { evidence: undefined }))).toEqual([]);
    });
  });
});

describe('validateItemEquivalents', () => {
  const row = (change) => ({ name: 'Bow of Faerdhinen', also: ['Bow of Faerdhinen (c)'], note: 'The same bow.', source: SOURCE, ...change });
  const tableOf = (...rows) => ({ generatedAt: '2026-10-13', rows });

  it('accepts a row that names an item, the items that count as it, why, and a source', () => {
    expect(check.equivalents(tableOf(row()))).toEqual([]);
    expect(check.equivalents(tableOf(row({ source: [SOURCE, `${WIKI}Other_page`] })))).toEqual([]);
  });

  it('takes the item pages that count as an item without an equipment row', () => {
    const crystal = { name: 'Eternal teleport crystal', also: undefined, items: ['Teleport crystal'] };
    const checked = (change) => validateItemEquivalents(tableOf(row({ ...crystal, ...change })), { equipment: equipment(), index: index() });

    expect(checked({})).toEqual([]);
    expect(checked({ items: ['Teleport cristal'] })).toEqual(['row "Eternal teleport crystal": "Teleport cristal" is no item page']);
    expect(checked({ items: [] })).toEqual(['row "Eternal teleport crystal": items must be a list of item pages']);
    // What has an equipment row counts as another by `also`.
    expect(checked({ name: 'Bow of Faerdhinen' })).toEqual(['row "Bow of Faerdhinen": items is for an item without an equipment row, and stands alone']);
    expect(checked({ also: ['Dragon scimitar'] })).toEqual(['row "Eternal teleport crystal": items is for an item without an equipment row, and stands alone']);
  });

  it('reports a name or an equivalent without an equipment row, and an equivalent of another slot', () => {
    expect(check.equivalents(tableOf(row({ name: 'Bow of Faerdhinnen' })))).toEqual(['row "Bow of Faerdhinnen": "Bow of Faerdhinnen" has no equipment row']);
    expect(check.equivalents(tableOf(row({ also: ['Bow of Faerdhinen (corrupted)'] })))).toEqual([
      'row "Bow of Faerdhinen": "Bow of Faerdhinen (corrupted)" has no equipment row',
    ]);
    expect(check.equivalents(tableOf(row({ also: ['Crystal helm'] })))).toEqual([
      'row "Bow of Faerdhinen": "Crystal helm" is worn in the head slot, not in weapon',
    ]);
  });

  it('reports a row that names itself, an equivalent twice, a name twice and a malformed row', () => {
    expect(check.equivalents(tableOf(row({ also: ['Bow of Faerdhinen'] })))).toEqual(['row "Bow of Faerdhinen": lists itself as an equivalent']);
    expect(check.equivalents(tableOf(row({ also: ['Bow of Faerdhinen (c)', 'Bow of Faerdhinen (c)'] })))).toEqual([
      'row "Bow of Faerdhinen": names "Bow of Faerdhinen (c)" twice',
    ]);
    expect(check.equivalents(tableOf(row(), row()))).toEqual(['row "Bow of Faerdhinen": the name is used twice']);
    expect(check.equivalents(tableOf(row({ also: [] })))).toEqual(['row "Bow of Faerdhinen": also must be a list of equipment names']);
    expect(check.equivalents(tableOf(row({ note: '' })))).toEqual(['row "Bow of Faerdhinen": the note must be one sentence that ends with a full stop']);
    expect(check.equivalents(tableOf(row({ source: 'the wiki' })))).toEqual(['row "Bow of Faerdhinen": the source is not a page of oldschool.runescape.wiki']);
    expect(check.equivalents(tableOf(null))).toEqual(['row at position 1: needs a name']);
    expect(check.equivalents({ generatedAt: '2026-10-13', rows: null })).toEqual(['rows must be a list']);
    expect(check.equivalents(null)).toEqual(['the table is not an object']);
  });

  it('takes a row for one item under several names only where the bonuses are equal, and a name in one such row', () => {
    const cape = (change) => row({ name: 'Infernal cape', also: ['Infernal max cape'], same: true, ...change });
    expect(check.equivalents(tableOf(cape()))).toEqual([]);
    expect(check.equivalents(tableOf(cape({ same: false })))).toEqual(['row "Infernal cape": same must be true or left out']);
    expect(check.equivalents(tableOf(cape({ also: ['Fire max cape'] })))).toEqual([
      'row "Infernal cape": "Fire max cape" does not have the bonuses of "Infernal cape", so they are not the same item',
    ]);
    // An upgrade counts as the item without being the same.
    expect(check.equivalents(tableOf(cape({ also: ['Fire max cape'], same: undefined })))).toEqual([]);
    expect(check.equivalents(tableOf(cape(), cape({ name: 'Infernal max cape', also: ['Infernal cape'] })))).toEqual([
      'row "Infernal max cape": "Infernal max cape" is the same item as "Infernal cape" already',
      'row "Infernal max cape": "Infernal cape" is the same item as "Infernal cape" already',
    ]);
    // Nor what a group takes for one item.
    expect(check.equivalents(tableOf(cape({ name: 'Imbued Guthix cape', also: ['Imbued Guthix max cape'] })))).toEqual([
      'row "Imbued Guthix cape": "Imbued Guthix cape" is the same item as "God capes#Imbuing" already',
      'row "Imbued Guthix cape": "Imbued Guthix max cape" is the same item as "God capes#Imbuing" already',
    ]);
  });

  it('reports a name that is a spelling of a group: the group would answer for it', () => {
    const groupTable = groupsOf({ names: ['Bow of Faerdhinen', 'Bowfa'], members: ['Bow of Faerdhinen'], source: SOURCE });

    expect(check.equivalents(tableOf(row()), groupTable)).toEqual([
      'row "Bow of Faerdhinen": the name is a spelling of the group "Bow of Faerdhinen", which answers for it',
    ]);
    // Without a group table nothing is checked there.
    expect(validateItemEquivalents(tableOf(row()), { equipment: equipment() })).toEqual([]);
  });
});

describe('validateVariantRules', () => {
  const rule = (change) => ({ ...variantRules, requires: [{ ...variantRules.requires[0], ...change }] });

  it('wants words that are non-empty and lower case', () => {
    expect(check.rules({ ...variantRules, specialWords: ['diary', 'GM', ''] })).toEqual([
      'specialWords: "GM" is not a lower-case word',
      'specialWords: "" is not a lower-case word',
    ]);
    expect(check.rules({ ...variantRules, specialWords: 'diary' })).toEqual(['specialWords must be a list of words']);
    expect(check.rules(rule({ words: ['Barrage'] }))).toEqual(['rule 1: "Barrage" is not a lower-case word']);
    expect(check.rules(rule({ words: [] }))).toEqual(['rule 1: words must be a list of words']);
  });

  it('lets a disabled rule name a quest the list lacks', () => {
    const unknown = { requires: { t: 'quest', quest: 'Desert Treasure 1', state: 'completed' } };

    expect(check.rules(rule({ ...unknown, enabled: false }))).toEqual([]);
    expect(check.rules(rule({ ...unknown, enabled: 'no' }))).toEqual(['rule 1: enabled must be true or false']);
    // Without a quest list nothing says the quest exists.
    expect(validateVariantRules(variantRules, { questNames: null })).toEqual([
      'rule 1: the quest "Desert Treasure I" is not in the quest list, so the rule must be disabled',
    ]);
  });

  it('wants a page, a label, a reason and a source of every table it calls modest', () => {
    const [table] = variantRules.modest;
    const modest = (change) => check.rules({ ...variantRules, modest: [{ ...table, ...change }] });
    expect(modest({})).toEqual([]);
    expect(modest({ page: '' })).toEqual(['modest table 1: needs a page, a label and a reason that ends with a full stop']);
    expect(modest({ label: null })).toEqual(['modest table 1: needs a page, a label and a reason that ends with a full stop']);
    expect(modest({ reason: 'It is modest' })).toEqual(['modest table 1: needs a page, a label and a reason that ends with a full stop']);
    expect(modest({ source: 'the wiki' })).toEqual(['modest table 1: the source is not a page of oldschool.runescape.wiki']);
    expect(check.rules({ ...variantRules, modest: [null] })).toEqual(['modest table 1: is not an object']);
    expect(check.rules({ ...variantRules, modest: [table, table] })).toEqual([`modest table 2: "${table.label}" of ${table.page} stands twice`]);
    expect(check.rules({ ...variantRules, modest: undefined })).toEqual(['modest must be a list of tables']);
    // The tables it closes are held to the same, and no table is both.
    expect(check.rules({ ...variantRules, closed: undefined })).toEqual(['closed must be a list of tables']);
    expect(check.rules({ ...variantRules, closed: [{ ...table, page: 'Vorkath/Strategies', source: 'the wiki' }] })).toEqual(['closed table 1: the source is not a page of oldschool.runescape.wiki']);
    expect(check.rules({ ...variantRules, closed: [table] })).toEqual([`closed table 1: "${table.label}" of ${table.page} is called modest too`]);
  });

  it('wants a requirement and a source on every rule', () => {
    expect(check.rules(rule({ requires: null }))).toEqual(['rule 1: requires must be a requirement']);
    expect(check.rules(rule({ requires: { t: 'quest' } }))).toEqual(['rule 1: a quest requirement names its quest']);
    expect(check.rules(rule({ requires: { t: 'skill', skill: 'magic', level: 70 } }))).toEqual([]);
    expect(check.rules(rule({ source: 'the wiki' }))).toEqual(['rule 1: the source is not a page of oldschool.runescape.wiki']);
    expect(check.rules({ ...variantRules, requires: undefined })).toEqual(['requires must be a list of rules']);
  });
});

describe('validatePoweredStaffOrder', () => {
  it('reports a name without an equipment row and a name that stands twice', () => {
    // The item page is "Trident of the seas"; equipment.json writes "Trident of the Seas".
    expect(check.staves({ ...poweredStaffOrder, order: [['Trident of the seas']] })).toEqual(['"Trident of the seas" has no equipment row']);
    expect(check.staves({ ...poweredStaffOrder, wildernessFirst: ["Thammaron's sceptre", 'Warped sceptre'] })).toEqual([
      '"Warped sceptre" stands in the order twice',
    ]);
  });

  it('wants ranks of names, a list of Wilderness staves and a source', () => {
    const noRanks = ['order must be a list of ranks, each a list of equipment names'];

    expect(check.staves({ ...poweredStaffOrder, order: ["Tumeken's shadow"] })).toEqual(noRanks);
    expect(check.staves({ ...poweredStaffOrder, order: [] })).toEqual(noRanks);
    expect(check.staves({ ...poweredStaffOrder, wildernessFirst: undefined })).toEqual(['wildernessFirst must be a list of equipment names']);
    expect(check.staves({ ...poweredStaffOrder, wildernessFirst: [] })).toEqual([]);
    expect(check.staves({ ...poweredStaffOrder, source: undefined })).toEqual(['the source is not a page of oldschool.runescape.wiki']);
  });
});

describe('validateConsumableClasses', () => {
  const withClasses = (change) => ({ ...consumableClasses, ...change });
  const food = classOf('food');

  it('wants class ids that are unique', () => {
    const withOneMore = (entry) => check.classes(withClasses({ classes: [...consumableClasses.classes, entry] }));

    expect(withOneMore({ ...food })).toEqual(['class "food": the id is used twice']);
    expect(withOneMore({ ...food, id: '' })).toEqual(['class 11: needs an id and a text']);
    expect(withOneMore({ ...food, id: 'snacks', text: '' })).toEqual(['class 11: needs an id and a text']);
    // The noun stands behind "the best": it carries no article.
    for (const noun of [undefined, '', 'a snack', 'an apple', 'any good food', 'the food', 'Any food']) {
      expect(withOneMore({ ...food, id: 'snacks', noun }), String(noun)).toEqual(['class "snacks": the noun must be text without an article']);
    }
    expect(withOneMore({ ...food, id: 'snacks', noun: 'antifire potion' })).toEqual([]);
    expect(check.classes(withClasses({ classes: {} }))[0]).toBe('classes must be a list');
  });

  it('wants members that name item pages', () => {
    const members = (value) => check.classes(withClasses({ classes: [{ ...food, members: value }, ...consumableClasses.classes.slice(1)] }));
    const problem = ['class "food": members must be a list of { pages }, with all: true where every page is needed'];

    expect(members([{ pages: ['Shark'] }])).toEqual([]);
    expect(members([])).toEqual(problem);
    expect(members([{ pages: [] }])).toEqual(problem);
    expect(members(['Shark'])).toEqual(problem);
    expect(members([{ pages: ['Shark'], all: false }])).toEqual(problem);
    // A dose is an item name, not a page.
    expect(index().idsOfName('Prayer potion(4)')).not.toEqual([]);
    expect(members([{ pages: ['Prayer potion(4)'] }])).toEqual(['class "food": no item page "Prayer potion(4)"']);
  });

  it('wants what is offered after the members and what counts for the class to be item pages of its own', () => {
    const [named] = food.members[0].pages;
    const extra = (change) => check.classes(withClasses({ classes: consumableClasses.classes.map((entry) => (entry.id === 'food' ? { ...entry, also: undefined, counts: undefined, ...change } : entry)) }));

    expect(extra({})).toEqual([]);
    expect(extra({ also: ['Tuna'], counts: ['Blighted karambwan'] })).toEqual([]);
    for (const list of ['also', 'counts']) {
      expect(extra({ [list]: 'Tuna' }), list).toEqual([expect.stringContaining('must be a list of pages')]);
      expect(extra({ [list]: ['Tunna'] }), list).toEqual([`class "food": no item page "Tunna" (${list})`]);
      expect(extra({ [list]: [named] }), list).toEqual([`class "food": "${named}" is a member and stands in ${list} as well`]);
    }
    expect(extra({ also: ['Tuna'], counts: ['Tuna'] })).toEqual(['class "food": "Tuna" stands in also and in counts']);
  });

  it('what a raid gives out is never offered, and nothing is offered twice by a class', () => {
    // What a raid gives out, or one boss alone, is in no bank: never offered, whatever list it is on.
    const offered = consumableClasses.classes.flatMap((entry) => [...entry.members.flatMap((member) => member.pages), ...(entry.also ?? [])]);
    for (const page of ['Moonlight potion', 'Cooked moss lizard', 'Snowy knight (item)']) expect(offered, page).not.toContain(page);
    for (const entry of consumableClasses.classes) {
      // A page of a member of two (Super attack with Super strength) may stand among the rest by itself.
      const own = [...entry.members.filter((member) => member.all !== true).flatMap((member) => member.pages), ...(entry.also ?? [])];
      expect(own.filter((page, i) => own.indexOf(page) !== i), entry.id).toEqual([]);
    }
  });

  it('wants placeholders and fallbacks that point at classes', () => {
    expect(check.classes(withClasses({ placeholders: { 'Cheap food': 'snacks' } }))).toEqual(['placeholder "Cheap food": "snacks" is no class']);
    expect(check.classes(withClasses({ placeholders: null }))).toEqual(['placeholders must map a wiki template to a class']);
    expect(check.classes(withClasses({ fallbacks: [{ from: 'antidote', to: 'antipoison' }] }))).toEqual([
      'fallback antidote → antipoison: "antidote" is no class',
    ]);
    expect(check.classes(withClasses({ fallbacks: [{ from: 'antifire' }] }))).toEqual(['fallback 1: needs from and to']);
    expect(check.classes(withClasses({ fallbacks: null }))).toEqual(['fallbacks must be a list']);
  });

  it('wants onlyMembers and enough to be pages of the class the fallback leads to', () => {
    const fallback = (change) => check.classes(withClasses({ fallbacks: [{ from: 'antivenom', to: 'antipoison', ...change }] }));

    expect(fallback({ onlyMembers: ['Antidote++', 'Sanfew serum'] })).toEqual([]);
    expect(fallback({ onlyMembers: ['Anti-venom'] })).toEqual(['fallback antivenom → antipoison: "Anti-venom" is no page of the class antipoison']);
    expect(fallback({ onlyMembers: [] })).toEqual(['fallback antivenom → antipoison: onlyMembers must be a list of pages']);
    expect(fallback({ enough: ['Anti-venom'] })).toEqual(['fallback antivenom → antipoison: "Anti-venom" is no page of the class antipoison']);
    expect(fallback({ enough: 'Antidote++' })).toEqual(['fallback antivenom → antipoison: enough must be a list of pages']);
  });

  it('wants a warning to be a code of the reason catalogue', () => {
    const fallback = (warn) => check.classes(withClasses({ fallbacks: [{ from: 'superAntifire', to: 'antifire', warn }] }));

    expect(fallback('INV_NEEDS_SHIELD')).toEqual([]);
    expect(fallback('INV_NEEDS_A_SHIELD')).toEqual(['fallback superAntifire → antifire: "INV_NEEDS_A_SHIELD" is no reason code']);
  });

  it('wants a blighted prefix', () => {
    expect(check.classes(withClasses({ blightedPrefix: '' }))).toEqual(['blightedPrefix must be text']);
    expect(check.classes(withClasses({ blightedPrefix: undefined }))).toEqual(['blightedPrefix must be text']);
  });
});

describe('validateItemSets', () => {
  it('checks the shape of every row, whether the slice holds its set or not', () => {
    expect(check.sets(setsOf({ set: 'Bronze set (lg)', pieces: [] }))).toEqual(['set 1: needs a set name and a list of piece names']);
    expect(check.sets(setsOf({ pieces: ['Bronze platelegs'] }))).toEqual(['set 1: needs a set name and a list of piece names']);
    expect(check.sets(setsOf({ set: 'Bronze set (lg)', pieces: ['Bronze platelegs', 'Bronze set (lg)'] }))).toEqual([
      'set "Bronze set (lg)": lists itself as a piece',
    ]);
    expect(check.sets(setsOf(itemSets.sets[0], itemSets.sets[0]))).toEqual([`set "${itemSets.sets[0].set}": listed twice`]);
    expect(check.sets({ ...itemSets, sets: undefined })).toEqual(['sets must be a list']);
  });

  it('wants a date and a source on the table', () => {
    expect(check.sets({ ...itemSets, generatedAt: undefined })).toEqual(['generatedAt is not a date (YYYY-MM-DD)']);
    expect(check.sets({ ...itemSets, source: 'Item set' })).toEqual(['the source is not a page of oldschool.runescape.wiki']);
  });

  it('takes a piece that is a dose by its item name, as resolveItemSets does', () => {
    expect(check.sets(setsOf({ set: 'Super potion set', pieces: ['Super attack(4)', 'Super strength(4)', 'Super defence(4)'] }), true)).toEqual([]);
    expect(check.sets(setsOf({ set: 'Super potion set', pieces: ['Super attack(5)'] }), true)).toEqual([
      'set "Super potion set": the piece "Super attack(5)" resolves to no item',
    ]);
  });
});

describe('validate-curated', () => {
  const data = () => ({ equipment: equipment(), aliases: aliases(), questNames: questNames(), index: index() });

  it('runs the thirteen validators and says which file a problem is in', () => {
    expect(curatedProblems(tables, data(), { complete: false })).toEqual([]);

    const broken = {
      ...tables,
      wikiGroups: groupsOf({ names: ['God blessing'], members: ['Ancient blesing'], source: SOURCE }),
      poweredStaffOrder: { ...poweredStaffOrder, order: [['Ancient staff']] },
      itemEquivalents: { ...itemEquivalents, rows: [{ name: 'Abyssal whip', also: ['Abyssal wip'], note: 'A slip.', source: SOURCE }] },
    };
    expect(curatedProblems(broken, data(), { complete: false })).toEqual([
      'wiki-groups.json: group "God blessing": member "Ancient blesing" has no equipment row',
      'item-equivalents.json: row "Abyssal whip": "Abyssal wip" has no equipment row',
      'powered-staff-order.json: "Ancient staff" is not a Powered Staff (its category is Staff)',
    ]);
  });

  it('holds the names the order of the lists sets apart to the equipment', () => {
    const rows = [...ONE_ELEMENT_ITEMS, ...Object.values(GOD_ITEMS).flat(), ...Object.values(WORN_AT).flat()].map((name) => ({ name }));
    expect(orderExceptionProblems(rows, tables.bossKeys)).toEqual([]);
    expect(orderExceptionProblems(rows.slice(1, -1), { rows: [] })).toEqual([
      'order-exceptions.js: "Tome of Fire" has no equipment row',
      'order-exceptions.js: "Bloodbark legs" has no equipment row',
      ...[...Object.keys(GODS_AT), ...Object.keys(WORN_AT)].map((key) => `order-exceptions.js: "${key}" is no boss key`),
    ]);
  });

  it('holds the lesser forms to the equipment', () => {
    const rows = LESSER_FORMS.flatMap(({ of, form }) => [{ name: of }, { name: form }]);
    expect(lesserFormProblems(rows)).toEqual([]);
    expect(lesserFormProblems(rows.filter(({ name }) => name !== 'Black mask'))).toEqual(['lesser-forms.js: "Black mask" has no equipment row']);
  });

  it.each(['modest', 'closed'])('holds the tables the rules call %s to the saved pages', (list) => {
    const [{ page, label }] = variantRules[list];
    const rules = { [list]: [{ page, label }] };
    const pageWith = (...labels) => (title) => (title === page ? { variants: labels.map((each) => ({ kind: 'table', label: each })) } : null);
    expect(ruledTableProblems(rules, pageWith('Ranged', label))).toEqual([]);
    // The wiki gave the table another name, or the page is not among the saved ones.
    expect(ruledTableProblems(rules, pageWith('Ranged'))).toEqual([`variant-rules.json: no gear table of "${page}" is called "${label}"`]);
    expect(ruledTableProblems(rules, () => null)).toEqual([`variant-rules.json: no gear table of "${page}" is called "${label}"`]);
  });

  it('asks for every set to resolve unless told otherwise', () => {
    // The fixture slices hold two of the 132 sets, so the full check finds 130 that do not resolve.
    expect(curatedProblems(tables, data())).toHaveLength(130);
    expect(curatedProblems(tables, data())[0]).toMatch(/^item-sets\.json: set ".*": no item has this name$/);
  });

  it('holds the condition rows against the saved item pages once they are there', () => {
    // loadSaved() hands the pages over as they were fetched; the validator reads their text.
    const saved = new Map([['Salve amulet', { title: 'Salve amulet', revid: 7, timestamp: '2026-10-14T08:00:00Z', content: "A '''Salve amulet'''." }]]);
    expect(pageTexts(saved)).toEqual(new Map([['Salve amulet', "A '''Salve amulet'''."]]));
    expect(pageTexts(null)).toBeNull();

    // No pages: nothing is asked. With pages every validated row that hangs on the monster or the
    // place must prove its rule: here the one page saved holds none of the quotes, and every other
    // page is not saved.
    expect(curatedProblems(tables, { ...data(), itemPages: null }, { complete: false })).toEqual([]);
    const problems = curatedProblems(tables, { ...data(), itemPages: pageTexts(saved) }, { complete: false });
    expect(problems.slice(0, 4)).toEqual([
      'item-conditions.json: row 3: the page "Salve amulet" does not hold the quote given for it',
      'item-conditions.json: row 3: the page "Salve amulet (e)" is not saved',
      'item-conditions.json: row 3: the page "Salve amulet(i)" is not saved',
      'item-conditions.json: row 3: the page "Salve amulet(ei)" is not saved',
    ]);
    // 4 Salve amulets, 6 Wilderness weapons and the 19 weapons of rows 9 to 14.
    expect(problems).toHaveLength(29);
  });

  it('holds the skilling table to the saved pages, the quests and the gear pages once they are there, and says when they are not saved', () => {
    // The pages of five answers as one map; a title the answers of stage 3b part 2 hold is read from them.
    const page = (title, content) => [title, { title, revid: 1, timestamp: '2026-12-12T00:00:00Z', content }];
    const saved = {
      leadPages: new Map([page('Axe', 'the lead'), page('Saw', 'a saw')]), travelPageTexts: new Map([page('Abyss', 'the Abyss')]),
      pages: new Map([page('Forestry/Strategies', 'the gear page')]), sourcePages: new Map([page('Axe', 'the docs page')]), skillingPages: new Map([page('Saw', 'the whole saw')]),
    };
    expect(skillingPagesOf(saved)).toEqual(new Map([['Axe', 'the docs page'], ['Saw', 'the whole saw'], ['Abyss', 'the Abyss'], ['Forestry/Strategies', 'the gear page']]));
    expect(skillingPagesOf({ ...saved, skillingPages: null })).toBeNull();

    // Two of its entries on the fixture pages: the places of the gear pages whose quotes stand there.
    const pages = new Map([...toolPages(), ...SKILLING_GOLDEN.map((title) => [title, skillingRawPage(title).content])]);
    const problems = curatedProblems(tables, { ...data(), skillingPages: pages, gearPages: [...SKILLING_GOLDEN] }, { complete: false });
    // The cut page of the Prayer guide is an earlier revision than the answer the table was read from: its table has
    // one kind of bones less. That of the Hunter guide, an earlier one too, does not name the level of the box traps.
    expect(problems.filter((problem) => !/ is not saved$/.test(problem))).toEqual([
      'skilling.json: skill "hunter": the page "Hunter training" does not hold the quote given for it',
      'skilling.json: place "skilling:chaos-temple": goods: the table of the page does not list Strykewyrm bones',
    ]);
    const short = { ...tables, skilling: { ...tables.skilling, places: tables.skilling.places.map((place) => (place.id === 'skilling:blast-mine' ? { ...place, evidence: [{ page: place.page, quote: 'level 43 Mining' }] } : place)) } };
    expect(curatedProblems(short, { ...data(), skillingPages: pages, gearPages: ['Blast mine/Strategies'] }, { complete: false }).filter((problem) => problem.includes('blast-mine'))).toEqual([
      'skilling.json: place "skilling:blast-mine": the page "Blast mine/Strategies" does not hold the quote given for it',
    ]);
    expect(curatedProblems(short, { ...data(), gearPages: ['Vorkath/Strategies'] }, { complete: false })).toHaveLength(19);

    // The lines of the script: the counts beside those of the pages, and what has no figure.
    const lines = skillingLines(tables.skilling, pages);
    expect(lines).toEqual([
      'skilling: 23 axes (the page lists 23), 17 pickaxes (the page lists 17), 5 harpoons, 17 skills, 12 outfits, 19 places',
      'skilling without a figure: Attack level of Harpoon; '
        + 'speed of Blessed axe, Gilded axe, 3rd Age axe, 3rd Age felling axe; requirement of Tangleroot, Chaos Temple altar, Forestry',
    ]);
    expect(skillingLines({}, null)).toEqual(['skilling: 0 axes, 0 pickaxes, 0 harpoons, 0 skills, 0 outfits, 0 places', 'skilling: the pages are not saved']);
  });

  it('holds the wear requirements to the saved item pages, names the items without a row, and says when the pages are not saved', () => {
    // The lead sections of the candidates win a title that an answer saved before holds as well.
    const page = (title, content) => [title, { title, revid: 1, timestamp: '2026-12-12T00:00:00Z', content }];
    const saved = {
      leadPages: new Map([page('Test whip', 'an old lead'), page('Test cape', 'a cape')]), milestoneLeads: new Map([page('Test cape', 'the later lead')]),
      skillingPages: new Map([page('Test harpoon', 'a harpoon')]), upgradeLeads: new Map([page('Test whip', 'It requires {{SCP|Attack|70|link=yes}} to [[wield]].')]),
    };
    const pages = wearPagesOf(saved);
    expect([...pages].map(([title, { content }]) => [title, content])).toEqual([
      ['Test whip', 'It requires {{SCP|Attack|70|link=yes}} to [[wield]].'], ['Test cape', 'the later lead'], ['Test harpoon', 'a harpoon'],
    ]);
    expect(wearPagesOf({ ...saved, upgradeLeads: null })).toBeNull();

    // The sentence is held to the page as a person reads it: the level stands in a template there.
    const row = (name, fields) => ({ names: [name], requires: null, page: name, sentence: null, says: 'nothing', reviewed: true, ...fields });
    const whip = row('Test whip', { requires: { t: 'skill', skill: 'attack', level: 70 }, sentence: 'It requires 70 Attack to wield.', says: 'requirement' });
    const wear = (...rows) => ({ ...tables, wearRequirements: { generatedAt: '2026-12-12', about: 'Two rows.', rows } });
    const of = (problems) => problems.filter((problem) => problem.startsWith('wear-requirements.json'));
    expect(of(curatedProblems(wear(whip, row('Test cape')), { ...data(), wearPages: pageTexts(pages) }, { complete: false }))).toEqual([]);
    expect(of(curatedProblems(wear({ ...whip, sentence: 'It requires 70 Attack to wear.' }, row('Test hat')), { ...data(), wearPages: pageTexts(pages) }, { complete: false }))).toEqual([
      'wear-requirements.json: row "Test whip": the page "Test whip" does not hold its sentence',
      'wear-requirements.json: row "Test hat": its page "Test hat" is not saved',
    ]);
    // The names are held to the index only with the pages, as those of the milestones are.
    expect(of(curatedProblems(wear(whip), data()))).toEqual([]);
    expect(of(curatedProblems(wear(whip), { ...data(), wearPages: pageTexts(pages) }))).toEqual(['wear-requirements.json: row "Test whip": no item of the item index is called "Test whip"']);

    // An item that was asked for has a row, and a page that is called silent holds no sentence the script reads.
    const { rows } = wear(whip, row('Test cape')).wearRequirements;
    const texts = pageTexts(pages);
    expect(wearGaps({ rows }, { pages: texts, titles: ['Test whip', 'Test cape'] })).toEqual([]);
    expect(wearGaps({ rows: [row('Test whip')] }, { pages: texts, titles: ['Test whip', 'Test cape'] })).toEqual([
      'wear-requirements.json: "Test cape" of upgrade-pages.json has no row',
      'wear-requirements.json: row "Test whip" says nothing, and its page says: "It requires 70 Attack to wield."',
    ]);
    expect(wearGaps({ rows: [row('Test whip')] }, { pages: null, titles: ['Test whip'] })).toEqual([]);
    // A row that quotes the title the wiki answered with, or the page of the item's set, holds the item by its name.
    expect(wearGaps({ rows: [row('Test sword', { page: 'Test shortsword' })] }, { pages: texts, titles: ['Test sword'] })).toEqual([]);

    expect(wearLines(tables.wearRequirements, pages)).toEqual(['wear requirements: 397 rows of 395 pages with 398 names; 335 ask for a level, 32 for a quest, 16 say that nothing is needed, 39 do not speak of it']);
    expect(wearLines({ rows: [whip, row('Test cape', { reviewed: false })] }, null)).toEqual([
      'wear requirements: 2 rows of 2 pages with 2 names; 1 ask for a level, 0 for a quest, 0 say that nothing is needed, 1 do not speak of it',
      'wear requirements not reviewed: Test cape',
      'wear requirements: the pages are not saved',
    ]);
  });

  it('validate-curated: holds the sets table to the set pages once they are there, and says when they are not saved', () => {
    expect(curatedProblems(tables, { ...data(), setPages: setPages() }, { complete: false })).toEqual([]);
    const { obsidian } = tables.equipmentSets.sets;
    const changed = { ...tables, equipmentSets: { ...tables.equipmentSets, sets: { ...tables.equipmentSets.sets, obsidian: { ...obsidian, evidence: [{ page: 'Obsidian armour', quote: 'a 12% bonus' }] } } } };
    expect(curatedProblems(changed, { ...data(), setPages: setPages() }, { complete: false })).toEqual([
      'equipment-sets.json: set "obsidian": the figure "10%" of an effect line is in no quote',
      'equipment-sets.json: set "obsidian": the page "Obsidian armour" does not hold the quote given for it',
      'equipment-sets.json: set "obsidian": a quote does not hold, so the set cannot say validated: true',
    ]);
    // Without the pages the quotes are held to nothing, the figures still to the quotes, and a line says so.
    expect(curatedProblems(changed, data(), { complete: false })).toEqual(['equipment-sets.json: set "obsidian": the figure "10%" of an effect line is in no quote', 'equipment-sets.json: set "obsidian": an effect line has a figure in no quote, so the set cannot say validated: true']);
    expect(setPagesLine(null)).toBe('equipment sets: the pages are not saved');
    expect(setPagesLine(setPages())).toBeNull();

    // loadSaved() hands the pages the table may quote over in three places: the set pages of R1 and
    // of the Wilderness design, the docs pages of 3a (Slayer equipment) and the gear pages (Lizardman
    // shaman/Strategies). The set pages come last, so they win a title two of them hold.
    const page = (title, content) => ({ title, revid: null, timestamp: null, content });
    const saved = {
      pages: new Map([['Lizardman shaman/Strategies', page('Lizardman shaman/Strategies', 'acid')]]),
      sourcePages: new Map([['Slayer equipment', page('Slayer equipment', 'shayzien')], ['Obsidian armour', page('Obsidian armour', 'old')]]),
      setPages: new Map([['Obsidian armour', page('Obsidian armour', 'set bonus')]]),
    };
    expect([...setQuotePages(saved)].map(([title, each]) => [title, each.content])).toEqual([
      ['Lizardman shaman/Strategies', 'acid'], ['Slayer equipment', 'shayzien'], ['Obsidian armour', 'set bonus'],
    ]);
    expect(setQuotePages({ ...saved, setPages: null })).toBeNull();
  });

  it('holds the death table to its three pages, and says when they are not saved', () => {
    // The fixture slices hold every name of the table, so the complete check finds none missing.
    expect(curatedProblems(tables, { ...data(), deathPages: deathPages() }, { complete: false })).toEqual([]);
    expect(curatedProblems(tables, { ...data(), deathPages: deathPages() }).filter((problem) => problem.startsWith('death-items.json'))).toEqual([]);
    const changed = { ...tables, deathItems: { ...tables.deathItems, rows: tables.deathItems.rows.map((row) => (row.items[0] === 'Fire cape' ? { ...row, repair: 1 } : row)) } };
    expect(curatedProblems(changed, { ...data(), deathPages: deathPages() }, { complete: false })).toEqual([
      'death-items.json: broken row "Fire cape": the repair is 1, the page "(broken)" gives 150000',
    ]);
    // Without the pages nothing is held to them, and a line of its own says so.
    expect(curatedProblems(changed, data(), { complete: false })).toEqual([]);
    expect(deathPagesLine(null)).toBe('death items: the pages are not saved');
    expect(deathPagesLine(deathPages())).toBeNull();

    // loadSaved() hands the Wilderness design's pages over as they were saved; the three are taken.
    const page = (title) => [title, { title, revid: 1, timestamp: '2026-10-13T08:00:00Z', content: `Text of ${title}.` }];
    expect(deathPageTexts(new Map([page('(l)'), page('Wilderness'), page('(broken)'), page('Perdu')]))).toEqual(new Map([
      ['(broken)', 'Text of (broken).'],
      ['(l)', 'Text of (l).'],
      ['Perdu', 'Text of Perdu.'],
    ]));
    // A page the folder lacks is left out, and the validator names it.
    expect(deathPageTexts(new Map([page('Perdu')]))).toEqual(new Map([['Perdu', 'Text of Perdu.']]));
    expect(deathPageTexts(null)).toBeNull();
  });

  it('holds the quest names to the enum, the bucket and the list, and says when they are not saved', () => {
    // The fixtures: the enum whole, a slice of the bucket and of the list, so not complete.
    const quests = {
      questEnum: { commit: questEnum().commit, names: questEnum().names },
      questPages: questPagesOf(questRows()),
      questListPages: questListPagesOf(questListHtml()),
    };
    // 151 rows on 141 pages; the list's 151 rows (14 free-to-play, 118 members', 19 miniquests).
    expect(quests.questPages).toHaveLength(141);
    expect(quests.questListPages).toHaveLength(151);
    expect(curatedProblems(tables, { ...data(), ...quests }, { complete: false })).toEqual([]);
    const renamed = { ...tables, questNames: { ...tables.questNames, rows: tables.questNames.rows.map((row) => (row.page === 'Vale Totems (miniquest)' ? { ...row, game: 'Vale Totem' } : row)) } };
    expect(curatedProblems(renamed, { ...data(), ...quests }, { complete: false })).toEqual([
      'quest-names.json: row "Vale Totems (miniquest)": the game name "Vale Totem" is no name of RuneLite\'s Quest enum',
    ]);
    // complete holds every name of the enum to a page: the slices lack most of the quests.
    expect(curatedProblems(tables, { ...data(), ...quests }).filter((problem) => problem.startsWith('quest-names.json')).length).toBeGreaterThan(0);
    // Without the saved files only the table's shape is held, and a line says so.
    expect(curatedProblems(renamed, data(), { complete: false })).toEqual([]);
    expect(questNamesLine(data())).toBe('quest names: the enum, the quest bucket or the quest list is not saved');
    expect(questNamesLine(quests)).toBeNull();
    expect([questPagesOf(null), questListPagesOf(null)]).toEqual([null, null]);
  });

  it('holds the milestones to the saved pages, the quests, the exporter\'s unlocks and the boss table, and says when the pages are not saved', () => {
    // What the fixtures hold of the saved data: the lead sections, the notable quest unlocks and
    // "Unlockable content" (the sources of Getting there are not among them, so the rows that quote
    // those are left out here; milestones.test.js holds the others), the quest slices, and the two
    // unlock names of the exporter the table names.
    const leads = milestoneLeads();
    const pages = milestonePagesOf({
      milestoneLeads: leads,
      travelSources: null,
      progressPages: new Map([[unlocksPage().title, unlocksPage()]]),
      unlockable: unlockableContent(),
    });
    expect(pages.size).toBe(leads.size + 2);
    expect(pages.get('Unlockable content')).toBe(unlockableContent());
    expect(pages.get('Malevolent masquerade')).toBe(leads.get('Slayer Rewards').content);
    expect(milestonePagesOf({ milestoneLeads: null })).toBeNull();
    const quests = { questPages: questPagesOf(questRows()), questListPages: questListPagesOf(questListHtml()) };
    const milestoneQuests = milestoneQuestsOf(quests, tables.questNames);
    // The game's names of the parts of Recipe for Disaster stand beside the pages.
    expect(milestoneQuests).toContain('Recipe for Disaster - King Awowogei');
    expect(milestoneQuestsOf({ questPages: null, questListPages: [] }, tables.questNames)).toBeNull();

    const sources = new Set(['Ancient Magicks', 'Lunar spellbook', 'Arceuus spellbook', 'Spirit tree', 'Royal seed pod', 'Ectophial', 'Gnome glider', 'Eagle transport system', 'Balloon transport system', "Drakan's medallion", "Kharedst's memoirs"]);
    const rows = tables.milestones.rows.filter((row) => !sources.has(row.page) && row.evidence.every((entry) => !sources.has(entry.page)));
    const held = { ...tables, milestones: { ...tables.milestones, rows } };
    const given = { ...data(), ...quests, milestonePages: pages, slayerUnlockNames: ['superiorMonsters', 'slayerHelmet'], bossKeys: tables.bossKeys };
    expect(curatedProblems(held, given, { complete: false }).filter((problem) => problem.startsWith('milestones.json'))).toEqual([]);
    const renamed = { ...held, milestones: { ...held.milestones, rows: rows.map((row) => (row.id === 'imbued-heart' ? { ...row, requires: { ...row.requires, key: 'biggerAndBadder' } } : row)) } };
    expect(curatedProblems(renamed, given, { complete: false })).toEqual([
      'milestones.json: row "imbued-heart": the Slayer unlock "biggerAndBadder" is no unlock the Account Data Exporter writes',
    ]);
    // Without the saved pages and lists only the shape is held.
    expect(curatedProblems(renamed, data(), { complete: false })).toEqual([]);

    // The lines of the script: the counts, the rows not validated, and the pages not saved.
    expect(milestoneLines(tables.milestones, pages)).toEqual([
      'milestones: 68 rows, 67 validated; by kind prayer 6, cape 7, equipment 19, slayer 4, spell 5, transport 13, access 9, other 5',
      'milestones not validated: thralls',
    ]);
    expect(milestoneLines({ rows: [] }, null)).toEqual(['milestones: 0 rows, 0 validated; by kind ', 'milestones: the pages are not saved']);

    // The exporter's unlock names, read off its SlayerBuilder.java (a source written for the test in
    // its shape): the keys of buildUnlocks() alone, in their order.
    const builder = [
      'class SlayerBuilder {',
      '\tprivate Map<String, Integer> buildUnlocks()',
      '\t{',
      '\t\tMap<String, Integer> u = new LinkedHashMap<>();',
      '\t\tu.put("testDragons", client.getVarbitValue(1));',
      '\t\t// a comment',
      '\t\tu.put("testHelmet", client.getVarbitValue(2));',
      '\t\treturn u;',
      '\t}',
      '\tprivate Map<String, Integer> buildTaskExtensions()',
      '\t{',
      '\t\tMap<String, Integer> e = new LinkedHashMap<>();',
      '\t\te.put("testLonger", client.getVarbitValue(3));',
      '\t\treturn e;',
      '\t}',
      '}',
    ].join('\n');
    expect(exporterUnlockNames(builder)).toEqual(['testDragons', 'testHelmet']);
    expect(() => exporterUnlockNames('class Other {}')).toThrow(/no buildUnlocks/);
  });

  it('names the condition rows that are not validated, and says when their pages are not saved', () => {
    const marked = (...ids) => ({ ...itemConditions, rows: itemConditions.rows.map((row) => ({ ...row, validated: !ids.includes(row.id) })) });

    // Every row of the shipped table is validated (Q1, task 3 rule 10).
    expect(notValidatedLine(itemConditions, null)).toBeNull();
    expect(notValidatedLine(marked(8, 9, 10, 11, 12, 13, 14), null)).toBe('condition rows 8 to 14: not validated, the item pages are not saved');
    expect(notValidatedLine(marked(8, 9, 10, 11, 12, 13, 14), new Map())).toBe('condition rows 8 to 14: not validated');
    expect(notValidatedLine(marked(8, 12, 13), null)).toBe('condition rows 8, 12, 13: not validated, the item pages are not saved');
    expect(notValidatedLine(marked(8), new Map())).toBe('condition row 8: not validated');
    // Nothing to say of a table whose rows are all validated.
    expect(notValidatedLine(marked(), null)).toBeNull();
    expect(notValidatedLine({}, null)).toBeNull();
  });
});

describe('build-item-sets', () => {
  const row = (set, ...priced) => [
    '|-',
    `|{{plinkt|${set}}}`,
    `|{{Coins|{{#vardefineecho:set|{{GEP|${priced[0]}}}}}}}`,
    `|{{Coins|{{#vardefineecho:pieces|{{#expr:${priced.slice(1).map((piece) => `{{GEP|${piece}}}`).join('+')}}}}}}}`,
    '|{{Coins|{{#var:set}}-{{#var:pieces}}}}',
  ].join('\n');
  const DHAROK = ["Dharok's helm", "Dharok's platebody", "Dharok's platelegs", "Dharok's greataxe"];
  const POTIONS = ['Super attack(4)', 'Super strength(4)', 'Super defence(4)'];
  const PAGE = [
    "'''Item sets''' are used in the [[Grand Exchange]].",
    '==Limitations==',
    '*{{plinkt|Not a set}} costs {{GEP|Not a piece}}.',
    '== Sets ==',
    '===Barrows equipment===',
    '{| class="wikitable sortable"',
    '! colspan="2" |Item set',
    '!Components',
    row("Dharok's armour set", "Dharok's armour set", ...DHAROK),
    '|}',
    '',
    '===Others===',
    '{| class="wikitable sortable"',
    '!Set',
    row('Super potion set', 'Super potion set', ...POTIONS),
    // A set item the index knows with a piece it does not, and a piece it knows in an unknown set.
    row("Dharok's armour set", "Dharok's armour set", "Dharok's helm", "Dharok's teapot"),
    row('Whip set', 'Whip set', 'Abyssal whip'),
    '|}',
    '==Money Making==',
    '{| class="wikitable"',
    // Below "Sets" the page lists sets again, by profit; the price here is that of another item.
    row('Combat potion set', "Dharok's armour set", 'Attack potion(4)'),
    '|}',
    '==Changes==',
  ].join('\n');

  it('reads the table rows between the heading Sets and the next heading of its level', () => {
    expect(itemSetRows(PAGE)).toEqual([
      { set: "Dharok's armour set", pieces: DHAROK },
      { set: 'Super potion set', pieces: POTIONS },
      { set: "Dharok's armour set", pieces: ["Dharok's helm", "Dharok's teapot"] },
      { set: 'Whip set', pieces: ['Abyssal whip'] },
    ]);
  });

  it('a piece is every priced item of the row other than the set, each once', () => {
    const text = `==Sets==\n{|\n${row('Twin set', 'Twin set', 'Left sock', 'Right sock', 'Left sock', 'Twin set')}\n|}`;

    expect(itemSetRows(text)).toEqual([{ set: 'Twin set', pieces: ['Left sock', 'Right sock'] }]);
  });

  it('reads nothing from a page without the section', () => {
    expect(itemSetRows('==Money Making==\n{|\n|-\n|{{plinkt|Combat potion set}}\n|{{GEP|Attack potion(4)}}\n|}')).toEqual([]);
    expect(itemSetRows('')).toEqual([]);
  });

  it('writes the sets that resolve, sorted by name, and hands back the rows it skipped', () => {
    const page = { title: 'Item set', revid: 15346704, timestamp: '2026-09-16T17:04:31Z', content: PAGE };
    const { table, skipped } = buildItemSets(page, index());

    expect(table).toEqual({
      generatedAt: '2026-09-16',
      source: `${WIKI}Item_set`,
      sets: [
        { set: "Dharok's armour set", pieces: DHAROK },
        { set: 'Super potion set', pieces: POTIONS },
      ],
    });
    // A row is skipped whole: half a set would count pieces the set item does not hold.
    expect(skipped).toEqual([
      { set: "Dharok's armour set", pieces: ["Dharok's helm", "Dharok's teapot"] },
      { set: 'Whip set', pieces: ['Abyssal whip'] },
    ]);
    expect(validateItemSets(table, { index: index(), complete: true })).toEqual([]);
  });

  it('sorts by code unit, so the file does not depend on the machine it was built on', () => {
    const rows = [row('Super potion set', 'Super potion set', ...POTIONS), row("Dharok's armour set", "Dharok's armour set", ...DHAROK)];
    const text = `==Sets==\n{|\n${rows.join('\n')}\n|}`;
    const { table } = buildItemSets({ title: 'Item set', timestamp: '2026-09-16T17:04:31Z', content: text }, index());

    expect(table.sets.map((entry) => entry.set)).toEqual(["Dharok's armour set", 'Super potion set']);
  });
});

describe('validateTravelPages', () => {
  const { travelPages } = tables;
  const list = (change) => ({ generatedAt: '2026-10-15', places: ['Test Cave', 'Test Dungeon'], monsterPages: ['Testmonster'], konarAreas: [], goneMonsterPages: [], ...change });

  it('validate: travel-pages holds three lists of unique titles, at most 1,500, and the monster pages that are gone', () => {
    // The generated list: the places of the Boss page and of the task tables, the monster pages of
    // the Slayer catalogue, and Konar's areas from her page (saved by R2 of question Q1).
    expect(validateTravelPages(travelPages)).toEqual([]);
    expect(travelPages.places).toEqual(expect.arrayContaining(['Barrows', 'Taverley Dungeon', "Jormungand's Prison", 'Resource Area']));
    expect(travelPages.monsterPages).toEqual(expect.arrayContaining(['Cockatrice', 'Baby blue dragon', 'Brutal blue dragon', 'Rockslug', 'Killerwatt']));
    expect(travelPages.konarAreas).toEqual(expect.arrayContaining(['Abyssal Area', 'Catacombs of Kourend', 'Karuulm Slayer Dungeon', 'Taverley Dungeon']));
    expect(travelPages.konarAreas).not.toContain('Task weight');
    // The monster pages the wiki marks as gone (their saved page, R3): the Bloodthirsty monsters of
    // Leagues IV among them, asked for no more.
    expect(travelPages.goneMonsterPages).toEqual(expect.arrayContaining(['Bloodthirst rockslug', 'Bloodthirsty Cockathrice', 'Demon of Balance']));
    expect(travelPages.monsterPages).not.toContain('Bloodthirsty Cockathrice');
    expect(travelPages.places.length + travelPages.monsterPages.length + travelPages.konarAreas.length).toBeLessThanOrEqual(1500);

    expect(validateTravelPages(list())).toEqual([]);
    expect(validateTravelPages(null)).toEqual(['the table is not an object']);
    expect(validateTravelPages({})).toEqual([
      'generatedAt is not a date (YYYY-MM-DD)',
      'places must be a list of titles',
      'monsterPages must be a list of titles',
      'konarAreas must be a list of titles',
      'goneMonsterPages must be a list of titles',
    ]);
    // A monster page the wiki marks as gone stands in its own list, and in no list asked for.
    expect(validateTravelPages(list({ goneMonsterPages: ['Bloodthirsty testmonster'] }))).toEqual([]);
    expect(validateTravelPages(list({ goneMonsterPages: ['Testmonster'] }))).toEqual(['goneMonsterPages: "Testmonster" stands among the monster pages asked for as well']);
    expect(validateTravelPages(list({ goneMonsterPages: ['Z test', 'A test'] }))).toEqual(['goneMonsterPages is not sorted']);
    expect(validateTravelPages(list({ places: ['Test Cave', 'Test Cave'] }))).toEqual(['places: "Test Cave" stands twice']);
    expect(validateTravelPages(list({ monsterPages: ['Testmonster', ' '] }))).toEqual(['monsterPages: every title must be words', 'monsterPages is not sorted']);
    expect(validateTravelPages(list({ places: ['Test Dungeon', 'Test Cave'] }))).toEqual(['places is not sorted']);
    // 1,500 in all, the three lists asked for together; the pages that are gone are not asked for.
    const named = (prefix, count) => Array.from({ length: count }, (_, i) => `${prefix} ${String(i).padStart(4, '0')}`);
    expect(validateTravelPages(list({ places: named('Place', 1000), monsterPages: named('Monster', 499), konarAreas: ['Area'], goneMonsterPages: named('Gone', 40) }))).toEqual([]);
    expect(validateTravelPages(list({ places: named('Place', 1000), monsterPages: named('Monster', 500), konarAreas: ['Area'] }))).toEqual([
      'the lists hold 1501 titles, more than the 1,500 the dataset may hold',
    ]);
  });
});
