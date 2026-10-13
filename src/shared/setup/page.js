// Gear pages (amendment 5.1 steps 1, 2 and 9, and 5.5 to 5.7). A page of the gear-tables
// dataset is its wikitext together with the rows the recommended_equipment bucket has for it.
// The bucket gives the cells of every gear table. The wikitext gives what the bucket lacks: the
// row numbers, the footnotes, the tab and the headings a table stands under, and the
// inventories and example loadouts that go with it. parsePage() lines the two up and returns
// the page as variants: one per gear table, and one per example loadout that fits no table.
//
// When the two do not line up, because the page changed shape between two downloads, the
// tables are built from the bucket alone and nothing of the wikitext is attached to them.

import { BUCKET_SLOTS, GEAR_SLOTS, attachFootnotes, cellFootnotes, namedFootnotes, parseBucketCell } from './gearCell.js';
import { parseEquipment, parseInventory, parseLoadout, parseRunePouch } from './invTemplates.js';
import { columnHeadAt, findTemplates, headingPathAt, plainText, stripInert, tabAt } from './wikitext.js';

const GEAR_TABLE = 'Recommended equipment';
// The rows the wiki shows of a table that does not say otherwise.
const DEFAULT_ROWS = 5;
// A worn set and an inventory belong together when fewer characters than this lie between them.
const LOADOUT_GAP = 200;
// Joins a heading path into a label.
const PATH_SIGN = ' › ';

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
// The cells the bucket has for one slot of a table; a cell that is no text is an empty one.
function cellsOf(table, slot) {
  const cells = table?.slots?.[slot];
  return Array.isArray(cells) ? cells.map((cell) => (typeof cell === 'string' ? cell : '')) : [];
}
const plainStyle = (table) => plainText(typeof table?.style === 'string' ? table.style : '') || null;

// One row of the bucket as a table, or null when it holds none.
function tableOf(row) {
  if (!isObject(row) || typeof row.page_name !== 'string' || row.page_name === '') return null;
  let answer = row.json;
  if (typeof answer === 'string') {
    try {
      answer = JSON.parse(answer);
    } catch {
      return null;
    }
  }
  const lists = isObject(answer) ? answer['Recommended Equipment'] : null;
  if (!isObject(lists)) return null;

  const slots = {};
  for (const slot of BUCKET_SLOTS) {
    const cells = cellsOf({ slots: lists }, slot);
    if (cells.length > 0) slots[slot] = cells;
  }
  return { style: typeof answer.style === 'string' ? answer.style : '', slots };
}

// rawBucketRows: the rows of the recommended_equipment bucket, [{ page_name, json }], where
// json is the text of { "Recommended Equipment": { <slot>: [cellHtml] }, style }.
// → { byPage: { [title]: [{ style, slots: { [bucketSlot]: [cellHtml] } }] }, order: [title], dropped }
// The tables of a page keep the order of the bucket: the k-th is the k-th gear table of the
// page. `order` is the pages by first appearance. A row that holds no table is counted in
// `dropped`; its page then has one table fewer than its wikitext and will not align.
export function normaliseGearBucketRows(rawBucketRows) {
  const pages = new Map();
  let dropped = 0;
  for (const row of Array.isArray(rawBucketRows) ? rawBucketRows : []) {
    const table = tableOf(row);
    if (table === null) dropped += 1;
    else if (pages.has(row.page_name)) pages.get(row.page_name).push(table);
    else pages.set(row.page_name, [table]);
  }
  // fromEntries defines every key as a property of its own, also a page named "__proto__".
  return { byPage: Object.fromEntries(pages), order: [...pages.keys()], dropped };
}

// A style as the two sides are compared: the bucket keeps a link's brackets or drops them.
const styleKey = (style) => (typeof style === 'string' ? style : '').replace(/\[\[|\]\]/g, '').trim();

// text: wikitext after stripInert(). → { ok, reason, templates }
function align(text, tables) {
  const templates = findTemplates(text, GEAR_TABLE);
  const styles = templates.map((template, i) => [styleKey(template.named.style), styleKey(tables[i]?.style)]);
  const at = styles.findIndex(([onPage, inBucket]) => onPage !== inBucket);
  const count = templates.length;
  let reason = null;
  if (count !== tables.length) {
    reason = `the page has ${count} gear table${count === 1 ? '' : 's'}, the bucket has ${tables.length}`;
  } else if (at !== -1) {
    reason = `gear table ${at + 1} has the style "${styles[at][0]}" on the page and "${styles[at][1]}" in the bucket`;
  }
  return { ok: reason === null, reason, templates };
}

// content: the wikitext of a page as downloaded. tables: its tables from normaliseGearBucketRows().
// → { ok, reason: string|null, templates: [Template] }
// ok when the page has as many {{Recommended equipment}} templates as the bucket has tables and
// the k-th template has the style of the k-th table. `reason` says which of the two failed; it
// is for a log, not for the user. `templates` are in page order, with positions in the text
// after stripInert().
export function alignTables(content, tables) {
  if (typeof content !== 'string') return { ok: false, reason: 'the page has no wikitext', templates: [] };
  return align(stripInert(content), Array.isArray(tables) ? tables : []);
}

// The alternative of a cell as a page gives it: the count of footnote placeholders was only
// needed to place the notes.
const withoutMarks = ({ wikiName, file, annotations, notes }) => ({ wikiName, file, annotations, notes });

function rowCount(template) {
  const rows = template.named.rows ?? '';
  return /^\d+$/.test(rows) && Number(rows) > 0 ? Number(rows) : DEFAULT_ROWS;
}

// → the wiki rows of one slot of a table, ascending: the numbers N of its non-empty parameters
// <slot><N>. A number above the row count is a row the wiki does not show and the bucket does
// not hold.
function shownRows(template, slot, limit) {
  const rows = [];
  for (const [key, value] of Object.entries(template.named)) {
    const number = key.startsWith(slot) ? key.slice(slot.length) : '';
    if (value !== '' && /^[1-9]\d*$/.test(number) && Number(number) <= limit) rows.push(Number(number));
  }
  return rows.sort((a, b) => a - b);
}

// The cells of one bucket table as a gear table. With its template, each cell gets the wiki
// row and the footnotes of the parameter it was rendered from. A slot whose parameters and
// cells differ in number, and every slot of a table without a template, gets the rows
// 1, 2, 3 … and no footnotes: which cell is which row is then not known.
// → { gear: { slots: { [gearSlot]: [{ row, parts, lead, text }] } }, fellBack: [gearSlot] }
function gearOf(table, template, named) {
  const slots = {};
  const fellBack = [];
  const limit = template ? rowCount(template) : 0;

  BUCKET_SLOTS.forEach((bucketSlot, i) => {
    const cells = cellsOf(table, bucketSlot);
    if (cells.length === 0) return;
    const rows = template ? shownRows(template, bucketSlot, limit) : [];
    const known = rows.length === cells.length;
    if (template && !known) fellBack.push(GEAR_SLOTS[i]);

    slots[GEAR_SLOTS[i]] = cells.map((cellHtml, k) => {
      const notes = known ? cellFootnotes(template.named[`${bucketSlot}${rows[k]}`], named) : [];
      const { parts, lead, text } = attachFootnotes(parseBucketCell(cellHtml), notes);
      return {
        row: known ? rows[k] : k + 1,
        parts: parts.map((part) => ({ tiers: part.tiers.map((tier) => ({ alts: tier.alts.map(withoutMarks) })) })),
        lead,
        text,
      };
    });
  });
  return { gear: { slots }, fellBack };
}

// Where a template stands: the tab of the innermost tabber around it and the headings above
// it. Templates of one `group` share a tab, or stand outside every tab under the same headings.
// `label` names the place: the tab label, else the headings, else null.
function placeOf(text, template) {
  const tab = tabAt(text, template.start);
  const tabLabel = tab ? plainText(tab.label) || null : null;
  const headingPath = headingPathAt(text, template.start);
  return {
    tab: tab ? `${tab.tabber}/${tab.tab}` : null,
    tabLabel,
    headingPath,
    group: tab ? `tab ${tab.tabber}/${tab.tab}` : `headings ${JSON.stringify(headingPath)}`,
    label: tabLabel ?? (headingPath.length > 0 ? headingPath.join(PATH_SIGN) : null),
  };
}

const isWorn = (node) => node.kind === 'Equipment';

// chain: {{Equipment}} and {{Inventory}} nodes of one place, each close behind the one before.
// Adds the worn sets that have an inventory to `pairs`.
function pairChain(chain, pairs) {
  const half = chain.length / 2;
  const worn = chain.filter(isWorn);
  // A wiki table with a row of worn sets above the row of their inventories: the last worn
  // set and the first inventory are neighbours in the text, but k-th belongs to k-th.
  if (worn.length >= 2 && worn.length === half && chain.slice(0, half).every(isWorn)) {
    worn.forEach((node, k) => pairs.set(node, chain[half + k]));
    return;
  }
  const taken = new Set();
  chain.forEach((node, i) => {
    if (!isWorn(node)) return;
    // The inventory behind a worn set before the one in front of it.
    const inventory = [chain[i + 1], chain[i - 1]].find((other) => other && !isWorn(other) && !taken.has(other));
    if (!inventory) return;
    pairs.set(node, inventory);
    taken.add(inventory);
  });
}

// nodes: every {{Equipment}} and {{Inventory}} of the page, in page order.
// → Map<Equipment node, Inventory node> of those that form one example loadout (amendment 5.5).
function pairWorn(nodes) {
  const pairs = new Map();
  const groups = Map.groupBy(nodes, (node) => node.place.group);
  for (const group of groups.values()) {
    let chain = [];
    for (const node of group) {
      if (chain.length > 0 && node.template.start - chain.at(-1).template.end >= LOADOUT_GAP) {
        pairChain(chain, pairs);
        chain = [];
      }
      chain.push(node);
    }
    pairChain(chain, pairs);
  }
  return pairs;
}

// A {{Rune pouch}} belongs to an inventory of its own place (amendment 5.3): the nearest one
// before it, else the nearest one after it. An inventory keeps the first pouch it gets, and a
// pouch that names no rune is none.
function attachPouches(pouches, inventories) {
  for (const [group, row] of Map.groupBy(pouches, (node) => node.place.group)) {
    const near = inventories.filter((node) => node.place.group === group);
    // A wiki table with a row of inventories above the row of their pouches: k-th belongs to k-th.
    const inRows = near.length >= 2 && row.length === near.length && row[0].template.start > near.at(-1).template.start;
    row.forEach((pouch, k) => {
      const runePouch = parseRunePouch(pouch.template);
      const owner = inRows ? near[k] : near.findLast((node) => node.template.start < pouch.template.start) ?? near[0];
      if (owner && owner.inventory.runePouch === null && runePouch.runes.length > 0) owner.inventory.runePouch = runePouch;
    });
  }
}

const hasItems = (grid) => grid.overflow.length > 0 || grid.cells.some((cell) => cell !== null);
const inventoryOf = ({ orient, cells, overflow }, place, label, runePouch, source) => ({
  label,
  headingPath: place.headingPath,
  orient,
  cells,
  overflow,
  runePouch,
  source,
});

// → the inventories and example loadouts of a page as units, in page order:
//   [{ place, start, loadout: ParsedLoadout|null, inventory: ParsedInventory|null }]
// A unit is a loadout, with its inventory when it has one, or an inventory by itself.
function unitsOf(text) {
  const nodes = findTemplates(text, ['Inventory', 'Equipment', 'Rune pouch', 'Loadout'])
    .map((template) => ({ kind: template.name, template, place: placeOf(text, template) }));
  const ofKind = (kind) => nodes.filter((node) => node.kind === kind);

  const inventories = ofKind('Inventory');
  inventories.forEach((node, i) => {
    const label = node.place.label ?? `Inventory ${i + 1}`;
    node.inventory = inventoryOf(parseInventory(node.template), node.place, label, null, 'Inventory');
  });
  attachPouches(ofKind('Rune pouch'), inventories);

  // A worn set that names no item is none.
  const wornSets = ofKind('Equipment').filter((node) => {
    node.worn = parseEquipment(node.template).worn;
    return Object.keys(node.worn).length > 0;
  });
  const partners = pairWorn(nodes.filter((node) => inventories.includes(node) || wornSets.includes(node)));
  const inLoadout = new Set(partners.values());

  const units = [];
  const add = (node, loadout, inventory, start = node.template.start) => {
    units.push({ place: node.place, start, at: node.template.start, loadout, inventory });
  };
  for (const node of inventories) {
    if (!inLoadout.has(node)) add(node, null, node.inventory);
  }
  for (const node of wornSets) {
    const partner = partners.get(node);
    const inventory = partner?.inventory ?? null;
    const runePouch = inventory?.runePouch ?? null;
    const loadout = { label: node.place.label, source: 'Equipment', worn: node.worn, inventory, runePouch };
    add(node, loadout, inventory, Math.min(node.template.start, partner?.template.start ?? Infinity));
  }
  for (const node of ofKind('Loadout')) {
    const { label: own, worn, inventory: grid, runePouch } = parseLoadout(node.template);
    const inventory = hasItems(grid) ? inventoryOf(grid, node.place, own, runePouch, 'Loadout') : null;
    const loadout = { label: own ?? node.place.label, source: 'Loadout', worn, inventory, runePouch };
    // A loadout that names nothing at all is left out.
    if (inventory || Object.keys(worn).length > 0) add(node, loadout, inventory);
  }
  units.sort((a, b) => a.start - b.start);

  // A loadout without a name and outside every tab and heading is named by its place among
  // the loadouts of the page; the inventory of a {{Loadout}} is called like its loadout.
  units.filter((unit) => unit.loadout).forEach(({ loadout }, i) => {
    loadout.label ??= `Loadout ${i + 1}`;
    if (loadout.source === 'Loadout' && loadout.inventory) loadout.inventory.label = loadout.label;
  });

  // Loadouts of one place that are called alike: where they stand side by side in the columns
  // of a wiki table with a header row, each takes the header of its column behind its name.
  const alike = Map.groupBy(units.filter((unit) => unit.loadout), (unit) => `${unit.place.group}\n${unit.loadout.label}`);
  for (const group of alike.values()) {
    if (group.length < 2) continue;
    const heads = group.map((unit) => columnHeadAt(text, unit.at));
    if (heads.some((head) => head === null) || new Set(heads).size !== heads.length) continue;
    group.forEach((unit, i) => {
      const before = unit.loadout.label;
      const label = `${before}${PATH_SIGN}${heads[i]}`;
      unit.loadout.label = label;
      if (unit.inventory && unit.inventory.label === before) unit.inventory.label = label;
      if (unit.place.label === before) unit.place = { ...unit.place, label };
    });
  }
  return units.map(({ at, ...unit }) => unit);
}

// A label as two places are compared: lower case, letters and digits only.
const labelKey = (label) => (label ?? '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
const samePath = (a, b) => a.length === b.length && a.every((title, i) => title === b[i]);

// Amendment 5.7: the gear tables a place belongs to, by the first rule that finds one.
// → { rule: 1|2|3|4|null, tables: [table] }
function pairWith(place, gear) {
  const key = labelKey(place.tabLabel);
  const rules = [
    // 1. The same tab of the same tabber.
    (table) => place.tab !== null && table.place.tab === place.tab,
    // 2. Its tab is called like the tab or the style of a table elsewhere on the page.
    (table) => key !== '' && (labelKey(table.place.tabLabel) === key || labelKey(table.style) === key),
    // 3. Outside every tab, on a page with one table.
    () => place.tab === null && gear.length === 1,
    // 4. Outside every tab, under the headings of a table.
    (table) => place.tab === null && samePath(table.place.headingPath, place.headingPath),
  ];
  for (const [i, fits] of rules.entries()) {
    const tables = gear.filter(fits);
    if (tables.length > 0) return { rule: i + 1, tables };
  }
  return { rule: null, tables: [] };
}

const variantOf = (title, order, fields) => ({
  id: `${title}#${fields.gear === null ? `l${fields.n}` : `g${order}`}`,
  page: title,
  order,
  kind: fields.gear === null ? 'example' : 'table',
  label: fields.label ?? `Setup ${order + 1}`,
  tabLabel: fields.tabLabel,
  style: fields.style,
  headingPath: fields.headingPath,
  gear: fields.gear,
  loadouts: fields.loadouts,
  inventories: fields.inventories,
});

// A page whose wikitext and bucket tables line up. templates: its gear tables, from align().
function readAligned(title, text, tables, templates) {
  const named = namedFootnotes(text);
  const fellBack = [];
  const gear = templates.map((template, i) => {
    const place = placeOf(text, template);
    const style = plainStyle(tables[i]);
    const read = gearOf(tables[i], template, named);
    const variant = variantOf(title, i, {
      label: place.tabLabel ?? style ?? place.headingPath.at(-1),
      tabLabel: place.tabLabel,
      style,
      headingPath: place.headingPath,
      gear: read.gear,
      loadouts: [],
      inventories: [],
    });
    fellBack.push(...read.fellBack.map((slot) => ({ id: variant.id, slot })));
    return { place, style, variant };
  });

  const examples = [];
  const extras = [];
  const pairing = [];
  for (const unit of unitsOf(text)) {
    const { rule, tables: found } = pairWith(unit.place, gear);
    if (unit.inventory?.source === 'Inventory') pairing.push({ label: unit.inventory.label, rule });
    for (const { variant } of found) {
      if (unit.loadout) variant.loadouts.push(unit.loadout);
      if (unit.inventory) variant.inventories.push(unit.inventory);
    }
    if (found.length > 0) continue;
    // Never attached to a table it was not matched with: an example of its own, or an extra.
    if (unit.loadout) {
      examples.push(variantOf(title, gear.length + examples.length, {
        n: examples.length,
        label: unit.place.label,
        tabLabel: unit.place.tabLabel,
        style: null,
        headingPath: unit.place.headingPath,
        gear: null,
        loadouts: [unit.loadout],
        inventories: unit.inventory ? [unit.inventory] : [],
      }));
    } else {
      extras.push(unit.inventory);
    }
  }
  return { variants: [...gear.map((table) => table.variant), ...examples], extras, fellBack, pairing };
}

// A page that has no wikitext, or whose wikitext does not fit its tables: one variant per
// bucket table, named by its style, with nothing of the wikitext.
function readBucketOnly(title, tables) {
  const variants = tables.map((table, i) => {
    const style = plainStyle(table);
    const { gear } = gearOf(table, null, null);
    const fields = { label: style, tabLabel: null, style, headingPath: [], gear, loadouts: [], inventories: [] };
    return variantOf(title, i, fields);
  });
  return { variants, extras: [], fellBack: [], pairing: [] };
}

// parsePage() with what the parser check of scripts/data/check-parsers.mjs counts.
// → { page: ParsedPage,
//     fellBack: [{ id, slot }]         slots of an aligned page whose rows are 1, 2, 3 … because
//                                      the parameters of the template and the cells differ in number
//     pairing: [{ label, rule }] }     one per {{Inventory}} of an aligned page, in page order:
//                                      the rule of amendment 5.7 that attached it (1 to 4), or null
export function inspectPage(entry) {
  const source = isObject(entry) ? entry : {};
  const title = typeof source.title === 'string' ? source.title : '';
  const tables = Array.isArray(source.tables) ? source.tables : [];

  // aligned: false says the wikitext was never checked against these tables.
  const text = source.aligned !== false && typeof source.content === 'string' ? stripInert(source.content) : null;
  const aligned = text === null ? null : align(text, tables);
  const ok = aligned !== null && aligned.ok;
  const read = ok ? readAligned(title, text, tables, aligned.templates) : readBucketOnly(title, tables);

  return {
    page: {
      title,
      revid: source.revid ?? null,
      timestamp: source.timestamp ?? null,
      checkedAt: source.checkedAt ?? null,
      stale: source.stale === true,
      crossCheck: ok ? 'ok' : 'bucketMismatch',
      variants: read.variants,
      extras: read.extras,
    },
    fellBack: read.fellBack,
    pairing: read.pairing,
  };
}

// entry: one page of the gear-tables dataset,
//   { title, revid, timestamp, content, tables, checkedAt, stale, aligned }.
// → ParsedPage { title, revid, timestamp, checkedAt, stale, crossCheck: 'ok'|'bucketMismatch',
//                variants: [ParsedVariant], extras: [ParsedInventory] }
// ParsedVariant { id, page, order, kind: 'table'|'example', label, tabLabel, style, headingPath,
//                 gear: { slots }|null, loadouts: [ParsedLoadout], inventories: [ParsedInventory] }
// The table variants come first, in page order, then the example loadouts that fit no table;
// `extras` are the inventories that fit no table and belong to no loadout. Two tables of one
// tab hold the same inventory and loadout objects, and a loadout's inventory is the object
// that also stands in `inventories`. Never throws on a page: what cannot be read is left out.
export const parsePage = (entry) => inspectPage(entry).page;
