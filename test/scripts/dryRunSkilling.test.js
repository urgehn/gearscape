// The skilling pass of the dry run (scripts/dry-run-skilling.mjs; stage 3b part 2 plan, section 7). The
// pass goes over the saved wiki data when it is run, which no test reads. Here its readings are held to
// short wikitext of the shapes of the saved pages and to the tool tables of the fixtures, each check is
// shown to fail on a setup doctored in one place, and the whole pass goes over a cache seeded from the
// fixtures, with the twenty-three gear pages of the skilling fixtures. Every bank is invented.
import { readFileSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { datasetValues, writeDatasetCache } from '../../scripts/data/seed-cache.mjs';
import {
  HAND_JOBS, SKILLING_BANKS, SKILLING_FAULTS, SKILLING_GOLDEN, goldenProblems, measureSkilling, quoteProblems, readEquipmentPage, readGearTables, readGoods, readSkilling, readTools, skillingAccount, skillingArgs, skillingCheck,
  skillingCheckData, skillingReport, skillingVerdict, skillingWorld,
} from '../../scripts/dry-run-skilling.mjs';
import { fixtureRaw } from '../../scripts/smoke-profile.mjs';
import { buildSetup, otherInventories, summariseVariants, wornIds } from '../../src/shared/setup/buildSetup.js';
import { reason } from '../../src/shared/setup/reasons.js';
import * as fx from '../shared/setup/data.js';

const SCRIPT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../scripts/dry-run-skilling.mjs');
const LINE = /^[A-Za-z][A-Za-z0-9 ._()-]*: -?\d+(\.\d+)?$/;
const idOf = (name) => fx.index().equipmentIdsOfName(name)[0] ?? fx.index().idsOfName(name)[0];

// The page "Skilling equipment" in short, in the shape of the saved one: a header cell names the skill for
// the rows under it, an outfit is drawn by one of its pieces, and an item stands in a template, or in
// pictures beside a link.
const row = (skill, first, ...rows) => [`! rowspan="${rows.length + 1}" | {{SCP|${skill}}}\n! rowspan="${rows.length + 1}" style="text-align:left" | [[${skill}]]\n| ${first}`, ...rows.map((each) => `| ${each}`)].map((each) => `|-\n${each}\n|\n* Does something\n| [[Shop]]`).join('\n');
const EQUIPMENT_PAGE = [
  '==List of outfits==', '{| class="wikitable"', '! colspan="2" | Skill', '! colspan="2" | Set',
  row('Agility', '{{plinkt|Graceful outfit|pic=Graceful hood}}'),
  row('Fishing', "{{plinkt|Angler's outfit|pic=Angler hat}}", "{{plinkt|Spirit angler's outfit|pic=Spirit angler headband}}"),
  row('Mining', '{{plinkt|Prospector kit|pic=Prospector helmet}}'),
  row('Runecraft', '{{plinkt|Raiments of the Eye|pic=Hat of the Eye}}'),
  '|}', '==Individual items==', '{| class="wikitable"', '! colspan="2" | Skill', '! colspan="2" | Item',
  row('Agility', '{{plinkt|Agility cape}}'),
  row('Cooking', '{{plinkt|Cooking gauntlets}}', '{{plinkt|Infernal harpoon}}'),
  row('Fishing', "[[File:Rada's blessing 1.png]][[File:Rada's blessing 2.png]]\n|[[Rada's blessing]]"),
  row('Mining', '{{plinkt|Amulet of glory|pic=Amulet of glory(1)}}', '\n{{plinkp|Mining gloves}}\n{{plinkp|Superior mining gloves}}\n| [[Mining gloves]]', '{{plinkp|Varrock armour 1}} {{plinkp|Varrock armour 2}}\n| [[Varrock armour]]', '{{plinkt|Coal bag}}', '{{plinkt|Celestial ring}}'),
  '<!--! rowspan="1" | {{SCP|Sailing}}\n| {{plinkt|Sailing cape}}\n-->',
  row('Smithing', '{{plinkp|Varrock armour 1}} {{plinkp|Varrock armour 2}}\n| [[Varrock armour]]'),
  '|}',
].join('\n');
const HARPOON_PAGES = [
  ['Harpoon', "A '''harpoon''' is a tool. It can be used to catch [[tuna]] at level 35, and [[swordfish]] at level 50."],
  ['Dragon harpoon', "The '''dragon harpoon''' is a wieldable [[harpoon]] that requires 61 [[Fishing]] to use and 60 [[Attack]] to wield."],
  ['Crystal harpoon', 'A harpoon of crystal. It requires 71 [[Fishing]], 70 [[Attack]], and 50 [[Agility]] to wield and degrades.'],
];
const pages = () => new Map([...fx.toolPages(), ...HARPOON_PAGES, ['Skilling equipment', EQUIPMENT_PAGE], ...fx.SKILLING_GOLDEN.map((title) => [title, fx.skillingRawPage(title).content])]);
const VALUES = { 'item-index': { rows: fx.itemRows() }, equipment: fx.equipment(), aliases: fx.aliases(), prices: fx.prices(), mapping: fx.mapping(), monsters: { rows: fx.monsterRows() }, 'gear-tables': { pages: {} } };
let held = null;
const data = () => (held ??= skillingCheckData({ tables: fx.tables(), values: VALUES, pages: pages() }));

// The setup of an activity as the engines show it, for an account: the first variant, or the one labelled.
function shown(activity, account, { mode = 'bank', label = null, risk = false } = {}) {
  const ctx = fx.contextFor(account);
  const call = { ...fx.callFor(activity, label === null ? activity.variants[0] : activity.variants.find((variant) => variant.label === label)), ...(risk ? { risk: { zone: 'activity', kept: 3, limit: 100_000, on: false } } : {}) };
  const variants = summariseVariants(ctx, call);
  const result = buildSetup(ctx, { ...call, summaries: variants }, mode);
  const extras = otherInventories(ctx, call, mode, { carried: mode === 'bank' ? result.special : [], worn: mode === 'bank' ? wornIds(result.slots) : [] });
  return structuredClone({ activity: { id: activity.id, kind: activity.kind, title: activity.title }, mode, variants, result, extras });
}
const accountOf = (bank, levels = {}) => fx.accountWith({
  bank: typeof bank === 'string' ? fx.bank(bank) : Object.entries(bank).map(([name, qty]) => ({ id: idOf(name), qty })),
  skills: Object.fromEntries(Object.entries({ mining: 70, attack: 80, fishing: 70, woodcutting: 70, agility: 70, ...levels }).map(([skill, level]) => [skill, { level, xp: 0, rank: null }])),
});
// The faults of a setup after one change to it.
const faultsOf = (view, own, change = () => {}) => {
  const doctored = structuredClone(view);
  change(doctored);
  return skillingCheck(doctored, { data: data(), ...own }).map((each) => each.problem);
};
const cellOf = (view, name) => [...view.result.inventories, ...view.extras].flatMap((inventory) => [...inventory.cells, ...inventory.overflow]).find((cell) => cell?.ref?.wikiName === name);
const blank = (slot) => Object.assign(slot, { pick: null, reason: reason('KEEP_EMPTY', { why: 'noHelp', skill: 'Mining' }), skipped: [] });
const wear = (slot, name) => Object.assign(slot, { pick: { ...slot.pick, ownedId: idOf(name), name }, reason: reason('SKILL_ITEM', { skill: 'Mining', says: 'Helps.' }) });

describe('dry run, skilling: what it reads from the wiki', () => {
  it('dryRunSkilling: the levels of the tools are those of the wiki\'s own tables and sentences', () => {
    const tools = readTools(pages());
    const levels = (name) => { const { kind, skill, level, attack, agility, quest } = tools.get(name); return [kind, skill, level, attack, agility, quest]; };
    expect(levels('rune pickaxe')).toEqual(['pickaxe', 'mining', 41, 40, 1, null]);
    expect(levels('black pickaxe')).toEqual(['pickaxe', 'mining', 11, 10, 1, null]);
    expect(levels('crystal axe')).toEqual(['axe', 'woodcutting', 71, 70, 50, 'Song of the Elves']);
    // The note "Also requires 85 to use" of the infernal tools is what making one asks.
    expect(levels('infernal pickaxe')).toEqual(['pickaxe', 'mining', 61, 60, 1, null]);
    expect(levels('harpoon')).toEqual(['harpoon', 'fishing', 35, 1, 1, null]);
    expect(levels('infernal harpoon')).toEqual(levels('dragon harpoon'));
    expect(levels('crystal harpoon')).toEqual(['harpoon', 'fishing', 71, 70, 50, 'Song of the Elves']);
    expect(readTools(new Map()).get('rune pickaxe')).toBeUndefined();
  });

  it('dryRunSkilling: what the wiki lists for a skill: its items, and an outfit by the picture of a piece', () => {
    const skills = readEquipmentPage(EQUIPMENT_PAGE);
    expect(Object.fromEntries([...skills].map(([skill, own]) => [skill, own.items]))).toEqual({
      agility: ['Agility cape'], cooking: ['Cooking gauntlets', 'Infernal harpoon'], fishing: ["Rada's blessing 1", "Rada's blessing 2"], runecraft: [], smithing: ['Varrock armour 1', 'Varrock armour 2'],
      mining: ['Amulet of glory', 'Mining gloves', 'Superior mining gloves', 'Varrock armour 1', 'Varrock armour 2', 'Coal bag', 'Celestial ring'],
    });
    expect(skills.get('fishing').outfits).toEqual(['Angler hat', 'Spirit angler headband']);
    const { listed } = data();
    expect(listed.get('mining').ids.has(idOf('Prospector boots'))).toBe(true);
    expect(listed.get('runecraft').ids.has(idOf('Robe top of the Eye'))).toBe(true);
    // The Infernal harpoon cooks on the side; it is a tool of Fishing.
    expect(listed.get('cooking').ids.has(idOf('Infernal harpoon'))).toBe(false);
  });

  it('dryRunSkilling: the gear tables of a page with their notes left out, and the bones of an altar', () => {
    const [table, second] = readGearTables("x {{Recommended equipment\n|style = One\n|head1 = {{plink|Prospector helmet}}{{efn|Not a {{plink|Rune full helm}}|name=a}}\n|head2 = {{Plink|Graceful hood}} /\n{{plink|Mitre|pic=Zamorak mitre}}\n|2h1 = {{plink|Dragon felling axe}}\n|weapon1 = {{plink|Dragon axe}}\n}}\n{{Recommended equipment|style=Two\n|ring1 = {{plinkp|Celestial ring}}\n}}");
    expect(table).toEqual({ style: 'One', slots: { head: ['Prospector helmet', 'Graceful hood', 'Mitre'], twoHanded: ['Dragon felling axe'], weapon: ['Dragon axe'] } });
    expect(second.slots).toEqual({ ring: ['Celestial ring'] });
    const prices = '{| class="wikitable"\n! Bone\n! XP/h (Other)\n|-\n| {{plinkt|Ashes}}\n| 1\n|}';
    const bones = '{| class="wikitable"\n! Bone\n! XP/h (Chaos)\n|-\n| {{plinkt|Dragon bones}}\n| {{coins|2}}\n|-\n| {{plinkt|Bones}}\n| 3\n|}';
    expect(readGoods(`\n${prices}\n\n${bones}\n\nThe end`, 'XP/h (Chaos)')).toEqual(['Dragon bones', 'Bones']);
    expect(readGoods('', 'XP/h (Chaos)')).toEqual([]);
  });

  it('dryRunSkilling: a quote stands as the page writes it or as it reads, and one that does not is named', () => {
    const texts = new Map([['Axe of fire', "The '''axe''' is made by using a [[stone|smouldering stone]] on a [[dragon axe]], requiring 61 [[Woodcutting]]{{Boostable|no}} to create.{{efn|Not {{SCP|Agility|5}}.}}\n* {{SCP|Mining|43|link=yes}}\n* Started {{SCP|Quest}} [[The Giant Dwarf]]"]]);
    const said = (...quotes) => quoteProblems({ rows: quotes.map((quote) => ({ evidence: [{ page: 'Axe of fire', quote }] })) }, texts);
    expect(said('using a smouldering stone on a dragon axe, requiring 61 Woodcutting to create', '* {{SCP|Mining|43|link=yes}}', '43 Mining', 'Started The Giant Dwarf')).toEqual({ checked: 4, problems: [] });
    expect(said('requiring 62 Woodcutting').problems).toEqual(['quote: "requiring 62 Woodcutting" does not stand in "Axe of fire"']);
    expect(quoteProblems({ page: 'Nowhere', quote: 'Anything' }, texts).problems).toEqual(['quote: "Nowhere" is not saved']);
    // Every pair of hand tools has the sentence that says so.
    expect(quoteProblems(HAND_JOBS, texts).checked).toBe(HAND_JOBS.length);
  });
});

describe('dry run, skilling: the check of a setup', () => {
  const skiller = () => accountOf('skiller');
  const general = (account = skiller(), options) => [shown(fx.generalActivity('mining'), account, options), { account, kind: 'general', skill: 'mining' }];
  const stars = (account = skiller(), options) => [shown(fx.skillingActivity('Shooting Stars'), account, options), { account, kind: 'place', skill: 'mining' }];

  it('dryRunSkilling: finds nothing in sound setups, in either mode', () => {
    for (const mode of ['bank', 'recommended']) {
      expect(faultsOf(...general(skiller(), { mode })), mode).toEqual([]);
      expect(faultsOf(...stars(skiller(), { mode })), mode).toEqual([]);
    }
    const low = accountOf('skiller', { mining: 45, attack: 30 });
    expect(faultsOf(...general(low))).toEqual([]);
    expect(faultsOf(...stars(low))).toEqual([]);
  });

  it('dryRunSkilling: a tool above the level, worn or packed, two of a kind, and one that is missing', () => {
    expect(faultsOf(...stars(), (view) => wear(view.result.slots.weapon, 'Crystal pickaxe'))).toEqual(['toolAboveLevel: Crystal pickaxe is worn; it asks 71 mining and 70 attack']);
    const low = accountOf('skiller', { attack: 30 });
    expect(faultsOf(...stars(low), (view) => { view.result.slots.weapon.tool = undefined; wear(view.result.slots.weapon, 'Rune pickaxe'); }))
      .toEqual(['toolAboveLevel: Rune pickaxe is worn; it asks 41 mining and 40 attack', 'twoTools: inventory 1: 2 of the kind pickaxe']);
    expect(faultsOf(...general(low), (view) => { cellOf(view, 'Rune pickaxe').ref.wikiName = 'Crystal pickaxe'; })).toEqual(['toolAboveLevel: inventory 1: Crystal pickaxe is packed; it asks 71 mining']);
    expect(faultsOf(...general(), (view) => blank(view.result.slots.weapon))).toEqual(['blankTool: weapon: blank, and the bank holds Rune pickaxe']);
    expect(faultsOf(...stars(), (view) => blank(view.result.slots.weapon))).toEqual(['blankTool: weapon: blank, and the bank holds Rune pickaxe']);
    // The cell of a hand tool, whose job another held one does.
    const view = shown(fx.skillingActivity('Wintertodt/Strategies'), skiller());
    const own = { account: skiller(), kind: 'boss', skill: 'firemaking' };
    expect(faultsOf(view, own)).toEqual([]);
    expect(faultsOf(view, own, (each) => Object.assign(cellOf(each, 'Fletching knife'), { held: 0, standIn: null }))).toEqual([expect.stringMatching(/^blankTool: .*Fletching knife is blank, and the bank holds Knife$/)]);
    // A mark on one form of a tool is a mark on the other: the one that is held is not missed.
    const hammerless = (unusable) => {
      const account = { ...accountOf({ 'Imcando hammer (off-hand)': 1, 'Rune axe': 1 }), manual: { unusable: unusable.map(idOf) } };
      return faultsOf(shown(fx.skillingActivity('Wintertodt/Strategies'), account), { ...own, account }, (each) => { blank(each.result.slots.shield); Object.assign(cellOf(each, 'Hammer'), { held: 0, standIn: null }); }).filter((line) => /hammer/i.test(line));
    };
    expect(hammerless([])).toEqual([expect.stringMatching(/Hammer is blank, and the bank holds Imcando hammer/)]);
    expect(hammerless(['Imcando hammer'])).toEqual([]);
  });

  it('dryRunSkilling: a blank slot beside a held item of the list, one worn for run energy alone, and a blank without a word', () => {
    expect(faultsOf(...general(), (view) => blank(view.result.slots.hands))).toEqual([expect.stringMatching(/^blankSlot: hands: blank, and the bank holds (?:Mining|Graceful) gloves$/)]);
    expect(faultsOf(...general(), (view) => Object.assign(view.result.slots.hands, { pick: { ownedId: idOf('Graceful gloves'), name: 'Graceful gloves' }, reason: reason('SKILL_WEIGHT', { skill: 'Mining' }), skipped: [] })))
      .toEqual(['blankSlot: hands: Graceful gloves is worn for run energy, and the bank holds Mining gloves']);
    expect(faultsOf(...general(), (view) => blank(view.result.slots.legs))).toEqual(['blankSlot: legs: blank, and the bank holds Graceful legs']);
    expect(faultsOf(...stars(), (view) => blank(view.result.slots.cape))).toEqual([expect.stringMatching(/^blankSlot: cape: blank, and the bank holds (?:Ardougne cloak 2|Graceful cape)$/)]);
    // The slot says why the item is passed over.
    expect(faultsOf(...general(), (view) => Object.assign(blank(view.result.slots.hands), { skipped: ['Mining gloves', 'Graceful gloves'].map((item) => ({ ref: { wikiName: item }, reason: reason('SKIP_CANT_WEAR', { item, requirement: '75 Mining', have: '70' }) })) }))).toEqual([]);
    expect(faultsOf(...general(), (view) => { view.result.slots.ring.reason = null; })).toEqual(['silentBlank: ring']);
  });

  it('dryRunSkilling: combat bonuses, what is on no list, a ranking of the wiki, and a set tab on a setup of a skill', () => {
    expect(faultsOf(...general(), (view) => { view.result.slots.neck.reason = reason('FILL_STAT', { basis: 'slotStat', metric: 'strength bonus', value: 8 }); })).toEqual([expect.stringMatching(/^statFill: neck: Amulet of glory/)]);
    expect(faultsOf(...general(), (view) => wear(view.result.slots.ring, 'Berserker ring'))).toEqual(['notOnList: ring: Berserker ring']);
    expect(faultsOf(...general(), (view) => { view.result.slots.neck.reason = reason('WIKI_TOP', {}); })).toEqual(["firstChoice: The wiki's first choice for this slot."]);
    expect(faultsOf(...stars(), (view) => { view.result.slots.neck.reason = reason('WIKI_TOP', {}); })).toEqual([]);
    expect(faultsOf(...stars(), (view) => { view.variants.push({ label: 'Void', tab: { kind: 'set' } }); })).toEqual(['tabOffered: Void']);
  });

  it('dryRunSkilling: what the table gives a skill and "Skilling equipment" does not list is known: a skill cape that saves weight, a kit, light pieces', () => {
    const account = accountOf({ 'Agility cape': 1, 'Forestry kit': 1, 'Boots of lightness': 1, 'Rune pickaxe': 1, 'Rune axe': 1 });
    const mining = shown(fx.generalActivity('mining'), account);
    expect([mining.result.slots.cape, mining.result.slots.feet].map((slot) => slot.pick?.name)).toEqual(['Agility cape', 'Boots of lightness']);
    expect(faultsOf(mining, { account, kind: 'general', skill: 'mining' })).toEqual([]);
    const woodcutting = shown(fx.generalActivity('woodcutting'), account);
    expect(woodcutting.result.slots.cape.pick?.name).toBe('Forestry kit');
    expect(faultsOf(woodcutting, { account, kind: 'general', skill: 'woodcutting' })).toEqual([]);
    // A light piece saves nothing where the player stands still, and is missed where the skill moves.
    expect(faultsOf(shown(fx.generalActivity('smithing'), account), { account, kind: 'general', skill: 'smithing' }, (view) => wear(view.result.slots.feet, 'Boots of lightness'))).toEqual(['notOnList: feet: Boots of lightness']);
    expect(faultsOf(mining, { account, kind: 'general', skill: 'mining' }, (view) => blank(view.result.slots.feet))).toEqual(['blankSlot: feet: blank, and the bank holds Boots of lightness']);
  });

  it('dryRunSkilling: an item of the wiki\'s table that Recommended does not show', () => {
    expect(faultsOf(...stars(skiller(), { mode: 'recommended' }), (view) => { view.result.slots.ring.rows.splice(0, 1); })).toEqual(['listLost: ring: Celestial ring']);
  });

  it('dryRunSkilling: the gear of a fight is filled by what the place is dressed for, has its risk, and no blank cell of bones beside other bones', () => {
    const account = accountOf({ 'Dragon bones': 900, 'Unholy book': 1, "Ahrim's staff": 1, Shark: 50 });
    const view = shown(fx.skillingActivity('Pay-to-play Prayer training'), account, { label: 'High Magic defence', risk: true });
    const own = { account, kind: 'place', skill: 'prayer' };
    const altarOf = (name) => skillingCheckData({ tables: fx.tables(), values: VALUES, pages: pages().set('Pay-to-play Prayer training', `${fx.skillingRawPage('Pay-to-play Prayer training').content}\n{| class="wikitable"\n! XP/h (Chaos)\n|-\n| {{plinkt|Superior dragon bones}}\n| 1\n|-\n| {{plinkt|${name}}}\n| 2\n|}`) });
    const altar = altarOf('Dragon bones');
    const check = (change = () => {}) => {
      const doctored = structuredClone(view);
      change(doctored);
      return skillingCheck(doctored, { data: altar, ...own }).map((each) => each.problem);
    };
    expect(check()).toEqual([]);
    expect(check((each) => { each.result.risk = null; })).toEqual(['riskMissing: Chaos Temple altar']);
    expect(check((each) => { each.result.slots.shield.reason = reason('FILL_STAT', { basis: 'slotStat', metric: 'strength bonus', value: 6 }); })).toEqual([expect.stringMatching(/^fightFill: shield: Unholy book/)]);
    expect(check((each) => { each.result.slots.weapon.reason = reason('FILL_STAT', { basis: 'slotStat', metric: 'total defence bonus', value: 6 }); })).toEqual([expect.stringMatching(/^fightFill: weapon: Ahrim's staff/)]);
    const bonesOf = (each) => each.result.inventories[0].cells.filter((cell) => cell?.ref?.wikiName === 'Superior dragon bones');
    expect(check((each) => { bonesOf(each).at(-1).held = 0; })).toEqual(['blankGoods: inventory 1: Superior dragon bones is blank, and the bank holds Dragon bones']);
    // A bank with fewer than the stack the first cell names has them all in that one.
    const few = accountOf({ 'Dragon bones': 5 });
    const short = shown(fx.skillingActivity('Pay-to-play Prayer training'), few, { label: 'High Magic defence', risk: true });
    expect(bonesOf(short).map((cell) => cell.held).slice(0, 2)).toEqual([5, 0]);
    expect(skillingCheck(short, { data: altar, ...own, account: few })).toEqual([]);
    // The blessed bones of the same name are another item, which the table of the altar does not name.
    const blessed = fx.accountWith({ bank: [{ id: 29376, qty: 3 }], skills: few.sections.skills.value });
    expect(skillingCheck(shown(fx.skillingActivity('Pay-to-play Prayer training'), blessed, { label: 'High Magic defence', risk: true }), { data: altarOf('Dagannoth bones'), ...own, account: blessed })).toEqual([]);
    const plainBones = accountOf({ 'Dagannoth bones': 3 });
    expect(skillingCheck(short, { data: altarOf('Dagannoth bones'), ...own, account: plainBones })).toContainEqual({ fault: 'blankGoods', problem: 'blankGoods: inventory 1: Superior dragon bones is blank, and the bank holds Dagannoth bones' });
  });

  it('dryRunSkilling: imports nothing of the skilling modules or the app\'s process, and reaches no network', () => {
    const source = readFileSync(SCRIPT, 'utf8').replaceAll('\r\n', '\n');
    const imports = source.split('\n').filter((line) => /^\s*import\b|\bfrom\s+'|import\(/.test(line));
    for (const line of imports) expect(line).not.toMatch(/shared\/skilling\/|setup\/(?:setTabs|switches|select|inventory)\.js|src\/main\//);
    expect(imports.filter((line) => /\.\.\/src\//.test(line))).toEqual(["import { reasonSentence } from '../src/shared/setup/reasons.js';"]);
    const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    expect(code).not.toMatch(/\b(?:fetch|XMLHttpRequest|WebSocket|node:https?|node:net|child_process)\b/);
  });
});

describe('dry run, skilling: the arguments, the report and the verdict', () => {
  it('dryRunSkilling: one bank or all eight, and no folder of RuneLite', () => {
    expect(() => skillingArgs([])).toThrow(/--saved is required/);
    expect(() => skillingArgs(['--saved', 'x', '--bank', 'mine'])).toThrow(/--bank is one of early, mid/);
    expect(() => skillingArgs(['--saved', 'x', '--cache', 'C:/Users/someone/.runelite/x'])).toThrow(/refused: --cache/);
    expect(() => skillingArgs(['--saved', 'x', '--account', 'y'])).toThrow(/unknown argument: --account/);
    expect(skillingArgs(['--saved', os.tmpdir(), '--cache', 'c', '--read'])).toMatchObject({ cache: 'c', banks: [...SKILLING_BANKS], read: true });
    expect(skillingArgs(['--saved', os.tmpdir(), '--bank', 'skiller'])).toMatchObject({ banks: ['skiller'], read: false });
  });

  it('dryRunSkilling: a report of numbers, and a verdict that names every kind of fault and a run that checked nothing', () => {
    const stats = (faults = {}, more = {}) => ({ accounts: 24, skills: 408, activities: 960, views: 2652, quotes: 312, faults: { ...Object.fromEntries(SKILLING_FAULTS.map((fault) => [fault, 0])), ...faults }, ms: { slowestSetup: 7, slowestPage: 6, pass: 20000 }, ...more });
    expect(skillingVerdict(stats())).toEqual([]);
    const lines = skillingReport(stats());
    expect(new Set(lines).size).toBe(lines.length);
    for (const line of lines) expect(line).toMatch(LINE);
    for (const fault of SKILLING_FAULTS) {
      expect(skillingVerdict(stats({ [fault]: 1 })), fault).toEqual([expect.stringMatching(/^skilling: 1 \S/)]);
      expect(skillingVerdict(stats({ [fault]: 2 })), fault).toEqual([expect.stringMatching(/^skilling: 2 \S/)]);
    }
    expect(skillingVerdict(stats({}, { views: 0 }))).toEqual(['skilling: no views were checked']);
    expect(skillingVerdict(stats({}, { ms: { slowestSetup: 180, slowestPage: 6, pass: 1 } }))).toEqual(['skilling: slowestSetup took 180 ms, over 100']);
  });

  it('dryRunSkilling: the accounts of a bank: its own levels, a new account, and one nothing is known of', () => {
    const [own, fresh, unknown] = ['own', 'new', 'unknown'].map((form) => skillingAccount('skiller-low', form, fx.FIXTURE_NOW));
    expect([own, fresh].map((account) => account.sections.skills.value.mining.level)).toEqual([45, 1]);
    expect(fresh.sections.bank).toEqual(own.sections.bank);
    expect([unknown.sections.skills, unknown.sections.quests]).toEqual([null, null]);
    expect(new Set([own.id, fresh.id, unknown.id]).size).toBe(3);
    // The fourth holds what the skilling table names beside its bank: kits, traps and light pieces are in no other.
    const kit = idOf('Forestry kit');
    expect(data().tableIds).toEqual(expect.arrayContaining(['Forestry kit', 'Agility cape', 'Boots of lightness', 'Box trap', 'Graceful hood', 'Rune pickaxe', 'Imcando hammer (off-hand)'].map(idOf)));
    const table = skillingAccount('skiller-low', 'table', fx.FIXTURE_NOW, [kit, 11920]);
    expect(table.sections.skills).toEqual(own.sections.skills);
    expect(table.sections.bank.value.items).toEqual([...own.sections.bank.value.items, { id: kit, qty: 40 }]);
  });
});

describe('dry run, skilling: the pass over the fixtures', () => {
  let dir = null;
  let world = null;
  beforeAll(async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), 'gearscape-skilling-'));
    const raw = fixtureRaw();
    raw.pages = new Map([...raw.pages, ...fx.SKILLING_GOLDEN.map((title) => [title, fx.skillingRawPage(title)])]);
    raw.bucketRows = [...raw.bucketRows, ...fx.skillingBucketRows()];
    await writeDatasetCache(dir, await datasetValues(raw, { slices: true }), Date.now());
    world = await skillingWorld({ cache: dir, tables: fx.tables(), pages: pages() });
  }, 60000);
  afterAll(async () => {
    if (dir !== null) await rm(dir, { recursive: true, force: true });
  });

  it('dryRunSkilling: builds every skill and place in both modes, meets the golden pages, and finds no fault but quotes the fixtures do not hold', async () => {
    // The short "Skilling equipment" above names four outfits, so the form that holds every one is left to the saved pages.
    const { stats, problems } = await measureSkilling(world, { banks: ['skiller', 'skiller-low', 'mid'], forms: ['own', 'new', 'unknown'], now: fx.FIXTURE_NOW });
    expect(problems.filter((problem) => !problem.startsWith('quote: '))).toEqual([]);
    expect(stats).toMatchObject({ accounts: 9, skills: 9 * 17, activities: 9 * 40 });
    expect(stats.views).toBeGreaterThan(stats.activities * 2);
    expect(Object.entries(stats.faults).filter(([fault, count]) => count > 0 && fault !== 'quote')).toEqual([]);
  }, 120000);

  it('dryRunSkilling: a golden page that differs is named by its slot, its cell or its sentence', async () => {
    const { engines, held, settings } = world;
    const views = async (bankName) => {
      const account = skillingAccount(bankName, 'own', fx.FIXTURE_NOW);
      held.set(account.id, account);
      settings.mode = 'bank';
      return new Map(await Promise.all(Object.keys(SKILLING_GOLDEN[bankName]).map(async (id) => [id, structuredClone(await engines.setup(account.id, { activityId: id, variantId: null, onTask: false, monster: null }))])));
    };
    const skiller = await views('skiller');
    expect(goldenProblems('skiller', skiller, world.data)).toEqual([]);
    blank(skiller.get('skilling:shooting-stars').result.slots.cape);
    Object.assign(cellOf(skiller.get('boss:wintertodt'), 'Fletching knife'), { held: 0, standIn: null });
    skiller.delete('skilling:forestry');
    expect(goldenProblems('skiller', skiller, world.data)).toEqual(['skilling:shooting-stars: cape is blank, not Ardougne cloak 2', 'skilling:forestry: no setup', 'boss:wintertodt: the cell of Fletching knife is blank, not Knife']);
    const low = await views('skiller-low');
    low.get('skilling:mining').result.slots.weapon.skipped = [];
    expect(goldenProblems('skiller-low', low, world.data)).toEqual(['skilling:mining: the weapon slot does not say "Dragon pickaxe: needs 61 Mining. You have 45."']);
    expect(goldenProblems('early', new Map(), world.data)).toEqual([]);
  });

  it('dryRunSkilling: what a player reads, every skill once and a shared place under the first of its skills', async () => {
    const lines = await readSkilling(world, 'skiller-low', fx.FIXTURE_NOW);
    expect(lines.filter((line) => line.startsWith('######## '))).toHaveLength(17);
    expect(lines).toContain('######## Mining, level 45, Rune pickaxe, places 5');
    expect(lines.find((line) => line.includes('Carried: wielding it needs 40 Attack and you have 30.'))).toMatch(/^ {6}1 x Rune pickaxe: /);
    expect(lines.join('\n')).not.toMatch(/undefined|\[object/);
  });
});
