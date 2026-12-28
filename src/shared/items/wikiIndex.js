// Wiki item index: joins the rows of the wiki's infobox_item bucket (one row is one version of
// one item page) with equipment.json, its alias map and the price mapping, and answers by id,
// by item name and by item page. On top of it stand the group table, the table of equivalent
// items and resolveName(), which turn a name as the wiki writes it into the item ids that
// satisfy it.
//
// Wiki names and equipment.json names are two spellings and are never compared with each
// other: the wiki's "Ring of suffering (ri)" is id 20657, which equipment.json calls
// "Ring of suffering (i)" with the version "Recoil". Wiki names go through idsOfName and
// idsOfPage; equipment names, which the curated tables are written in, through
// equipmentIdsOfName.

// The alias file has a few aliases of aliases. Following is capped so a loop in bad data
// cannot hang the app.
const MAX_ALIAS_HOPS = 8;

const DOSE = /^(\d+) dose$/;

// What the version of an equipment.json row says about the copy (amendment 6.3). Every other
// version, "Locked" and "" among them, is a copy that can be worn as it is.
const VERSION_CLASS = new Map([
  ['Broken', 'broken'],
  ['0', 'broken'],
  ['Uncharged', 'uncharged'],
  ['Empty', 'uncharged'],
  ['Inactive', 'uncharged'],
  ['Unlit', 'uncharged'],
  ['25', 'degraded'],
  ['50', 'degraded'],
  ['75', 'degraded'],
  ['100', 'degraded'],
]);

// The same for an id that has no equipment.json row, read from the version name of its item
// page. Whole words: "Locked and broken" and "Locked + Uncharged" count, "Unbroken" and
// "Undamaged" do not. A damaged Torva piece cannot be worn before it is repaired.
const BROKEN_ANCHOR = /\b(?:broken|mangled|damaged)\b/i;
const UNCHARGED_ANCHOR = /\b(?:inactive|uncharged|empty|unlit)\b/i;

// → 'usable' | 'degraded' | 'uncharged' | 'broken'. A missing row is usable: nothing says otherwise.
export function variantClass(equipmentRow) {
  return VERSION_CLASS.get(equipmentRow?.version) ?? 'usable';
}

const isText = (value) => typeof value === 'string' && value.trim() !== '';
// The wiki's value of an item (W§7.3): a finite number of at least 0, else not known. Never 0 for
// a value the wiki did not give.
const valueOrNull = (value) => (typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null);
const lower = (value) => (typeof value === 'string' ? value.toLowerCase() : '');
const compareText = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const byNumber = (a, b) => a - b;

function push(map, key, value) {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
}

// Every id of the rows, each once, in the order of the rows.
function idsOf(rows) {
  return [...new Set(rows.flatMap((row) => row.ids))];
}

// Turns raw rows of the infobox_item bucket into ItemRows:
//   { page, sub, name: string|null, ids: [int], anchor: string|null, isDefault, tradeable: boolean|null,
//     value: number|null }
// value is the wiki's value of the item (the bucket field `value`, W§7.3); null where the row has
// none or one that is no number of at least 0.
// item_id is a repeated text field that also holds "N/A" and "hist22722": only values that are
// all digits are ids. A row left without an id cannot be looked up and is dropped.
// stats: the rows given, the rows dropped for having no id, the values that were no id.
export function normaliseItemRows(rawBucketRows) {
  const raw = Array.isArray(rawBucketRows) ? rawBucketRows : [];
  const rows = [];
  let noId = 0;
  let nonNumeric = 0;

  for (const entry of raw) {
    // Without a page there is nothing to index the row by; the bucket has no such row.
    if (!entry || typeof entry !== 'object' || !isText(entry.page_name)) continue;

    const ids = [];
    for (const value of Array.isArray(entry.item_id) ? entry.item_id : []) {
      const id = /^\d+$/.test(value) ? Number(value) : NaN;
      if (!Number.isSafeInteger(id)) nonNumeric += 1;
      else if (!ids.includes(id)) ids.push(id);
    }
    if (ids.length === 0) {
      noId += 1;
      continue;
    }

    rows.push({
      page: entry.page_name,
      sub: isText(entry.page_name_sub) ? entry.page_name_sub : entry.page_name,
      name: isText(entry.item_name) ? entry.item_name : null,
      ids,
      anchor: isText(entry.version_anchor) ? entry.version_anchor : null,
      isDefault: entry.default_version === true,
      tradeable: typeof entry.tradeable === 'boolean' ? entry.tradeable : null,
      value: valueOrNull(entry.value),
    });
  }

  return { rows, stats: { raw: raw.length, noId, nonNumeric } };
}

// The order of the versions of one page, and which row keeps an id that several claim: the
// default version first, then by sub, then by lowest id (rows can share a sub: an imbued item
// has one row per place it was imbued at).
const rowOrder = (a, b) =>
  Number(b.isDefault) - Number(a.isDefault) || compareText(a.sub, b.sub) || a.ids[0] - b.ids[0];

// The order of the rows that carry one item name, the item itself first: the page of that
// name, else the shortest page name. Hundreds of names stand on more than one page, and the
// copy an item has in a quest or minigame adds a bracket to the page name
// ("Coins (Shilo Village)", "Prayer potion (Last Man Standing)").
const nameOrder = (key) => (a, b) =>
  Number(lower(b.page) === key) - Number(lower(a.page) === key) || a.page.length - b.page.length || rowOrder(a, b);

// equipment.json by id and by exact name. The first row of an id wins, as in the stage 1 index.
function indexEquipment(equipment) {
  const byId = new Map();
  const idsByName = new Map();
  for (const row of Array.isArray(equipment) ? equipment : []) {
    if (!row || !Number.isInteger(row.id) || !isText(row.name) || byId.has(row.id)) continue;
    byId.set(row.id, row);
    push(idsByName, row.name, row.id);
  }
  for (const ids of idsByName.values()) ids.sort(byNumber);
  return { byId, idsByName };
}

// Stand-in rows for an index built without the item-index dataset: an equipment name is a page
// with every version of it, and an item the price mapping alone knows is a page of its own.
// The mapping only has the names of single items ("Prayer potion(4)"), so an item page such as
// "Prayer potion" resolves to nothing here.
function standInRows(gear, mapped, mapping) {
  const rows = [];
  for (const [name, ids] of gear.idsByName) {
    // Which version a page is shown by is not known without the item index: a usable one.
    const shown = ids.find((id) => variantClass(gear.byId.get(id)) === 'usable') ?? ids[0];
    for (const id of ids) {
      const version = gear.byId.get(id).version;
      rows.push({
        page: name,
        sub: isText(version) ? `${name}#${version}` : name,
        name,
        // The mapping spells a version out ("Dragon dagger(p++)"); that name finds the id too.
        alsoNamed: mapped(id)?.name ?? null,
        ids: [id],
        anchor: null,
        isDefault: id === shown,
        tradeable: mapped(id) ? true : null,
      });
    }
  }
  for (const key of Object.keys(mapping ?? {})) {
    const id = Number(key);
    const name = mapped(id)?.name;
    if (!Number.isSafeInteger(id) || gear.byId.has(id) || !isText(name)) continue;
    rows.push({ page: name, sub: name, name, alsoNamed: null, ids: [id], anchor: null, isDefault: true, tradeable: true });
  }
  return rows;
}

// itemRows: ItemRow[] from normaliseItemRows, or null when the dataset is missing.
// equipment: the rows of equipment.json, or null. aliases: { [id]: baseId }, or null.
// mapping: { [id]: { name, icon, … } }, or null.
// The index holds Maps and stays in the main process. Every list it answers with is a new array.
export function buildWikiItemIndex({ itemRows = null, equipment = null, aliases = null, mapping = null } = {}) {
  const gear = indexEquipment(equipment);
  const mapped = (id) => {
    const entry = mapping?.[id];
    return entry && typeof entry === 'object' ? entry : null;
  };

  const aliasOf = new Map(); // id → the id the alias map sends it to
  const aliasedTo = new Map(); // id → the ids sent to it, one hop
  for (const [key, base] of Object.entries(aliases ?? {})) {
    if (!/^\d+$/.test(key) || !Number.isInteger(base) || Number(key) === base) continue;
    aliasOf.set(Number(key), base);
    push(aliasedTo, base, Number(key));
  }

  const partial = !Array.isArray(itemRows);
  const rows = partial ? standInRows(gear, mapped, mapping) : itemRows;

  const pages = new Map(); // lower-case page → its rows
  const names = new Map(); // lower-case item name → the rows that carry it
  const owner = new Map(); // id → the row it belongs to
  const contested = new Set();

  for (const row of rows) {
    if (!row || !isText(row.page) || !Array.isArray(row.ids) || row.ids.length === 0) continue;
    push(pages, lower(row.page), row);
    if (isText(row.name)) push(names, lower(row.name), row);
    if (isText(row.alsoNamed) && lower(row.alsoNamed) !== lower(row.name)) push(names, lower(row.alsoNamed), row);
    for (const id of row.ids) {
      const current = owner.get(id);
      if (current && current !== row) contested.add(id);
      if (!current || rowOrder(row, current) < 0) owner.set(id, row);
    }
  }
  for (const list of pages.values()) list.sort(rowOrder);
  for (const [key, list] of names) list.sort(nameOrder(key));

  // The end of an id's alias chain; the id itself when it has no alias.
  function aliasBase(id) {
    let current = id;
    for (let hop = 0; hop < MAX_ALIAS_HOPS && aliasOf.has(current); hop += 1) current = aliasOf.get(current);
    return current;
  }

  // Every id the alias map sends to this id, directly or through a chain.
  function aliasesOf(id) {
    const found = new Set();
    let level = [id];
    for (let hop = 0; hop < MAX_ALIAS_HOPS && level.length > 0; hop += 1) {
      const next = [];
      for (const base of level) {
        for (const alias of aliasedTo.get(base) ?? []) {
          if (alias === id || found.has(alias)) continue;
          found.add(alias);
          next.push(alias);
        }
      }
      level = next;
    }
    return [...found].sort(byNumber);
  }

  const families = new Map(); // lower-case page → its ids and the ids aliased to them

  // Every version of the item an id belongs to: its page, and the recolours and ornamented
  // copies the alias map sends there. An id the index does not know is its own family.
  function family(id) {
    const row = owner.get(id);
    if (!row) return [id];
    const key = lower(row.page);
    if (!families.has(key)) {
      const ids = idsOf(pages.get(key));
      families.set(key, [...new Set([...ids, ...ids.flatMap(aliasesOf)])]);
    }
    return [...families.get(key)];
  }

  const hasRowOrAlias = (id) => gear.byId.has(id) || aliasOf.has(id);
  // The row an id with a row or an alias is worn as.
  const wornRow = (id) => gear.byId.get(id) ?? gear.byId.get(aliasBase(id)) ?? null;

  // The state of this very id: from its own row, else from the version name of its item page.
  // The alias map is never followed here: it sends the broken Dharok's platebody "0" to the
  // undamaged id, which would hide the damage.
  function versionClass(id) {
    const own = gear.byId.get(id);
    if (own) return variantClass(own);
    const anchor = owner.get(id)?.anchor ?? '';
    if (BROKEN_ANCHOR.test(anchor)) return 'broken';
    if (UNCHARGED_ANCHOR.test(anchor)) return 'uncharged';
    return 'usable';
  }

  // equipment.json has no row for some ids a bank really holds (Graceful hood as an inventory
  // item, a locked and broken Void piece). Such an id is worn as another version of its page:
  // of the versions that lead to an equipment row, a usable one before any other. The page's
  // default id is not enough as a rule: for Graceful it is the very id without a row.
  function pageBaseId(id) {
    if (hasRowOrAlias(id)) return null;
    const row = owner.get(id);
    if (!row) return null;
    const others = idsOf(pages.get(lower(row.page))).filter((other) => other !== id && wornRow(other) !== null);
    return others.find((other) => versionClass(other) === 'usable') ?? others[0] ?? null;
  }

  // Slot and stats of an id: its own row, else the row of its alias base, else of its page base.
  function equipmentFor(id) {
    if (hasRowOrAlias(id)) return wornRow(id);
    const base = pageBaseId(id);
    return base === null ? null : wornRow(base);
  }

  function dose(id) {
    const match = DOSE.exec(owner.get(id)?.anchor ?? '');
    return match ? Number(match[1]) : null;
  }

  return {
    // True when built without the item-index dataset. Gear names that are equipment names still
    // resolve, but no item page does, so such an index is not fit for inventories: whoever
    // works with item pages asks this first and says nothing about what was found.
    partial,
    // Ids that more than one row claims; each counts once.
    collisions: contested.size,

    row(id) {
      const own = owner.get(id);
      if (!own) return null;
      const { page, name, anchor, isDefault, tradeable } = own;
      return { id, page, name, anchor, isDefault, tradeable, dose: dose(id) };
    },
    // One-to-many on purpose: a name or a page stands for every id of every row that carries it.
    idsOfName: (name) => idsOf(names.get(lower(name)) ?? []),
    idsOfPage: (page) => idsOf(pages.get(lower(page)) ?? []),
    // Case-sensitive: the curated tables write equipment.json names exactly.
    equipmentIdsOfName: (name) => [...(gear.idsByName.get(name) ?? [])],
    aliasesOf,
    family,
    displayId: (page) => pages.get(lower(page))?.[0].ids[0] ?? null,
    dose,
    // The id's own row; aliases are not followed, so the version is the one of this very id.
    equipmentRow: (id) => gear.byId.get(id) ?? null,
    equipmentIds: () => [...gear.byId.keys()],
    equipmentFor,
    hasRowOrAlias,
    pageBaseId,
    versionClass,
    nameOf: (id) => owner.get(id)?.name ?? gear.byId.get(id)?.name ?? mapped(id)?.name ?? `Item ${id}`,
    // The picture of an id: the file the data names, else, for an item of the wiki that neither the gear
    // nor the prices know (a Rune pouch, which nobody wears or sells), the file the wiki names after the
    // item itself. Where the wiki has none, the page draws the item's initials (itemIcon.js).
    imageOf: (id) => gear.byId.get(id)?.image ?? mapped(id)?.icon ?? equipmentFor(id)?.image ?? (isText(owner.get(id)?.name) ? `${owner.get(id).name}.png` : null),
    isTradeable: (id) => owner.get(id)?.tradeable ?? null,
    // The wiki's value of the row that owns the id (W§7.3); null for an id the index does not
    // know, a row without a value, and every row of a stand-in index, which has no item rows.
    // The alias map is not followed: a recolour's value is its own row's.
    valueOf: (id) => (partial ? null : valueOrNull(owner.get(id)?.value)),
  };
}

// --- Names that stand for an alias family (Wilderness plan D25) -------------------------------

// The ids a name names directly: every version of its item page and every equipment id of the
// name, each once, ascending. A curated table's name is an item page or an equipment.json name.
export function directIdsOfName(index, name) {
  if (!isText(name)) return [];
  return [...new Set([...index.idsOfPage(name), ...index.equipmentIdsOfName(name)])].sort(byNumber);
}

// The ids a name of a curated table stands for: those it names directly, each with its family, the
// ornamented, recoloured and locked copies on pages of their own that the alias map sends there
// (a Fighter torso (or) for the Fighter torso). Each id once, ascending; [] for a name that
// resolves to nothing.
export function familyIdsOfName(index, name) {
  return [...new Set(directIdsOfName(index, name).flatMap((id) => index.family(id)))].sort(byNumber);
}

// Which of several entries of a table each id belongs to, where every name of an entry stands
// for familyIdsOfName(). An id a name of an entry names directly belongs to that entry; an id
// reached only through the families of the names, to the one entry whose families reach it.
// entries: [{ key, names: [string] }]
// → { owner: Map<itemId, key>,
//     clashes: [{ id, keys: [key], through: 'name' | 'family' }] }   ascending by id
// A clash is an id that two entries name directly, or one that none names directly and two
// reach through their families. It keeps the first of its entries as owner; a table with a clash
// is not sound, and its validator says so.
export function familyOwners(index, entries) {
  const direct = new Map(); // id → the keys that name it directly
  const reached = new Map(); // id → the keys whose families reach it
  const add = (map, id, key) => {
    const keys = map.get(id);
    if (!keys) map.set(id, [key]);
    else if (!keys.includes(key)) keys.push(key);
  };
  for (const { key, names } of Array.isArray(entries) ? entries : []) {
    for (const name of Array.isArray(names) ? names : []) {
      for (const id of directIdsOfName(index, name)) add(direct, id, key);
      for (const id of familyIdsOfName(index, name)) add(reached, id, key);
    }
  }

  const owner = new Map();
  const clashes = [];
  for (const [id, keys] of direct) {
    owner.set(id, keys[0]);
    if (keys.length > 1) clashes.push({ id, keys, through: 'name' });
  }
  for (const [id, keys] of reached) {
    if (direct.has(id)) continue;
    owner.set(id, keys[0]);
    if (keys.length > 1) clashes.push({ id, keys, through: 'family' });
  }
  clashes.sort((a, b) => a.id - b.id);
  return { owner, clashes };
}

// A wiki name as it is compared: underscores are spaces, a run of spaces is one, none at the ends.
const tidy = (text) => (typeof text === 'string' ? text.replace(/_/g, ' ').replace(/\s+/g, ' ').trim() : '');

// → { name, anchor: string|null, full }: a link target split at its first "#".
function splitName(wikiName) {
  const text = tidy(wikiName);
  const at = text.indexOf('#');
  if (at === -1) return { name: text, anchor: null, full: text };
  const name = text.slice(0, at).trim();
  const anchor = text.slice(at + 1).trim();
  return anchor === '' ? { name, anchor: null, full: name } : { name, anchor, full: `${name}#${anchor}` };
}

// A name stands in the list of a gear slot, or where no slot is asked: in an inventory cell
// (no table slot) and in the list of special-attack weapons, which takes an item of any slot.
const asksNoSlot = (tableSlot) => tableSlot === null || tableSlot === undefined || tableSlot === 'special';

// The group table (amendment 6.4): wiki names that stand for several items, each with the
// equipment ids of its members. Members are equipment.json names.
// itemEquivalents: the table of equivalent items, { rows: [{ name, also: [string] }] }, or
// nothing. A row says that the items `also` (equipment.json names) count as the item the wiki
// names `name`: the corrupted Bow of Faerdhinen as the Bow of Faerdhinen, an imbued Salve
// amulet as the plain one of its tier. Unlike a group, such a name stays the item it is: it is
// shown, priced and ranked as before, and is found in more items. A row goes one way.
// An item nobody fights with can be without an equipment row: a camouflage top, which is worn for
// its looks, a teleport crystal, which is not worn. Both tables name such items apart, under
// `items`: the titles of their item pages, or the item's own name where its page has another (a Lit
// bug lantern), which resolveName() looks up in the item index; in a group by the slot the item is
// worn in ({ body: ["Polar camo top"] }), in a row of equivalents as a list.
// same: true on a row, or on a group with members, says that its items are one item under several
// names, alike in bonuses and effect: a cape and the max cape made from it, the imbued capes of the
// three gods.
// → { lookup(name) → { name, slotDependent, ids(tableSlot) → [int], pages(tableSlot) → [title] } | null,
//     also(name) → [int],         the ids of every version of every equivalent of a name; [] without a row
//     alsoPages(name) → [title],  the pages of its equivalents without an equipment row
//     sameAs(name) → { name, ids: [int] } | null,   the one item a name is a name of, by the name the
//       wiki's lists use: the ids of every version of all its names; null for any other name
//     problems: [string] }
export function resolveGroups(wikiGroups, equipment, itemEquivalents) {
  const gear = indexEquipment(equipment);
  const problems = [];
  const groups = new Map(); // lower-case spelling, with its anchor → group
  const equivalents = new Map(); // lower-case name → ids
  const plain = new Map(); // lower-case name → the pages of its equivalents without an equipment row
  const oneItem = new Map(); // lower-case name or spelling → { name, ids } of the item it is a name of
  const isOneItem = (names, name, ids) => {
    const item = { name, ids: [...new Set(ids)].sort(byNumber) };
    for (const key of names.map(lower)) if (!oneItem.has(key)) oneItem.set(key, item);
  };

  for (const row of Array.isArray(itemEquivalents?.rows) ? itemEquivalents.rows : []) {
    if (!isText(row?.name)) continue;
    const ids = [...new Set((Array.isArray(row.also) ? row.also : []).filter(isText).flatMap((member) => {
      const found = gear.idsByName.get(member) ?? [];
      if (found.length === 0) problems.push(`equivalents of "${row.name}": "${member}" has no equipment row`);
      return found;
    }))].sort(byNumber);
    const key = lower(tidy(row.name));
    if (!equivalents.has(key)) equivalents.set(key, ids);
    if (!plain.has(key)) plain.set(key, (Array.isArray(row.items) ? row.items : []).filter(isText));
    if (row.same === true) isOneItem([tidy(row.name), ...(Array.isArray(row.also) ? row.also : []).filter(isText)], row.name, [...(gear.idsByName.get(row.name) ?? []), ...ids]);
  }

  for (const group of Array.isArray(wikiGroups?.groups) ? wikiGroups.groups : []) {
    const spellings = (Array.isArray(group?.names) ? group.names : []).filter(isText);
    if (spellings.length === 0) continue;
    const label = spellings[0];

    // Every version of every member name; a name equipment.json does not have is reported.
    const idsOfMembers = (members) => [...new Set((Array.isArray(members) ? members : []).flatMap((member) => {
      const ids = gear.idsByName.get(member) ?? [];
      if (ids.length === 0) problems.push(`group "${label}": member "${member}" has no equipment row`);
      return ids;
    }))];

    let ids;
    if (group.bySlot && typeof group.bySlot === 'object') {
      const lists = new Map(Object.entries(group.bySlot).map(([slot, members]) => [slot, idsOfMembers(members)]));
      const every = [...new Set([...lists.values()].flat())].sort(byNumber);
      // Where no slot is asked the name stands for every list. In a gear slot the group has no
      // list for, it stands for nothing.
      ids = (tableSlot) => (asksNoSlot(tableSlot) ? every : lists.get(tableSlot) ?? []);
    } else if (group.rule && typeof group.rule === 'object') {
      const { nameEndsWith, versions } = group.rule;
      const fits = (row) => row.name.endsWith(nameEndsWith) && versions.includes(row.version);
      const matching = isText(nameEndsWith) && Array.isArray(versions)
        ? [...gear.byId.values()].filter(fits).map((row) => row.id).sort(byNumber)
        : [];
      if (matching.length === 0) problems.push(`group "${label}": the rule matches no equipment row`);
      ids = () => matching;
    } else {
      const members = group.members === undefined && group.items !== undefined ? [] : idsOfMembers(group.members);
      ids = () => members;
    }
    const plainLists = group.items && typeof group.items === 'object' && !Array.isArray(group.items) ? group.items : {};
    const pagesIn = (slot) => (Array.isArray(plainLists[slot]) ? plainLists[slot].filter(isText) : []);
    const pages = (tableSlot) => (asksNoSlot(tableSlot) ? Object.keys(plainLists).flatMap(pagesIn) : Object.hasOwn(plainLists, tableSlot) ? pagesIn(tableSlot) : []);

    // A group is shown by a spelling that reads as a name: "Imbued god cape", not the link
    // "God capes#Imbuing" that the gear tables use for it.
    const name = spellings.find((spelling) => !spelling.includes('#')) ?? label;
    const entry = { name, slotDependent: Boolean(group.bySlot), ids: (tableSlot) => [...ids(tableSlot)], pages };
    for (const spelling of spellings) {
      const key = lower(splitName(spelling).full);
      if (!groups.has(key)) groups.set(key, entry);
    }
    if (group.same === true && Array.isArray(group.members)) {
      // One item is spoken of by the shortest name without an anchor: "God cape", not "God capes".
      const short = spellings.filter((spelling) => !spelling.includes('#')).sort((a, b) => a.length - b.length)[0] ?? name;
      isOneItem([...spellings.map((spelling) => splitName(spelling).full), ...group.members.filter(isText)], short, ids(null));
    }
  }

  return {
    lookup: (name) => groups.get(lower(splitName(name).full)) ?? null,
    also: (name) => [...(equivalents.get(lower(splitName(name).name)) ?? [])],
    alsoPages: (name) => [...(plain.get(lower(splitName(name).name)) ?? [])],
    sameAs: (name) => oneItem.get(lower(splitName(name).full)) ?? oneItem.get(lower(splitName(name).name)) ?? null,
    problems,
  };
}

// Whether one of the ids can be worn in the slot whose list the name stands in.
function wornIn(index, ids, tableSlot) {
  if (asksNoSlot(tableSlot)) return true;
  const slot = tableSlot === 'twoHanded' ? 'weapon' : tableSlot;
  return ids.some((id) => index.equipmentFor(id)?.slot === slot);
}

// The ids of an item without an equipment row, by the title of its page, else by its own name.
export function plainIdsOf(index, name) {
  const ofPage = index.idsOfPage(name);
  return ofPage.length > 0 ? ofPage : index.idsOfName(name);
}

// Amendment 6.2: a name as the wiki writes it → ItemRef
//   { wikiName, kind: 'item'|'group'|'text', itemIds, exactIds, displayId, slotOk, alsoIds }
// itemIds are every id that satisfies the name; exactIds the ids of the rows the name itself
// matched, before their page families are added. alsoIds are the ids among itemIds that
// satisfy the name only through the table of equivalent items (with their versions and
// recolours): the item's own ids stand first, these behind them. A name that matches nothing
// is 'text' and has no ids: it is shown as written, without the #anchor of its link, and never
// counts as found.
export function resolveName(index, groups, wikiName, tableSlot) {
  const { name, anchor, full } = splitName(wikiName);
  const ref = (kind, itemIds, exactIds, displayId, alsoIds = [], shown = full, worn = false) => ({
    wikiName: shown,
    kind,
    itemIds,
    exactIds,
    displayId,
    slotOk: worn || wornIn(index, itemIds, tableSlot),
    alsoIds,
  });

  const group = (anchor === null ? null : groups?.lookup(full)) ?? groups?.lookup(name) ?? null;
  if (group) {
    // The members without an equipment row stand behind the others. The table says where they are worn.
    const plain = (typeof group.pages === 'function' ? group.pages(tableSlot) : []).flatMap((page) => plainIdsOf(index, page));
    const ids = [...new Set([...group.ids(tableSlot), ...plain])];
    // A link with an #anchor is shown by the group's name; any other spelling as it is written.
    return ref('group', ids, [...ids], ids[0] ?? null, [], anchor === null ? full : group.name, plain.length > 0);
  }

  let exactIds = index.idsOfName(name);
  if (exactIds.length === 0) {
    exactIds = index.idsOfPage(name);
    // Only a page match is narrowed by an anchor: an item name already says which version.
    const versions = anchor === null ? [] : exactIds.filter((id) => lower(index.row(id)?.anchor) === lower(anchor));
    if (versions.length > 0) exactIds = versions;
  }
  // A name that is no item is shown without its #anchor ("Warm clothing", not "Warm
  // clothing#Cape slot"): the anchor is where the wiki's link leads, not a part of the name.
  // An anchor alone would leave nothing to show and stays as given.
  if (exactIds.length === 0) return ref('text', [], [], null, [], name === '' ? full : name);

  const own = [...new Set(exactIds.flatMap((id) => index.family(id)))];
  // The items that count as this one: each with every version of its page and its recolours.
  const equivalent = [
    ...(typeof groups?.also === 'function' ? groups.also(name) : []),
    ...(typeof groups?.alsoPages === 'function' ? groups.alsoPages(name) : []).flatMap((page) => plainIdsOf(index, page)),
  ];
  const alsoIds = [...new Set(equivalent.flatMap((id) => index.family(id)))].filter((id) => !own.includes(id));
  return ref('item', [...own, ...alsoIds], exactIds, index.displayId(index.row(exactIds[0])?.page), alsoIds);
}

// What a name of a gear list is to the order counted over the wiki's lists (buildWeaponOrder() of
// fill.js): the ids of the one item it names, the ids that only count as that item, and the name it is
// spoken of by. The names of one item (sameAs()) are one entry of the order, whichever of them a list
// writes. A group of different items is no entry, and a name that is no item is none.
// → { name, ids: [int], also: [int] } | null
export function listIdsOfName(index, groups, wikiName, tableSlot) {
  const one = typeof groups?.sameAs === 'function' ? groups.sameAs(wikiName) : null;
  if (one !== null) return { name: one.name, ids: [...new Set(one.ids.flatMap((id) => index.family(id)))], also: [] };
  const { kind, wikiName: name, itemIds, alsoIds } = resolveName(index, groups, wikiName, tableSlot);
  return kind === 'item' ? { name, ids: itemIds.filter((id) => !alsoIds.includes(id)), also: alsoIds } : null;
}
