// Inventory advice (amendment 10). A wiki inventory is 28 slots as the wiki packed them. The
// app keeps that layout and says of each slot what the synced bank holds for it: the item
// itself, another dose of the potion, a part of what is needed, another member of the same
// class of consumables, or nothing. The classes ("any good food", "a prayer restore") come from
// the curated table of consumables. Every statement is a Reason of the catalogue.
//
// Nothing at all is said of an inventory while the bank is unknown, and nothing while the item
// index has no item pages: a slot would be called "not found" for an account that was never
// looked at, or for a potion whose page cannot be matched to what the bank holds.

import { resolveName } from '../items/wikiIndex.js';
import { midPrice } from '../prices.js';
import { namedId, refView } from './context.js';
import { reason } from './reasons.js';

// A wiki inventory has this many slots; what the wiki writes beyond them is kept as overflow.
const SLOTS = 28;
// The two pouches, by their item pages. A divine pouch does all a plain one does.
const RUNE_POUCH = 'Rune pouch';
const DIVINE_RUNE_POUCH = 'Divine rune pouch';
// The classes whose lack is named for a boss whose wiki inventory packs one of them
// (amendment 13.3): the protections, which another class may stand in for, and the two
// staples, which nothing stands in for.
const PACKED_CLASSES = ['superAntifire', 'antifire', 'antivenom', 'antipoison'];
const STAPLE_CLASSES = ['food', 'prayerRestore'];

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isText = (value) => typeof value === 'string' && value.trim() !== '';
const listOf = (value) => (Array.isArray(value) ? value : []);
const lower = (value) => (typeof value === 'string' ? value.toLowerCase() : '');
const altsOf = (cells) => listOf(cells).flatMap((cell) => cell.parts.flatMap((part) => part.tiers.flatMap((tier) => tier.alts)));

// consumableClasses: the curated table { classes, placeholders, fallbacks, blightedPrefix }.
// index: the wiki item index. A member of a class is one item page, or several pages that are
// used together; every version of a page counts, so any dose of a potion is that potion.
// → ClassIndex {
//     classOf(itemId)           → the class whose member has the id; of several, the one listed first
//     members(classId)          → [{ ids: [itemId], pages: [string], all: boolean }], in the order of the class
//     text(classId)             → the words the class is named with; '' for a class the table does not have
//     placeholder(templateName) → the class a wiki placeholder template stands for, or null
//     fallbacks(classId)        → [{ to: classId, warn: reason code|null, onlyIds: [itemId]|null }]
//     unblighted(page)          → the page of the same item without "Blighted", or null
//     firstFound(classId, ownership, onlyIds = null) → { name, page, id, have } | null
//   }
// The index holds Maps and stays in the main process. With an item index that has no item
// pages the members have no ids, and nothing is ever found.
export function buildClassIndex(consumableClasses, index) {
  const classes = new Map();
  const classOfId = new Map();
  for (const entry of listOf(consumableClasses?.classes)) {
    if (!isObject(entry) || !isText(entry.id) || classes.has(entry.id)) continue;
    const members = listOf(entry.members).filter(isObject).map((member) => {
      const pages = listOf(member.pages).filter(isText);
      const byPage = pages.map((page) => index.idsOfPage(page));
      return { ids: [...new Set(byPage.flat())], pages, all: member.all === true, byPage };
    }).filter((member) => member.pages.length > 0);
    classes.set(entry.id, { text: isText(entry.text) ? entry.text : '', noun: isText(entry.noun) ? entry.noun : '', members });
    for (const id of members.flatMap((member) => member.ids)) {
      if (!classOfId.has(id)) classOfId.set(id, entry.id);
    }
  }

  const placeholders = isObject(consumableClasses?.placeholders) ? consumableClasses.placeholders : {};
  const fallbacks = listOf(consumableClasses?.fallbacks).filter((entry) => isObject(entry) && classes.has(entry.from) && classes.has(entry.to));
  const prefix = isText(consumableClasses?.blightedPrefix) ? consumableClasses.blightedPrefix : null;

  // How many of a member are held. Pages that are used together count as pairs: as many as
  // of the page that is held least.
  function held(member, ownership) {
    if (!member.all) return ownership.total(member.ids);
    return Math.min(...member.byPage.map((ids) => ownership.total(ids)));
  }

  return {
    classOf: (itemId) => classOfId.get(itemId) ?? null,
    members: (classId) => (classes.get(classId)?.members ?? []).map(({ ids, pages, all }) => ({ ids: [...ids], pages: [...pages], all })),
    text: (classId) => classes.get(classId)?.text ?? '',
    noun: (classId) => classes.get(classId)?.noun ?? '',
    placeholder(templateName) {
      const classId = typeof templateName === 'string' && Object.hasOwn(placeholders, templateName) ? placeholders[templateName] : null;
      return classes.has(classId) ? classId : null;
    },
    fallbacks: (classId) => fallbacks.filter((entry) => entry.from === classId).map((entry) => ({
      to: entry.to,
      warn: isText(entry.warn) ? entry.warn : null,
      onlyIds: Array.isArray(entry.onlyMembers) ? [...new Set(entry.onlyMembers.filter(isText).flatMap((page) => index.idsOfPage(page)))] : null,
    })),
    unblighted(page) {
      if (prefix === null || !lower(page).startsWith(lower(prefix))) return null;
      const rest = page.slice(prefix.length).trim();
      const plain = rest.charAt(0).toUpperCase() + rest.slice(1);
      return plain !== '' && index.idsOfPage(plain).length > 0 ? plain : null;
    },
    // The first member of a class that is found, in the order of the class; with onlyIds, of
    // the members whose ids are all among them. name: the member as the amendment names it
    // ("Super attack with Super strength"); page and id: its first page and the item that page
    // is shown by; have: how many are held.
    firstFound(classId, ownership, onlyIds = null) {
      for (const member of classes.get(classId)?.members ?? []) {
        if (Array.isArray(onlyIds) && !member.ids.every((id) => onlyIds.includes(id))) continue;
        const have = held(member, ownership);
        if (have > 0) return { name: member.pages.join(' with '), page: member.pages[0], id: member.ids[0], have };
      }
      return null;
    },
  };
}

// The class table of a context that was given none: it has no class.
const NO_CLASSES = buildClassIndex(null, null);
const classesOf = (ctx) => ctx.classIndex ?? NO_CLASSES;

// Why nothing may be said of an inventory; null when everything may.
function silenceOf(ctx) {
  if (ctx.ownership.bankKnown !== true) return 'bankUnknown';
  return ctx.index.partial === true ? 'noItemIndex' : null;
}

// The words a class placeholder is named with: the text of its class; for {{MinPrice}}, which
// has no class, the items it lists. null for a class the table does not have.
function placeholderText(cell, classIndex) {
  const text = cell.cls === null ? cell.clsNames.join(' or ') : classIndex.text(cell.cls);
  return isText(text) ? text : null;
}

const pageOf = (ref, index) => (ref.displayId === null ? null : index.row(ref.displayId)?.page ?? null);
const isPage = (ref, index, page) => lower(pageOf(ref, index)) === lower(page);

// Cells that name the same thing are counted together.
function groupKey(cell) {
  if (cell.kind === 'item') return `item:${lower(cell.ref.wikiName)}`;
  if (cell.kind === 'class') return `class:${cell.cls ?? lower(cell.clsNames.join('|'))}`;
  return `raw:${cell.raw}`;
}

// The ids a cell may count as held: every version of its item, for a pouch also the other
// pouch, and for a placeholder every member of its class.
function countedIds(cell, ctx) {
  if (cell.kind === 'class') return cell.cls === null ? cell.clsMembers : classesOf(ctx).members(cell.cls).flatMap((member) => member.ids);
  if (cell.kind !== 'item') return [];
  const other = isPage(cell.ref, ctx.index, RUNE_POUCH) ? ctx.index.idsOfPage(DIVINE_RUNE_POUCH)
    : isPage(cell.ref, ctx.index, DIVINE_RUNE_POUCH) ? ctx.index.idsOfPage(RUNE_POUCH) : [];
  return [...cell.ref.itemIds, ...other];
}

// grid: one InventoryGrid of an Activity. ctx, call: the pair of context.js; call.variant is the
// variant the inventory belongs to, null for one that belongs to none.
// mode: 'bank' | 'recommended'. Recommended shows the wiki's inventory with what is found and
// replaces nothing. special: Selection.special of the same variant, the found special-attack
// weapons; [] in Recommended mode.
// → InventoryResult {
//     label, source: 'wiki', orient: 'v'|'h' (how the wiki lays the grid out: four or seven across),
//     annotated: boolean, why: 'bankUnknown'|'noItemIndex'|null,
//     cells: [Cell|null] (28, in wiki order), overflow: [Cell],
//     lines: [{ ref: RefView|null, clsText, need, have, status, reason }],
//     runePouch: { runes: [{ ref: RefView, need, have }], pouchFound: 'rune'|'divine'|false|null, reason } | null
//   }
//   Cell { raw, ref: RefView|null, cls, clsText, qty, noted, need, have, status, chosen: RefView|null, reason, warning }
//   status: 'owned' | 'partial' | 'otherDose' | 'substitute' | 'placeholder' | 'missing' | 'unresolved'
// Cells that name the same item are one group and share need, have, status and reason. `lines`
// has one line per group in order of first appearance, then one per found special-attack weapon
// that no cell names. `have` is null for what could not be matched to an item. With annotated
// false no cell has a need, a have, a status or a reason, and lines is empty.
export function annotateInventory(grid, ctx, call, { mode = 'bank', special = [] } = {}) {
  const { index, ownership } = ctx;
  const classIndex = classesOf(ctx);
  const why = silenceOf(ctx);
  const annotated = why === null;
  const bankMode = mode === 'bank';

  const cellView = (cell, verdict = null) => ({
    raw: cell.raw,
    ref: cell.ref ? refView(index, cell.ref) : null,
    cls: cell.cls,
    clsText: cell.kind === 'class' ? placeholderText(cell, classIndex) : null,
    qty: cell.qty,
    noted: cell.noted,
    need: verdict?.need ?? null,
    have: verdict?.have ?? null,
    status: verdict?.status ?? null,
    chosen: verdict?.chosen ?? null,
    reason: verdict?.reason ?? null,
    warning: verdict?.warning ?? null,
  });

  // What the wiki puts in the pouch is a fact of the wiki, and is said whatever is known.
  const pouch = grid.runePouch;
  const heldOf = (page) => ownership.total(index.idsOfPage(page));
  const runePouch = !pouch || pouch.runes.length === 0 ? null : {
    runes: pouch.runes.map((rune) => ({
      ref: refView(index, rune.ref),
      need: rune.qty ?? 1,
      have: annotated && rune.ref.kind !== 'text' ? ownership.total(rune.ref.exactIds) : null,
    })),
    pouchFound: !annotated ? null : heldOf(DIVINE_RUNE_POUCH) > 0 ? 'divine' : heldOf(RUNE_POUCH) > 0 ? 'rune' : false,
    reason: reason('INV_RUNES', { runes: pouch.runes.map((rune) => rune.wikiName) }),
  };
  const result = (cells, overflow, lines) => ({
    label: grid.label,
    source: 'wiki',
    orient: grid.orient === 'h' ? 'h' : 'v',
    annotated,
    why,
    cells,
    overflow,
    lines,
    runePouch,
  });

  if (!annotated) {
    const bare = (cell) => (cell === null ? null : cellView(cell));
    return result(grid.cells.map(bare), grid.overflow.map(bare), []);
  }

  // What is said of one group of cells; `need` is added where the groups are counted.
  const said = (status, have, because, more = {}) => ({ have, status, chosen: null, reason: because, warning: null, ...more });
  const unresolved = (cell) => said('unresolved', null, reason('INV_UNRESOLVED', { raw: cell.raw }));
  // The item a found member is shown by.
  const memberView = (found) => ({ wikiName: found.page, kind: 'item', id: found.id, image: found.id === null ? null : index.imageOf(found.id) });
  // The held id of a list that is held most, the earlier one of two.
  const heldMost = (ids) => ids.reduce((best, id) => (ownership.qty(id) > ownership.qty(best) ? id : best));

  // The first of the items a {{MinPrice}} lists that is found, in the order they are written.
  function firstListed(names) {
    for (const name of names) {
      const ref = resolveName(index, ctx.groups, name, null);
      const have = ref.kind === 'text' ? 0 : ownership.total(ref.itemIds);
      if (have > 0) return { name: ref.wikiName, page: ref.wikiName, id: ref.displayId, have };
    }
    return null;
  }

  function placeholder(cell) {
    const clsText = placeholderText(cell, classIndex);
    if (clsText === null) return unresolved(cell);
    const found = cell.cls === null ? firstListed(cell.clsNames) : classIndex.firstFound(cell.cls, ownership);
    if (!found) return said('placeholder', 0, reason('INV_PLACEHOLDER_NONE', { clsText }));
    return said('placeholder', found.have, reason('INV_PLACEHOLDER', { clsText, chosen: found.name }), { chosen: memberView(found) });
  }

  // What may stand in for a consumable of which nothing is held: another member of its class;
  // else a member of a class the table lets stand in for it; else, for a blighted item, the
  // item of the same name. → { name, page, id, have, clsText, warn } | null. clsText is the
  // noun of the class the stand-in is the best of ("food"), as INV_SUB_CLASS says it.
  function substituteFor(ref) {
    const cls = [ref.displayId, ...ref.itemIds].map((id) => classIndex.classOf(id)).find((found) => found !== null) ?? null;
    if (cls !== null) {
      const own = classIndex.firstFound(cls, ownership);
      if (own) return { ...own, clsText: classIndex.noun(cls), warn: null };
      for (const fallback of classIndex.fallbacks(cls)) {
        const other = classIndex.firstFound(fallback.to, ownership, fallback.onlyIds);
        if (other) return { ...other, clsText: classIndex.noun(fallback.to), warn: fallback.warn };
      }
    }
    const plain = classIndex.unblighted(pageOf(ref, index) ?? ref.wikiName);
    if (plain === null || heldOf(plain) === 0) return null;
    // The sentence names the class the item is the best of: without a class there is none.
    const plainClass = classIndex.classOf(index.displayId(plain));
    return plainClass === null ? null : { name: plain, page: plain, id: index.displayId(plain), have: heldOf(plain), clsText: classIndex.noun(plainClass), warn: null };
  }

  const onSpecialList = (ref) => altsOf(call?.variant?.gear?.slots?.special).some((alt) => alt.ref.itemIds.some((id) => ref.itemIds.includes(id)));

  // One group of item cells, by the first rule of amendment 10.2 and 10.3 that applies.
  function item(ref, need) {
    const name = ref.wikiName;
    // The item under the very name the wiki uses, and every version of it.
    const exact = ownership.total(ref.exactIds);
    const family = ownership.total(ref.itemIds);

    // Equipment in an inventory is a gear switch or a special-attack weapon. It is replaced
    // by another special-attack weapon of the same table at most, never by a consumable.
    if (ref.displayId !== null && index.equipmentFor(ref.displayId) !== null) {
      if (family >= need) return said('owned', family, reason('INV_SWITCH'));
      if (family > 0) return said('partial', family, reason('INV_PARTIAL', { have: family, need }));
      const [stand] = bankMode && onSpecialList(ref) ? special : [];
      if (stand) return said('substitute', 0, reason('INV_SWITCH'), { chosen: { ...stand.ref } });
      return said('missing', 0, reason('INV_SWITCH_MISSING', { item: name }));
    }

    if (family === 0 && isPage(ref, index, RUNE_POUCH) && heldOf(DIVINE_RUNE_POUCH) > 0) {
      const divine = heldOf(DIVINE_RUNE_POUCH);
      const found = reason('INV_DOSE', { wikiItem: name, found: index.nameOf(heldMost(index.idsOfPage(DIVINE_RUNE_POUCH))) });
      return divine >= need ? said('owned', divine, found) : said('partial', divine, reason('INV_PARTIAL', { have: divine, need }));
    }
    // A plain pouch holds three runes where the wiki packs four: it is found, named and
    // counted, and the cell stays "partly found" however many are held.
    if (family === 0 && isPage(ref, index, DIVINE_RUNE_POUCH) && heldOf(RUNE_POUCH) > 0) {
      const found = reason('INV_DOSE', { wikiItem: name, found: index.nameOf(heldMost(index.idsOfPage(RUNE_POUCH))) });
      return said('partial', heldOf(RUNE_POUCH), found);
    }

    if (exact >= need) return said('owned', exact, reason('INV_WIKI', { have: exact, need }));
    if (family >= need) {
      // Enough of the item, under another name than the wiki's: another dose of the potion,
      // or another version of the item.
      const found = index.nameOf(heldMost(ref.itemIds.filter((id) => !ref.exactIds.includes(id))));
      return said(index.dose(ref.exactIds[0]) === null ? 'owned' : 'otherDose', family, reason('INV_DOSE', { wikiItem: name, found }));
    }
    if (family > 0) return said('partial', family, reason('INV_PARTIAL', { have: family, need }));

    const stand = bankMode ? substituteFor(ref) : null;
    if (stand && isText(stand.clsText)) {
      const swapped = reason('INV_SUB_CLASS', { wikiItem: name, chosen: stand.name, clsText: stand.clsText });
      const warning = stand.warn === null ? null : reason(stand.warn, { chosen: stand.name });
      return said('substitute', 0, swapped, { chosen: memberView(stand), warning });
    }
    return said('missing', 0, reason('INV_MISSING', { item: name, price: midPrice(ctx.prices?.[namedId(ref)]) }));
  }

  const judge = (cell, need) => {
    if (cell.kind === 'class') return placeholder(cell);
    return cell.kind === 'item' ? item(cell.ref, need) : unresolved(cell);
  };

  const all = [...grid.cells, ...grid.overflow].filter((cell) => cell !== null);
  const groups = new Map();
  for (const cell of all) {
    const key = groupKey(cell);
    if (!groups.has(key)) groups.set(key, { cell, need: 0 });
    // A stack needs its amount, any other cell one.
    groups.get(key).need += cell.qty ?? 1;
  }
  for (const group of groups.values()) group.verdict = { need: group.need, ...judge(group.cell, group.need) };
  const annotate = (cell) => (cell === null ? null : cellView(cell, groups.get(groupKey(cell)).verdict));

  const lines = [...groups.values()].map(({ cell, verdict }) => {
    const shown = cellView(cell, verdict);
    return { ref: shown.ref, clsText: shown.clsText, need: shown.need, have: shown.have, status: shown.status, reason: shown.reason };
  });
  const inGrid = (entry) => all.some((cell) => cell.kind === 'item'
    && (cell.ref.itemIds.includes(entry.ownedId) || lower(cell.ref.wikiName) === lower(entry.ref.wikiName)));
  for (const entry of bankMode ? listOf(special) : []) {
    if (inGrid(entry)) continue;
    lines.push({ ref: { ...entry.ref }, clsText: null, need: 1, have: ownership.qty(entry.ownedId), status: 'owned', reason: reason('INV_SWITCH') });
  }

  return result(grid.cells.map(annotate), grid.overflow.map(annotate), lines);
}

// ctx, call: the pair of context.js. → [Reason]: one SUPPLY_MISSING for each supply the boss
// list names as missing for call.variant (amendment 13.3). For the first wiki inventory of the
// variant: a class of protection potions that a cell names while neither the class nor a class
// that may stand in for it has a found member; and food and a prayer restore, where a cell
// names a member of the class or the wiki's placeholder for it and no member is found. The
// sentence says "The wiki's inventory has …", so nothing is said of a class the inventory does
// not pack, and nothing at all for a variant without a wiki inventory. Nothing while the bank
// is unknown or the item index has no item pages: nothing was looked for then.
export function supplyGaps(ctx, call) {
  if (silenceOf(ctx) !== null) return [];
  const classIndex = classesOf(ctx);
  const { ownership } = ctx;
  const [first] = listOf(call?.variant?.inventories);
  const cells = first ? [...first.cells, ...first.overflow].filter((cell) => cell?.kind === 'item' || cell?.kind === 'class') : [];

  // An item of the class, the wiki's placeholder for it, or a choice of items that are of it.
  const packed = (classId) => {
    const ids = new Set(classIndex.members(classId).flatMap((member) => member.ids));
    return cells.some((cell) => {
      if (cell.kind === 'item') return cell.ref.itemIds.some((id) => ids.has(id));
      return cell.cls === classId || (cell.cls === null && listOf(cell.clsMembers).some((id) => ids.has(id)));
    });
  };
  const covered = (classId) => classIndex.firstFound(classId, ownership) !== null
    || classIndex.fallbacks(classId).some((fallback) => classIndex.firstFound(fallback.to, ownership, fallback.onlyIds) !== null);

  return [
    ...PACKED_CLASSES.filter((classId) => packed(classId) && !covered(classId)),
    ...STAPLE_CLASSES.filter((classId) => packed(classId) && classIndex.firstFound(classId, ownership) === null),
  ]
    .map((classId) => classIndex.text(classId))
    .filter(isText)
    .map((clsText) => reason('SUPPLY_MISSING', { clsText }));
}

// result: an InventoryResult. grid: the InventoryGrid it was made from. ctx, call, mode: what
// it was made with. → [string]: one line per broken rule of amendment 18.3 (10), each beginning
// with the place in the inventory it is about; [] for a sound result. The rules: the wiki's 28
// slots in wiki order; no count above what is held; no substitute in Recommended mode; and an
// inventory is annotated exactly when the bank is known and the item index has item pages,
// while one that is not annotated says nothing.
export function checkInventory(result, grid, ctx, call, mode) {
  const { ownership } = ctx;
  const classIndex = classesOf(ctx);
  const annotated = silenceOf(ctx) === null;
  const problems = [];
  const fault = (where, what) => problems.push(`${where}: ${what}`);
  const tooMany = (where, have, ids) => {
    const held = ownership.total(ids);
    if (have !== null && have > held) fault(where, `have is ${have}, and ${held} are held`);
  };

  const shownCells = listOf(result.cells);
  if (shownCells.length !== SLOTS) fault('grid', `${shownCells.length} cells, the wiki's grid has ${SLOTS}`);
  if (result.annotated !== annotated) fault('grid', `annotated is ${result.annotated}, and should be ${annotated}`);

  const placed = [
    ...grid.cells.map((cell, i) => [`slot ${i + 1}`, cell, shownCells[i] ?? null]),
    ...grid.overflow.map((cell, i) => [`overflow ${i + 1}`, cell, listOf(result.overflow)[i] ?? null]),
  ];
  for (const [where, cell, shown] of placed) {
    if ((cell === null) !== (shown === null) || (cell !== null && shown.raw !== cell.raw)) {
      fault(where, "the cell is not the wiki's");
      continue;
    }
    if (cell === null) continue;
    if (annotated) {
      if (shown.status === null) fault(where, 'no status in an annotated inventory');
      if (shown.status === 'substitute' && mode === 'recommended') fault(where, 'a substitute in Recommended mode');
      tooMany(where, shown.have, countedIds(cell, ctx));
    } else {
      if (shown.status !== null) fault(where, 'a status in an inventory that is not annotated');
      if (shown.need !== null || shown.have !== null) fault(where, 'a count in an inventory that is not annotated');
      if (shown.reason !== null || shown.warning !== null || shown.chosen !== null) fault(where, 'a reason in an inventory that is not annotated');
    }
  }

  const lines = listOf(result.lines);
  const pouch = result.runePouch;
  if (!annotated) {
    if (lines.length > 0) fault('lines', 'an inventory that is not annotated has lines');
    if (pouch && (pouch.pouchFound !== null || pouch.runes.some((rune) => rune.have !== null))) {
      fault('rune pouch', 'an answer in an inventory that is not annotated');
    }
    return problems;
  }

  // A line is about the cells that carry its name, or about a special-attack weapon of the table.
  const sources = [
    ...[...grid.cells, ...grid.overflow].filter((cell) => cell !== null)
      .map((cell) => [cell.ref?.wikiName ?? (cell.kind === 'class' ? placeholderText(cell, classIndex) : null), countedIds(cell, ctx)]),
    ...altsOf(call?.variant?.gear?.slots?.special).map((alt) => [alt.ref.wikiName, alt.ref.itemIds]),
  ];
  lines.forEach((line, i) => {
    const name = lower(line.ref?.wikiName ?? line.clsText);
    tooMany(`line ${i + 1}`, line.have ?? null, sources.filter(([named]) => lower(named) === name).flatMap(([, ids]) => ids));
  });
  for (const [i, rune] of listOf(pouch?.runes).entries()) {
    tooMany('rune pouch', rune.have, grid.runePouch?.runes[i]?.ref.itemIds ?? []);
  }
  return problems;
}
