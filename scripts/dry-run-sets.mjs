// The switch check of the dry run (scripts/dry-run.mjs; the set alternative plan, task 3, D30 and
// 5.1): every stand-in of a drawn inventory, and every gear-switch cell an inventory leaves empty,
// held to a reading of this script's own.
//
// The check (switchCheck) works out by itself, for a cell of an inventory of a bank-mode view, which
// tables of the activity name its item and in which cells, by walking the lists of the gear pages
// (parsed as data by the app's page reader, src/shared/setup/page.js) and turning their names into
// item ids by its own lookups of the item rows, the equipment rows, the alias map, the group table
// and the table of equivalent items. It reads the item's class (D2), what a weapon fires and what a
// piece of ammunition is from the equipment row itself, what the account holds from its sections,
// and what each naming table picks from the bank-mode setups the dry run built of those tables for
// the same call. Under a risk profile whose switch is on it holds a candidate to the limit by the
// Wilderness check's own reading of what an item costs to lose (scripts/dry-run-wilderness.mjs). It
// asks src/shared/setup/switches.js, setTabs.js and select.js for nothing (D30, rule 21): a wrong
// answer there would otherwise be checked against itself. What "From my bank" draws of a cell it
// reads by its own words of the found-only rule (amendment 10.6), since the renderer's foundOnly()
// cannot be loaded under plain Node.
//
// It prints counts and times only; a line of `problems` names the view, the inventory, the wiki's
// item and the stand-in, and for a synthetic bank that is fixture data.

import { sectionValue } from '../src/shared/account.js';
import { parsePage } from '../src/shared/setup/page.js';
import { cheapUnder, wildernessCheckData } from './dry-run-wilderness.mjs';

// The kinds of a stand-in, as the app names them (STAND_IN_KINDS of switches.js, which this module
// does not read; a test holds the two equal): those the tables that name the wiki's item give (D3,
// D4), then what else the bank puts there.
const TABLE_KINDS = Object.freeze(['cell', 'listed', 'row', 'fill', 'special', 'carried']);
export const SWITCH_KINDS = Object.freeze(['cell', 'listed', 'row', 'fill', 'special', 'carried', 'version', 'job', 'page', 'bank', 'anySpecial', 'swap', 'ammo', 'tool', 'better']);
// The kinds of a stand-in of a special-attack weapon, which one the setup carries may be.
const SPECIAL_KINDS = Object.freeze(['special', 'carried', 'anySpecial']);

// The faults of the check (5.1), in the order the report and the verdict name them.
export const SWITCH_FAULTS = Object.freeze(['slotLeftEmpty', 'switchLeftEmpty', 'specialLeftEmpty', 'coveredWrong', 'standInNotDrawn', 'standInWrongRole', 'standInInRecommended', 'setNotWorn']);
const FAULT_LABELS = Object.freeze({
  slotLeftEmpty: ['slot is left empty while food is left in the bank', 'slots are left empty while food is left in the bank'],
  switchLeftEmpty: ['gear-switch cell is left empty where a stand-in is found', 'gear-switch cells are left empty where a stand-in is found'],
  specialLeftEmpty: ['special-attack cell is left empty where a stand-in is found', 'special-attack cells are left empty where a stand-in is found'],
  coveredWrong: ['covered cell names nothing that does its job', 'covered cells name nothing that does their job'],
  standInNotDrawn: ['stand-in is not drawn', 'stand-ins are not drawn'],
  standInWrongRole: ['stand-in is none for its item', 'stand-ins are none for their items'],
  standInInRecommended: ['stand-in stands in Recommended', 'stand-ins stand in Recommended'],
  setNotWorn: ['set is worn without a piece, or without a weapon it counts for', 'sets are worn without a piece, or without a weapon they count for'],
});
const REPORT_LABELS = Object.freeze({
  slotLeftEmpty: 'slots left empty with food left',
  switchLeftEmpty: 'gear-switch cells left empty with a stand-in found',
  specialLeftEmpty: 'special-attack cells left empty with a stand-in found',
  coveredWrong: 'covered cells with nothing that covers them',
  standInNotDrawn: 'stand-ins not drawn',
  standInWrongRole: 'stand-ins of another role',
  standInInRecommended: 'stand-ins in Recommended',
  setNotWorn: 'sets not whole or with another weapon',
});

// The three Void helms, each with the class of weapon its bonus counts for.
const VOID_HELMS = Object.freeze({ melee: 'melee', ranger: 'ranged', mage: 'magic' });
const VOID_HELM = /^void (melee|ranger|mage) helm/i;

// The slots an item is worn in, in the order of the setup (WORN_SLOTS of gearCell.js).
const WORN = Object.freeze(['weapon', 'shield', 'head', 'cape', 'neck', 'ammo', 'body', 'legs', 'hands', 'feet', 'ring']);
// The lists a weapon is named in, and the list of special-attack weapons (gearCell.js's names).
const WEAPON_LISTS = Object.freeze(['weapon', 'twoHanded']);
const SPECIAL_LIST = 'special';
const listsOfSlot = (slot) => (slot === 'weapon' ? WEAPON_LISTS : [slot]);
// The containers an account holds items in, as the sections name them.
const ITEM_SECTIONS = Object.freeze(['bank', 'inventory', 'equipment', 'storage']);
// The most hops of the alias map followed from one id, as the item index of the app follows them.
const ALIAS_HOPS = 8;
// What the version of an equipment row, or the version name of an item row, says of the copy (the
// amendment's 6.3): broken, uncharged, degraded, or usable as it is.
const VERSION_STATES = new Map([
  ['Broken', 'broken'], ['0', 'broken'],
  ['Uncharged', 'uncharged'], ['Empty', 'uncharged'], ['Inactive', 'uncharged'], ['Unlit', 'uncharged'],
  ['25', 'degraded'], ['50', 'degraded'], ['75', 'degraded'], ['100', 'degraded'],
]);
const BROKEN_ANCHOR = /\b(?:broken|mangled|damaged)\b/i;
const UNCHARGED_ANCHOR = /\b(?:inactive|uncharged|empty|unlit)\b/i;
// D2 by this check's own words: a weapon of these categories is for ranged; a staff whose magic attack
// is above 0 and at least a quarter of its best melee attack for magic; any other weapon for melee.
// Any other piece by the largest of its melee, ranged and magic bonus (magic damage weighs ten), none
// for a piece without one.
const RANGED_CATEGORIES = Object.freeze(['Bow', 'Crossbow', 'Thrown', 'Chinchompas', 'Salamander']);
const STAFF_CATEGORIES = Object.freeze(['Staff', 'Powered Staff', 'Bladed Staff']);
const MAGIC_DAMAGE_WEIGHT = 10;
// The bows that make their own arrows, by the start of their name.
const OWN_AMMO_BOWS = Object.freeze(['bow of faerdhinen', 'crystal bow', "craw's bow", 'webweaver bow']);
// A weapon of these categories held more than once is worn as its stack (D25).
const STACK_CATEGORIES = Object.freeze(['Thrown', 'Chinchompas']);
// A wiki name with a poison mark (D4).
const POISONED = /\(p\+{0,2}\)\s*$/i;
// A set worn for what it does whole, whose pieces nothing stands in for (takeover.js, SET_JOB), and the
// sets whose pieces stand in for nothing by themselves, by their names.
const WHOLE_SET = /^guthan's /i;
// What the wiki packs for a job of its own, which a weapon or a ring worn for its bonuses does not do:
// a tool, a teleport, an effect.
const OWN_JOB = /pickaxe|^(phoenix necklace|explorer's ring|ring of (shadows|dueling)|lightbearer|soulflame horn|dinh's bulwark)/i;
// Worn for what it does to the monster of a Slayer task, and for nothing without one.
const TASK_HELM = /^(black mask|slayer helmet)/i;
const SET_PIECE = /^(elite void|void|superior elite void|decorative|inquisitor's|justiciar|obsidian|guthan's|dharok's|verac's|torag's|karil's|ahrim's|bloodbark|swampbark) /i;
// The statuses of a cell of which something was found, as the found-only rule reads them (10.6).
const FOUND = Object.freeze(['owned', 'partial', 'otherDose', 'substitute', 'spare']);
const HELD_FOUND = Object.freeze(['owned', 'partial', 'otherDose']);

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isText = (value) => typeof value === 'string' && value.trim() !== '';
const listOf = (value) => (Array.isArray(value) ? value : []);
const lower = (value) => (typeof value === 'string' ? value.toLowerCase() : '');
const distinct = (values) => [...new Set(values)];
const num = (value) => (typeof value === 'number' && Number.isFinite(value) ? value : 0);
const compareText = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const byNumber = (a, b) => a - b;
const plural = (count, [one, many]) => `${count} ${count === 1 ? one : many}`;

function push(map, key, value) {
  if (map.has(key)) map.get(key).push(value);
  else map.set(key, [value]);
}

// --- The item's own facts ----------------------------------------------------------------------

// row: an equipment row. → 'melee' | 'ranged' | 'magic' | null (D2, as said above).
function classOf(row) {
  if (!isObject(row)) return null;
  const at = row.offensive ?? {};
  const melee = Math.max(num(at.stab), num(at.slash), num(at.crush));
  if (row.slot === 'weapon') {
    if (RANGED_CATEGORIES.includes(row.category)) return 'ranged';
    if (STAFF_CATEGORIES.includes(row.category) && num(at.magic) > 0 && 4 * num(at.magic) >= melee) return 'magic';
    return 'melee';
  }
  const scores = [
    ['melee', melee + num(row.bonuses?.str)],
    ['ranged', num(at.ranged) + num(row.bonuses?.ranged_str)],
    ['magic', num(at.magic) + MAGIC_DAMAGE_WEIGHT * num(row.bonuses?.magic_str)],
  ];
  let best = scores[0];
  for (const entry of scores) if (entry[1] > best[1]) best = entry;
  return best[1] > 0 ? best[0] : null;
}

// What a weapon fires from the ammunition slot, by its name and then its category; null for none.
function firedBy(row) {
  const name = lower(row?.name);
  if (name.includes('ballista')) return 'javelin';
  if (name.includes('atlatl')) return 'atlatlDart';
  if (OWN_AMMO_BOWS.some((bow) => name.startsWith(bow))) return null;
  if (row?.category === 'Bow') return 'arrow';
  if (row?.category === 'Crossbow') return name.startsWith("karil's crossbow") ? 'boltRack' : 'bolt';
  return null;
}

// What a piece of ammunition is, by its name: a kind a weapon fires, 'blessing' or 'other'.
function ammoKind(row) {
  const name = lower(row?.name);
  if (name.includes('blessing')) return 'blessing';
  if (name === 'bolt rack') return 'boltRack';
  if (name.includes('bolt')) return 'bolt';
  if (name.includes('arrow')) return 'arrow';
  if (name.includes('javelin')) return 'javelin';
  return name === 'atlatl dart' ? 'atlatlDart' : 'other';
}

// The gem of an enchanted bolt ("Ruby dragon bolts (e)", "Ruby bolts (e)"), null for any other ammunition.
function boltGem(row) {
  const name = lower(row?.name);
  return name.includes('bolt') && name.endsWith('(e)') ? name.split(' ')[0] : null;
}

// --- What the check reads ----------------------------------------------------------------------

// A wiki name as it is compared: underscores are spaces, a run of spaces is one, none at the ends;
// split at its first "#".
const tidy = (text) => (typeof text === 'string' ? text.replace(/_/g, ' ').replace(/\s+/g, ' ').trim() : '');
function splitName(wikiName) {
  const text = tidy(wikiName);
  const at = text.indexOf('#');
  if (at === -1) return { name: text, anchor: null, full: text };
  const name = text.slice(0, at).trim();
  const anchor = text.slice(at + 1).trim();
  return anchor === '' ? { name, anchor: null, full: name } : { name, anchor, full: `${name}#${anchor}` };
}
// A name stands where no slot is asked: in an inventory cell and in the list of special-attack weapons.
const asksNoSlot = (slot) => slot === null || slot === undefined || slot === SPECIAL_LIST;

// tables: the curated tables (wikiGroups, itemEquivalents, itemSets, deathItems, …). values: the dataset
// values of the dry run, by name. pageOf: (title) → a parsed page ({ variants }) in place of the
// gear-tables and slayer-tasks pages of `values`, for a test that writes its pages by hand.
// → what switchCheck() reads, with nothing the engines built:
//   { resolve(wikiName, slot) → [itemId], gearOf(id) → equipment row | null, nameOf(id),
//     isBroken(id), holding(account) → { known, qty(id), marked(id) },
//     tablesOf(view) → { tables: [OwnTable], byId, labels, roles }, cheap(id, limit) → boolean,
//     foods: [{ page, ids }], skilling(activityId) → boolean, trains(activityId) → boolean,
//     heals(cell) → boolean, sets: { [setId]: Set },
//     toolOf(wikiName) → { kind, skill, level, stands, replaced } | null, toolIds(kind) → [itemId] }
// The readings it builds as it goes (names, pages, activities, accounts) are kept for the next view.
export function switchCheckData(tables, values, { pageOf = null } = {}) {
  // The item rows: by page, by name, and the row that owns an id (the default version first, then by
  // its sub, then by its lowest id, as the item index of the app orders the versions of a page).
  const rowOrder = (a, b) => Number(b.isDefault === true) - Number(a.isDefault === true) || compareText(String(a.sub ?? a.page), String(b.sub ?? b.page)) || a.ids[0] - b.ids[0];
  const rows = listOf(values?.['item-index']?.rows).filter((row) => isObject(row) && isText(row.page) && Array.isArray(row.ids) && row.ids.length > 0);
  const byPage = new Map();
  const byName = new Map();
  const owner = new Map();
  for (const row of rows) {
    push(byPage, lower(row.page), row);
    if (isText(row.name)) push(byName, lower(row.name), row);
    for (const id of row.ids) {
      const current = owner.get(id);
      if (!current || rowOrder(row, current) < 0) owner.set(id, row);
    }
  }
  for (const list of byPage.values()) list.sort(rowOrder);
  const idsOf = (list) => distinct(listOf(list).flatMap((row) => row.ids));

  // The equipment rows, by id (the first of an id) and by exact name.
  const gearById = new Map();
  const gearByName = new Map();
  for (const row of listOf(values?.equipment)) {
    if (!isObject(row) || !Number.isInteger(row.id) || !isText(row.name) || gearById.has(row.id)) continue;
    gearById.set(row.id, row);
    push(gearByName, row.name, row.id);
  }
  const gearIdsOf = (name) => [...(gearByName.get(name) ?? [])].sort(byNumber);

  // The alias map: the id an id is sent to, and every id sent to an id, by way of others too.
  const baseOf = new Map();
  const sentTo = new Map();
  for (const [key, base] of Object.entries(isObject(values?.aliases) ? values.aliases : {})) {
    if (!/^\d+$/.test(key) || !Number.isInteger(base) || Number(key) === base) continue;
    baseOf.set(Number(key), base);
    push(sentTo, base, Number(key));
  }
  const aliasesOf = (id) => {
    const found = new Set();
    let level = [id];
    for (let hop = 0; hop < ALIAS_HOPS && level.length > 0; hop += 1) {
      level = distinct(level.flatMap((base) => sentTo.get(base) ?? [])).filter((alias) => alias !== id && !found.has(alias));
      level.forEach((alias) => found.add(alias));
    }
    return [...found];
  };
  const baseEnd = (id) => {
    let current = id;
    for (let hop = 0; hop < ALIAS_HOPS && baseOf.has(current); hop += 1) current = baseOf.get(current);
    return current;
  };
  // The family of an id: every version of its page, and the copies the alias map sends there.
  const families = new Map();
  const family = (id) => {
    const row = owner.get(id);
    if (!row) return [id];
    const key = lower(row.page);
    if (!families.has(key)) {
      const ids = idsOf(byPage.get(key));
      families.set(key, distinct([...ids, ...ids.flatMap(aliasesOf)]));
    }
    return families.get(key);
  };

  // The state of this very id: by the version of its own equipment row, else by the version name of
  // its item row. The alias map is not followed: it sends a broken copy to the whole one.
  const stateOf = (id) => {
    if (gearById.has(id)) return VERSION_STATES.get(gearById.get(id).version) ?? 'usable';
    const anchor = owner.get(id)?.anchor ?? '';
    return BROKEN_ANCHOR.test(anchor) ? 'broken' : UNCHARGED_ANCHOR.test(anchor) ? 'uncharged' : 'usable';
  };
  const isBroken = (id) => stateOf(id) === 'broken';
  // The row an id is worn as: its own, else that of the id the alias map sends it to, else that of
  // another version of its page that has one (a usable version first).
  const hasRowOrAlias = (id) => gearById.has(id) || baseOf.has(id);
  const wornRow = (id) => gearById.get(id) ?? gearById.get(baseEnd(id)) ?? null;
  const gearOf = (id) => {
    if (!Number.isInteger(id)) return null;
    if (hasRowOrAlias(id)) return wornRow(id);
    const row = owner.get(id);
    if (!row) return null;
    const others = idsOf(byPage.get(lower(row.page))).filter((other) => other !== id && wornRow(other) !== null);
    const base = others.find((other) => stateOf(other) === 'usable') ?? others[0];
    return base === undefined ? null : wornRow(base);
  };
  const mapping = isObject(values?.mapping) ? values.mapping : {};
  const nameOf = (id) => owner.get(id)?.name ?? gearById.get(id)?.name ?? (isObject(mapping[id]) ? mapping[id].name : null) ?? `Item ${id}`;

  // The ids of an item without an equipment row: those of its page, else of its own name.
  const plainIdsOf = (name) => {
    const ofPage = idsOf(byPage.get(lower(name)));
    return ofPage.length > 0 ? ofPage : idsOf(byName.get(lower(name)));
  };

  // The group table: a name that stands for several items, with the equipment ids of its members;
  // and the table of equivalent items, a name and the items that count as it.
  const groups = new Map();
  for (const group of listOf(tables?.wikiGroups?.groups)) {
    const spellings = listOf(group?.names).filter(isText);
    if (spellings.length === 0) continue;
    const membersOf = (members) => distinct(listOf(members).filter(isText).flatMap(gearIdsOf));
    let ids;
    if (isObject(group.bySlot)) {
      const lists = new Map(Object.entries(group.bySlot).map(([slot, members]) => [slot, membersOf(members)]));
      const every = distinct([...lists.values()].flat()).sort(byNumber);
      ids = (slot) => (asksNoSlot(slot) ? every : lists.get(slot) ?? []);
    } else if (isObject(group.rule)) {
      const { nameEndsWith, versions } = group.rule;
      const matching = isText(nameEndsWith) && Array.isArray(versions)
        ? [...gearById.values()].filter((row) => row.name.endsWith(nameEndsWith) && versions.includes(row.version)).map((row) => row.id).sort(byNumber)
        : [];
      ids = () => matching;
    } else {
      const members = membersOf(group.members);
      ids = () => members;
    }
    // The items without an equipment row, by the slot they are worn in, stand behind the others.
    const plain = isObject(group.items) ? group.items : {};
    const withPlain = (slot) => distinct([...ids(slot), ...(asksNoSlot(slot) ? Object.values(plain).flat() : listOf(plain[slot])).filter(isText).flatMap(plainIdsOf)]);
    for (const spelling of spellings) {
      const key = lower(splitName(spelling).full);
      if (!groups.has(key)) groups.set(key, withPlain);
    }
  }
  const equivalents = new Map();
  for (const row of listOf(tables?.itemEquivalents?.rows)) {
    if (!isText(row?.name)) continue;
    const key = lower(tidy(row.name));
    if (!equivalents.has(key)) equivalents.set(key, distinct([...listOf(row.also).filter(isText).flatMap(gearIdsOf), ...listOf(row.items).filter(isText).flatMap(plainIdsOf)]));
  }

  // A wiki name of a list or a cell → the ids it stands for: a group's members; else the item rows of
  // that name, else of that page (an anchor narrows a page to its version), each with its family, and
  // the families of its equivalents. [] for a name that is no item.
  const resolved = new Map();
  function resolve(wikiName, slot = null) {
    const key = `${slot ?? ''}\n${wikiName}`;
    if (resolved.has(key)) return resolved.get(key);
    const { name, anchor, full } = splitName(wikiName);
    const group = (anchor === null ? null : groups.get(lower(full))) ?? groups.get(lower(name)) ?? null;
    let ids;
    if (group) ids = group(slot);
    else {
      let exact = idsOf(byName.get(lower(name)));
      if (exact.length === 0) {
        exact = idsOf(byPage.get(lower(name)));
        const versions = anchor === null ? [] : exact.filter((id) => lower(owner.get(id)?.anchor) === lower(anchor));
        if (versions.length > 0) exact = versions;
      }
      const own = distinct(exact.flatMap(family));
      const also = distinct((equivalents.get(lower(name)) ?? []).flatMap(family)).filter((id) => !own.includes(id));
      ids = [...own, ...also];
    }
    const frozen = Object.freeze([...ids]);
    resolved.set(key, frozen);
    return frozen;
  }

  // The Grand Exchange packs: a held pack counts as each of its pieces.
  const pieceOf = (name) => byPage.get(lower(name))?.[0]?.ids[0] ?? idsOf(byName.get(lower(name)))[0] ?? null;
  const packs = new Map();
  for (const entry of listOf(tables?.itemSets?.sets)) {
    const setIds = idsOf(byName.get(lower(entry?.set)));
    const pieces = listOf(entry?.pieces).map(pieceOf);
    if (pieces.length === 0 || pieces.includes(null) || pieces.some((piece) => setIds.includes(piece))) continue;
    for (const id of setIds) if (!packs.has(id)) packs.set(id, distinct(pieces));
  }
  // What an account holds, by this check's reading of its sections: how many of an id, and whether it
  // is marked "I can't use this" (for every version of it).
  const holdings = new WeakMap();
  function holding(account) {
    if (isObject(account) && holdings.has(account)) return holdings.get(account);
    const counts = new Map();
    for (const name of ITEM_SECTIONS) {
      for (const item of listOf(sectionValue(account, name)?.items)) {
        if (Number.isInteger(item?.id) && item.id > 0 && Number.isInteger(item.qty) && item.qty > 0) counts.set(item.id, (counts.get(item.id) ?? 0) + item.qty);
      }
    }
    for (const id of listOf(account?.manual?.owned)) if (Number.isInteger(id) && id > 0 && !counts.has(id)) counts.set(id, 1);
    const own = new Map(counts);
    for (const [setId, pieces] of packs) {
      const packed = own.get(setId) ?? 0;
      if (packed > 0) for (const piece of pieces) counts.set(piece, (counts.get(piece) ?? 0) + packed);
    }
    const unusable = new Set(listOf(account?.manual?.unusable));
    const held = {
      known: Array.isArray(account?.sections?.bank?.value?.items),
      qty: (id) => counts.get(id) ?? 0,
      marked: (id) => unusable.size > 0 && (unusable.has(id) || family(id).some((member) => unusable.has(member))),
    };
    if (isObject(account)) holdings.set(account, held);
    return held;
  }

  // The gear tables of a page, read once: each with its lists, every cell with the ids of each of its
  // alternatives. A gear page is parsed by the app's page reader, a task page as a page without bucket
  // rows, as the app reads it; what else the page holds is not kept.
  //   OwnTable { id, lists: { [list]: [{ row, alts: [[itemId]] }] } }
  const gearPages = isObject(values?.['gear-tables']?.pages) ? values['gear-tables'].pages : {};
  const taskPages = isObject(values?.['slayer-tasks']?.pages) ? values['slayer-tasks'].pages : {};
  const pageTables = new Map();
  function tablesOfPage(title) {
    if (pageTables.has(title)) return pageTables.get(title);
    let page = null;
    if (typeof pageOf === 'function') page = pageOf(title) ?? null;
    else if (Object.hasOwn(gearPages, title) && isObject(gearPages[title])) page = parsePage(gearPages[title]);
    else if (Object.hasOwn(taskPages, title) && typeof taskPages[title]?.content === 'string') page = parsePage({ ...taskPages[title], tables: [] });
    const own = new Map();
    for (const variant of listOf(page?.variants).filter((each) => isText(each?.id) && isObject(each.gear?.slots))) {
      const lists = {};
      for (const [list, cells] of Object.entries(variant.gear.slots)) {
        lists[list] = listOf(cells).filter(isObject).map((cell) => ({
          row: cell.row,
          alts: listOf(cell.parts).flatMap((part) => listOf(part?.tiers).flatMap((tier) => listOf(tier?.alts)))
            .filter((alt) => isText(alt?.wikiName)).map((alt) => resolve(alt.wikiName, list)),
        })).sort((a, b) => a.row - b.row);
      }
      own.set(variant.id, Object.freeze({ id: variant.id, lists }));
    }
    pageTables.set(title, own);
    return own;
  }

  // The gear tables of a view's activity, by its summaries, in their order; with the label each has
  // there, and the roles of the items asked about, each worked out once (roleOf()).
  //   { tables: [OwnTable], byId: Map<variantId, OwnTable>, labels: Map<variantId, string>, roles: Map }
  const activities = new Map();
  function tablesOf(view) {
    const summaries = listOf(view?.variants).filter((summary) => summary?.kind === 'table' && isText(summary.id));
    const key = JSON.stringify([view?.activity?.id ?? null, summaries.map((summary) => summary.id)]);
    if (activities.has(key)) return activities.get(key);
    const own = summaries.map((summary) => tablesOfPage(isText(summary.page) ? summary.page : summary.id.slice(0, summary.id.lastIndexOf('#'))).get(summary.id)).filter(Boolean);
    const entry = { tables: own, byId: new Map(own.map((table) => [table.id, table])), labels: new Map(summaries.map((summary) => [summary.id, summary.label])), roles: new Map() };
    activities.set(key, entry);
    return entry;
  }

  // Whether an item costs the limit or less to lose, by the Wilderness check's own reading (W§5.6):
  // wearable (not lost for good; a loss known, or a keep value within the limit) and its limit value
  // within the limit. Read on first use: only a setup under the rule asks.
  let risks = null;
  const cheap = (id, limit) => {
    risks ??= wildernessCheckData(tables, values);
    return cheapUnder(risks.riskOf(id), limit);
  };

  // The food of the curated class and of what may follow it, by their item pages, in that order; and the
  // activities the curated tables call skilling: the skilling bosses and the places of skilling.json
  // whose gear is for the skill.
  const food = listOf(tables?.consumableClasses?.classes).find((entry) => entry?.id === 'food');
  const foods = [...listOf(food?.members).flatMap((member) => listOf(member?.pages)), ...listOf(food?.also)].filter(isText)
    .map((page) => ({ page, ids: idsOf(byPage.get(lower(page))) })).filter(({ ids }) => ids.length > 0);
  const skillingBosses = new Set(listOf(tables?.bossKeys?.rows ?? tables?.bossKeys?.bosses).filter((row) => row?.skilling === true).map((row) => `boss:${row.key}`));
  const skillingPlaces = new Set(listOf(tables?.skilling?.places).filter((place) => place?.gear === 'skill').map((place) => place.id));
  const skillingSkills = new Set(listOf(tables?.skilling?.skills).map((row) => `skilling:${row.skill}`));
  const skilling = (activityId) => skillingBosses.has(activityId) || skillingPlaces.has(activityId) || skillingSkills.has(activityId);
  // A place of skilling.json where a skill is trained in the gear of a fight: what its inventory packs
  // for the skill is no slot for food. heals: whether the wiki packs a cell to heal with.
  const fought = new Set(listOf(tables?.skilling?.places).filter((place) => place?.gear === 'combat').map((place) => place.id));
  const trains = (activityId) => fought.has(activityId);
  const heals = (cell) => {
    const named = String(cell.ref?.wikiName ?? '').replace(/^Blighted /i, '');
    return cell.cls === 'food' || /^Saradomin brew/i.test(named) || foods.some(({ page }) => lower(page) === lower(named.replace(/\s*\([^)]*\)$/, '')));
  };

  // The tools of skilling.json by name: the kind ("pickaxe", "hammer"), the level of the skill one asks
  // for, and whether it does the job of the others of its kind or another does its.
  const toolsByName = new Map();
  for (const [kind, tool] of Object.entries(tables?.skilling?.tools ?? {})) {
    for (const row of listOf(tool.rows)) for (const each of [row.name, row.item?.name, ...listOf(row.looks)].filter(isText)) toolsByName.set(lower(each), { kind, skill: tool.skill, level: row.level ?? null, stands: true, replaced: true });
  }
  for (const [kind, tool] of Object.entries(tables?.skilling?.handTools ?? {})) {
    for (const row of listOf(tool.rows)) for (const each of [row.name, ...listOf(row.looks)]) toolsByName.set(lower(each), { kind, skill: null, level: null, stands: row.standsIn !== false && listOf(row.with).length === 0, replaced: row.hasStandIn !== false });
  }
  const toolOf = (wikiName) => toolsByName.get(lower(wikiName)) ?? toolsByName.get(lower(String(wikiName ?? '').replace(/\s*\([^)]*\)\s*$/, '').split('#')[0])) ?? null;
  const toolIds = (kind) => [...toolsByName].filter(([, tool]) => tool.kind === kind && tool.stands).flatMap(([wikiName]) => resolve(wikiName, null));

  // The sets of the curated table, by id, as it writes them.
  const sets = isObject(tables?.equipmentSets?.sets) ? tables.equipmentSets.sets : {};

  return { resolve, gearOf, nameOf, isBroken, holding, tablesOf, cheap, foods, skilling, trains, heals, sets, toolOf, toolIds };
}

// --- The check of one view ---------------------------------------------------------------------

// The role of a cell's item by this check's reading (D1, D2, D4): where a weapon list (a weapon) or
// the list of its slot (any other item) of a table names it, a gear switch of that slot; else, where
// a special list names it, a special-attack weapon; else none. Worked out once per activity and item.
//   { kind: 'gear', slot, cls, category, takes, places, naming, named }
//   { kind: 'special', cls, poisoned, places, naming, named }
//   places: [{ table, list, row }]: each cell of a table's list one of whose alternatives stands for
//   an id the cell's item stands for. naming: the OwnTables of those cells, each once, in the order of
//   the activity. named: the keys "table\nlist\nrow" of the places.
function roleOf(data, own, ref, row) {
  const key = `${lower(ref.wikiName)}\n${ref.id}`;
  if (!own.roles.has(key)) own.roles.set(key, readRole(data, own, ref, row));
  return own.roles.get(key);
}
function readRole(data, own, ref, row) {
  const ids = new Set(data.resolve(ref.wikiName, null));
  if (ids.size === 0) return null;
  const placesIn = (lists) => own.tables.flatMap((table) => lists.flatMap((list) => listOf(table.lists[list])
    .filter((cell) => cell.alts.some((alt) => alt.some((id) => ids.has(id))))
    .map((cell) => ({ table: table.id, list, row: cell.row }))));
  const of = (places) => ({
    places,
    naming: own.tables.filter((table) => places.some((place) => place.table === table.id)),
    named: new Set(places.map((place) => `${place.table}\n${place.list}\n${place.row}`)),
  });
  const cls = classOf(row);
  const gear = placesIn(listsOfSlot(row.slot));
  if (gear.length > 0) {
    const takes = row.slot === 'weapon' ? firedBy(row) : row.slot === 'ammo' ? ammoKind(row) : null;
    return { kind: 'gear', slot: row.slot, cls, category: row.slot === 'weapon' ? row.category ?? null : null, takes, ...of(gear) };
  }
  const special = placesIn([SPECIAL_LIST]);
  if (special.length > 0) return { kind: 'special', cls, poisoned: POISONED.test(ref.wikiName), ...of(special) };
  return null;
}

// The first candidate of a role (D3, D4) that `accepts`, with its kind and the table it comes from:
// the alternatives of the naming cells (cell); the pick of the role's slot in each naming table's
// setup (listed where it is on its list, else fill); the alternatives of the other rows of the same
// lists (row); for a special-attack weapon the alternatives of the special lists of the naming tables
// (special, or carried where the setup on screen carries it). accepts(id, kind, table) → boolean.
// → { id, kind, table } | null
function firstCandidate(role, setups, carried, accepts) {
  const found = (id, kind, table) => (accepts(id, kind, table) ? { id, kind, table } : null);
  if (role.kind === 'special') {
    for (const table of role.naming) {
      for (const cell of listOf(table.lists[SPECIAL_LIST])) {
        for (const ids of cell.alts) {
          for (const id of ids) {
            const hit = found(id, carried.includes(id) ? 'carried' : 'special', table.id);
            if (hit) return hit;
          }
        }
      }
    }
    return null;
  }
  const lists = listsOfSlot(role.slot);
  const altsIn = (naming) => {
    for (const table of role.naming) {
      for (const list of lists) {
        for (const cell of listOf(table.lists[list])) {
          if (role.named.has(`${table.id}\n${list}\n${cell.row}`) !== naming) continue;
          for (const ids of cell.alts) {
            for (const id of ids) {
              const hit = found(id, naming ? 'cell' : 'row', table.id);
              if (hit) return hit;
            }
          }
        }
      }
    }
    return null;
  };
  const byCell = altsIn(true);
  if (byCell) return byCell;
  for (const table of role.naming) {
    const pick = setups?.get?.(table.id)?.slots?.[role.slot]?.pick;
    if (!isObject(pick) || !Number.isInteger(pick.ownedId)) continue;
    const hit = found(pick.ownedId, Number.isInteger(pick.wikiRow) ? 'listed' : 'fill', table.id);
    if (hit) return hit;
  }
  return altsIn(false);
}

// What "From my bank" draws of an inventory, by the found-only rule (amendment 10.6): a cell of which
// something was found and that the bank fills; a substitute's line, named by the item that stands in.
const isFilled = (cell) => isObject(cell) && (FOUND.includes(cell.status) || (cell.status === 'placeholder' && cell.have > 0)) && cell.held !== 0;
const count = (map, id) => map.set(id, (map.get(id) ?? 0) + 1);

// view: a SetupView of the engines (or one the dry run built as the engines do: { activity, mode,
// variants, result, extras }). own: { data, account, setups }
//   data      from switchCheckData()
//   account   the account the view was built for
//   setups    Map<variantId, SetupResult>: the bank-mode setups the dry run built of the activity's
//             tables for the same call (the naming tables' picks)
// → { faults: [{ fault, problem }], counts: { stoodIn: { [kind]: n }, covered, spare, empty } }
//   Per inventory of the view (its own and those below it), in bank mode with a known bank:
//   slotLeftEmpty         one of the 28 slots that the wiki fills holds nothing while food of the curated
//                         class is left in the bank; not for a skilling activity, and where a skill is
//                         trained in the gear of a fight only a slot the wiki packs to heal with
//   switchLeftEmpty       a gear-switch cell said to be without a stand-in while a candidate of its role is
//                         held, in use or not, whole, not marked, of the item's class and slot; not for a
//                         piece of a set that is of no class (a Void helm)
//                         (ammunition of its kind, no blessing, fired by a weapon the setup wears or the
//                         grid holds), and within the limit under a risk profile whose switch is on
//   specialLeftEmpty      the same for a special-attack cell; none for a poisoned name
//                         (the tool of a skilling activity is judged by its kind and its level alone)
//   coveredWrong          a cell said to be covered by an item that is not held, or, where the setup is
//                         said to wear it, that the setup does not wear
//   standInNotDrawn       a stand-in none of whose cells holds anything, or whose group has no line of
//                         a substitute: "From my bank" draws it neither as a cell nor as a line
//   standInWrongRole      a stand-in that is not held whole, is of another slot (but for the shield of a
//                         swapped style) or, for a weapon and ammunition, of another class, costs more than
//                         the limit to lose, or is in more places than it is held: worn by the setup (a
//                         stack it wears with every copy), carried by it (for a gear switch), named by a
//                         cell, the stand-in of another group; or one said to come from a table that names
//                         the wiki's item and is no candidate of that kind of it
//   setNotWorn            a setup that wears a Void helm of another class than its weapon's, or no weapon
//                         with it; a set tab or a switches tab with a slot of the sets table that holds
//                         no piece of the set, or (for a set tied to its own weapon) another weapon
//   counts.tabs: 1 for a setup that is a set tab or a switches tab.
//   In Recommended:
//   standInInRecommended  a cell with a stand-in, one said to be covered, or one that holds food instead
//   counts.stoodIn: the cells with a stand-in, by kind; covered: the cells whose job an item in use does;
//   spare: the slots that hold more to heal with; empty: the cells of the 28 that hold nothing.
export function switchCheck(view, own) {
  const faults = [];
  const counts = { stoodIn: Object.fromEntries(SWITCH_KINDS.map((kind) => [kind, 0])), covered: 0, spare: 0, empty: 0, tabs: 0 };
  const fault = (name, problem) => faults.push({ fault: name, problem: `${name}: ${problem}` });
  const result = isObject(view?.result) ? view.result : null;
  if (result === null) return { faults, counts };
  const inventories = [...listOf(result.inventories), ...listOf(view.extras)].filter(isObject);
  const cellsOf = (inventory) => [...listOf(inventory.cells), ...listOf(inventory.overflow)].filter(isObject);

  const { data, account, setups } = own;
  const name = (id) => data.nameOf(id);
  if (result.mode !== 'bank') {
    for (const inventory of inventories) {
      for (const cell of cellsOf(inventory)) {
        if (isObject(cell.standIn)) fault('standInInRecommended', `${inventory.label}: ${cell.ref?.wikiName} is stood in by ${name(cell.standIn.ownedId)} in Recommended`);
        else if (['covered', 'spare'].includes(cell.status)) fault('standInInRecommended', `${inventory.label}: ${cell.ref?.wikiName ?? cell.raw} is ${cell.status} in Recommended`);
      }
    }
    return { faults, counts };
  }
  const held = data.holding(account);
  if (result.context?.bankKnown !== true || !held.known) return { faults, counts };

  const tables = data.tablesOf(view);
  const worn = WORN.map((slot) => result.slots?.[slot]?.pick?.ownedId).filter(Number.isInteger);
  const stacks = new Set(worn.filter((id) => {
    const row = data.gearOf(id);
    return row?.slot === 'ammo' || (row?.slot === 'weapon' && STACK_CATEGORIES.includes(row.category) && held.qty(id) > 1);
  }));
  const carried = listOf(result.special).map((entry) => entry?.ownedId).filter(Number.isInteger);
  const limit = isObject(result.risk) && result.risk.on === true ? result.risk.limit : null;
  const weaponRow = (id) => {
    const row = data.gearOf(id);
    return row?.slot === 'weapon' ? row : null;
  };
  const total = (ids) => ids.reduce((sum, id) => sum + held.qty(id), 0);

  // A set the setup wears, against the sets table and the weapon in hand.
  const inSlot = (slot) => result.slots?.[slot]?.pick?.ownedId ?? null;
  const helm = VOID_HELM.exec(inSlot('head') === null ? '' : name(inSlot('head')));
  if (helm !== null) {
    const wants = VOID_HELMS[helm[1].toLowerCase()];
    const has = classOf(data.gearOf(inSlot('weapon')));
    if (has !== wants) fault('setNotWorn', `${helm[0]} is worn, whose bonus is for ${wants}, with ${inSlot('weapon') === null ? 'no weapon' : name(inSlot('weapon'))}`);
  }
  if (isObject(result.tab)) {
    counts.tabs = 1;
    const set = data.sets[result.tab.setId] ?? null;
    if (set === null) fault('setNotWorn', `the tab names the set ${result.tab.setId}, which the sets table does not hold`);
    for (const piece of [...listOf(set?.pieces), ...(isObject(set?.companion) ? [set.companion] : [])]) {
      const names = isObject(piece.byClass) ? Object.values(piece.byClass).flat() : listOf(piece.anyOf);
      const id = inSlot(piece.slot);
      if (id === null || !names.some((each) => data.resolve(each, piece.slot).includes(id))) {
        fault('setNotWorn', `the ${piece.slot} slot of the tab ${result.tab.label} holds ${id === null ? 'nothing' : name(id)}, which is no piece of ${set.label}`);
      }
    }
  }

  for (const inventory of inventories) {
    if (inventory.annotated !== true) continue;
    const slots = listOf(inventory.cells).filter(isObject);
    counts.covered += cellsOf(inventory).filter((cell) => cell.status === 'covered').length;
    counts.spare += slots.filter((cell) => cell.status === 'spare').length;
    const empty = slots.filter((cell) => cell.held === 0);
    counts.empty += empty.length;
    const bare = data.skilling(view.activity?.id) ? [] : data.trains(view.activity?.id) ? empty.filter(data.heals) : empty;
    if (bare.length > 0) {
      // What the grid draws of a food, by the name each cell is drawn as.
      const drawnAs = (cell) => (['substitute', 'placeholder', 'spare', 'trip'].includes(cell.status) ? cell.chosen : cell.heldAs ?? cell.ref);
      const left = data.foods.find(({ ids }) => total(ids) > cellsOf(inventory).filter((cell) => cell.held > 0 && ids.includes(drawnAs(cell)?.id)).reduce((sum, cell) => sum + cell.held, 0));
      for (const cell of left === undefined ? [] : bare) fault('slotLeftEmpty', `${inventory.label}: ${cell.ref?.wikiName ?? cell.clsText ?? cell.raw} is left empty, and ${left.page} is left in the bank`);
    }

    const items = cellsOf(inventory).filter((cell) => isObject(cell.ref) && cell.ref.kind !== 'text' && isText(cell.ref.wikiName));
    // The groups of cells that name one item, each with the role of its item where it is a gear switch. Where
    // GearScape packs what the wiki says to bring to a skilling place, an amulet is brought for its teleport.
    const packs = inventory.source === 'gearscape' && !(inventory.switches > 0);
    const groups = new Map();
    for (const cell of items) {
      const key = lower(cell.ref.wikiName);
      if (!groups.has(key)) {
        const row = data.gearOf(cell.ref.id);
        groups.set(key, { ref: cell.ref, row, role: row === null || packs ? null : roleOf(data, tables, cell.ref, row), cells: [], stand: null });
      }
      const group = groups.get(key);
      group.cells.push(cell);
      if (group.stand === null && isObject(cell.standIn) && cell.standIn.kind !== 'ammo') group.stand = cell.standIn;
    }
    // The ammunition of a weapon that stands in stands in a slot of something else: held, and fired by
    // such a weapon. And such a weapon has ammunition beside it, or says that it has not.
    const drawn = cellsOf(inventory).filter((cell) => cell.held > 0);
    const stoodRows = drawn.filter((cell) => cell.standIn?.slot === 'weapon').map((cell) => ({ cell, row: data.gearOf(cell.standIn.ownedId) }));
    const ammoRows = [...worn, ...drawn.map((cell) => cell.switchOf?.ownedId ?? cell.standIn?.ownedId ?? (HELD_FOUND.includes(cell.status) ? (cell.heldAs ?? cell.ref)?.id : null))]
      .filter(Number.isInteger).map((id) => data.gearOf(id)).filter((row) => row?.slot === 'ammo');
    for (const cell of drawn.filter((each) => each.standIn?.kind === 'ammo')) {
      counts.stoodIn.ammo += 1;
      const row = data.gearOf(cell.standIn.ownedId);
      if (!(held.qty(cell.standIn.ownedId) > 0) || row?.slot !== 'ammo' || !stoodRows.some((each) => firedBy(each.row) === ammoKind(row))) {
        fault('standInWrongRole', `${inventory.label}: ${name(cell.standIn.ownedId)} is packed as ammunition, and it is not held or no weapon that stands in fires it`);
      }
    }
    for (const { cell, row } of stoodRows) {
      const kind = firedBy(row);
      if (kind !== null && !ammoRows.some((each) => ammoKind(each) === kind) && !isObject(cell.warning)) fault('standInWrongRole', `${inventory.label}: ${name(cell.standIn.ownedId)} stands in without ammunition, and does not say so`);
    }
    const judged = [...groups.values()];
    // What is in use: what the setup wears, every id an item cell names, once per cell, and what stands
    // in, once per group.
    const uses = new Map();
    for (const id of worn) count(uses, id);
    for (const cell of items) for (const id of data.resolve(cell.ref.wikiName, null)) count(uses, id);
    for (const group of judged) if (group.stand !== null) count(uses, group.stand.ownedId);
    // The weapons an ammunition stand-in may be fired by: what the setup wears, every weapon cell of
    // the grid that is found, and every weapon that stands in.
    const weapons = worn.map(weaponRow).filter(isObject);
    for (const group of judged) {
      if (group.row?.slot === 'weapon' && group.cells.some((cell) => HELD_FOUND.includes(cell.status))) {
        weapons.push(weaponRow(data.resolve(group.ref.wikiName, null).find((id) => held.qty(id) > 0)) ?? group.row);
      }
      const stoodWeapon = group.stand === null ? null : weaponRow(group.stand.ownedId);
      if (stoodWeapon !== null) weapons.push(stoodWeapon);
    }

    for (const group of judged) {
      const where = `${inventory.label}: ${group.ref.wikiName}`;
      // The tool of a skilling activity: another of its kind that the level allows does its job.
      const tool = data.skilling(view.activity?.id) ? data.toolOf(group.ref.wikiName) : null;
      if (tool !== null) {
        const allows = (each) => {
          const level = each.level === null ? null : sectionValue(account, 'skills')?.[each.skill]?.level;
          return !Number.isFinite(level) || level >= each.level;
        };
        const usable = (id) => held.qty(id) > 0 && !held.marked(id) && !data.isBroken(id) && allows(data.toolOf(name(id)) ?? tool);
        for (const cell of group.cells.filter((each) => isObject(each.standIn))) {
          counts.stoodIn.tool += 1;
          const id = cell.standIn.ownedId;
          const other = data.toolOf(name(id));
          const wrong = (why) => fault('standInWrongRole', `${where} is stood in by ${name(id)} (${cell.standIn.kind}), and it ${why}`);
          if (cell.standIn.kind !== 'tool') wrong('is the tool of a skilling activity');
          else if (other?.kind !== tool.kind || !other.stands || !tool.replaced) wrong(`is no ${tool.kind} that does its job`);
          else if (!usable(id)) wrong('cannot be used');
          else if ((uses.get(id) ?? 0) > 1) wrong('is worn or packed already');
          if (!(cell.held > 0)) fault('standInNotDrawn', `${where} is stood in by ${name(id)}, and its cell holds ${String(cell.held)}`);
        }
        const asks = group.cells.every((cell) => cell.status === 'missing') && tool.replaced ? data.toolIds(tool.kind).find(usable) : undefined;
        if (asks !== undefined) fault('switchLeftEmpty', `${where} is left empty, and ${name(asks)} is held`);
        const by = group.cells.map((cell) => cell.coveredBy).find(isObject) ?? null;
        if (by !== null && (!(held.qty(by.ownedId) > 0) || (by.by === 'worn' && !worn.includes(by.ownedId)))) fault('coveredWrong', `${where} is covered by ${name(by.ownedId)}, which is not ${by.by === 'worn' ? 'worn' : 'held'}`);
        continue;
      }
      const { role, stand, row: wiki } = group;
      // Why a held copy may not stand in for the wiki's item at all; null where it may. loose: a piece of
      // armour of another class, which a table that lists it there lets through.
      const refused = (id, loose = false) => {
        if (!(held.qty(id) > 0)) return 'is not held';
        if (held.marked(id)) return 'is marked';
        if (data.isBroken(id)) return 'is broken';
        const row = data.gearOf(id);
        if (!isObject(row)) return 'has no equipment row';
        if (wiki === null) return 'stands in for an item without an equipment row';
        if (row.slot !== wiki.slot) return `is of the slot ${row.slot}, the wiki item ${wiki.slot}`;
        if (classOf(row) !== classOf(wiki) && !loose) return `is ${classOf(row) ?? 'of no class'}, the wiki item ${classOf(wiki) ?? 'of no class'}`;
        if (wiki.slot === 'ammo') {
          const kindOf = ammoKind(row);
          if (kindOf !== ammoKind(wiki) || kindOf === 'blessing') return `is ammunition of the kind ${kindOf}, the wiki item ${ammoKind(wiki)}`;
          // An enchanted bolt is packed for what its gem does: Sapphire bolts drain prayer, Ruby bolts do not.
          if (boltGem(row) !== boltGem(wiki)) return `is a bolt of ${boltGem(row) ?? 'no gem'}, the wiki item one of ${boltGem(wiki) ?? 'no gem'}`;
          if (!weapons.some((weapon) => firedBy(weapon) === kindOf)) return 'is fired by no weapon the setup wears or the grid holds';
        }
        return limit !== null && !data.cheap(id, limit) ? `costs more than ${limit} gp to lose` : null;
      };

      if (stand !== null) {
        // A group of several cells hands its stand-in out as it holds it. One of them at least is drawn.
        const stoodCells = group.cells.filter((each) => isObject(each.standIn));
        for (const cell of stoodCells) if (SWITCH_KINDS.includes(cell.standIn.kind)) counts.stoodIn[cell.standIn.kind] += 1;
        if (!stoodCells.some((cell) => cell.held > 0 && isFilled(cell))) fault('standInNotDrawn', `${where} is stood in by ${name(stand.ownedId)}, and its cells hold ${stoodCells.map((cell) => String(cell.held)).join(', ')}`);
        const line = listOf(inventory.lines).some((entry) => entry?.status === 'substitute' && lower(entry.ref?.wikiName) === lower(group.ref.wikiName));
        if (!line) fault('standInNotDrawn', `${where} is stood in by ${name(stand.ownedId)}, and no line of the group is drawn`);

        const id = stand.ownedId;
        const row = data.gearOf(id);
        const swap = stand.kind === 'swap';
        const armour = wiki !== null && !['weapon', 'ammo'].includes(wiki.slot);
        const what = `${where} is stood in by ${name(id)} (${stand.kind}, ${stand.variantId})`;
        const wrong = (why) => fault('standInWrongRole', `${what}, and ${why}`);
        const why = swap && row?.slot === 'shield' ? (held.qty(id) > 0 ? null : 'is not held') : refused(id, swap || ['version', 'job'].includes(stand.kind) || (armour && stand.kind !== 'bank'));
        const places = stacks.has(id) ? Infinity : (uses.get(id) ?? 0) + (SPECIAL_KINDS.includes(stand.kind) ? 0 : carried.filter((each) => each === id).length);
        if (!SWITCH_KINDS.includes(stand.kind)) wrong(`the app has no kind ${stand.kind}`);
        else if (why !== null) wrong(`it ${why}`);
        else if (places > 1) wrong('it is taken: worn or carried by the setup, named by a cell, or the stand-in of another');
        else if (stand.cls !== classOf(row) || stand.slot !== row.slot) wrong(`it says ${stand.cls} ${stand.slot}, its row ${classOf(row)} ${row.slot}`);
        else if (TABLE_KINDS.includes(stand.kind)) {
          if (role === null) wrong('no list of a table names the wiki item');
          else if (firstCandidate(role, setups, carried, (each, kind, table) => each === id && kind === stand.kind && table === stand.variantId) === null) wrong(`it is no ${stand.kind} candidate of that table`);
        }
        continue;
      }

      const covering = group.cells.map((cell) => cell.coveredBy).find(isObject) ?? null;
      if (covering !== null) {
        if (!(held.qty(covering.ownedId) > 0)) fault('coveredWrong', `${where} is covered by ${name(covering.ownedId)}, which is not held`);
        else if (covering.by === 'worn' && !worn.includes(covering.ownedId)) fault('coveredWrong', `${where} is covered by ${name(covering.ownedId)}, which the setup does not wear`);
        continue;
      }
      if (group.row === null || role === null || !group.cells.every((cell) => ['missing', 'spare'].includes(cell.status))) continue;
      if (total(data.resolve(group.ref.wikiName, null)) > 0 || WHOLE_SET.test(group.ref.wikiName) || OWN_JOB.test(group.ref.wikiName) || (role.kind === 'special' && role.poisoned)) continue;
      // A piece of a set that is of no class (a Void helm) does its job with the rest of the set alone: the app
      // stands nothing of a table in for it, also what a table wears for a form of what it lists on a task.
      if (role.cls === null && SET_PIECE.test(group.ref.wikiName)) continue;
      // What fills the slot of a setup does nothing of what an item of no class is worn for.
      const found = firstCandidate(role, setups, carried, (id, kind) => refused(id) === null && !(kind === 'fill' && role.cls === null) && !SET_PIECE.test(name(id)) && !(result.context?.onTask !== true && TASK_HELM.test(name(id))));
      if (found) {
        const label = tables.labels.get(found.table) ?? found.table;
        fault(role.kind === 'special' ? 'specialLeftEmpty' : 'switchLeftEmpty', `${where} is left empty, and ${name(found.id)} (${found.kind}, ${label}) is held`);
      }
    }
  }
  return { faults, counts };
}

// --- The tally of a run ------------------------------------------------------------------------

// → SwitchTally { stats, problems, add(checked, where), threw(where, error), page(), time(key, ms) }:
// what the switch check counted over the views of the switch pass (measureSwitchPass of dry-run.mjs).
//   stats { views, pages, threw, tabs, stoodIn: { [kind]: n }, covered, spare, empty, faults: { [fault]: n },
//           ms: { check, pass } }
//   views: the views checked, in both modes; pages: the pages of the gear-tables dataset built as
//   activities of their own; tabs: the set tabs and switches tabs among the views; threw: the calls and builds that threw; ms.check: the time the checks
//   took, ms.pass: the time the whole pass took with its builds.
export function switchTally() {
  const stats = {
    views: 0,
    pages: 0,
    threw: 0,
    tabs: 0,
    stoodIn: Object.fromEntries(SWITCH_KINDS.map((kind) => [kind, 0])),
    covered: 0,
    spare: 0,
    empty: 0,
    faults: Object.fromEntries(SWITCH_FAULTS.map((fault) => [fault, 0])),
    ms: { check: 0, pass: 0 },
  };
  const problems = [];
  return {
    stats,
    problems,
    add({ faults, counts }, where) {
      stats.views += 1;
      for (const kind of SWITCH_KINDS) stats.stoodIn[kind] += counts.stoodIn[kind];
      for (const key of ['covered', 'spare', 'empty', 'tabs']) stats[key] += counts[key];
      for (const { fault, problem } of faults) {
        stats.faults[fault] += 1;
        problems.push(`${where}: ${problem}`);
      }
    },
    threw(where, error) {
      stats.threw += 1;
      problems.push(`${where}: threw: ${error instanceof Error ? error.message : String(error)}`);
    },
    page() {
      stats.pages += 1;
    },
    time(key, ms) {
      stats.ms[key] += ms;
    },
  };
}

// --- The report and the verdict ----------------------------------------------------------------

// switches: the stats of a SwitchTally. line(label, value): the report's own line writer. Every line
// begins "sets switch".
export function switchReportLines(switches, line) {
  line('sets switch views checked', switches.views);
  line('sets switch pages built as activities of their own', switches.pages);
  line('sets switch builds that threw', switches.threw);
  line('sets switch views of a set tab', switches.tabs);
  line('sets switch cells stood in', SWITCH_KINDS.reduce((sum, kind) => sum + (switches.stoodIn?.[kind] ?? 0), 0));
  for (const kind of SWITCH_KINDS) line(`sets switch cells stood in ${kind}`, switches.stoodIn?.[kind]);
  for (const fault of SWITCH_FAULTS) line(`sets switch ${REPORT_LABELS[fault]}`, switches.faults?.[fault]);
  line('sets switch cells covered by an item in use', switches.covered);
  line('sets switch slots with more to heal with', switches.spare);
  line('sets switch slots that hold nothing', switches.empty);
  line('sets switch ms the checks', switches.ms?.check);
  line('sets switch ms the pass', switches.ms?.pass);
}

// → why the switch check fails, one line per reason; [] for a check that is sound.
export function switchVerdict(switches) {
  const why = [];
  const said = (count, words) => {
    if (count > 0) why.push(`the switch check: ${plural(count, words)}`);
  };
  if (!(switches.views > 0)) why.push('the switch check: no view was checked');
  said(switches.threw ?? 0, ['build threw', 'builds threw']);
  for (const fault of SWITCH_FAULTS) said(switches.faults?.[fault] ?? 0, FAULT_LABELS[fault]);
  return why;
}
