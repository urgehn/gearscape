// Required and protective items of a Slayer task (amendment 11.5): the curated table
// slayer-required-items.json with its names turned into item ids.
//
// A row of the table says what a category of monsters asks of a setup: an item worn in a
// slot, every piece of a set, a weapon, or something to carry. An entry names what counts:
//   { item, version?, when?, except? }   an item: for a worn way and a weapon the name of an
//                                        equipment.json row, for an inventory way an item name
//                                        or an item page
//   { cls }                              any member of a class of consumables (inventory only)
//   { text, find }                       a reminder (inventory only): words, and no item
//
// The index holds lists of ids and stays in the main process.

const WORN_KINDS = ['head', 'neck', 'cape', 'shield', 'hands', 'feet'];
const WEAPON_CLASSES = ['melee', 'ranged', 'magic'];

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isText = (value) => typeof value === 'string' && value.trim() !== '';
const listOf = (value) => (Array.isArray(value) ? value : []);
const distinct = (values) => [...new Set(values)];

function deepFreeze(value) {
  if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    Object.values(value).forEach(deepFreeze);
  }
  return value;
}

// entry: an entry of the table. kind: the kind of way it stands in; anything but 'inventory'
// reads an item as an equipment name. → [itemId], each once; [] for a reminder, and for a name
// that is none.
//   worn or weapon: index.equipmentIdsOfName, which compares exactly. With a version the ids
//     of that version alone; without one every version of the name and every id the alias file
//     sends to one of them, so a recoloured Slayer helmet is a Slayer helmet.
//   inventory: every item of that name, else every item of the page of that name, without the
//     items its `except` names.
//   a class: every id of every member.
export function entryIds(entry, kind, { index, classIndex = null }) {
  if (!isObject(entry)) return [];
  if (isText(entry.cls)) return distinct(listOf(classIndex?.members(entry.cls)).flatMap((member) => member.ids));
  if (!isText(entry.item)) return [];

  if (kind === 'inventory') {
    const named = index.idsOfName(entry.item);
    const excepted = new Set(listOf(entry.except).filter(isText).flatMap((name) => index.idsOfName(name)));
    return (named.length > 0 ? named : index.idsOfPage(entry.item)).filter((id) => !excepted.has(id));
  }
  const ids = index.equipmentIdsOfName(entry.item);
  if (typeof entry.version === 'string') return ids.filter((id) => index.equipmentRow(id)?.version === entry.version);
  return distinct([...ids, ...ids.flatMap((id) => index.aliasesOf(id))]);
}

// What an entry is called in a sentence: an item by its name as the table writes it, with its
// version in brackets ("Bug lantern (Lit)"); a class and a reminder by their words.
function entryName(entry, classIndex) {
  if (isText(entry.text)) return entry.text.trim();
  if (isText(entry.cls)) return classIndex?.text(entry.cls) || entry.cls;
  return typeof entry.version === 'string' && entry.version !== '' ? `${entry.item} (${entry.version})` : entry.item;
}

// table: slayer-required-items.json, { rows }. index: the wiki item index. classIndex: the
// classes of consumables, conditionIndex: the condition table with its sets; either may be null.
// → RequiredIndex { rows: [ResolvedRow], problems: [string] }
// ResolvedRow { id, categories, monsters: [string]|null, bossTasks, place, against, strength,
//               exempt: Req|null, autoKill: string|null, ways: [ResolvedWay] }
// ResolvedWay, by the way of the table:
//   { kind: 'head'|'neck'|'cape'|'shield'|'hands'|'feet', anyOf: [ResolvedEntry] }
//   { kind: 'set', set, pieces: [{ slot, name, ids }] }      the pieces of the set, in its order
//   { kind: 'weapon', anyOf: [ResolvedEntry] }
//   { kind: 'weapon', byClass: { melee?: [ResolvedEntry], magic?: [ResolvedEntry],
//                                ranged?: { categories: [string], ammo: [ResolvedEntry] } } }
//   { kind: 'inventory', anyOf: [ResolvedEntry] }
// ResolvedEntry { name, ids: [itemId], version: string|null, when: Req|null, cls: classId|null,
//                 reminder: boolean }   in the order of the table; a reminder has no ids
// An entry that resolves to no item is left out and named in `problems`. A row one of whose
// ways is then left without an entry, or is no way, is dropped and named: it could lock
// nothing and would report an item as missing that no bank can hold. A table that is missing
// reads as a table without rows. What is answered is frozen, and no part of it is the table's.
export function buildRequiredIndex(table, { index, classIndex = null, conditionIndex = null }) {
  const problems = [];
  const rows = [];

  listOf(table?.rows).forEach((row, at) => {
    if (!isObject(row)) {
      problems.push(`row at position ${at + 1}: is not an object`);
      return;
    }
    const where = `row ${row.id ?? `at position ${at + 1}`}`;

    // → the entries of one list that resolve, or null when none is left.
    const entries = (list, kind) => {
      const kept = listOf(list).filter(isObject).flatMap((entry) => {
        const reminder = kind === 'inventory' && isText(entry.text);
        const ids = reminder ? [] : entryIds(entry, kind, { index, classIndex });
        const name = entryName(entry, classIndex);
        if (!reminder && ids.length === 0) {
          problems.push(`${where}: "${name}" resolves to no item`);
          return [];
        }
        return [{
          name,
          ids,
          version: typeof entry.version === 'string' ? entry.version : null,
          when: isObject(entry.when) ? structuredClone(entry.when) : null,
          cls: isText(entry.cls) ? entry.cls : null,
          reminder,
        }];
      });
      return kept.length > 0 ? kept : null;
    };

    // → the way with ids, or the words for why the row is dropped.
    const resolveWay = (way) => {
      const empty = `its ${way?.kind} way has no entry left`;
      if (!isObject(way)) return 'a way of it is not an object';
      if (WORN_KINDS.includes(way.kind) || way.kind === 'inventory') {
        const anyOf = entries(way.anyOf, way.kind);
        return anyOf ? { kind: way.kind, anyOf } : empty;
      }
      if (way.kind === 'set') {
        const set = isText(way.set) && Object.hasOwn(conditionIndex?.sets ?? {}, way.set) ? conditionIndex.sets[way.set] : null;
        // A piece that comes by combat class (the Void helm) counts in every form.
        const pieces = listOf(set?.pieces).map((piece) => ({
          slot: piece.slot,
          name: (Array.isArray(piece.names) ? piece.names : Object.values(piece.names ?? {}).flat())[0] ?? '',
          ids: [...(piece.ids ?? distinct(Object.values(piece.byClass ?? {}).flat()))],
        }));
        if (pieces.length === 0) return `the condition table has no set "${way.set}"`;
        return pieces.every((piece) => piece.ids.length > 0) ? { kind: 'set', set: way.set, pieces } : `a piece of the set "${way.set}" resolves to no item`;
      }
      if (way.kind !== 'weapon') return `"${way.kind}" is no kind of way`;

      if (way.anyOf !== undefined) {
        const anyOf = entries(way.anyOf, 'weapon');
        return anyOf ? { kind: 'weapon', anyOf } : empty;
      }
      const byClass = {};
      for (const cls of WEAPON_CLASSES.filter((each) => isObject(way.byClass) && way.byClass[each] !== undefined)) {
        const written = way.byClass[cls];
        const list = entries(cls === 'ranged' ? written?.ammo : written, 'weapon');
        if (!list) return empty;
        byClass[cls] = cls === 'ranged' ? { categories: listOf(written.categories).filter(isText), ammo: list } : list;
      }
      return Object.keys(byClass).length > 0 ? { kind: 'weapon', byClass } : empty;
    };

    const ways = listOf(row.ways).map(resolveWay);
    const dropped = ways.length === 0 ? 'it has no way' : ways.find((way) => typeof way === 'string');
    if (dropped !== undefined) {
      problems.push(`${where}: dropped, ${dropped}`);
      return;
    }

    rows.push({
      id: row.id,
      categories: listOf(row.categories).filter(isText),
      monsters: Array.isArray(row.monsters) ? row.monsters.filter(isText) : null,
      bossTasks: listOf(row.bossTasks).filter(isText),
      place: isText(row.place) ? row.place : null,
      against: isText(row.against) ? row.against : null,
      strength: row.strength,
      exempt: isObject(row.exempt) ? structuredClone(row.exempt) : null,
      autoKill: isText(row.autoKill) ? row.autoKill : null,
      ways,
    });
  });

  return deepFreeze({ rows, problems });
}
