// Where the bank holds a lesser form of what the wiki lists (lesser-forms.js): a Slayer helmet that is not
// imbued, a Masori body without its armadylean plates. A list names one form of an item, and who has another is
// told that the item was not found, and to wear what stands below it.
//
// A form that does the same here (`same`) stands in the very place of the listed one, and the slot says why: on
// a Slayer task the plain Slayer helmet gives the bonus of the imbued one in melee, and in no other style. The
// style is that of the weapon in hand, and the listed form comes first wherever the bank holds it.
//
// Any other (`less`) stands directly below the listed form and above what the list names next, unless the wiki
// places that one higher all the same (standsAbove() of better.js). A form the list names itself stands where
// the list has it.
//
// checkSetup() reads the table a second time (checkForms() of checkBetter.js).

import { LESSER_FORMS } from '../data/lesser-forms.js';
import { gearClass, gives } from './weapons.js';

const listOf = (value) => (Array.isArray(value) ? value : []);

// The table with the ids of the names, once per index: the rows by the ids of the listed form and by those of the
// lesser one, in any colour. at: the place of the row in the table. ids: of the lesser form. ofId: an id the
// listed form has by its own name.
const tables = new WeakMap();
function tableOf(index) {
  if (!tables.has(index)) {
    const idsOf = (name) => [...new Set(index.equipmentIdsOfName(name).flatMap((id) => [id, ...index.aliasesOf(id)]))];
    const table = { byListed: new Map(), byForm: new Map() };
    const add = (map, ids, row) => ids.forEach((id) => map.set(id, [...(map.get(id) ?? []), row]));
    for (const [at, each] of LESSER_FORMS.entries()) {
      const row = { ...each, at, ids: idsOf(each.form), ofId: index.equipmentIdsOfName(each.of)[0] ?? null };
      if (row.ids.length === 0 || row.ofId === null) continue;
      add(table.byListed, idsOf(each.of), row);
      add(table.byForm, row.ids, row);
    }
    tables.set(index, table);
  }
  return tables.get(index);
}

// ctx: the SetupContext. ids: the ids an alternative of a list stands for. listed: Set of every id the lists of
// the slot name. → the rows of the table for its lesser forms, in the order of the table, each with the `ids`
// of the form. A form the list names itself stands where the list has it, and one the list names the better
// form of stands with that.
export function formsFor({ index }, ids, listed) {
  const { byListed } = tableOf(index);
  const rowsOf = (some) => [...new Set(some.flatMap((id) => byListed.get(id) ?? []))].sort((a, b) => a.at - b.at);
  const rows = rowsOf(listOf(ids)).filter((row) => !row.ids.some((id) => listed.has(id)));
  if (rows.length === 0) return rows;
  const all = rowsOf([...listed]);
  return rows.filter((row) => all.find((each) => each.form === row.form) === row);
}

// row: what formsFor() answered. cls: the style of the weapon in hand. → whether the form does something there:
// in a style the table names, and, where it is worn for its bonuses, not for those of another style alone. A
// list for melee names the Berserker ring (i); who brings a blowpipe there has nothing of the plain one.
export function worksFor({ index }, row, cls) {
  if (!listOf(row.same ?? row.less).includes(cls)) return false;
  const form = index.equipmentFor(row.ids[0]);
  return row.where !== undefined || [null, cls].includes(gearClass(form)) || gives(form, cls);
}

// Where too few lists name a lesser form, it is counted as the upgraded one, if the two hit alike: no list says
// how a Masori mask stands to an Armadyl helmet, and it has the accuracy and the strength of the fortified one.
// reads: the bonuses a style hits by, each (equipment row) → number. → an id of the upgraded form; null for an
// item that is the lesser form of nothing, is worn for an effect, or hits less hard.
export function upgradedLike({ index }, id, reads) {
  const [lesser, rows] = [index.equipmentFor(id), listOf(tableOf(index).byForm.get(id))];
  return rows.find(({ ofId, where }) => where === undefined && reads.every((read) => read(index.equipmentFor(ofId)) === read(lesser)))?.ofId ?? null;
}

// id: a held item. cls: a style. onTask: the call is on a Slayer task. → whether the item is a form that does in the
// style what the form a list names does (`same`), where it does: on a task the imbued Black mask is the imbued Slayer
// helmet with Magic, which its bonuses do not say.
export function doesAsListed({ index }, id, cls, { onTask = false } = {}) {
  return listOf(tableOf(index).byForm.get(id)).some((row) => listOf(row.same).includes(cls) && (row.where !== 'task' || onTask));
}

// alt: an alternative of a list. row: what formsFor() answered for it. → the alternative as the list would have
// written the form: its place, its notes and its conditions. `formOf`: the alternative it stands for.
export function formAlt(index, alt, row) {
  const [id] = row.ids;
  return { ...alt, formOf: alt, form: row, ref: { ...alt.ref, wikiName: row.form, kind: 'item', displayId: id, exactIds: [id], itemIds: row.ids, alsoIds: [] } };
}
