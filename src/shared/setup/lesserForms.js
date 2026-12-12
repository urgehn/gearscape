// Where the bank holds a lesser form of what the wiki lists (lesser-forms.js): a Slayer helmet that is not
// imbued. A list names one form of an item, and who has another is told that the item was not found, and to
// wear what stands below it.
//
// A form that does the same here (`same`) stands in the very place of the listed one, and the slot says why: on
// a Slayer task the plain Slayer helmet gives the bonus of the imbued one in melee, and in no other style. The
// style is that of the weapon in hand, and the listed form comes first wherever the bank holds it.
// checkSetup() reads the table a second time (checkForms() of checkBetter.js).

import { LESSER_FORMS } from '../data/lesser-forms.js';

const listOf = (value) => (Array.isArray(value) ? value : []);

// The rows of the table, with the ids of the two forms in any colour, by the id of the listed one: once per index.
const tables = new WeakMap();
function tableOf(index) {
  if (!tables.has(index)) {
    const idsOf = (name) => index.equipmentIdsOfName(name).flatMap((id) => [id, ...index.aliasesOf(id)]);
    const byId = new Map();
    for (const [at, row] of LESSER_FORMS.entries()) {
      const resolved = { ...row, at, ids: idsOf(row.form) };
      for (const id of new Set(idsOf(row.of))) byId.set(id, [...(byId.get(id) ?? []), resolved]);
    }
    tables.set(index, byId);
  }
  return tables.get(index);
}

// ctx: the SetupContext. ids: the ids an alternative of a list stands for. listed: Set of every id the lists of
// the slot name. → the rows of the table for its lesser forms, in the order of the table, each with the `ids`
// of the form. A form the list names itself stands where the list has it, and one the list names the better
// form of stands with that.
export function formsFor({ index }, ids, listed) {
  const table = tableOf(index);
  const rowsOf = (some) => [...new Set(some.flatMap((id) => table.get(id) ?? []))].sort((a, b) => a.at - b.at);
  const rows = rowsOf(listOf(ids)).filter((row) => row.ids.length > 0 && !row.ids.some((id) => listed.has(id)));
  if (rows.length === 0) return rows;
  const all = rowsOf([...listed]);
  return rows.filter((row) => all.find((each) => each.form === row.form) === row);
}

// alt: an alternative of a list. row: what formsFor() answered for it. → the alternative as the list would have
// written the form: its place, its notes and its conditions. `formOf`: the alternative it stands for.
export function formAlt(index, alt, row) {
  const [id] = row.ids;
  return { ...alt, formOf: alt, form: row, ref: { ...alt.ref, wikiName: row.form, kind: 'item', displayId: id, exactIds: [id], itemIds: row.ids, alsoIds: [] } };
}
