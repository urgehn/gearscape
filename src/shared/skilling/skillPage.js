// The general setup of a skill as a page (stage 3b part 2 plan, 4.1 to 4.3): one gear table and one
// inventory, in the shape parsePage() gives a page of the wiki, so that a skill is built, picked and
// shown as a boss is. The wiki lists what helps a skill and ranks none of it; the order is that of
// ladder.js, and every item says itself why it is there.
//
// An alternative of the table has, beside what a parsed one has, why: the `why` of its rung, and
// requires: a Condition on wearing it, or null. A cell of the inventory has
//   kit: { options: [{ name, why }], requires, beside, notWith }
//     options: what does the job of the cell, the best first, each with why it is packed; the cell names
//     the first. beside: what must be held for it to work; notWith: what makes it needless. pack.js
//     reads the options against the bank.

import { WORN_SLOTS } from '../setup/gearCell.js';
import { wikiUrl } from './ladder.js';
import { skillName } from './tools.js';

const SLOTS = 28;
// What a skill trained on the move packs to restore run energy, by the name of the wiki's best known
// one; the bank gives the best of its class (pack.js).
const ENERGY = 'Stamina potion(4)';

const listOf = (value) => (Array.isArray(value) ? value : []);

// One row of a gear list that names one item.
const gearRow = (name, why, requires, row) => ({
  row,
  parts: [{ tiers: [{ alts: [{ wikiName: name, file: null, annotations: [], notes: [], why, requires }] }] }],
  lead: null,
  text: null,
});

// The gear list of a slot: the names of the ladder in its order, but those that stand for nothing a
// name before them does not (the other looks of an item).
function gearList(rungs) {
  const seen = new Set();
  const rows = [];
  for (const rung of rungs) {
    for (const name of rung.names) {
      const ids = rung.itemIds[name];
      if (ids.length > 0 && ids.every((id) => seen.has(id))) continue;
      ids.forEach((id) => seen.add(id));
      rows.push(gearRow(name, rung.why, rung.requiresOf[name] ?? rung.requires, rows.length + 1));
    }
  }
  return rows;
}

const packedCell = (kit) => ({ raw: kit.options[0].name, kind: 'item', wikiName: kit.options[0].name, anchor: null, noted: false, qty: null, cls: null, clsNames: [], kit });

// What one entry of a `pack` list puts in the inventory: an item, or the hand tools of a job, of which
// the one that only helps beside another has a cell of its own. A place says itself what the job is there.
function kitsOf(entry, table, label) {
  const whyOf = (each) => ({ code: 'SKILL_ITEM', params: { skill: label, says: each.says }, sourceUrl: wikiUrl(each.evidence[0].page) });
  const kit = (options, more = {}) => ({ options, requires: more.requires ?? null, beside: [...listOf(more.with)], notWith: [...listOf(more.notWith)] });
  if (entry.job === undefined) return [kit(entry.names.map((name) => ({ name, why: whyOf(entry) })), entry)];
  const optionsOf = (row) => [row.name, ...listOf(row.looks)].map((name) => ({ name, why: whyOf(entry.says === undefined ? row : entry) }));
  const { rows } = table.handTools[entry.job];
  const alone = rows.filter((row) => row.standsIn !== false && listOf(row.with).length === 0);
  return [...rows.filter((row) => listOf(row.with).length > 0).map((row) => kit(optionsOf(row), row)), kit(alone.flatMap(optionsOf))];
}

// pack: the `pack` of a skill or of a place in skilling.json. table: that file. label: what the items are
// said to be for, the name of the skill or the place. moves: a run energy potion is packed last.
// → an inventory of 28 slots as a parsed page holds it, its source 'gearscape'.
export function packGrid(pack, table, { label, moves = false }) {
  const kits = [
    ...listOf(pack).flatMap((entry) => kitsOf(entry, table, label)),
    ...(moves ? [{ options: [{ name: ENERGY, why: { code: 'SKILL_ENERGY', params: {} } }], requires: null, beside: [], notWith: [] }] : []),
  ];
  const cells = kits.map(packedCell);
  return { label: 'Inventory', headingPath: [], source: 'gearscape', orient: 'v', cells: [...cells, ...Array(SLOTS - cells.length).fill(null)], overflow: [], runePouch: null };
}

// row: a skill's row of skilling.json. skillIndex: buildSkillIndex(). → a ParsedPage.
export function skillPage(row, skillIndex) {
  const title = skillName(row.skill);
  const where = { skills: [row.skill], place: null, tool: row.tool };
  // Every worn slot has a list, an empty one where nothing helps: the setup then says so of it.
  const lists = WORN_SLOTS.map((slot) => [slot, gearList(skillIndex.ladder(where, slot))]);
  return {
    title,
    revid: null,
    timestamp: null,
    checkedAt: null,
    stale: false,
    crossCheck: 'ok',
    variants: [{
      id: `${title}#g0`,
      page: title,
      order: 0,
      kind: 'table',
      label: 'General',
      tabLabel: null,
      style: null,
      headingPath: [],
      gear: { slots: Object.fromEntries(lists) },
      loadouts: [],
      inventories: [packGrid(row.pack, skillIndex.table, { label: title, moves: row.moves })],
    }],
    extras: [],
  };
}
