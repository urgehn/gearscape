// The skilling pass of the dry run (stage 3b part 2 plan, section 7): every skill, its general setup,
// its places and the bosses it is trained at, for every synthetic bank, in both setup modes, each setup
// held to a check of this script's own.
//
//   node scripts/dry-run-skilling.mjs --saved <dir> [--cache <dir>] [--bank <name>] [--read]
//
//   --saved  the folder with the saved wiki data (read only)
//   --cache  where the dataset cache is written; without it a folder of this script's own in the
//            temporary folder, which is emptied first
//   --bank   one bank; without it all eight
//   --read   prints what the page of every skill shows, as a player reads it, in place of the checks
//
// The check works its facts out again from the wikitext of the saved pages, and asks the modules of
// src/shared/skilling/ for none: the level a pickaxe, an axe and a harpoon asks from their own pages,
// what the wiki lists for a skill from "Skilling equipment", the pieces of an outfit from the equipment
// rows its picture leads to, the gear of a place from the template on its page, and the bones of an altar
// from the table of its page. Names are matched to items by the reading of the switch check
// (scripts/dry-run-sets.mjs). What GearScape judges and no page says (which skills are trained on the
// move, what saves weight, what a place is dressed for) and what stands for a skill on another page than
// "Skilling equipment" it reads from src/shared/data/skilling.json, whose quotes it holds to the pages.
//
// It prints counts and times, and one line per fault with the bank, the setup and the item. Every bank is
// synthetic; an account file is not read. It is offline: the network it hands the engines fails every
// request, and a request that was tried is a fault.

import { rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { reasonSentence } from '../src/shared/setup/reasons.js';
import { readBossKeys } from './data/build-boss-keys.mjs';
import { loadSaved, savedRoot } from './data/saved.mjs';
import { datasetValues, writeDatasetCache } from './data/seed-cache.mjs';
import { readTables, skillingPagesOf } from './data/validate-curated.mjs';
import { readSlayerTables } from './data/validate-slayer.mjs';
import { offlineEngines, syntheticAccount } from './dry-run.mjs';
import { switchCheck, switchCheckData, switchTally } from './dry-run-sets.mjs';
import { readTravelTables } from './dry-run-travel.mjs';

const USAGE = 'usage: node scripts/dry-run-skilling.mjs --saved <dir> [--cache <dir>] [--bank early|mid|late|edge|void|sets|skiller|skiller-low] [--read]';
export const SKILLING_BANKS = Object.freeze(['early', 'mid', 'late', 'edge', 'void', 'sets', 'skiller', 'skiller-low']);
const DEFAULT_CACHE = path.join(os.tmpdir(), 'gearscape-dry-run-skilling-cache');
const MODES = ['bank', 'recommended'];
// The accounts a bank is run for: its own levels, those of a new account, one whose levels and quests no
// sync has told, and its own levels with everything in the bank that the skilling table names.
export const SKILLING_FORMS = Object.freeze(['own', 'new', 'unknown', 'table']);
// The most a build may take, in milliseconds: the budget of a setup of the boss pass, and the same for
// the page of a skill.
export const SKILLING_BUDGETS_MS = Object.freeze({ slowestSetup: 100, slowestPage: 100 });

const WORN = ['weapon', 'shield', 'head', 'cape', 'neck', 'ammo', 'body', 'legs', 'hands', 'feet', 'ring'];
const PIECES = ['head', 'body', 'legs', 'hands', 'feet'];
// The bosses whose page is a page of a skill: their gear is tools and outfits, as a place's is.
const SKILL_BOSSES = ['boss:wintertodt', 'boss:tempoross', 'boss:zalcano'];
const OF_SKILLING = new RegExp(`^(skilling:|(${SKILL_BOSSES.join('|')})\\b)`);

// The faults, in the order the report and the verdict name them, with the words of both.
const FAULTS = Object.freeze({
  threw: ['call into the engines threw', 'calls into the engines threw'],
  notBuilt: ['setup did not build', 'setups did not build'],
  quote: ['quote does not stand in its saved page', 'quotes do not stand in their saved page'],
  statFill: ['slot of a skill is filled by combat bonuses', 'slots of a skill are filled by combat bonuses'],
  fightFill: ['slot of a place is filled by what it is not dressed for', 'slots of a place are filled by what it is not dressed for'],
  toolAboveLevel: ['tool asks more than the account has', 'tools ask more than the account has'],
  blankSlot: ['slot is blank beside a held item the wiki lists', 'slots are blank beside a held item the wiki lists'],
  silentBlank: ['blank slot says nothing', 'blank slots say nothing'],
  notOnList: ['worn item is on no list of the wiki for the skill', 'worn items are on no list of the wiki for the skill'],
  blankTool: ['tool is missing while the bank holds one that does the job', 'tools are missing while the bank holds one that does the job'],
  blankGoods: ['slot for bones is blank while the bank holds others', 'slots for bones are blank while the bank holds others'],
  twoTools: ['setup has two tools of one kind', 'setups have two tools of one kind'],
  firstChoice: ['composed setup speaks of a ranking of the wiki', 'composed setups speak of a ranking of the wiki'],
  listLost: ['item of a gear table of the wiki is not shown', 'items of a gear table of the wiki are not shown'],
  tabOffered: ['set tab stands on a setup of a skill', 'set tabs stand on a setup of a skill'],
  riskMissing: ['place in the Wilderness is without its risk', 'places in the Wilderness are without their risk'],
  sentence: ['sentence says what it must not', 'sentences say what they must not'],
  golden: ['golden line differs', 'golden lines differ'],
  selfCheck: ['line of the self check', 'lines of the self check'],
  switches: ['fault of the switch check', 'faults of the switch check'],
  requests: ['request was tried', 'requests were tried'],
});
export const SKILLING_FAULTS = Object.freeze(Object.keys(FAULTS));

const isObject = (value) => value !== null && typeof value === 'object';
const isText = (value) => typeof value === 'string' && value.trim() !== '';
const listOf = (value) => (Array.isArray(value) ? value : []);
const lower = (value) => (typeof value === 'string' ? value.trim().toLowerCase() : '');
const distinct = (values) => [...new Set(values)];
const plain = (text) => String(text).replace(/[^A-Za-z0-9 ._()-]/g, '');
// A name without its version and without what stands in brackets behind it: "Mining cape(t)" is a
// Mining cape, "Amulet of glory(1)" an Amulet of glory, "Graceful hood (Hosidius)" a Graceful hood.
const stem = (name) => lower(String(name ?? '').split('#')[0].replace(/\s*\([^)]*\)\s*$/, ''));

// --- What the saved pages say --------------------------------------------------------------------

const withoutComments = (text) => String(text ?? '').replace(/<!--[\s\S]*?-->/g, '');
// Every item a piece of wikitext names with the item template: {{plink|X}}, {{plinkt|X|pic=...}}, {{plinkp|X}}.
const plinks = (text) => [...String(text).matchAll(/\{\{plink[pt]?\|([^{}|]+)/gi)].map(([, name]) => name.trim());

// The wiki's tables of the pickaxes and the axes: "|{{plinkt|<item>}}", then the level in the skill, then
// the Attack level that wields it, each in a cell of its own. A note in a cell ("Also requires 85 Smithing
// to use", of the infernal tools) is not read: their own pages name 85 as what making one asks.
const TOOL_ROW = /\|\s*\{\{plinkt\|([^{}|]+)[^\n]*\n\s*\|\s*(\d+)[^\n]*\n\s*\|\s*(\d+)/g;
const CRYSTAL = /^crystal (pickaxe|axe|felling axe|harpoon)$/;
// The harpoons, each with the page its levels are read from: the barb-tail harpoon "functions as a
// wieldable harpoon", and the infernal one behaves as the Dragon harpoon it is made of, where its own page
// names what making one asks.
const HARPOONS = [['Harpoon', 'Harpoon'], ['Barb-tail harpoon', 'Harpoon'], ['Dragon harpoon', 'Dragon harpoon'], ['Infernal harpoon', 'Dragon harpoon'], ['Crystal harpoon', 'Crystal harpoon']];

// pages: Map<title, wikitext>. → Map<lower name, { name, kind, skill, level, attack, agility, quest }>
export function readTools(pages) {
  const tools = new Map();
  const put = (row) => tools.set(lower(row.name), row);
  for (const [page, kind, skill] of [['Pickaxe', 'pickaxe', 'mining'], ['Axe', 'axe', 'woodcutting']]) {
    for (const [, name, level, attack] of String(pages.get(page) ?? '').matchAll(TOOL_ROW)) {
      const crystal = CRYSTAL.test(lower(name));
      put({ name: name.trim(), kind, skill, level: Number(level), attack: Number(attack), agility: crystal ? 50 : 1, quest: crystal ? 'Song of the Elves' : null });
    }
  }
  // A harpoon says its levels in a sentence of a page: "requires 61 [[Fishing]] to use and 60 [[Attack]]
  // to wield"; the plain one, "can be used to catch [[tuna]] at level 35".
  for (const [name, page] of HARPOONS) {
    const text = String(pages.get(page) ?? '');
    const asks = /'''[^']*harpoon'''[^.]*\brequires?\b[^.]*\bto wield|\bIt requires?\b[^.]*\bto wield/i.exec(text)?.[0] ?? '';
    const asked = (skill) => Number(new RegExp(`(\\d+) \\[\\[${skill}\\]\\]`).exec(asks)?.[1] ?? 1);
    const plainLevel = Number(/used to catch[^.]*?\bat level (\d+)/i.exec(text)?.[1] ?? 1);
    put({ name, kind: 'harpoon', skill: 'fishing', level: page === 'Harpoon' ? plainLevel : asked('Fishing'), attack: asked('Attack'), agility: asked('Agility'), quest: CRYSTAL.test(lower(name)) ? 'Song of the Elves' : null });
  }
  return tools;
}

// Every item name anywhere in the skilling table: its outfits, items, tools, kits and pouches.
const ITEM_KEYS = new Set(['name', 'names', 'looks', 'offHand']);
const namesIn = (value) => (isObject(value) ? Object.entries(value).flatMap(([key, inner]) => {
  if (key === 'pieces') return Object.values(inner).flat();
  return ITEM_KEYS.has(key) ? listOf(inner).concat(isText(inner) ? inner : []) : namesIn(inner);
}) : []);

// The first cell of a table row after its headers: up to the next cell or the end of the row.
const firstCell = (row) => {
  const body = row.split('\n').filter((line) => !line.startsWith('!')).join('\n');
  const at = body.indexOf('|');
  if (at === -1) return '';
  const rest = body.slice(at + 1);
  const end = rest.search(/\n\s*\|/);
  return end === -1 ? rest : rest.slice(0, end);
};

// text: the wikitext of "Skilling equipment". → Map<skill, { items: [name], outfits: [pic] }>
//   items: what the table "Individual items" lists; outfits: the picture of each outfit of the skill,
//   which is one of its pieces.
export function readEquipmentPage(text) {
  const skills = new Map();
  const [sets, items = ''] = withoutComments(text).split(/==\s*Individual items\s*==/);
  const read = (part, put) => {
    let skill = null;
    for (const row of part.split(/\n\|-[^\n]*/)) {
      const header = /^!.*\{\{SCP\|([A-Za-z]+)/m.exec(row);
      if (header) skill = lower(header[1]);
      if (skill === null) continue;
      if (!skills.has(skill)) skills.set(skill, { items: [], outfits: [] });
      put(skills.get(skill), firstCell(row));
    }
  };
  read(sets, (own, cell) => own.outfits.push(...[...cell.matchAll(/\{\{plinkt\|[^{}]*?\|pic=([^{}|]+)/g)].map(([, pic]) => pic.trim())));
  read(items, (own, cell) => own.items.push(...plinks(cell), ...[...cell.matchAll(/\[\[File:([^\]|]+)\.png/g)].map(([, name]) => name.trim())));
  return skills;
}

// source: wikitext. at: where a template opens. → the template, up to the braces that close it.
function templateAt(source, at) {
  let depth = 0;
  for (let i = at; i < source.length - 1; i += 1) {
    const two = source.slice(i, i + 2);
    if (two !== '{{' && two !== '}}') continue;
    depth += two === '{{' ? 1 : -1;
    i += 1;
    if (depth === 0) return source.slice(at, i + 1);
  }
  return source.slice(at);
}

// text: the wikitext of a page. → [{ style, slots: { head: [name], ... } }], one per gear template, in the
// order of the page, with the two-handed weapons of a template ("2h1") as `twoHanded`. A note behind an
// item is not one of the items.
export function readGearTables(text) {
  const source = withoutComments(text);
  return [...source.matchAll(/\{\{Recommended[ _]equipment/gi)].map(({ index }) => {
    let body = templateAt(source, index);
    for (let at = body.search(/\{\{efn/i); at !== -1; at = body.search(/\{\{efn/i)) body = body.replace(templateAt(body, at), '');
    const slots = {};
    for (const part of body.split(/\n\s*\|(?=\s*(?:2h|[a-z]+)\d*\s*=)/i).slice(1)) {
      const name = lower(/^\s*(2h|[a-z]+)\d*\s*=/i.exec(part)[1]);
      const slot = name === '2h' ? 'twoHanded' : name;
      if (WORN.includes(slot) || slot === 'twoHanded') (slots[slot] ??= []).push(...plinks(part));
    }
    return { style: /\n\s*\|\s*style\s*=\s*([^\n]*)/i.exec(body)?.[1].trim() ?? null, slots };
  });
}

// text: the wikitext of a page. column: the head of a column of one of its tables. → [name]: the item each
// row of that table opens with.
export function readGoods(text, column) {
  const table = withoutComments(text).split(/\n\{\|/).slice(1).map((part) => part.split(/\n\|\}/)[0]).find((part) => part.includes(column));
  return table === undefined ? [] : table.split(/\n\|-[^\n]*/).flatMap((row) => plinks(firstCell(row)).slice(0, 1));
}

// Words alone, for a quote: links read as their text, and everything but letters and digits dropped.
const squash = (text) => lower(text).replace(/[^\p{L}\p{N}]+/gu, '');
const readable = (text) => String(text)
  .replace(/\[\[File:[^[\]]*(?:\[\[[^\]]*\]\][^[\]]*)*\]\]/gi, ' ')
  .replace(/\{\{Boostable[^{}]*\}\}|\{\{SCP\|[A-Za-z]+\}\}/gi, ' ')
  .replace(/<ref[^>]*\/>|<ref[\s\S]*?<\/ref>|<[^>]+>/g, ' ')
  .replace(/\{\{efn[^{}]*(?:\{\{[^{}]*\}\}[^{}]*)*\}\}/gi, ' ')
  .replace(/\{\{SCP\|([A-Za-z]+)\|(\d+)[^{}]*\}\}/g, '$2 $1')
  .replace(/\{\{[^{}|]+\|([^{}|]+)[^{}]*\}\}/g, '$1')
  .replace(/\[\[(?:[^\]|]*\|)?([^\]|]*)\]\]/g, '$1');

// table: anything that holds { page, quote }. pages: Map<title, wikitext>. → { checked, problems:
// [string] }: every quote of it, wherever it stands, that is in the saved page neither as the page writes
// it nor as it reads.
export function quoteProblems(table, pages) {
  const texts = new Map();
  const problems = [];
  let checked = 0;
  const textOf = (title) => {
    if (!texts.has(title)) {
      const text = pages.get(title);
      texts.set(title, text === undefined ? null : [squash(text), squash(readable(text))]);
    }
    return texts.get(title);
  };
  const walk = (value) => {
    if (!isObject(value)) return;
    if (isText(value.page) && isText(value.quote)) {
      checked += 1;
      const text = textOf(value.page);
      const quote = [squash(value.quote), squash(readable(value.quote))];
      if (text === null) problems.push(`quote: "${value.page}" is not saved`);
      else if (!quote.some((each) => text.some((whole) => whole.includes(each)))) problems.push(`quote: "${value.quote}" does not stand in "${value.page}"`);
    }
    for (const each of Object.values(value)) walk(each);
  };
  walk(table);
  return { checked, problems };
}

// The hand tools that do one another's job, with the sentence of the wiki that says so. does: what does
// the job of the items named under `for`.
export const HAND_JOBS = Object.freeze([
  { does: ['Imcando hammer', 'Imcando hammer (off-hand)'], for: ['Hammer', 'Hallowed hammer'], page: 'Imcando hammer', quote: 'it can be used as a hammer, both while equipped and unequipped' },
  { does: ['Hammer'], for: ['Imcando hammer', 'Hallowed hammer'], page: 'Hammer', quote: 'A hammer is a tool used in the Smithing skill' },
  { does: ["Amy's saw", "Amy's saw (off-hand)"], for: ['Saw', 'Crystal saw'], page: 'Skilling equipment', quote: 'Wieldable variant of a saw, saving an inventory space.' },
  { does: ['Crystal saw'], for: ['Saw', "Amy's saw"], page: 'Saw', quote: 'functionally identical to the normal saw' },
  { does: ['Saw'], for: ['Crystal saw', "Amy's saw"], page: 'Saw', quote: 'It is used along with a hammer in the Construction skill to create furniture.' },
  { does: ['Knife'], for: ['Fletching knife'], page: 'Knife', quote: 'primarily used for fletching logs in the Fletching skill' },
  { does: ["Jeweller's chisel"], for: ['Chisel'], page: "Jeweller's chisel", quote: 'it functions as a normal chisel when used in other situations' },
  { does: ['Chisel'], for: ["Jeweller's chisel"], page: 'Chisel', quote: 'used in the Crafting skill to cut and shape hard non-metals, mainly gems and limestone' },
  { does: ['Magic secateurs'], for: ['Secateurs'], page: 'Magic secateurs', quote: 'Just like normal secateurs, magic secateurs can be used to cure the disease of trees' },
]);

// --- The check of one setup ----------------------------------------------------------------------

// What an open slot of a place may be filled by: the bonuses the tables of its page are dressed for, and
// of the weapon slot the first that a weapon there can give (nothing is fought with it).
const DRESSED = Object.freeze({
  defence: { any: ['magic defence bonus', 'total defence bonus', 'prayer bonus'], weapon: ['magic defence bonus'] },
  prayer: { any: ['prayer bonus', 'total defence bonus'], weapon: ['prayer bonus'] },
  ranged: { any: ['ranged strength', 'ranged attack', 'prayer bonus', 'total defence bonus'], weapon: ['prayer bonus'] },
});
// Codes that tell of a rank or an equal of the wiki: a setup GearScape composes has neither.
const RANK_CODES = ['WIKI_TOP', 'WIKI_RANK', 'WIKI_EQUAL_ALT', 'VARIANT_DEFAULT'];
const STAT_CODES = ['FILL_STAT', 'SPECIAL_MAIN'];
const SKILL_CODE = /^(?:SKILL_|TOOL_|KIT_|INV_FREE$)/;
const FORBIDDEN = /strongest|damage|you own|you do not own/i;

// Every reason of a value: each object with a code and its parameters.
function reasonsOf(value, found = []) {
  if (!isObject(value)) return found;
  if (isText(value.code) && isObject(value.params)) found.push(value);
  for (const each of Object.values(value)) reasonsOf(each, found);
  return found;
}

// tables: the curated tables. values: the dataset values, by name. pages: Map<title, wikitext>.
// → what skillingCheck() reads; see the head of this file for what comes from where.
export function skillingCheckData({ tables, values, pages }) {
  const names = switchCheckData(tables, values);
  const tools = readTools(pages);
  const toolOfId = new Map();
  for (const tool of tools.values()) for (const id of names.resolve(tool.name, null)) if (!toolOfId.has(id)) toolOfId.set(id, tool);
  const lists = readEquipmentPage(pages.get('Skilling equipment') ?? '');
  const gear = listOf(values.equipment).filter((row) => isObject(row) && isText(row.name));

  const everyId = (rows) => distinct(rows.flatMap((row) => [row.id, ...names.resolve(row.name, row.slot)]));
  // The pieces an outfit's picture leads to: the worn items that share the words its name opens with
  // ("Prospector helmet"), or the words it closes with ("Hat of the Eye").
  const piecesOf = (pic) => {
    const close = / of the .+$/.exec(stem(pic))?.[0] ?? null;
    const open = `${stem(pic).split(' ').slice(0, -1).join(' ')} `;
    return everyId(gear.filter((row) => PIECES.includes(row.slot) && (close === null ? lower(row.name).startsWith(open) : stem(row.name).endsWith(close))));
  };
  const table = tables.skilling ?? { skills: [], places: [] };
  const idsOfNames = (wanted) => everyId(wanted.flatMap((name) => gear.filter((row) => stem(row.name) === stem(name))));
  // What saves weight where nothing helps the skill: the Graceful outfit in every colour with the cape that
  // counts as its own, and the light pieces of no outfit.
  const pieceNames = (outfit) => Object.values(outfit?.pieces ?? {}).flat();
  const light = new Set([...everyId(gear.filter((row) => lower(row.name).startsWith('graceful '))), ...idsOfNames([...pieceNames(table.outfits?.graceful), ...pieceNames(table.light)])]);
  const pageIds = new Map();
  for (const row of listOf(values['item-index']?.rows)) pageIds.set(lower(row.page), [...(pageIds.get(lower(row.page)) ?? []), ...row.ids]);
  const listed = new Map([...lists].map(([skill, own]) => {
    // An infernal tool stands under the skill it trains on the side; it is the tool of another.
    const items = own.items.filter((name) => (tools.get(lower(name))?.skill ?? skill) === skill);
    return [skill, { names: new Set(own.items.map(stem)), ids: new Set([...items.flatMap((name) => names.resolve(name, null)), ...own.outfits.flatMap(piecesOf)]) }];
  }));
  // What the table gives a skill beside that page: a kit, a trap that is held.
  const inTable = new Map(table.skills.map((row) => [row.skill, new Set(idsOfNames(listOf(row.items).flatMap((item) => item.names)))]));

  const gearTables = new Map();
  const tablesOfPage = (title) => {
    if (!gearTables.has(title)) gearTables.set(title, readGearTables(pages.get(title) ?? ''));
    return gearTables.get(title);
  };
  const jobs = HAND_JOBS.map((job) => ({ ids: new Set(job.does.flatMap((name) => names.resolve(name, null))), names: new Set(job.for.map(lower)) }));
  return {
    ...names,
    tools,
    toolOfId,
    listed,
    tableIds: distinct(namesIn(table).flatMap((name) => names.resolve(name, null))),
    inTable,
    light,
    idsOfPage: (name) => pageIds.get(lower(name)) ?? [],
    places: new Map(table.places.map((place) => [place.id, place])),
    skills: new Map(table.skills.map((row) => [row.skill, row])),
    tablesOfPage,
    jobs,
    goodsOf: (place) => (place?.goods ? readGoods(pages.get(place.goods.page), place.goods.column) : []),
  };
}

// What a cell of an inventory draws, by name; null for one that draws nothing.
const drawnOf = (cell, data) => (Number.isInteger(cell.standIn?.ownedId) ? data.nameOf(cell.standIn.ownedId) : cell.held > 0 ? (cell.heldAs ?? cell.chosen ?? cell.ref)?.wikiName ?? null : null);

// The names of every alternative of a slot in Recommended, as written and without version and brackets.
const listedNames = (slot) => listOf(slot?.rows)
  .flatMap((row) => listOf(row.parts))
  .flatMap((part) => listOf(part.tiers))
  .flatMap((tier) => listOf(tier.alts))
  .flatMap((alt) => [stem(alt.ref?.wikiName), lower(alt.ref?.wikiName)]);

// The other form of a tool that goes from one hand to the other, as ids: a mark on one is a mark on both.
const OFF_HAND = ' (off-hand)';
function otherForm(id, data) {
  const name = data.nameOf(id) ?? '';
  return data.resolve(name.endsWith(OFF_HAND) ? name.slice(0, -OFF_HAND.length) : `${name}${OFF_HAND}`, null);
}

// What the check knows of an account: its levels and quests (null where no sync told them), what it holds
// whole and has not marked as of no use, and the tools of that it can use.
function accountFacts(account, data) {
  const held = data.holding(account);
  const levels = account.sections?.skills?.value ?? null;
  const quests = account.sections?.quests?.value ?? null;
  const has = (skill, level) => levels === null || (levels[skill]?.level ?? 1) >= level;
  const usable = (tool) => has(tool.skill, tool.level) && (tool.quest === null || quests === null || quests[tool.quest] === undefined || quests[tool.quest] === 'FINISHED');
  const wields = (id, tool) => data.gearOf(id)?.slot === 'weapon' && has('attack', tool.attack) && has('agility', tool.agility);
  const ids = distinct(listOf(account.sections?.bank?.value?.items).map((item) => item.id)).filter((id) => held.qty(id) > 0 && ![id, ...otherForm(id, data)].some(held.marked) && !data.isBroken(id));
  const tools = ids.flatMap((id) => (data.toolOfId.has(id) ? [{ id, tool: data.toolOfId.get(id) }] : [])).filter(({ tool }) => usable(tool));
  return { known: held.known, qty: held.qty, usable, wields, ids, tools };
}

// view: the SetupView of an activity of the Skilling page. own: { data: skillingCheckData(), account,
// kind: 'general'|'place'|'boss', skill }. → [{ fault, problem }], none for a setup that is sound.
export function skillingCheck(view, { data, account, kind, skill }) {
  const faults = [];
  const fault = (name, problem) => faults.push({ fault: name, problem: `${name}: ${problem}` });
  const { result, activity } = view;
  const place = data.places.get(activity.id) ?? null;
  const ofSkill = kind === 'general' || (kind === 'place' ? place?.gear === 'skill' : SKILL_BOSSES.includes(activity.id));
  const composed = kind === 'general';
  const inventories = [...listOf(result.inventories), ...listOf(view.extras)];

  // The words: of what is new with the Skilling page, and of a setup the wiki never wrote.
  const reasons = [...reasonsOf(result), ...reasonsOf(view.extras)];
  for (const each of reasons.filter(({ code }) => SKILL_CODE.test(code))) if (FORBIDDEN.test(reasonSentence(each))) fault('sentence', reasonSentence(each));
  if (composed) for (const each of reasons.filter(({ code }) => RANK_CODES.includes(code))) fault('firstChoice', reasonSentence(each));
  if (ofSkill) for (const variant of listOf(view.variants).filter((each) => each.tab)) fault('tabOffered', variant.label);
  if (isObject(place?.wilderness) && !isObject(result.risk)) fault('riskMissing', activity.title);

  // The gear table of the page this setup is built on, by its place on the page.
  const at = /#g(\d+)/.exec(String(result.variantId))?.[1];
  const own = place === null || at === undefined ? null : data.tablesOfPage(place.page)[Number(at)] ?? null;
  if (result.mode !== 'bank') {
    for (const [slot, names] of Object.entries(own?.slots ?? {})) {
      const shown = new Set(listedNames(result.slots?.[slot]));
      for (const name of names) if (!shown.has(stem(name)) && !shown.has(lower(name))) fault('listLost', `${slot}: ${name}`);
    }
    return faults;
  }

  const facts = accountFacts(account, data);
  if (!facts.known) return faults;
  const slots = WORN.map((slot) => [slot, result.slots?.[slot] ?? null]).filter(([, slot]) => slot !== null);
  const worn = new Map(slots.filter(([, slot]) => slot.pick).map(([slot, { pick }]) => [slot, pick.ownedId]));
  if (ofSkill) {
    checkTools({ fault, data, facts, worn, inventories });
    checkSlots({ fault, data, facts, worn, slots, own, composed, skill, inventories, skills: kind === 'place' ? listOf(place?.skills) : [skill] });
  } else if (place !== null) {
    // What a blank slot of a fight's gear is filled by; ammunition goes with the weapon that fires it.
    for (const [slot, { pick, reason }] of slots.filter(([name]) => name !== 'ammo')) {
      const allowed = DRESSED[place.wears]?.[slot === 'weapon' ? 'weapon' : 'any'] ?? [];
      if (reason?.code === 'FILL_STAT' && !allowed.includes(reason.params.metric)) fault('fightFill', `${slot}: ${pick?.name}: ${reasonSentence(reason)}`);
    }
  }
  for (const [slot, { pick, reason }] of slots) if (pick === null && !isObject(reason)) fault('silentBlank', slot);
  checkGoods({ fault, data, facts, goods: data.goodsOf(place), inventories });
  return faults;
}

// K2, K4 and K5 of the plan: no tool above the account's level, no blank cell of a tool whose job a held
// one does, and one tool of a kind.
function checkTools({ fault, data, facts, worn, inventories }) {
  const toolNamed = (name) => data.tools.get(lower(name)) ?? data.tools.get(stem(name)) ?? null;
  const wornTools = [...worn.values()].flatMap((id) => (data.toolOfId.has(id) ? [{ id, tool: data.toolOfId.get(id) }] : []));
  for (const { id, tool } of wornTools) {
    if (!facts.usable(tool) || !facts.wields(id, tool)) fault('toolAboveLevel', `${data.nameOf(id)} is worn; it asks ${tool.level} ${tool.skill} and ${tool.attack} attack`);
  }
  for (const [k, inventory] of inventories.entries()) {
    const where = `inventory ${k + 1}`;
    const cells = [...listOf(inventory.cells), ...listOf(inventory.overflow)].filter(isObject);
    const drawn = cells.map((cell) => drawnOf(cell, data));
    const packed = drawn.map((name) => (name === null ? null : toolNamed(name))).filter(Boolean);
    for (const tool of packed) if (!facts.usable(tool)) fault('toolAboveLevel', `${where}: ${tool.name} is packed; it asks ${tool.level} ${tool.skill}`);
    const kinds = [...packed, ...wornTools.map(({ tool }) => tool)].map((tool) => tool.kind);
    for (const each of distinct(kinds)) {
      const count = kinds.filter((kind) => kind === each).length;
      if (count > 1) fault('twoTools', `${where}: ${count} of the kind ${each}`);
    }
    const inUse = [...worn.values(), ...drawn.filter((name) => name !== null).flatMap((name) => data.resolve(name, null))];
    for (const [i, cell] of cells.entries()) {
      if (drawn[i] !== null || !isText(cell.ref?.wikiName)) continue;
      const tool = toolNamed(cell.ref.wikiName);
      const other = tool === null || kinds.includes(tool.kind) ? undefined : facts.tools.find((each) => each.tool.kind === tool.kind)?.id;
      const jobs = data.jobs.filter((job) => job.names.has(lower(cell.ref.wikiName)));
      const does = (id) => jobs.some((job) => job.ids.has(id));
      const could = other ?? (inUse.some(does) ? undefined : facts.ids.find(does));
      if (could !== undefined) fault('blankTool', `${where}: ${cell.ref.wikiName} is blank, and the bank holds ${data.nameOf(could)}`);
    }
  }
}

// K1 and K3 of the plan: no slot is filled by combat bonuses, a slot is blank (or worn for run energy
// alone) only where nothing the wiki lists for it is held, unless the slot says why that is passed over;
// and a general setup wears what the wiki lists for the skill and nothing else.
// own: the gear table of the place, null for a general setup. skills: the skills the place trains.
function checkSlots({ fault, data, facts, worn, slots, own, composed, skill, skills, inventories }) {
  // What the setup has already: a saw in the other hand, a grapple packed beside a crossbow that is packed too.
  const inUse = new Set([...[...worn.values()].map(data.nameOf), ...inventories.flatMap(({ cells, overflow }) => [...listOf(cells), ...listOf(overflow)]).filter(isObject).map((cell) => drawnOf(cell, data) ?? '')].map(stem));
  const moves = skills.some((key) => data.skills.get(key)?.moves === true);
  const onList = data.listed.get(skill) ?? { names: new Set(), ids: new Set() };
  const twoHanded = worn.has('weapon') && data.gearOf(worn.get('weapon'))?.isTwoHanded === true;
  for (const [slot, { pick, reason, skipped, tool: carried }] of slots) {
    if (STAT_CODES.includes(reason?.code)) fault('statFill', `${slot}: ${pick?.name}: ${reasonSentence(reason)}`);
    if (composed && pick !== null) {
      const id = pick.ownedId;
      const known = onList.ids.has(id) || onList.names.has(stem(data.nameOf(id))) || data.toolOfId.get(id)?.skill === skill
        || data.inTable.get(skill)?.has(id) || (moves && data.light.has(id)) || data.jobs.some((job) => job.ids.has(id));
      if (!known) fault('notOnList', `${slot}: ${pick.name}`);
    }
    if ((pick !== null && reason?.code !== 'SKILL_WEIGHT') || (slot === 'shield' && twoHanded)) continue;
    const list = composed ? onList.ids : new Set(listOf(own?.slots[slot]).flatMap((name) => data.resolve(name, slot)));
    // A grapple beside a packed crossbow: one of what the slot is for goes along already.
    if (!composed && pick === null && [...list].some((id) => inUse.has(stem(data.nameOf(id))))) continue;
    const said = new Set(listOf(skipped).filter((each) => each.reason?.code !== 'NOT_FOUND').flatMap((each) => [lower(each.ref?.wikiName), lower(each.reason?.params?.item)]));
    // One word on an item speaks for its other version: an uncharged ring asks what the charged one does.
    const could = facts.ids
      .filter((id) => data.gearOf(id)?.slot === slot && !data.toolOfId.has(id) && (list.has(id) || (moves && pick === null && data.light.has(id))))
      .find((id) => !said.has(lower(data.nameOf(id))) && ![...said, ...inUse].includes(stem(data.nameOf(id))));
    if (could !== undefined) fault('blankSlot', `${slot}: ${pick === null ? 'blank' : `${pick.name} is worn for run energy`}, and the bank holds ${data.nameOf(could)}`);
    // The tool of the skill is worn, or carried with why.
    if (slot !== 'weapon' || pick !== null || isObject(carried)) continue;
    // Of a list, the tool of the skill where it has one: the Blessed axe of the Volcanic Mine chops nothing.
    const ofSkill = data.skills.get(skill)?.tool ?? null;
    const kinds = composed ? [ofSkill] : [...listOf(own?.slots.weapon), ...listOf(own?.slots.twoHanded)].map((name) => data.tools.get(lower(name))?.kind).filter((kind) => ofSkill === null || kind === ofSkill);
    const best = facts.tools.find(({ tool }) => kinds.includes(tool.kind));
    if (best) fault('blankTool', `weapon: blank, and the bank holds ${data.nameOf(best.id)}`);
  }
}

// The bones of an altar: none of their cells is blank while the bank holds bones of that table which the
// inventory does not pack yet. goods: their names, [] for a place without any.
function checkGoods({ fault, data, facts, goods, inventories }) {
  // By its page: blessed bones share the name of bones the table of the altar lists, and it lists them not.
  const stockOf = (name) => data.idsOfPage(name).reduce((sum, id) => sum + (facts.ids.includes(id) ? facts.qty(id) : 0), 0);
  for (const [k, inventory] of goods.length > 0 ? inventories.entries() : []) {
    const cells = listOf(inventory.cells).filter(isObject);
    // One cell may be a stack of bank notes: what a cell holds is counted, not the cells.
    const packed = (name) => cells.filter((cell) => stem(drawnOf(cell, data)) === stem(name)).reduce((sum, cell) => sum + cell.held, 0);
    const left = goods.find((name) => stockOf(name) > packed(name));
    if (left === undefined) continue;
    for (const cell of cells) {
      if (drawnOf(cell, data) === null && goods.some((name) => stem(name) === stem(cell.ref?.wikiName))) fault('blankGoods', `inventory ${k + 1}: ${cell.ref.wikiName} is blank, and the bank holds ${left}`);
    }
  }
}

// --- The golden pages (section 8 of the plan) ----------------------------------------------------

const GRACEFUL = { head: 'Graceful hood', cape: 'Graceful cape', body: 'Graceful top', legs: 'Graceful legs', hands: 'Graceful gloves', feet: 'Graceful boots' };
const graceful = (...slots) => Object.fromEntries(slots.map((slot) => [slot, GRACEFUL[slot]]));
// worn: the item of a slot, null for a blank one. packed: what the inventories draw, among other things;
// [] for nothing at all. cells: [named by the wiki, what its cell draws], null for a cell that is free.
// says: a sentence of the weapon slot.
export const SKILLING_GOLDEN = Object.freeze({
  skiller: {
    'skilling:shooting-stars': { worn: { weapon: 'Rune pickaxe', head: 'Prospector helmet', body: 'Prospector jacket', cape: 'Ardougne cloak 2', neck: 'Amulet of glory(1)', ...graceful('legs', 'feet', 'hands') } },
    'skilling:forestry': { worn: { weapon: 'Dragon axe', ...GRACEFUL } },
    'skilling:guardians-of-the-rift': { worn: { weapon: 'Rune pickaxe', head: 'Prospector helmet', body: 'Varrock armour 2', ...graceful('cape', 'hands', 'legs', 'feet') } },
    'skilling:volcanic-mine': { worn: { weapon: 'Rune pickaxe' }, cells: [['Crystal pickaxe', null]] },
    'boss:wintertodt': { worn: { weapon: 'Dragon axe', ...GRACEFUL, head: 'Slayer helmet (i)', cape: 'Fire cape', ring: "Explorer's ring 2" }, packed: ['Tinderbox'], cells: [['Fletching knife', 'Knife']] },
    'skilling:mining': {
      worn: { weapon: 'Rune pickaxe', head: 'Prospector helmet', body: 'Prospector jacket', hands: 'Mining gloves', neck: 'Amulet of glory(1)', ring: null, ...graceful('legs', 'feet', 'cape') },
      packed: ['Coal bag'],
    },
    'skilling:fishing': { worn: { weapon: null, head: 'Angler hat', body: 'Angler top' }, packed: ['Harpoon'] },
  },
  'skiller-low': {
    'skilling:mining': { worn: { weapon: null }, packed: ['Rune pickaxe'], says: 'Dragon pickaxe: needs 61 Mining. You have 45.' },
  },
  mid: { 'skilling:cooking': { worn: Object.fromEntries(WORN.map((slot) => [slot, null])), packed: [] } },
});

// views: Map<activityId, SetupView> of a bank at its own levels, as each opens. data: skillingCheckData().
// → [string]: what differs from the golden pages of that bank.
export function goldenProblems(bankName, views, data) {
  return Object.entries(SKILLING_GOLDEN[bankName] ?? {}).flatMap(([id, golden]) => {
    const result = views.get(id)?.result;
    if (!result) return [`${id}: no setup`];
    const line = (what, is, must) => (is === must ? [] : [`${id}: ${what} is ${is ?? 'blank'}, not ${must ?? 'blank'}`]);
    const cells = listOf(result.inventories).flatMap((inventory) => [...listOf(inventory.cells), ...listOf(inventory.overflow)]).filter(isObject);
    const drawn = cells.map((cell) => drawnOf(cell, data));
    const extra = golden.packed?.length === 0 ? drawn.find((name) => name !== null) : undefined;
    return [
      ...Object.entries(golden.worn).flatMap(([slot, name]) => line(slot, result.slots[slot]?.pick?.name ?? null, name)),
      ...Object.entries(golden.worn).filter(([slot, name]) => name === null && !isObject(result.slots[slot]?.reason)).map(([slot]) => `${id}: ${slot} is blank without a word`),
      ...listOf(golden.packed).filter((name) => !drawn.includes(name)).map((name) => `${id}: ${name} is not packed`),
      ...(extra === undefined ? [] : [`${id}: ${extra} is packed`]),
      ...listOf(golden.cells).flatMap(([named, must]) => {
        const at = cells.findIndex((cell) => cell.ref?.wikiName === named);
        return at === -1 ? [`${id}: no cell names ${named}`] : line(`the cell of ${named}`, drawn[at], must);
      }),
      ...(golden.says === undefined || reasonsOf(result.slots.weapon).some((each) => reasonSentence(each) === golden.says) ? [] : [`${id}: the weapon slot does not say "${golden.says}"`]),
    ];
  });
}

// --- The pass ------------------------------------------------------------------------------------

// The account of a bank in one of SKILLING_FORMS. tableIds: the items the form 'table' holds beside it.
export function skillingAccount(bankName, form, at, tableIds = []) {
  const account = syntheticAccount(bankName, at);
  if (form === 'own') return account;
  const { skills, quests, ...sections } = account.sections;
  const own = { ...account, id: `${account.id} ${form}` };
  if (form === 'table') {
    const { bank } = sections;
    const held = new Set(bank.value.items.map(({ id }) => id));
    const more = tableIds.filter((id) => !held.has(id)).map((id) => ({ id, qty: 40 }));
    return { ...own, sections: { ...account.sections, bank: { ...bank, value: { ...bank.value, items: [...bank.value.items, ...more] } } } };
  }
  if (form === 'unknown') return { ...own, sections: { ...sections, skills: null, quests: null } };
  const levels = Object.fromEntries(Object.keys(skills.value).map((skill) => [skill, skill === 'hitpoints' ? { level: 10, xp: 1154, rank: null } : { level: 1, xp: 0, rank: null }]));
  const open = Object.fromEntries(Object.keys(quests.value).map((quest) => [quest, 'NOT_STARTED']));
  return { ...own, sections: { ...sections, skills: { ...skills, value: levels }, quests: { ...quests, value: open } } };
}

// What the pass works with, once for every bank: the engines over the seeded cache and the check's own
// reading of the pages. cache: the folder of the cache. tables: the curated tables. pages: Map<title,
// wikitext>.
export async function skillingWorld({ cache, tables, pages }) {
  const world = await offlineEngines({ cache, tables });
  await world.engines.warm();
  return { ...world, tables, pages, data: skillingCheckData({ tables, values: world.values, pages }) };
}

// world: skillingWorld(). banks, forms: which accounts. → { stats, problems }: the counts of
// skillingReport(), and one line per fault. A call that throws is counted, and the pass goes on.
export async function measureSkilling(world, { banks = SKILLING_BANKS, forms = SKILLING_FORMS, now = Date.now() } = {}) {
  const started = performance.now();
  const { engines, held, settings, data, pages, tables, network } = world;
  const stats = {
    accounts: 0,
    skills: 0,
    activities: 0,
    views: 0,
    quotes: 0,
    faults: Object.fromEntries(SKILLING_FAULTS.map((name) => [name, 0])),
    ms: { slowestSetup: 0, slowestPage: 0, pass: 0 },
  };
  const problems = [];
  const fault = (name, problem) => {
    stats.faults[name] += 1;
    problems.push(problem);
  };
  const ask = async (where, work, timed = null) => {
    const from = performance.now();
    try {
      const answer = await work();
      if (timed !== null) stats.ms[timed] = Math.max(stats.ms[timed], performance.now() - from);
      return answer;
    } catch (error) {
      fault('threw', `${where}: threw: ${error instanceof Error ? error.message : String(error)}`);
      return null;
    }
  };

  const quotes = quoteProblems({ table: tables.skilling, jobs: HAND_JOBS }, pages);
  stats.quotes = quotes.checked;
  for (const problem of quotes.problems) fault('quote', problem);

  // One activity of a page: every variant in both modes, each held to the check, then to the switch check.
  const activityOf = async ({ account, label, choice, skill, switches }) => {
    const id = choice.activityId;
    stats.activities += 1;
    if (choice.state === 'noTable') fault('notBuilt', `${label}: ${id} has no gear table`);
    const open = (variantId) => engines.setup(account.id, { activityId: id, variantId, onTask: false, monster: null });
    const views = { bank: [], recommended: [] };
    settings.mode = MODES[0];
    const first = await ask(`${label}: ${id}`, () => open(null), 'slowestSetup');
    if (!first?.result) fault('notBuilt', `${label}: ${id}`);
    for (const mode of MODES) {
      settings.mode = mode;
      for (const variant of listOf(first?.variants)) {
        const where = `${label}: ${id} ${variant.label} (${mode})`;
        const view = await ask(where, () => open(variant.id), 'slowestSetup');
        if (!view?.result) {
          fault('notBuilt', where);
          continue;
        }
        stats.views += 1;
        views[mode].push(view);
        for (const { fault: name, problem } of skillingCheck(view, { data, account, kind: choice.kind, skill })) fault(name, `${where}: ${problem}`);
      }
    }
    settings.mode = MODES[0];
    const setups = new Map(views.bank.map((view) => [view.result.variantId, view.result]));
    for (const view of [...views.bank, ...views.recommended]) switches.add(switchCheck(view, { data, account, setups }), `${label}: ${id} ${view.result.variantId} ${view.result.mode}`);
    return first;
  };

  for (const bankName of banks) {
    for (const form of forms) {
      const account = skillingAccount(bankName, form, now, data.tableIds);
      const label = `${bankName} (${form})`;
      held.clear();
      held.set(account.id, account);
      stats.accounts += 1;
      const switches = switchTally();
      const opened = new Map();
      settings.mode = MODES[0];
      const list = await ask(`${label}: the list of skills`, () => engines.skills(account.id));
      // The first page of an account works out its goals, which the progress pass of the dry run times.
      await ask(`${label}: the first page`, () => engines.skill(account.id, 'agility'));
      if (listOf(list?.skills).length !== data.skills.size) fault('notBuilt', `${label}: ${listOf(list?.skills).length} of ${data.skills.size} skills are listed`);
      for (const { key } of listOf(list?.skills)) {
        stats.skills += 1;
        const page = await ask(`${label}: ${key}`, () => engines.skill(account.id, key), 'slowestPage');
        for (const each of reasonsOf(page).filter(({ code }) => SKILL_CODE.test(code))) if (FORBIDDEN.test(reasonSentence(each))) fault('sentence', `${label}: ${key}: ${reasonSentence(each)}`);
        for (const choice of listOf(page?.choices).filter((each) => !opened.has(each.activityId))) opened.set(choice.activityId, await activityOf({ account, label, choice, skill: key, switches }));
      }
      for (const id of data.places.keys()) if (!opened.has(id)) fault('notBuilt', `${label}: no skill offers ${id}`);
      for (const problem of switches.problems) fault('switches', problem);
      if (form === 'own') for (const problem of goldenProblems(bankName, opened, data)) fault('golden', `${label}: golden: ${problem}`);
      // What a boss makes of a bank with every skilling item in it is no matter of this pass.
      const lines = listOf(await ask(`${label}: the self check`, () => engines.selfCheck(account.id)));
      for (const line of lines.filter((each) => form !== 'table' || OF_SKILLING.test(each))) fault('selfCheck', `${label}: self check: ${line}`);
    }
  }
  for (let n = network.attempted(); n > 0; n -= 1) fault('requests', 'a request was tried');
  stats.ms.pass = performance.now() - started;
  return { stats, problems };
}

// → the lines of the report, each "<label>: <number>". A figure that is not known is -1.
export function skillingReport(stats) {
  const line = (label, value) => `${plain(`skilling ${label}`)}: ${Number.isFinite(value) ? Math.round(value * 10) / 10 : -1}`;
  return [
    line('accounts', stats.accounts),
    line('pages of a skill', stats.skills),
    line('activities', stats.activities),
    line('setups checked', stats.views),
    line('quotes checked', stats.quotes),
    ...SKILLING_FAULTS.map((fault) => line(FAULTS[fault][1], stats.faults?.[fault])),
    line('ms the slowest setup', stats.ms?.slowestSetup),
    line('ms the slowest page of a skill', stats.ms?.slowestPage),
    line('ms the pass', stats.ms?.pass),
  ];
}

// → why the pass fails, one line per reason; [] for a pass that is sound.
export function skillingVerdict(stats) {
  const counts = ['accounts', 'skills', 'activities', 'views', 'quotes'].filter((field) => !(stats[field] > 0)).map((field) => `skilling: no ${field} were checked`);
  const faults = SKILLING_FAULTS.filter((fault) => stats.faults[fault] > 0).map((fault) => `skilling: ${stats.faults[fault]} ${FAULTS[fault][stats.faults[fault] === 1 ? 0 : 1]}`);
  const slow = Object.entries(SKILLING_BUDGETS_MS).filter(([key, budget]) => stats.ms[key] > budget).map(([key, budget]) => `skilling: ${key} took ${Math.round(stats.ms[key])} ms, over ${budget}`);
  return [...counts, ...faults, ...slow];
}

// --- What a player reads ---------------------------------------------------------------------------

// The lines of one setup: every slot, every inventory and every note, with what each says.
function setupLines({ result, variants, extras }, data) {
  const say = (each) => (each ? reasonSentence(each) : '');
  const lines = [];
  if (variants.length > 1) lines.push(`  ${variants.map((variant) => `${variant.label}${variant.isDefault ? ' (shown)' : ''}`).join(' | ')}`);
  if (result.variantReason) lines.push(`  ${say(result.variantReason)}`);
  for (const slot of WORN) {
    const { pick, reason, details, warnings, skipped } = result.slots[slot];
    const passed = listOf(skipped).filter((each) => each.reason.code !== 'NOT_FOUND').map((each) => say(each.reason));
    lines.push(`   ${slot.padEnd(8)}${(pick?.name ?? '(blank)').padEnd(28)}${[reason, ...listOf(details), ...listOf(warnings)].map(say).join(' | ')}${passed.length > 0 ? ` Passed over: ${passed.join(' | ')}` : ''}`);
  }
  for (const inventory of [...result.inventories, ...extras]) {
    const cells = [...inventory.cells, ...inventory.overflow].filter(isObject);
    lines.push(`   -- ${inventory.label ?? 'Inventory'}, ${inventory.cells.filter((cell) => cell === null).length} free`);
    const texts = cells.filter((cell) => drawnOf(cell, data) !== null).map((cell) => `${drawnOf(cell, data)}: ${[cell.reason, cell.warning].filter(Boolean).map(say).join(' ')}`);
    for (const [text, same] of Map.groupBy(texts, (each) => each)) lines.push(`      ${same.length} x ${text}`);
    const missing = distinct(cells.filter((cell) => drawnOf(cell, data) === null).map((cell) => cell.ref?.wikiName ?? cell.raw));
    if (missing.length > 0) lines.push(`      not drawn: ${missing.join(', ')}`);
  }
  return [...lines, ...[...result.blockers, ...result.notes].map((each) => `   note: ${say(each)}`)];
}

// → the lines of every page of the bank at its own levels: the skill, its choices, and of each the setup
// that opens "From my bank". A boss or a place two skills share is drawn under the first.
export async function readSkilling(world, bankName, now = Date.now()) {
  const { engines, held, settings, data } = world;
  const account = skillingAccount(bankName, 'own', now);
  held.clear();
  held.set(account.id, account);
  settings.mode = MODES[0];
  const lines = [];
  const shown = new Set();
  for (const { key, name, level, tool, places } of (await engines.skills(account.id)).skills) {
    const page = await engines.skill(account.id, key);
    lines.push('', `######## ${name}, level ${level ?? 'unknown'}${tool ? `, ${tool.wikiName}` : ''}, places ${places}`);
    for (const each of [...page.next, page.goal, page.house]) if (each) lines.push(`  * ${reasonSentence(each)}`);
    for (const { activityId, label, state, requires, note } of page.choices) {
      lines.push('', `=== ${name}: ${label} (${state})${requires.map((req) => ` ${req.text}: ${req.status}`).join(',')}${note ? ` ${reasonSentence(note)}` : ''}`);
      if (shown.has(activityId)) continue;
      shown.add(activityId);
      lines.push(...setupLines(await engines.setup(account.id, { activityId, variantId: null, onTask: false, monster: null }), data));
    }
  }
  return lines;
}

// --- The script ------------------------------------------------------------------------------------

// → { saved, cache, banks, read }. Throws for an argument it does not know, a flag without its value, a
// bank that is none of the eight, and a path that names a .runelite folder.
export function skillingArgs(argv) {
  const given = { saved: null, cache: null, bank: null, read: false };
  for (let i = 0; i < argv.length; i += 1) {
    const flag = argv[i];
    if (flag === '--read') {
      given.read = true;
      continue;
    }
    if (!['--saved', '--cache', '--bank'].includes(flag)) throw new Error(`${USAGE}\nunknown argument: ${flag}`);
    const value = argv[i + 1];
    if (typeof value !== 'string' || value === '' || value.startsWith('--')) throw new Error(`${USAGE}\n${flag} needs a value`);
    given[flag.slice(2)] = value;
    i += 1;
  }
  if (given.saved === null) throw new Error(`${USAGE}\n--saved is required`);
  if (given.cache?.toLowerCase().includes('.runelite')) throw new Error(`${USAGE}\nrefused: --cache names a .runelite folder, which no dev script reads or writes`);
  if (given.bank !== null && !SKILLING_BANKS.includes(given.bank)) throw new Error(`${USAGE}\n--bank is one of ${SKILLING_BANKS.join(', ')}`);
  return { saved: savedRoot(['--saved', given.saved]), cache: given.cache ?? DEFAULT_CACHE, banks: given.bank === null ? [...SKILLING_BANKS] : [given.bank], read: given.read };
}

async function main(argv) {
  const args = skillingArgs(argv);
  const saved = loadSaved(args.saved);
  const pages = skillingPagesOf(saved);
  if (pages === null) throw new Error('the pages of the Skilling page are not saved in that folder');
  // Only the folder of this script's own name is emptied; a folder that was named is added to.
  if (args.cache === DEFAULT_CACHE) rmSync(args.cache, { recursive: true, force: true });
  const now = Date.now();
  await writeDatasetCache(args.cache, await datasetValues(saved, { now }), now);
  const tables = { ...readTables(), ...readSlayerTables(), bossKeys: readBossKeys(), ...readTravelTables() };
  const world = await skillingWorld({ cache: args.cache, tables, pages });

  if (args.read) {
    for (const bankName of args.banks) for (const line of [`bank ${bankName}`, ...(await readSkilling(world, bankName, now))]) console.log(line);
    return;
  }
  const { stats, problems } = await measureSkilling(world, { banks: args.banks, now });
  for (const line of skillingReport(stats)) console.log(line);
  for (const problem of problems) console.log(`violation: ${problem}`);
  const verdict = skillingVerdict(stats);
  for (const reason of verdict) console.log(`FAILED: ${reason}`);
  if (verdict.length === 0) console.log('OK');
  else process.exitCode = 1;
}

// Only when run as a script: the tests import the functions above.
if (process.argv[1] && path.resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase()) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
