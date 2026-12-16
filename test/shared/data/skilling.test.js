// The skilling table, skilling.json (stage 3b part 2 plan, 3.4 and 4.3), and its validator: the
// tools with their levels and speeds, the hand tools, the outfits, what a skill wears and packs,
// and the nineteen skilling places. The shipped table is held here to the fixture slices, to the
// tables of the pages "Axe" and "Pickaxe" (test/fixtures/skilling/tool-pages.json) and, for every
// other quote, to pages made of the quotes themselves; scripts/data/validate-curated.mjs holds it to
// the whole saved pages. The doctored copies below change one thing each.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { tables } from '../../../src/shared/data/index.js';
import { SKILLING_SKILLS, axeSpeeds, goodsRows, toolRows, validateSkilling } from '../../../src/shared/data/validate.js';
import { SKILL_KEYS } from '../../../src/shared/skills.js';
import { SKILLING_GOLDEN, equipment, index, toolPages } from '../setup/data.js';
import { fullTable } from './fullTables.js';

const FILE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../src/shared/data/skilling.json');
// The table as it ships (stripped of its quotes) and the whole table with them put back from the
// evidence sidecar: the tests hold the whole table to its own quotes and the pages they came from.
const stripped = JSON.parse(readFileSync(FILE, 'utf8'));
const shipped = fullTable('skilling');
const copy = () => structuredClone(shipped);

// Every { page, quote } of the table.
function quotesOf(value) {
  if (value === null || typeof value !== 'object') return [];
  if (!Array.isArray(value) && typeof value.page === 'string' && typeof value.quote === 'string') return [value];
  return Object.values(value).flatMap(quotesOf);
}
// The table of the goods of a place as the wiki writes it, the figures falling in the order given.
const goodsTable = (items) => ['{| class="wikitable"', '|+', '!colspan=2|Item', '!XP/h (Gilded)', '!XP/h (Chaos)', ...items.flatMap((name, i) => ['|-', `|{{plinkt|${name}}}`, `|1||${1000 - i},000||N/A`]), '|}', ''].join('\n');
// A page for every page the table names: its quotes, one to a line; the two tool pages whole.
function quotePages() {
  const pages = new Map();
  for (const { page, quote } of quotesOf(shipped)) pages.set(page, `${pages.get(page) ?? ''}${quote}\n`);
  for (const place of shipped.places) if (!pages.has(place.page)) pages.set(place.page, '');
  for (const outfit of Object.values(shipped.outfits)) if (!pages.has(outfit.page)) pages.set(outfit.page, '');
  for (const [title, text] of toolPages()) pages.set(title, text);
  for (const { goods } of shipped.places) if (goods !== undefined) pages.set(goods.page, `${pages.get(goods.page) ?? ''}${goodsTable(goods.items)}`);
  return pages;
}
// The quests the table names, as the quest bucket and the quest list would give them.
const QUESTS = [
  'Song of the Elves', 'Sins of the Father', 'Cabin Fever', 'Fallen From Grace', "Eagles' Peak", 'Temple of the Eye', 'Enter the Abyss', 'The Giant Dwarf',
  'Prince Ali Rescue', 'Bone Voyage',
];
const check = (table, more = {}) => validateSkilling(table, {
  equipment: equipment(), index: index(), questNames: QUESTS, bossKeys: tables.bossKeys, pages: quotePages(), gearPages: [...SKILLING_GOLDEN], complete: true, ...more,
});
// The problems of a copy of the table after `change` was made to it.
function problemsOf(change, more) {
  const table = copy();
  change(table);
  return check(table, more);
}
const toolRow = (table, tool, name) => table.tools[tool].rows.find((row) => row.name === name);
const skillRow = (table, key) => table.skills.find((row) => row.skill === key);
const placeRow = (table, id) => table.places.find((row) => row.id === `skilling:${id}`);

describe('skilling.json', () => {
  it('skilling: the shipped table passes against the slices, the tool pages and its quotes', () => {
    expect(tables.skilling).toEqual(stripped);
    expect(Object.keys(shipped)).toEqual(['generatedAt', 'about', 'estimate', 'tools', 'handTools', 'swaps', 'outfits', 'light', 'skills', 'places']);
    // What no quote backs is named, with its provenance.
    expect(shipped.estimate).toEqual(['moves', 'product', 'scope', 'order']);
    expect(shipped.about).toMatch(/provenance ESTIMATE/);
    expect(check(shipped)).toEqual([]);
    // Without the pages, the index and the quests only the shape and the worn slots are held.
    expect(validateSkilling(shipped, { equipment: equipment() })).toEqual([]);
    expect(validateSkilling(shipped)).toEqual([]);
  });

  it('skilling: twenty-three axes, seventeen pickaxes and five harpoons, the two lists as their pages give them', () => {
    const { pickaxe, axe, harpoon } = shipped.tools;
    expect([axe.rows.length, pickaxe.rows.length, harpoon.rows.length]).toEqual([23, 17, 5]);

    // Counted on the pages themselves, not by the validator's own reading.
    const pages = toolPages();
    const rowsOfPage = (title) => [...pages.get(title).matchAll(/^\|\{\{plinkt\|([^|}]+)[^\n]*\n+\|(\d+)[^\n]*\n\|(\d+)/gm)].map(([, name, level, attack]) => [name, Number(level), Number(attack)]);
    expect(axe.rows.map((row) => [row.name, row.level, row.attack])).toEqual(rowsOfPage('Axe'));
    expect(pickaxe.rows.map((row) => [row.name, row.level, row.attack])).toEqual(rowsOfPage('Pickaxe'));

    // Fewer ticks between two rolls is better; a larger share of the Bronze axe's chance is.
    expect(pickaxe.speed).toEqual({ unit: 'ticks between rolls', lowerIsBetter: true });
    expect(Object.fromEntries(pickaxe.rows.slice(0, 9).map((row) => [row.name, row.speed]))).toEqual({
      'Bronze pickaxe': 8, 'Iron pickaxe': 7, 'Steel pickaxe': 6, 'Black pickaxe': 5, 'Mithril pickaxe': 5, 'Adamant pickaxe': 4, 'Rune pickaxe': 3,
      'Dragon pickaxe': 2.83, 'Crystal pickaxe': 2.75,
    });
    expect(axe.speed.lowerIsBetter).toBe(false);
    expect(axe.rows.slice(0, 9).map((row) => row.speed)).toEqual([100, 150, 200, 225, 250, 300, 350, 385, 402.5]);
    // The page gives these no speed, so the table gives none.
    expect(axe.rows.filter((row) => row.speed === null).map((row) => row.name)).toEqual(['Blessed axe', 'Gilded axe', '3rd Age axe', '3rd Age felling axe']);
    // A felling axe is two-handed and needs rations to be better; ten of them.
    expect(axe.rows.filter((row) => row.felling === true).map((row) => row.name)).toEqual([
      'Bronze felling axe', 'Iron felling axe', 'Steel felling axe', 'Black felling axe', 'Mithril felling axe', 'Adamant felling axe', 'Rune felling axe',
      'Dragon felling axe', 'Crystal felling axe', '3rd Age felling axe',
    ]);
  });

  it('skilling: the levels of the harpoons: one that works as another asks what that one does, and a plain Harpoon is no weapon', () => {
    expect(shipped.tools.harpoon.rows.map((row) => [row.name, row.level, row.attack, row.speed])).toEqual([
      ['Harpoon', 35, null, 100],
      ['Barb-tail harpoon', 35, 1, 100],
      ['Dragon harpoon', 61, 60, 120],
      ['Infernal harpoon', 61, 60, 120],
      ['Crystal harpoon', 71, 70, 135],
    ]);
  });

  it('skilling: the seventeen skills, each with its tool, its outfits and the bosses that train it', () => {
    // Every skill but the seven of combat that the app's skill list holds.
    const combat = ['attack', 'strength', 'defence', 'hitpoints', 'ranged', 'magic', 'slayer'];
    expect([...SKILLING_SKILLS].sort()).toEqual(SKILL_KEYS.filter((key) => !combat.includes(key)).sort());
    expect(shipped.skills.map((row) => row.skill)).toEqual(SKILLING_SKILLS);
    expect(shipped.skills.filter((row) => row.tool !== null).map((row) => [row.skill, row.tool])).toEqual([['fishing', 'harpoon'], ['mining', 'pickaxe'], ['woodcutting', 'axe']]);
    // The nine skills in which Graceful is the last rung.
    expect(shipped.skills.filter((row) => row.moves).map((row) => row.skill)).toEqual([
      'agility', 'farming', 'firemaking', 'fishing', 'hunter', 'mining', 'runecraft', 'thieving', 'woodcutting',
    ]);
    expect(shipped.skills.flatMap((row) => row.bosses.map((boss) => [row.skill, boss.key]))).toEqual([
      ['farming', 'hespori'], ['firemaking', 'wintertodt'], ['fishing', 'tempoross'], ['mining', 'zalcano'],
    ]);
    // Every outfit belongs to the one skill that lists it.
    expect(shipped.skills.flatMap((row) => row.outfits.map((id) => [id, row.skill]))).toEqual(Object.entries(shipped.outfits).map(([id, outfit]) => [id, outfit.skill]).sort((a, b) => SKILLING_SKILLS.indexOf(a[1]) - SKILLING_SKILLS.indexOf(b[1])));
    // Sailing's guides name no item a setup could wear or pack: it has a place and nothing else.
    expect(skillRow(shipped, 'sailing')).toEqual({ skill: 'sailing', tool: null, outfits: [], items: [], pack: [], moves: false, product: null, bosses: [] });
  });

  it('skilling: the nineteen places in the order of the gear pages, four of them with combat gear', () => {
    expect(shipped.places).toHaveLength(19);
    expect(shipped.places.map((row) => row.page)).toEqual(SKILLING_GOLDEN.slice(0, 19));
    // No id is a skill's key or a boss key: every one starts with "skilling:".
    expect(shipped.places.filter((row) => !/^skilling:[a-z0-9]+(-[a-z0-9]+)*$/.test(row.id))).toEqual([]);
    expect(shipped.places.filter((row) => row.gear === 'combat').map((row) => row.id)).toEqual([
      'skilling:black-chinchompas', 'skilling:chaos-temple', 'skilling:boat-combat', 'skilling:rogues-castle',
    ]);
    expect(shipped.places.filter((row) => row.wilderness !== null).map((row) => [row.id, row.wilderness.zone, row.wilderness.minLevel, row.wilderness.maxLevel])).toEqual([
      ['skilling:black-chinchompas', 'in', 32, 36], ['skilling:chaos-temple', 'in', 38, 38], ['skilling:abyss', 'approach', 5, 5], ['skilling:rogues-castle', 'in', 52, 56],
    ]);
    // The wiki's text states no requirement for these three.
    expect(shipped.places.filter((row) => row.requires === null).map((row) => row.id)).toEqual(['skilling:tangleroot', 'skilling:chaos-temple', 'skilling:forestry']);
  });

  it('skilling: what a place packs whose page has a gear table and no inventory, and the hand tools that are worn', () => {
    const packs = Object.fromEntries(shipped.places.filter((row) => row.pack !== undefined).map((row) => [row.id.slice(9), row.pack.map((entry) => entry.job ?? entry.names[0])]));
    expect(packs).toEqual({
      'black-chinchompas': ['Box trap', 'Royal seed pod', 'Anti-venom+(4)'],
      'blast-mine': ['chisel', 'Tinderbox', 'Dynamite', 'Stamina potion(4)'],
      'sandstone-rocks': ['Waterskin(4)', 'Stamina potion(4)'],
      'boat-combat': ['Dragon cannonball', 'Rosewood repair kit'],
      'blast-furnace': ['Coal bag', 'Stamina potion(4)'],
      'sorceresss-garden': ['Pestle and mortar', 'Beer glass', 'Stamina potion(4)'],
      forestry: ['Forestry basket', 'Log basket', "Forester's ration"],
    });
    // What the inventory of a page leaves out, as its gear table wears it.
    expect(shipped.places.filter((row) => row.adds !== undefined).map((row) => [row.id, row.adds.map((entry) => entry.job ?? entry.names[0])])).toEqual([
      ['skilling:hallowed-sepulchre', ['Dorgeshuun crossbow', 'Hallowed grapple']], ['skilling:golem-crafting', ['hammer']],
    ]);
    expect(shipped.skills.flatMap((row) => row.bosses.filter((boss) => boss.adds !== undefined).map((boss) => [boss.key, boss.adds.map((entry) => entry.names[0]), boss.warm.count]))).toEqual([['wintertodt', ['Tinderbox'], 4]]);
    // The traps a level of Hunter lays, one more in the Wilderness.
    const traps = (pack) => pack.find((entry) => entry.names[0] === 'Box trap').count;
    expect(traps(skillRow(shipped, 'hunter').pack)).toEqual([[1, 2], [40, 3], [60, 4], [80, 5]]);
    expect(traps(placeRow(shipped, 'black-chinchompas').pack)).toEqual([[1, 3], [40, 4], [60, 5], [80, 6]]);
    // What the slots left free are for; agility yields nothing to carry, and the wiki lists nothing for Sailing.
    expect(Object.fromEntries(shipped.skills.map((row) => [row.skill, row.product]))).toEqual({
      agility: null, construction: 'materials', cooking: 'raw food', crafting: 'materials', farming: 'harvest', firemaking: 'logs', fishing: 'fish', fletching: 'materials', herblore: 'materials',
      hunter: 'loot', mining: 'ore', prayer: 'bones', runecraft: 'essence', sailing: null, smithing: 'materials', thieving: 'loot', woodcutting: 'logs',
    });
    // Worn, a hand tool leaves its inventory slot to the skill.
    const hands = ['Imcando hammer', "Amy's saw (off-hand)", 'Fletching knife', 'Magic secateurs'];
    expect(shipped.skills.flatMap((row) => row.items.filter((item) => hands.includes(item.names[0])).map((item) => [row.skill, item.slot, item.names[0]]))).toEqual([
      ['construction', 'weapon', 'Imcando hammer'], ['construction', 'shield', "Amy's saw (off-hand)"], ['farming', 'weapon', 'Magic secateurs'],
      ['fletching', 'shield', 'Fletching knife'], ['smithing', 'weapon', 'Imcando hammer'],
    ]);
  });
});

describe('toolRows and axeSpeeds', () => {
  const PAGE = [
    '==Standard axes==',
    '{| class="wikitable"',
    '!colspan=2|Item',
    '!{{SCP|Woodcutting}}',
    '!{{SCP|Attack}}',
    '!Weight',
    '!Ticks between rolls',
    '|-',
    '|{{plinkt|Tin axe}}',
    '',
    '|2',
    '|1{{efn|Also requires {{SCP|Agility|50}} to wield.}}',
    '|1.360&nbsp;kg',
    '|2.83{{efn|name="tick"}}',
    '|-',
    '|{{plinkt|Glass axe|pic=Glass axe (full)}}<ref>Also requires 85 [[Firemaking]].</ref>',
    '|61',
    '|60',
    '|1 kg',
    '|{{NA}}',
    '|}',
    '{| class="wikitable"',
    '!Item',
    '!Price',
    '|-',
    '|{{plinkt|Axe head}}',
    '|5',
    '|}',
  ].join('\n');

  it('toolRows: reads the level, the Attack level and the ticks of each row, without the footnotes', () => {
    expect(toolRows(PAGE)).toEqual([
      { name: 'Tin axe', level: 2, attack: 1, ticks: 2.83 },
      { name: 'Glass axe', level: 61, attack: 60, ticks: null },
    ]);
    expect(toolRows('no table here')).toEqual([]);
    expect(toolRows(undefined)).toEqual([]);
  });

  it('toolRows: 23 rows on the page "Axe", 17 on "Pickaxe", and only the pickaxes have ticks', () => {
    const pages = toolPages();
    expect(toolRows(pages.get('Axe'))).toHaveLength(23);
    expect(toolRows(pages.get('Axe')).filter((row) => row.ticks !== null)).toEqual([]);
    const pickaxes = toolRows(pages.get('Pickaxe'));
    expect(pickaxes).toHaveLength(17);
    expect(pickaxes.find((row) => row.name === 'Black pickaxe')).toEqual({ name: 'Black pickaxe', level: 11, attack: 10, ticks: 5 });
    expect(pickaxes.find((row) => row.name === 'Crystal pickaxe')).toEqual({ name: 'Crystal pickaxe', level: 71, attack: 70, ticks: 2.75 });
  });

  it('axeSpeeds: the share of the Bronze axe\'s chance each axe of the comparison has', () => {
    expect(axeSpeeds(toolPages().get('Axe'))).toEqual(new Map([
      ['bronze axe', 100], ['iron axe', 150], ['steel axe', 200], ['black axe', 225], ['mithril axe', 250], ['adamant axe', 300], ['rune axe', 350],
      ['dragon axe', 385], ['crystal axe', 402.5],
    ]));
    expect(axeSpeeds('nothing')).toEqual(new Map());
  });
});

describe('validateSkilling', () => {
  it('skilling: a table that is none, a date and a list that are missing', () => {
    expect(validateSkilling(null)).toEqual(['the table is not an object']);
    expect(validateSkilling([])).toEqual(['the table is not an object']);
    expect(problemsOf((table) => { table.generatedAt = 'today'; })).toEqual(['generatedAt is not a date (YYYY-MM-DD)']);
    expect(problemsOf((table) => { table.estimate = ['moves']; })).toEqual(['estimate must name moves, product, scope and order, the judgements of the table (provenance ESTIMATE)']);
    expect(problemsOf((table) => { delete table.tools; })).toContain('tools must name pickaxe, axe, harpoon');
    expect(problemsOf((table) => { table.skills = null; })).toContain('skills must be a list');
    expect(problemsOf((table) => { table.places = {}; })).toContain('places must be a list');
  });

  it('skilling: a tool with another level, Attack level or speed than its page', () => {
    expect(problemsOf((table) => { toolRow(table, 'axe', 'Rune axe').level = 40; })).toEqual(['axe "Rune axe": the page "Axe" gives it level 41, not 40']);
    expect(problemsOf((table) => { toolRow(table, 'pickaxe', 'Black pickaxe').attack = 11; })).toEqual(['pickaxe "Black pickaxe": the page "Pickaxe" gives it Attack 10, not 11']);
    expect(problemsOf((table) => { toolRow(table, 'pickaxe', 'Rune pickaxe').speed = 4; })).toEqual(['pickaxe "Rune pickaxe": the page "Pickaxe" gives it 3 ticks between rolls, not 4']);
    expect(problemsOf((table) => { toolRow(table, 'axe', 'Rune axe').speed = 340; })).toEqual([
      'axe "Rune axe": the page "Axe" gives it 350% of the Bronze axe, not 340',
      'axe "Rune felling axe": a felling axe chops as "Rune axe" does, at 340, not 350',
    ]);
    // A speed the page does not give is not made up, and one it gives is not left out.
    expect(problemsOf((table) => { toolRow(table, 'axe', 'Gilded axe').speed = 350; })).toEqual(['axe "Gilded axe": the page "Axe" gives it no speed, so it needs none here or the tool it equals (speedOf)']);
    expect(problemsOf((table) => { toolRow(table, 'axe', 'Black axe').speed = null; })).toEqual([
      'axe "Black axe": the page "Axe" gives it 225% of the Bronze axe, not null',
      'axe "Black felling axe": a felling axe chops as "Black axe" does, at null, not 225',
    ]);
  });

  it('skilling: a tool the page lacks, one the table lacks, and one that stands twice', () => {
    expect(problemsOf((table) => { table.tools.axe.rows = table.tools.axe.rows.filter((row) => row.name !== 'Iron axe'); })).toContain('axe: the page "Axe" lists "Iron axe", which the table lacks');
    expect(problemsOf((table) => { table.tools.axe.rows.push({ ...toolRow(table, 'axe', 'Iron axe') }); })).toEqual(['axe "Iron axe": stands twice']);
    expect(problemsOf((table) => { toolRow(table, 'pickaxe', 'Iron pickaxe').name = 'Abyssal whip'; })).toEqual([
      'pickaxe: the page "Pickaxe" lists "Iron pickaxe", which the table lacks',
      'pickaxe "Abyssal whip": the page "Pickaxe" does not list it',
    ]);
  });

  it('skilling: the speed of a harpoon stands in a quote, or is that of the tool a quote compares it with', () => {
    expect(problemsOf((table) => { toolRow(table, 'harpoon', 'Crystal harpoon').speed = 130; })).toEqual(['harpoon "Crystal harpoon": no quote gives its speed, 30% more than the plain tool']);
    expect(problemsOf((table) => { delete toolRow(table, 'harpoon', 'Infernal harpoon').speedOf; })).toEqual(['harpoon "Infernal harpoon": no quote gives its speed, 20% more than the plain tool']);
    expect(problemsOf((table) => { toolRow(table, 'harpoon', 'Infernal harpoon').speedOf = 'Crystal harpoon'; })).toEqual([
      'harpoon "Infernal harpoon": speedOf "Crystal harpoon" has the speed 135, not 120',
      'harpoon "Infernal harpoon": no quote names "Crystal harpoon", whose speed it has',
    ]);
    expect(problemsOf((table) => { toolRow(table, 'axe', 'Infernal axe').speedOf = 'Wooden axe'; })).toEqual(['axe "Infernal axe": speedOf "Wooden axe" is no tool of the list']);
  });

  it('skilling: a level above 1 stands in a quote, and so does what a tool needs', () => {
    expect(problemsOf((table) => { toolRow(table, 'harpoon', 'Dragon harpoon').level = 62; })).toEqual(['harpoon "Dragon harpoon": no quote gives level 62']);
    expect(problemsOf((table) => { toolRow(table, 'harpoon', 'Infernal harpoon').attack = 62; })).toEqual(['harpoon "Infernal harpoon": no quote gives Attack 62']);
    expect(problemsOf((table) => { toolRow(table, 'harpoon', 'Crystal harpoon').wield.level = 51; })).toEqual(['harpoon "Crystal harpoon": wield: no quote names agility 51']);
    expect(problemsOf((table) => { toolRow(table, 'pickaxe', 'Crystal pickaxe').needs.quest = 'Song of the Dwarves'; })).toEqual([
      'pickaxe "Crystal pickaxe": needs: no quote names the quest "Song of the Dwarves"',
      'pickaxe "Crystal pickaxe": needs: the quest "Song of the Dwarves" is no quest of the quest bucket or the quest list',
    ]);
    expect(problemsOf((table) => { toolRow(table, 'axe', 'Rune axe').level = 0; }, { pages: null })).toEqual(['axe "Rune axe": the level is null or a whole number of 1 to 99']);
    expect(problemsOf((table) => { toolRow(table, 'axe', 'Gilded axe').speed = 0; }, { pages: null })).toEqual(['axe "Gilded axe": the speed is null or a number above 0']);
  });

  it('skilling: names that no item, no equipment row or another slot has', () => {
    expect(problemsOf((table) => { toolRow(table, 'pickaxe', 'Dragon pickaxe (or) (Trailblazer Reloaded)').item.version = 'Gone'; })).toEqual([
      'pickaxe "Dragon pickaxe (or) (Trailblazer Reloaded)": no equipment row is "Dragon pickaxe (or) (Trailblazer)" in the version "Gone"',
    ]);
    expect(problemsOf((table) => { toolRow(table, 'axe', 'Dragon axe').looks = ['Rune platebody']; })).toEqual(['axe "Dragon axe": "Rune platebody" is worn in the body slot, not in weapon']);
    expect(problemsOf((table) => { table.handTools.saw.rows[1].name = 'Wooden saw'; })).toEqual(['hand tool saw "Wooden saw": no item of the item index is called "Wooden saw"']);
    expect(problemsOf((table) => { table.outfits.zealot.pieces.head = ["Zealot's hat"]; })).toEqual(['outfit "zealot": "Zealot\'s hat" has no equipment row']);
    expect(problemsOf((table) => { table.outfits.zealot.pieces.head = ["Zealot's robe top"]; })).toEqual([
      'outfit "zealot": "Zealot\'s robe top" is worn in the body slot, not in head',
      'outfit "zealot": "Zealot\'s robe top" is a piece twice',
    ]);
    expect(problemsOf((table) => { skillRow(table, 'cooking').items[0].slot = 'neck'; })).toEqual(['skill "cooking": "Cooking cape" is worn in the cape slot, not in neck']);
    expect(problemsOf((table) => { skillRow(table, 'mining').pack[0].names = ['Coal sack']; })).toEqual(['skill "mining": no item of the item index is called "Coal sack"']);
    expect(problemsOf((table) => { table.handTools.knife.rows[1].saysFor = { cooking: 'Cuts the food.' }; })).toEqual(['hand tool knife "Knife": saysFor names cooking, which packs no hand tool']);
    expect(problemsOf((table) => { table.handTools.knife.rows[1].saysFor = { fletching: 'Cuts 5 logs.' }; })).toEqual(['hand tool knife "Knife": saysFor fletching: the figure 5 stands in no quote']);
    // A slice of the items says nothing about the names it lacks.
    expect(problemsOf((table) => { skillRow(table, 'mining').pack[0].names = ['Coal sack']; }, { complete: false })).toEqual([]);
  });

  it('skilling: every entry has a quote, and the quote stands in its saved page', () => {
    expect(problemsOf((table) => { table.outfits.zealot.evidence = []; }, { pages: null })).toContain('outfit "zealot": evidence must be a list of { page, quote } with at least one');
    expect(problemsOf((table) => { placeRow(table, 'tangleroot').evidence = [{ page: 'Tangleroot' }]; }, { pages: null })).toEqual(['place "skilling:tangleroot": evidence must be a list of { page, quote } with at least one']);
    expect(problemsOf((table) => { placeRow(table, 'tangleroot').evidence[0].quote = 'grows on trees'; })).toEqual(['place "skilling:tangleroot": the page "Tangleroot" does not hold the quote given for it']);
    expect(problemsOf((table) => { placeRow(table, 'tangleroot').evidence[0].page = 'Tangle root'; })).toEqual(['place "skilling:tangleroot": the page "Tangle root" is not saved']);
  });

  it('skilling: a quote may stand as plain text or as the page\'s own wikitext', () => {
    const pages = quotePages();
    const linked = new Map([...pages, ['Tangleroot', 'The fastest method on average to receive [[Tangleroot]] is by frequently farming [[cactus]].']]);
    expect(check(shipped, { pages: linked })).toEqual([]);
    expect(problemsOf((table) => { placeRow(table, 'tangleroot').evidence[0].quote = 'farming [[cactus]]'; }, { pages: linked })).toEqual([]);
    expect(problemsOf((table) => { placeRow(table, 'tangleroot').evidence[0].quote = 'farming [[redwood]]'; }, { pages: linked })).toHaveLength(1);
  });

  it('skilling: what an entry says is one sentence, its figures stand in its quotes, and it claims nothing of damage or ownership', () => {
    const says = (text) => problemsOf((table) => { table.outfits.zealot.says = text; });
    expect(says('Saves 6% of the bones.')).toEqual(['outfit "zealot": the figure 6% stands in no quote']);
    expect(says('Saves 5% of the bones')).toEqual(['outfit "zealot": says must be words that end with a full stop']);
    expect(says('The strongest robes.')).toEqual(['outfit "zealot": says must not speak of "strongest"']);
    expect(says('Robes you own.')).toEqual(['outfit "zealot": says must not speak of "you own"']);
    expect(problemsOf((table) => { skillRow(table, 'mining').pack[0].says = 'Holds 28 coal.'; })).toEqual(['skill "mining": the figure 28 stands in no quote']);
  });

  it('skilling: an outfit belongs to the one skill that lists it, and its requirement to its quotes', () => {
    expect(problemsOf((table) => { skillRow(table, 'prayer').outfits = ['graceful']; })).toEqual([
      'skill "prayer": the outfit "graceful" is of agility',
      'outfit "zealot": the skill prayer does not list it',
    ]);
    expect(problemsOf((table) => { skillRow(table, 'prayer').outfits = ['zealots']; })).toEqual(['skill "prayer": there is no outfit "zealots"', 'outfit "zealot": the skill prayer does not list it']);
    expect(problemsOf((table) => { table.outfits.angler.requires.level = 33; })).toEqual(['outfit "angler": requires: no quote names fishing 33']);
    expect(problemsOf((table) => { table.outfits.angler.requiresOf = { 'Angler hood': table.outfits.angler.requires }; })).toEqual(['outfit "angler": requiresOf names "Angler hood", which is no piece of it']);
    expect(problemsOf((table) => { table.outfits.angler.scope = 'here'; })).toEqual(['outfit "angler": the scope is "everywhere" or "general"']);
    expect(problemsOf((table) => { table.outfits.angler.page = 'Angler'; })).toEqual(['outfit "angler": its page "Angler" is not saved']);
  });

  it('skilling: the fields of a skill', () => {
    expect(problemsOf((table) => { table.skills.pop(); })).toEqual(['skills must be the seventeen skills, each once: agility, construction, cooking, crafting, farming, firemaking, fishing, fletching, herblore, hunter, mining, prayer, runecraft, sailing, smithing, thieving, woodcutting', 'outfit "lumberjack": the skill woodcutting does not list it']);
    expect(problemsOf((table) => { skillRow(table, 'mining').tool = 'axe'; })).toEqual(['skill "mining": the axe is the tool of woodcutting']);
    expect(problemsOf((table) => { skillRow(table, 'mining').tool = null; })).toEqual(['skill "mining": its tool is the pickaxe, not null']);
    expect(problemsOf((table) => { skillRow(table, 'smithing').pack[0].job = 'anvil'; })).toEqual(['skill "smithing": there is no hand tool "anvil"']);
    expect(problemsOf((table) => { skillRow(table, 'mining').moves = 'yes'; })).toEqual(['skill "mining": moves must be true or false']);
    expect(problemsOf((table) => { skillRow(table, 'mining').product = 'Ore'; })).toEqual(['skill "mining": the product is null or a word in lower case']);
    expect(problemsOf((table) => { skillRow(table, 'mining').bosses[0].key = 'zalcanno'; })).toEqual(['skill "mining": "zalcanno" is no key of the boss table']);
    expect(problemsOf((table) => { skillRow(table, 'fishing').items.find((item) => item.notAt).notAt = ['boss:temporos']; })).toEqual(['skill "fishing": notAt names "boss:temporos", which is neither a place of the table nor a boss']);
    expect(problemsOf((table) => { skillRow(table, 'fishing').pack[0].notWith = ['Fish box']; })).toEqual(['skill "fishing": notWith names "Fish box", which the skill neither wears nor packs']);
    expect(problemsOf((table) => { skillRow(table, 'mining').method = 'iron'; })).toEqual(['skill "mining": method is no field of a skill']);
  });

  it('skilling: what a place of a fight is dressed for, and the goods its skill is trained with', () => {
    expect(shipped.places.filter((row) => row.gear === 'combat').map((row) => [row.id, row.wears])).toEqual([
      ['skilling:black-chinchompas', 'defence'], ['skilling:chaos-temple', 'defence'], ['skilling:boat-combat', 'ranged'], ['skilling:rogues-castle', 'prayer'],
    ]);
    expect(problemsOf((table) => { delete placeRow(table, 'rogues-castle').wears; })).toEqual(['place "skilling:rogues-castle": wears is one of prayer, defence, ranged']);
    expect(problemsOf((table) => { placeRow(table, 'rogues-castle').wears = 'defence'; })).toEqual(['place "skilling:rogues-castle": no quote says that it is dressed for "magic defence"']);
    expect(problemsOf((table) => { placeRow(table, 'abyss').wears = 'prayer'; })).toEqual(['place "skilling:abyss": wears and goods belong to a place whose gear is for a fight']);

    const goodsOf = (change) => problemsOf((table) => change(placeRow(table, 'chaos-temple').goods));
    const place = 'place "skilling:chaos-temple": ';
    expect(goodsOf((goods) => { goods.items = ['Dragon bones']; })).toEqual([`${place}goods must be { noun, page, column, items } with two items or more, each once`]);
    expect(goodsOf((goods) => { goods.items.push('Coal'); })).toEqual([`${place}goods: the table of the page does not list Coal`]);
    expect(goodsOf((goods) => { goods.items.pop(); })).toEqual([`${place}goods: the table of the page lists Burnt bones as well`]);
    expect(goodsOf((goods) => { goods.items.reverse(); })).toEqual([`${place}goods: Wolf bones stands below an item with a lower figure`]);
    expect(goodsOf((goods) => { goods.column = 'XP/h (Ectofuntus)'; })).toEqual([`${place}goods: the page "Pay-to-play Prayer training" has no table with the column "XP/h (Ectofuntus)"`]);
    expect(goodsRows(goodsTable(['Dragon bones', 'Bones']), 'XP/h (Chaos)')).toEqual([{ name: 'Dragon bones', figure: 1_000_000 }, { name: 'Bones', figure: 999_000 }]);
    expect(goodsRows(null, 'XP/h (Chaos)')).toEqual([]);
  });

  it('skilling: the fields of a place', () => {
    expect(problemsOf((table) => { table.places.pop(); })).toEqual(['places: the table has 18 places, not 19']);
    expect(problemsOf((table) => { placeRow(table, 'abyss').id = 'abyss'; })).toEqual(['place "abyss": the id is "skilling:" and lower-case words joined by hyphens']);
    expect(problemsOf((table) => { placeRow(table, 'abyss').id = 'skilling:forestry'; })).toEqual(['place "skilling:forestry": stands twice']);
    expect(problemsOf((table) => { placeRow(table, 'abyss').id = 'skilling:runecraft'; })).toEqual(['place "skilling:runecraft": the id is that of a skill']);
    expect(problemsOf((table) => { placeRow(table, 'abyss').skills = ['magic']; })).toEqual(['place "skilling:abyss": skills must be a list of skills of the table']);
    expect(problemsOf((table) => { placeRow(table, 'abyss').gear = 'both'; })).toEqual(['place "skilling:abyss": the gear is "skill" or "combat"']);
    expect(problemsOf((table) => { placeRow(table, 'blast-mine').requires.level = 44; })).toEqual(['place "skilling:blast-mine": requires: no quote names mining 44']);
    expect(problemsOf((table) => { placeRow(table, 'blast-mine').requires = { t: 'skill', skill: 'digging', level: 43 }; })).toEqual(['place "skilling:blast-mine": requires: a skill requirement names a skill and a level of 1 to 99']);
    expect(problemsOf((table) => { placeRow(table, 'abyss').wilderness.maxLevel = 4; })[0]).toMatch(/^place "skilling:abyss": wilderness must be null or \{ zone/);
    expect(problemsOf((table) => { placeRow(table, 'chaos-temple').wilderness.maxLevel = 39; })).toEqual(['place "skilling:chaos-temple": no quote names level 39 Wilderness']);
    // A place is there for the gear table of its page.
    expect(problemsOf((table) => { placeRow(table, 'abyss').page = 'Abyss'; })).toEqual(['place "skilling:abyss": its page "Abyss" is not saved', 'place "skilling:abyss": the page "Abyss" has no gear table']);
    // What it packs is held as what a skill packs is.
    const packOf = (table) => placeRow(table, 'blast-mine').pack;
    expect(problemsOf((table) => { packOf(table)[0].job = 'anvil'; })).toEqual(['place "skilling:blast-mine": there is no hand tool "anvil"']);
    expect(problemsOf((table) => { packOf(table)[0].requires = null; })).toEqual(['place "skilling:blast-mine": requires is no field of a job']);
    expect(problemsOf((table) => { delete packOf(table)[0].evidence; })).toEqual(['place "skilling:blast-mine": evidence must be a list of { page, quote } with at least one']);
    expect(problemsOf((table) => { packOf(table)[1].names = ['Tinder']; })).toEqual(['place "skilling:blast-mine": no item of the item index is called "Tinder"']);
    expect(problemsOf((table) => { packOf(table)[2].says = 'Frees 5 ores'; })).toEqual(['place "skilling:blast-mine": says must be words that end with a full stop']);
    expect(problemsOf((table) => { packOf(table)[2].evidence = []; })).toEqual(['place "skilling:blast-mine": evidence must be a list of { page, quote } with at least one']);
    expect(problemsOf((table) => { placeRow(table, 'forestry').pack[1].notWith = ['Basket']; })).toEqual(['place "skilling:forestry": no item of the item index is called "Basket"']);
    expect(problemsOf((table) => { placeRow(table, 'blast-mine').pack = []; })).toEqual(['place "skilling:blast-mine": pack is left out or a list with an entry']);
    expect(problemsOf((table) => { placeRow(table, 'golem-crafting').adds[0].job = 'anvil'; })).toEqual(['place "skilling:golem-crafting": there is no hand tool "anvil"']);
    expect(problemsOf((table) => { placeRow(table, 'golem-crafting').adds = []; })).toEqual(['place "skilling:golem-crafting": adds is left out or a list with an entry']);
  });

  it('skilling: what is packed only beside another item, and how many of it', () => {
    const hunter = (change) => problemsOf((table) => change(skillRow(table, 'hunter').pack.find((entry) => entry.names[0] === 'Box trap'), skillRow(table, 'hunter').pack));
    const counts = 'skill "hunter": "Box trap": count is "free" or a list of [level, number], the levels rising from 1';
    expect(hunter((trap) => { trap.count = 5; })).toEqual([counts]);
    expect(hunter((trap) => { trap.count = [[20, 2], [40, 3]]; })).toEqual([counts]);
    expect(hunter((trap) => { trap.count = [[1, 2], [60, 4], [40, 3]]; })).toEqual([counts]);
    expect(hunter((trap) => { trap.count = [[1, 2], [41, 3]]; })).toEqual(['skill "hunter": "Box trap": no quote gives 3 from level 41']);
    expect(hunter((trap, pack) => { pack.find((entry) => entry.names[0] === 'Rope').onlyWith = ['Net trap']; })).toEqual(['skill "hunter": onlyWith names "Net trap", which the skill neither wears nor packs']);
    expect(hunter((trap, pack) => { pack.find((entry) => entry.names[0] === 'Small fishing net').with = ['Ropes']; })).toEqual(['skill "hunter": with names "Ropes", which the skill neither wears nor packs']);
    // The tools of a skill are worn by it: the rations are for the felling axes.
    expect(problemsOf((table) => { skillRow(table, 'woodcutting').pack.find((entry) => entry.onlyWith).onlyWith = ['Felling axe']; })).toEqual(['skill "woodcutting": onlyWith names "Felling axe", which the skill neither wears nor packs']);
    expect(problemsOf((table) => { placeRow(table, 'forestry').pack.find((entry) => entry.onlyWith).onlyWith = ['Felling axe']; })).toEqual(['place "skilling:forestry": no item of the item index is called "Felling axe"']);
  });

  it('skilling: what the gear of a boss that trains a skill is held to besides its table', () => {
    const boss = (change) => problemsOf((table) => change(skillRow(table, 'firemaking').bosses[0]));
    const said = 'skill "firemaking": "wintertodt": ';
    expect(boss((row) => { row.adds = []; })).toEqual([`${said}adds is left out or a list with an entry`]);
    expect(boss((row) => { row.adds[0].names = ['Tinder']; })).toEqual([`${said}no item of the item index is called "Tinder"`]);
    expect(boss((row) => { row.warm.count = 5; })).toEqual([`${said}warm: no quote gives 5 items`]);
    expect(boss((row) => { row.warm.first = ['hand']; })).toEqual([`${said}warm must be { group, also, count, prefer, first, evidence }: a group of items, the weapons that count as it, how many are worn, an outfit of it and the worn slots to give up first`]);
    expect(boss((row) => { row.warm.also = ['Dragon axe']; })).toEqual([`${said}warm: no quote names Dragon axe`]);
    expect(boss((row) => { row.warm.prefer = 'pyromancers'; })).toEqual([`${said}warm: there is no outfit "pyromancers"`]);
    expect(boss((row) => { row.warm.evidence[0].quote = 'Wear 4 coats.'; })).toEqual([`${said}warm: the page "Wintertodt/Strategies" does not hold the quote given for it`]);
  });

  it('skilling: the light pieces and the two forms of a tool', () => {
    expect(problemsOf((table) => { delete table.light; })).toEqual(['light must be { pieces, evidence }: the pieces of no outfit that weigh less than nothing']);
    expect(problemsOf((table) => { table.light.pieces.feet = ['Boots of light']; })).toEqual(['light: "Boots of light" has no equipment row']);
    expect(problemsOf((table) => { table.light.evidence[0].quote = 'These weigh nothing.'; })).toHaveLength(1);
    expect(problemsOf((table) => { table.swaps = {}; })).toEqual(['swaps must be a list of the tools that go from one hand to the other']);
    expect(problemsOf((table) => { table.swaps[0].offHand = 'Bruma torch'; })).toEqual(['swap "Bruma torch": "Bruma torch" is worn in the weapon slot, not in shield']);
  });
});
