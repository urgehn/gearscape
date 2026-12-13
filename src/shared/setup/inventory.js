// Inventory advice (amendment 10). A wiki inventory is 28 slots as the wiki packed them. The
// app keeps that layout and says of each slot what the synced bank holds for it: the item
// itself, another dose of the potion, a part of what is needed, another member of the same
// class of consumables, for a gear switch what the bank carries in its place (takeover.js), or
// nothing. The classes ("any good food", "a prayer restore") come from the
// curated table of consumables. Every statement is a Reason of the catalogue.
//
// Nothing at all is said of an inventory while the bank is unknown, and nothing while the item
// index has no item pages: a slot would be called "not found" for an account that was never
// looked at, or for a potion whose page cannot be matched to what the bank holds.
//
// In "From my bank" no cell stays empty while the bank has something for it (the no-blank-cells
// work): the bank's best item takes a gear cell (takeover.js); where the wiki's food or potion runs
// out, the next of the same class fills the rest; and a slot whose job is done already, or for which
// the bank has nothing, holds more to heal with: what the inventory packs for that, else food.
//
// Two lists stand next to a wiki inventory, and neither is a grid. What a Slayer task asks the
// player to carry (requiredLines) is shown with every setup the task has. GearScape's own
// default list (genericChecklist) is shown only where the wiki packs no inventory, under a
// heading that says it is not the wiki's.

import { sectionValue } from '../account.js';
import { resolveName } from '../items/wikiIndex.js';
import { midPrice } from '../prices.js';
import { checkToolCells, toolCellsOf, withCarriedTool } from '../skilling/cells.js';
import { checkPack, checkPlaceGrid, checkToolPacked } from '../skilling/check.js';
import { placeGrid } from '../skilling/grids.js';
import { isLackingKit, isPacked, packedGrid } from '../skilling/pack.js';
import { lacksOf } from './ammunition.js';
import { checkPackedInstead, packedInstead, swapInstead } from './betterSwitch.js';
import { clearForFill } from './checkBetter.js';
import { namedId, refView, tradeOf, tradeOfId } from './context.js';
import { doesAsListed } from './lesserForms.js';
import { reason } from './reasons.js';
import { requiredFor } from './required.js';
import { isCheap, riskOf } from './risk.js';
import { STAND_IN_KINDS, altsOfCell, cellsIn, heldRef, heldView, itemClass, layoutSwitches, tablesOf, wornStack } from './switches.js';
import { ammoFor, jobRole, otherStyle, swapFor, takeOver } from './takeover.js';
import { packTrip, tripKind } from './trip.js';
import { ammoFits, weaponFacts } from './weapons.js';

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
// The class of potions that goes with a table written for a combat class (amendment 10.5).
const BOOST_CLASSES = Object.freeze({ melee: 'meleeBoost', ranged: 'rangedBoost', magic: 'magicBoost' });

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isText = (value) => typeof value === 'string' && value.trim() !== '';
const listOf = (value) => (Array.isArray(value) ? value : []);
const lower = (value) => (typeof value === 'string' ? value.toLowerCase() : '');
// What fills a slot that has nothing else to hold: the class of food, and the page of the potion that
// heals where an inventory packs that and no food.
const FOOD = 'food';
const BREW = 'Saradomin brew';
// From this many worn pieces of the style on screen on, an inventory carries that style's switches.
const MIN_PACKED_PIECES = 3;
const altsOf = (cells) => listOf(cells).flatMap((cell) => cell.parts.flatMap((part) => part.tiers.flatMap((tier) => tier.alts)));
const sameValue = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// consumableClasses: the curated table { classes, placeholders, fallbacks, blightedPrefix }.
// index: the wiki item index. A member of a class is one item page, or several pages that are
// used together; every version of a page counts, so any dose of a potion is that potion.
// → ClassIndex {
//     classOf(itemId)           → the class whose member has the id; of several, the one listed first
//     jobOf(itemId)             → classOf(), else the class whose `also` or `counts` names the item: what the
//                                 wiki packs it for
//     members(classId)          → [{ ids: [itemId], pages: [string], all: boolean }], in the order of the class
//     standIns(classId)         → the members, then the items of `also`, in the same shape: what may fill a
//                                 cell of the class, best first
//     text(classId)             → the words the class is named with; '' for a class the table does not have
//     placeholder(templateName) → the class a wiki placeholder template stands for, or null
//     fallbacks(classId)        → [{ to: classId, warn: reason code|null, onlyIds: [itemId]|null, enoughIds: [itemId]|null }]
//                                 onlyIds: the members that may stand in; enoughIds: those that also do
//                                 what the class is packed for; null for all of them
//     unblighted(page)          → the page of the same item without "Blighted", or null
//     firstFound(classId, ownership, onlyIds = null) → { name, page, id, have } | null
//   }
// The index holds Maps and stays in the main process. With an item index that has no item
// pages the members have no ids, and nothing is ever found.
export function buildClassIndex(consumableClasses, index) {
  const classes = new Map();
  const classOfId = new Map();
  const jobOfId = new Map();
  for (const entry of listOf(consumableClasses?.classes)) {
    if (!isObject(entry) || !isText(entry.id) || classes.has(entry.id)) continue;
    const members = listOf(entry.members).filter(isObject).map((member) => {
      const pages = listOf(member.pages).filter(isText);
      const byPage = pages.map((page) => index.idsOfPage(page));
      return { ids: [...new Set(byPage.flat())], pages, all: member.all === true, byPage };
    }).filter((member) => member.pages.length > 0);
    const also = listOf(entry.also).filter(isText).map((page) => ({ ids: index.idsOfPage(page), pages: [page], all: false, byPage: [index.idsOfPage(page)] }));
    classes.set(entry.id, { text: isText(entry.text) ? entry.text : '', noun: isText(entry.noun) ? entry.noun : '', members, also });
    for (const id of [...also.flatMap((member) => member.ids), ...listOf(entry.counts).filter(isText).flatMap((page) => index.idsOfPage(page))]) {
      if (!jobOfId.has(id)) jobOfId.set(id, entry.id);
    }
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

  const shape = ({ ids, pages, all }) => ({ ids: [...ids], pages: [...pages], all });
  const idsOfPages = (pages) => (Array.isArray(pages) ? [...new Set(pages.filter(isText).flatMap((page) => index.idsOfPage(page)))] : null);
  return {
    classOf: (itemId) => classOfId.get(itemId) ?? null,
    jobOf: (itemId) => classOfId.get(itemId) ?? jobOfId.get(itemId) ?? null,
    members: (classId) => (classes.get(classId)?.members ?? []).map(shape),
    standIns: (classId) => [...(classes.get(classId)?.members ?? []), ...(classes.get(classId)?.also ?? [])].filter((member) => member.ids.length > 0).map(shape),
    text: (classId) => classes.get(classId)?.text ?? '',
    noun: (classId) => classes.get(classId)?.noun ?? '',
    placeholder(templateName) {
      const classId = typeof templateName === 'string' && Object.hasOwn(placeholders, templateName) ? placeholders[templateName] : null;
      return classes.has(classId) ? classId : null;
    },
    fallbacks: (classId) => fallbacks.filter((entry) => entry.from === classId).map((entry) => ({
      to: entry.to,
      warn: isText(entry.warn) ? entry.warn : null,
      onlyIds: idsOfPages(entry.onlyMembers),
      enoughIds: idsOfPages(entry.enough),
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

// The grid an inventory draws: the wiki's, at a skilling place as the account can use it (skilling/grids.js),
// or one GearScape packs as the bank fills it (skilling/pack.js), with the tool a skilling setup carries
// because it cannot wield it.
function gridOf(given, ctx, call, mode, roles) {
  const rules = mode === 'bank' ? roles?.skill ?? null : null;
  const bank = mode === 'bank' && silenceOf(ctx) === null;
  const worn = listOf(roles?.worn);
  const grid = packedGrid(given, ctx, call, { bank, worn, carried: (rules?.carried ?? null) !== null });
  return withCarriedTool(bank ? placeGrid(grid, ctx, call, { worn }) : grid, rules, ctx);
}

// The words a class placeholder is named with: the text of its class; for {{MinPrice}}, which
// has no class, the items it lists. null for a class the table does not have.
function placeholderText(cell, classIndex) {
  const text = cell.cls === null ? cell.clsNames.join(' or ') : classIndex.text(cell.cls);
  return isText(text) ? text : null;
}

const pageOf = (ref, index) => (ref.displayId === null ? null : index.row(ref.displayId)?.page ?? null);
const isPage = (ref, index, page) => lower(pageOf(ref, index)) === lower(page);

// The item a found member of a class is shown by.
const memberRef = (index, found) => ({ wikiName: found.page, kind: 'item', id: found.id, image: found.id === null ? null : index.imageOf(found.id) });

// An item under a name of the app's own (an entry of a curated table) as a RefView: shown by
// the display id of the item's page, as a wiki name is, else by the item itself.
function namedRef(index, name, id) {
  const page = index.row(id)?.page;
  const shown = (typeof page === 'string' ? index.displayId(page) : null) ?? id;
  return { wikiName: name, kind: 'item', id: shown, image: index.imageOf(shown) };
}

// → (key) → whether the account is known to have the auto-finish unlock of that key of the
// Slayer section (`autoKill`, which only the exporter writes). Only the word true: a flag that
// is missing, or a section that does not know its unlocks, is not a yes.
function unlockOf(ctx) {
  const autoKill = sectionValue(ctx.account, 'slayer')?.autoKill;
  return (key) => isText(key) && isObject(autoKill) && Object.hasOwn(autoKill, key) && autoKill[key] === true;
}

// What the line of a row with something to carry is for. state: its RowState of requiredFor().
// A row that is required, and a reminder, are "Needed for …"; any other row has the one reason
// requiredFor() gave it, which says how strongly it is asked for.
const lineReason = (state) => (state.reminder || state.row.strength === 'required'
  ? reason('INV_REQUIRED', { against: state.against })
  : state.note ?? state.missing);

// Whether what is said of a group of cells, or of a line, is that nothing of it was found: the
// item and everything that may stand in for it, a member of a placeholder's class, or anything
// at all for what could not be matched to an item. Something found in part is found.
const NOT_FOUND = ['missing', 'unresolved'];
// What is said of a group of cells of which the wiki's own item, or a part or another dose of
// it, was found.
const OWN_FOUND = ['owned', 'partial', 'otherDose'];
// A cell that is drawn empty unless something else takes its slot: not found, or its job is done.
const emptySaid = (said) => notFoundSaid(said) || said.status === 'covered' || said.status === 'spare';
const notFoundSaid = (said) => NOT_FOUND.includes(said.status) || (said.status === 'placeholder' && !(said.have > 0));
// Whether what is said of a gear switch is that the setup wears the wiki's own item, with every copy
// held, or that the account cannot use the tool it holds: it is found, though the inventory draws it
// nowhere (its slot holds something else).
// A held switch that gave way to a better item of the bank (betterSwitch.js) is found as well.
const isWornOf = (said) => said.have > 0 && (said.status === 'covered' || said.status === 'missing' || ['swap', 'tool', 'better'].includes(said.standIn?.kind) || ((['spare', 'trip'].includes(said.status) || isAmmoOf(said)) && isObject(said.coveredBy)));
// Whether a cell holds the ammunition of a weapon that stands in, in a slot of something else.
const isAmmoOf = (said) => said?.standIn?.kind === 'ammo';
// Whether nothing of a rune of the pouch was found; a rune that cannot be matched has no count.
const runeNotFound = (rune) => !(rune.have > 0);

// Cells that name the same thing are counted together.
function groupKey(cell) {
  if (cell.kind === 'item') return `item:${lower(cell.ref.wikiName)}`;
  if (cell.kind === 'class') return `class:${cell.cls ?? lower(cell.clsNames.join('|'))}`;
  return `raw:${cell.raw}`;
}

// The class of consumables a cell is packed for: that of its placeholder, of the items a choice lists,
// or of its item (classIndex.jobOf(), a blighted item as the item of the same name); null for none, and
// for a gear switch.
function jobOfCell(cell, ctx) {
  const classIndex = classesOf(ctx);
  const ofIds = (ids) => listOf(ids).filter(Number.isInteger).map((id) => classIndex.jobOf(id)).find((job) => job !== null) ?? null;
  if (cell?.kind === 'class') return cell.cls ?? ofIds(cell.clsMembers);
  if (cell?.kind !== 'item' || isSwitch(cell.ref, ctx.index)) return null;
  const own = ofIds([cell.ref.displayId, ...listOf(cell.ref.itemIds)]);
  if (own !== null) return own;
  const plain = classIndex.unblighted(pageOf(cell.ref, ctx.index) ?? cell.ref.wikiName);
  return plain === null ? null : ofIds(ctx.index.idsOfPage(plain));
}
// Whether a slot of the inventory with nothing else to hold takes a Saradomin brew before food: the
// wiki packs brews there and no food.
function healsByBrew(cells, ctx) {
  const own = listOf(cells).filter((cell) => cell !== null && !isAdded(cell));
  return own.some((cell) => cell.kind === 'item' && isPage(cell.ref, ctx.index, BREW)) && !own.some((cell) => jobOfCell(cell, ctx) === FOOD);
}

// Whether a slot the bank has nothing for holds more to heal with. Never in a skilling setup; where a skill
// is trained in the gear of a fight (activity.training) only the slot of something that heals: food does
// the job of no Locator orb there, and not that of the bones.
function takesSpare(call, cell, ctx) {
  if (call?.activity?.skilling === true) return false;
  if (!isObject(call?.activity?.training)) return true;
  return jobOfCell(cell, ctx) === FOOD || (cell.kind === 'item' && isPage(cell.ref, ctx.index, BREW));
}
// The goods of the skill a place trains, where an item is one of them: { noun, items }, the best first; else
// null. The wiki's page packs one of them, and any other does the job.
function goodsOf(call, name) {
  const goods = call?.activity?.training?.goods ?? null;
  return goods !== null && goods.items.some((item) => lower(item) === lower(name)) ? goods : null;
}

// The goods a count has the most experience of: { item, ids }, or null. By their pages, as everywhere: the
// blessed Dagannoth bones share the name of the bones and not their page.
const bestOf = (goods, index, countOf) => goods?.items.map((item) => ({ item, ids: index.idsOfPage(item) })).find(({ ids }) => countOf(ids) > 0) ?? null;

// The ids a cell may count as held: every version of its item, for a pouch also the other
// pouch, and for a placeholder everything that may fill a cell of its class.
function countedIds(cell, ctx) {
  if (cell.kind === 'class') {
    const job = jobOfCell(cell, ctx);
    const classIndex = classesOf(ctx);
    const jobs = job === null ? [] : [job, ...classIndex.fallbacks(job).map((fallback) => fallback.to)];
    return [...(cell.cls === null ? cell.clsMembers : []), ...jobs.flatMap((each) => classIndex.standIns(each)).flatMap((member) => member.ids)];
  }
  if (cell.kind !== 'item') return [];
  const other = isPage(cell.ref, ctx.index, RUNE_POUCH) ? ctx.index.idsOfPage(DIVINE_RUNE_POUCH)
    : isPage(cell.ref, ctx.index, DIVINE_RUNE_POUCH) ? ctx.index.idsOfPage(RUNE_POUCH) : [];
  return [...cell.ref.itemIds, ...other];
}

// The same ids with the item under the very name the wiki uses first, so a cell is filled with
// the wiki's own item where the bank holds it, and with another version only after that.
function exactFirst(cell, ctx) {
  const counted = countedIds(cell, ctx);
  const exact = cell.kind === 'item' ? listOf(cell.ref.exactIds).filter((id) => counted.includes(id)) : [];
  return [...new Set([...exact, ...counted])];
}

// Whether the item of a cell is a gear switch or a special-attack weapon: it has an equipment row
// (amendment 10.3).
const isSwitch = (ref, index) => Number.isInteger(ref?.displayId) && index.equipmentFor(ref.displayId) !== null;
// Whether a role is of a weapon: a gear role of the slot weapon, or a special role. Their groups
// are judged first (the set alternative plan, 5.1).
const isWeaponRole = (role) => role?.kind === 'special' || (role?.kind === 'gear' && role.slot === 'weapon');
// Whether a cell names an item of the weapon slot, whatever its role.
const isWeaponCell = (cell, index) => cell?.kind === 'item' && Number.isInteger(cell.ref?.displayId) && index.equipmentFor(cell.ref.displayId)?.slot === 'weapon';

// What the stand-ins of a grid are judged against (the set alternative plan, 5.1). cells: the
// cells of the grid, the 28 and then past them, the switches GearScape added among them (8.4).
// roles: the RoleBook of the setup on screen.
// → { named, switched, weapons }: every id a wiki item cell names; the held copy of every added
// switch; and the weapons that fire a stand-in for an ammunition cell: what the setup wears, then the
// held copy of every weapon cell of the grid that is found, in wiki order, and of every weapon switch
// (the stand-ins add theirs).
function switchesOf(cells, ctx, roles) {
  const { index, ownership } = ctx;
  const isWeapon = (id) => index.equipmentFor(id)?.slot === 'weapon';
  const items = listOf(cells).filter((cell) => cell?.kind === 'item');
  const added = items.filter(isAdded);
  const wiki = added.length === 0 ? items : items.filter((cell) => !isAdded(cell));
  const found = wiki.filter((cell) => isSwitch(cell.ref, index) && isWeapon(cell.ref.displayId))
    .map((cell) => ownership.find(cell.ref)?.ownedId)
    .filter(Number.isInteger);
  const worn = listOf(roles?.worn);
  return {
    named: wiki.flatMap((cell) => listOf(cell.ref.itemIds)),
    switched: added.map((cell) => cell.switchOf.ownedId),
    weapons: [...worn.filter(isWeapon), ...found, ...added.map((cell) => cell.switchOf.ownedId).filter(isWeapon)],
  };
}
// Whether a cell is a switch GearScape added to the wiki's grid (switches.js, voidSwitches()).
const isAdded = (cell) => cell?.origin === 'switches' && isObject(cell.switchOf);
// worn: the ownedIds a switches tab wears. → (cell) → whether the tab wears the item of a wiki item
// cell (D26): a second copy of it is not packed.
const wornCell = (worn) => (cell) => cell?.kind === 'item' && !isAdded(cell) && isObject(cell.ref)
  && listOf(worn).some((id) => listOf(cell.ref.itemIds).includes(id));
// Whether a wiki cell holds a consumable: an item of a class of consumables, or a placeholder.
const consumableCell = (ctx) => (cell) => cell?.kind === 'class'
  || (cell?.kind === 'item' && [cell.ref?.displayId, ...listOf(cell.ref?.itemIds)].some((id) => Number.isInteger(id) && classesOf(ctx).classOf(id) !== null));
// By what an id is in use, with any copy of it, as takeOver() of takeover.js asks it: 'worn' by the
// setup on screen, 'grid' where a cell names it, it stands in for one or a switch was added of it, and
// 'carried' by the setup, which is asked of a gear role alone; null where it is in no use. A second
// copy is never packed: one of them does the job.
function useOf(role, book, against, stood) {
  const named = new Set([...against.named, ...against.switched, ...stood]);
  const carried = role?.kind === 'special' ? [] : book.carried.map((entry) => entry?.ownedId);
  return (id) => (book.worn.includes(id) ? 'worn' : named.has(id) ? 'grid' : carried.includes(id) ? 'carried' : null);
}

// Whether an inventory says what it carries to the Wilderness (W§7.5; the Wilderness plan's 5.7):
// in bank mode, for a call whose risk profile has the switch on, with prices and the death table
// (D28). With the switch off the setup is the one of anywhere else, and so is its inventory.
function carriesRisk(ctx, call, mode) {
  const profile = call?.risk;
  return mode === 'bank' && isObject(profile) && profile.on === true && isObject(ctx.deathIndex) && ctx.prices !== null && ctx.prices !== undefined;
}

// The item a cell of an annotated inventory is drawn as in "From my bank" (amendment 10.6), where
// the bank fills it: the item that stands in or that a placeholder names (chosen); else, for a
// cell of the wiki's own item, what the bank fills it with where that is not the wiki's item
// (heldAs: another dose, another version), else the wiki's item. null for a cell the bank does not
// fill, and for one of no item.
function drawnAs(cell) {
  if (!(cell?.held > 0)) return null;
  const as = ['substitute', 'placeholder', 'spare', 'trip'].includes(cell.status) ? cell.chosen : cell.heldAs ?? cell.ref;
  return Number.isInteger(as?.id) ? as : null;
}

// What the found-only grid of an inventory draws (review of the Wilderness work, finding 1): each
// item the cells are drawn as once, with how many of it they hold (cell.held), in the order of the
// cells, the 28 and then past them. A special-attack weapon the setup carries is left out, by its
// held id or its name, also where it stands in for a cell (but never the food in a slot it left free):
// the setup's figure counts it already
// (carried: Selection.special of the setup on screen). → [{ id, n }]
function drawnItems(cells, carried) {
  const isCarried = (cell, as) => cell.status !== 'spare' && listOf(carried).some((entry) => entry?.ownedId === as.id
    || [cell.ref?.wikiName, as.wikiName].some((name) => isText(name) && lower(entry?.ref?.wikiName) === lower(name)));
  const items = new Map();
  for (const cell of listOf(cells)) {
    const as = drawnAs(cell);
    if (as === null || isCarried(cell, as)) continue;
    if (!items.has(as.id)) items.set(as.id, { id: as.id, n: 0 });
    items.get(as.id).n += cell.held;
  }
  return [...items.values()];
}

// What the drawn items are worth: price × held of each item with a price (tradeOfId() of the item
// it is drawn as). → { total, priced }: priced, how many of them have a price.
function drawnWorth(ctx, items) {
  let total = 0;
  let priced = 0;
  for (const { id, n } of items) {
    const { price } = tradeOfId(ctx, id);
    if (!Number.isFinite(price)) continue;
    total += price * n;
    priced += 1;
  }
  return { total, priced };
}

// What a found item of an inventory costs to lose, said where it is more than the limit: as a
// known loss (gp), the game's value of an item without a wiki rule (value), neither, or that it is
// lost for good (gone); never a keep value as gp. null where it costs the limit or less, and
// where no form is true of it (a repair or a conversion whose price is missing).
function invItemReason(ctx, id, limit) {
  const risk = riskOf(ctx, id);
  if (isCheap(risk, limit)) return null;
  const item = ctx.index.nameOf(id);
  if (risk.basis === 'gone') return reason('RISK_INV_ITEM', { item, limit, gone: true });
  if (Number.isFinite(risk.loss)) return reason('RISK_INV_ITEM', { item, limit, gp: risk.loss });
  if (risk.basis !== 'unknown') return null;
  return reason('RISK_INV_ITEM', { item, limit, ...(Number.isFinite(risk.keepValue) ? { value: risk.keepValue } : {}), ...(risk.traded ? { traded: true } : {}) });
}

// Whether a cell of the grid names an item of one of the death table's alwaysLost notes, or, for
// a rune pouch, the grid packs one ({{Rune pouch}}).
function namesAlwaysLost(grid, ctx, note) {
  const cells = [...listOf(grid?.cells), ...listOf(grid?.overflow)].filter((cell) => cell?.kind === 'item');
  if (cells.some((cell) => listOf(cell.ref?.itemIds).some((id) => ctx.deathIndex.alwaysLostOf(id) === note))) return true;
  return note === 'runePouch' && listOf(grid?.runePouch?.runes).length > 0;
}

// → InventoryResult.risk of an annotated inventory taken to the Wilderness (W§7.5, ruling 8):
//   { total, notes }. total: the worth of what its found-only grid draws (drawnItems(): the wiki's
//   own items, their other doses and versions, what stands in and what a placeholder names, but a
//   special-attack weapon the setup carries), price × held of each item with a price. notes:
//   RISK_INV_TOTAL where an item drawn has a price; one RISK_INV_ITEM per item drawn that costs
//   more than the limit to lose (invItemReason()), in the order of the cells; RISK_INV_LOOTING_BAG
//   where a cell names a looting bag; RISK_INV_RUNE_POUCH where one names a rune pouch or the grid
//   packs one. Neither the total nor the items are part of the setup's figure, which RISK_EXCLUDES
//   says. cells: the annotated cells, the 28 and then past them.
function inventoryRisk(ctx, call, grid, cells, carried) {
  const { limit } = call.risk;
  const drawn = drawnItems(cells, carried);
  const { total, priced } = drawnWorth(ctx, drawn);
  const items = drawn.map(({ id }) => invItemReason(ctx, id, limit)).filter((entry) => entry !== null);
  return {
    total,
    notes: [
      ...(priced > 0 ? [reason('RISK_INV_TOTAL', { gp: total })] : []),
      ...items,
      ...(namesAlwaysLost(grid, ctx, 'lootingBag') ? [reason('RISK_INV_LOOTING_BAG')] : []),
      ...(namesAlwaysLost(grid, ctx, 'runePouch') ? [reason('RISK_INV_RUNE_POUCH')] : []),
    ],
  };
}

// grid: one InventoryGrid of an Activity. ctx, call: the pair of context.js; call.variant is the
// variant the inventory belongs to, null for one that belongs to none.
// mode: 'bank' | 'recommended'. Recommended shows the wiki's inventory with what is found and
// replaces nothing. special: Selection.special of the same variant, the found special-attack
// weapons; [] in Recommended mode. carried: the special-attack weapons the setup on screen
// carries, which its figure counts and `risk` leaves out; `special` unless given (an inventory
// below a setup is annotated as one of no variant, with that setup's weapons as `carried`).
// roles: the RoleBook of the setup on screen (switches.js), which gives a gear-switch cell whose
// item is not found its stand-in from the bank in bank mode (the set alternative plan, D1 to D9
// and its 5.1); null for none (Recommended, a call that asks for no stand-ins).
// → InventoryResult {
//     label, source: 'wiki', orient: 'v'|'h' (how the wiki lays the grid out: four or seven across),
//     annotated: boolean, why: 'bankUnknown'|'noItemIndex'|null,
//     cells: [Cell|null] (28, in wiki order), overflow: [Cell],
//     lines: [{ ref: RefView|null, clsText, need, have, status, reason, heldAs: RefView|null }],
//     runePouch: { runes: [{ ref: RefView, qty: int|null, need, have }], pouchFound: 'rune'|'divine'|false|null, reason } | null,
//     notFound: [{ ref: RefView|null, clsText, raw, need, price: number|null, tradeable: boolean|null, inPouch: boolean }],
//     risk: { total: number, notes: [Reason] } | null,
//     trip?: { lines: [Reason], added: [{ ref: RefView, n, what }] }
//   }
//   trip: what the full trip (trip.js) packed in the 28 and says above the grid, in bank mode where the
//     caller asks for it; the key is left out where it packed and said nothing, and in Recommended.
//   risk: what the inventory carries to the Wilderness (inventoryRisk(), W§7.5): in bank mode for a
//     call whose risk profile has the switch on, with prices and the death table; null otherwise,
//     and while the inventory is not annotated. It is about what "From my bank" draws: every cell
//     the bank fills, as the item it is drawn as. A special-attack weapon the rule left in the
//     bank is not in `special`, so it is no line of its own; a cell that names it keeps
//     INV_SWITCH, and the notes say what it costs to lose.
//   Cell { raw, ref: RefView|null, cls, clsText, qty, noted, need, have, status, chosen: RefView|null, reason, warning, held, heldAs: RefView|null,
//          standIn: { kind, variantId, slot, cls, ownedId } | null,
//          switchOf: { cls, part, variantId, variantLabel, ownedId } | null }
//   status: 'owned' | 'partial' | 'otherDose' | 'substitute' | 'placeholder' | 'missing' | 'unresolved', and 'switch' for a
//     switch GearScape adds to the grid of "Void with switches" (`switches` below). In bank mode also
//     'covered', a gear switch whose job an item in use does (coveredBy), drawn empty; and 'spare', a
//     slot of the 28 with nothing of its own to hold, which holds one more to heal with (chosen): food,
//     or a Saradomin brew where the wiki packs brews and no food. Its reason says why it was free.
//   coveredBy: { ownedId, wikiName, by: 'worn'|'grid' } of a covered job, the item that does it; null
//   standIn: for a gear-switch cell of which nothing is found, in bank mode with a role book, what
//     the bank carries in its place (takeOver() of takeover.js): status 'substitute', chosen the held
//     copy, the reason INV_SWITCH_ROLE and, where it fires other ammunition than the wiki's item, the
//     warning INV_SWITCH_AMMO. Also for a cell whose item the setup wears with every held copy, where
//     the inventory packs the style the setup wears (three pieces of it or more): the gear of another
//     style of the page in its place, of the kind swap, with INV_SWITCH_SWAP. null for every other
//     cell. The groups of a weapon are judged first, then the others, each in wiki order, so an
//     ammunition cell reads the weapons the grid holds. In use are what the setup wears (a stack it
//     wears with every held copy: its ammunition, a thrown weapon held more than once), for a gear
//     role what it carries, every id an item cell of the grid names, and the stand-ins chosen before,
//     each as often as a copy is held.
//   held: how much of this cell the synced bank fills (0 to its stack, else 0 or 1); null while
//     the inventory is not annotated. What is held is handed out once over the inventory: to the
//     cells of the wiki's own items first (the item under the wiki's very name before its other
//     versions), then to the placeholders, then to what stands in, each in the order of the wiki,
//     so two cells never draw on one item. In bank mode a cell of a consumable that gets none takes
//     the next of its class there is any left of (INV_SUB_SHORT, or INV_PLACEHOLDER for a
//     placeholder), and a slot still empty what heals (INV_SPARE); such a cell says so for itself,
//     not for its group. "From my bank" draws only the cells it fills (amendment 10.6).
//   heldAs: for a filled cell of the wiki's own item ('owned', 'partial', 'otherDose'), the item
//     the bank fills it with where that is not the item under the wiki's name: another dose,
//     another version, the other rune pouch. "From my bank" draws the cell as it, so the grid
//     shows only what the bank holds; Recommended draws the wiki's item. null otherwise. A line
//     carries the same for its group of cells.
// Cells that name the same item are one group and share need, have, status and reason. `lines`
// has one line per group in order of first appearance, then one per item that fills a cell its group
// left empty, and why (fills: true, with no need and no have), then one per found special-attack weapon
// that no cell names, nor stands in for (a cell's chosen is that weapon). A stand-in keeps the
// line of its group, which "From my bank" names by the item that stands in. `have` is null for
// what could not be matched to an item. With annotated false no cell has a need, a have, a
// status or a reason, and lines is empty.
// `notFound` is what "From my bank" draws in place of the cells it leaves empty (amendment
// 10.6): one entry per group of which nothing was found (a cell `missing` or `unresolved`, a
// placeholder no member of its class was found for, a group of which the bank fills no cell
// because what was found went to cells before it, a group a stand-in fills: the wiki's item was
// not found; never one the setup wears), in order of first appearance, then the runes of the pouch of which nothing was
// found. `price` and `tradeable` are those of the item (tradeOf of context.js), null for a
// placeholder and for what could not be matched; a price that is not known is null, never 0.
// Empty while the inventory is not annotated: nothing was looked for then.
//
// trip: false for no full trip (trip.js); true to pack it in bank mode, for call's own setup; or
// { required, style } for a grid below a setup, annotated as one of no variant: required is what
// requiredFor() answered for it, style the combat class of the setup on screen.
//
// switches: the grid of a "Void with switches" tab (the set alternative plan, D25, D26 and its
// 5.4), in bank mode: { cells: [SwitchCell] (voidSwitches() of switches.js), worn: [itemId] (the
// ownedIds of what the tab wears) }; null for every other inventory.
//   - A wiki item cell whose item the tab wears with every held copy (as many of its ids worn as
//     are held) is dropped: it stands in no cell, no line and not in notFound.
//   - The added switches stand first and the wiki's cells follow in wiki order, laid out in 28 by
//     layoutSwitches() of switches.js: where they do not fit, the wiki's empty slots, then the
//     cells drawn empty (their group not found), then the later copies of an item, then the cells
//     of consumables go below the grid, and then the last switches.
//   - An added switch is judged before every wiki cell: status 'switch', need its qty, have what
//     is held of its copy, held its qty (the plan took a held copy), the reason INV_SWITCH_STYLE,
//     and Cell.switchOf { cls, part, variantId, variantLabel, ownedId }. It takes its copy before
//     the wiki's own items do (pass 0), and no stand-in takes it. Its line stands before those of
//     the wiki's groups.
//   - The result gains switches (how many were added), pushed (the wiki cells below the grid),
//     switchesOver (the switches below it) and dropped ([{ where: 'cells'|'overflow', at, raw }],
//     the place of each dropped cell in the wiki's grid). No other inventory has these keys.
// Every Cell carries switchOf, null but for an added switch.
//
// A skilling setup from the bank (roles.skill, the SkillRules of skilling/place.js; the stage 3b part 2
// plan, 4.2 and 4.3): the cells of its tools are said by skilling/cells.js before every other rule. A
// tool the setup wears covers the cell of its kind, held or not; another held tool the levels allow
// stands in (a standIn of the kind 'tool', whose slot and cls are null for an item that is no
// equipment), and a hand tool for another of its kind in a plain cell too. The tool the setup carries
// because it cannot wield it is packed with TOOL_CARRY: in the cell of its kind, else in the first empty
// slot of the 28 (a cell whose raw is null), else below them.
// A grid GearScape packs itself (skilling/pack.js) is filled before all of that: in bank mode with what the
// bank holds for each of its cells, so that none of them is ever missing; a found one says what it is
// packed for.
export function annotateInventory(given, ctx, call, { mode = 'bank', special = [], carried = special, roles = null, switches = null, trip = false } = {}) {
  const { index, ownership } = ctx;
  const why = silenceOf(ctx);
  const grid = gridOf(given, ctx, call, mode, roles);
  const classIndex = classesOf(ctx);
  const annotated = why === null;
  const bankMode = mode === 'bank';
  // The switches of a "Void with switches" grid, and the cells the tab wears.
  const laying = bankMode && isObject(switches);
  const added = laying ? listOf(switches.cells).filter(isAdded) : [];
  const wornOf = laying ? wornCell(switches.worn) : () => false;

  const cellView = (cell, verdict = null, held = null, heldAs = null) => ({
    raw: cell.raw,
    ref: cell.ref ? refView(index, cell.ref) : null,
    cls: cell.cls ?? null,
    clsText: cell.kind === 'class' ? placeholderText(cell, classIndex) : null,
    // A slot that holds more to heal with, or the ammunition of a stand-in, is drawn without the stack the
    // wiki packs there.
    qty: verdict?.status === 'spare' || isAmmoOf(verdict) ? null : cell.qty,
    noted: verdict?.status === 'spare' || isAmmoOf(verdict) ? false : cell.noted,
    need: verdict?.need ?? null,
    have: verdict?.have ?? null,
    status: verdict?.status ?? null,
    chosen: verdict?.chosen ?? null,
    reason: verdict?.reason ?? null,
    warning: verdict?.warning ?? null,
    held,
    heldAs,
    standIn: verdict?.standIn ?? null,
    coveredBy: verdict?.coveredBy ?? null,
    switchOf: isAdded(cell) ? { ...cell.switchOf } : null,
  });

  // What the wiki puts in the pouch is a fact of the wiki, and is said whatever is known.
  const pouch = grid.runePouch;
  const heldOf = (page) => ownership.total(index.idsOfPage(page));
  const runePouch = !pouch || pouch.runes.length === 0 ? null : {
    runes: pouch.runes.map((rune) => ({
      ref: refView(index, rune.ref),
      // The amount the wiki gives, null where it gives none; one is then the need.
      qty: rune.qty ?? null,
      need: rune.qty ?? 1,
      have: annotated && rune.ref.kind !== 'text' ? ownership.total(rune.ref.exactIds) : null,
    })),
    pouchFound: !annotated ? null : heldOf(DIVINE_RUNE_POUCH) > 0 ? 'divine' : heldOf(RUNE_POUCH) > 0 ? 'rune' : false,
    reason: reason('INV_RUNES', { runes: pouch.runes.map((rune) => rune.wikiName) }),
  };
  // The cells as they stand: the wiki's, or those of a switches grid (laid out below, once what is
  // said of each wiki cell is known).
  let layout = { cells: grid.cells, overflow: grid.overflow };
  const result = (cells, overflow, lines, notFound, risk = null, packed = null) => ({
    label: grid.label,
    source: grid.source === 'gearscape' ? 'gearscape' : 'wiki',
    orient: grid.orient === 'h' ? 'h' : 'v',
    annotated,
    why,
    cells,
    overflow,
    lines,
    runePouch,
    notFound,
    risk,
    ...(laying ? { switches: layout.switches, pushed: layout.pushed, switchesOver: layout.switchesOver, dropped: layout.dropped } : {}),
    // Only where the full trip packed or said something: every other inventory is as it was before it.
    ...(isObject(packed?.trip) ? { trip: packed.trip } : {}),
  });
  const layOut = (drawnEmpty) => layoutSwitches(added, grid.cells, grid.overflow, { worn: wornOf, drawnEmpty, repeated: groupKey, consumable: consumableCell(ctx) });

  if (!annotated) {
    const bare = (cell) => (cell === null ? null : cellView(cell));
    if (laying) layout = layOut(() => false);
    return result(layout.cells.map(bare), layout.overflow.map(bare), [], []);
  }

  // What is said of one group of cells; `need` is added where the groups are counted.
  const said = (status, have, because, more = {}) => ({ have, status, chosen: null, reason: because, warning: null, ...more });
  const unresolved = (cell) => said('unresolved', null, reason('INV_UNRESOLVED', { raw: cell.raw }));
  const memberView = (found) => memberRef(index, found);
  // The held id of a list that is held most, the earlier one of two.
  const heldMost = (ids) => ids.reduce((best, id) => (ownership.qty(id) > ownership.qty(best) ? id : best));

  // What a cell that is drawn from the bank draws on (see `fill` below): the ids of one item,
  // or, for a member of a class that is two pages used together, the ids of each page.
  const sourceOf = (ids) => ({ pages: [ids], all: false });
  // The best item of a class of which there is any left, in the order of the class, then of the
  // classes the table lets stand in for it. count(id): how many of an id there are to take. room: how
  // many cells there are for it, which two potions used together need two of.
  // → { name, page, id, have, clsText, warn, source } | null
  function nextOf(classId, count, room = 1) {
    const among = (id, onlyIds, warn) => {
      for (const member of classIndex.standIns(id)) {
        if (member.all && room < member.pages.length) continue;
        if (Array.isArray(onlyIds) && !member.ids.every((each) => onlyIds.includes(each))) continue;
        const source = member.all ? { pages: member.pages.map((page) => index.idsOfPage(page)), all: true } : sourceOf(member.ids);
        const have = Math.min(...source.pages.map((ids) => ids.reduce((sum, each) => sum + count(each), 0)));
        if (have > 0) return { name: member.pages.join(' with '), page: member.pages[0], id: member.ids[0], have, clsText: classIndex.noun(id), warn, source };
      }
      return null;
    };
    const own = among(classId, null, null);
    if (own !== null) return own;
    for (const fallback of classIndex.fallbacks(classId)) {
      const other = among(fallback.to, fallback.onlyIds, fallback.warn);
      if (other !== null) return other;
    }
    return null;
  }

  // The first of the items a {{MinPrice}} lists that is found, in the order they are written.
  function firstListed(names) {
    for (const name of names) {
      const ref = resolveName(index, ctx.groups, name, null);
      const have = ref.kind === 'text' ? 0 : ownership.total(ref.itemIds);
      if (have > 0) return { name: ref.wikiName, page: ref.wikiName, id: ref.displayId, have, source: sourceOf(ref.itemIds) };
    }
    return null;
  }

  function placeholder(cell, need) {
    const clsText = placeholderText(cell, classIndex);
    if (clsText === null) return unresolved(cell);
    const job = jobOfCell(cell, ctx);
    const found = (cell.cls === null ? firstListed(cell.clsNames) : null) ?? (job === null ? null : nextOf(job, ownership.qty, need));
    if (!found) return said('placeholder', 0, reason('INV_PLACEHOLDER_NONE', { clsText }));
    return said('placeholder', found.have, reason('INV_PLACEHOLDER', { clsText, chosen: found.name }), { chosen: memberView(found), source: found.source });
  }

  // Switches from the bank (the set alternative plan, 5.1): the role book of the setup on screen,
  // in bank mode alone; what every stand-in of the grid is judged against; and the stand-ins
  // chosen so far, whose weapons join those the grid holds.
  const book = bankMode ? roles : null;
  // The wiki's cells, but those a switches tab wears (they are dropped), and the switches added.
  const all = [...grid.cells, ...grid.overflow].filter((cell) => cell !== null && !wornOf(cell));
  const against = book === null ? null : switchesOf([...added, ...all], ctx, book);
  const stood = [];
  // The tools of a skilling setup, before every other rule (skilling/cells.js).
  const toolOf = toolCellsOf(book?.skill, ctx, call, { worn: book?.worn, cells: all });

  // A copy without its charges is packed where the bank has no better one, and says so.
  const notCharged = (id) => reason('VARIANT_UNCHARGED', { item: index.nameOf(id), version: index.equipmentRow(id)?.version || 'uncharged' });
  // A weapon of which the bank holds nothing it fires is packed, and says so; null for any other item.
  const noAmmo = (id) => (index.equipmentFor(id)?.slot !== 'weapon' || lacksOf(ctx, id) !== 'ammo' ? null
    : reason('INV_SWITCH_NO_AMMO', { chosen: index.nameOf(id), fires: weaponFacts(index.equipmentFor(id)).takes }));
  const useFor = (role) => useOf(role, book, against, stood);
  // A stand-in as a verdict: it is taken from here on, and a weapon fires the stand-ins after it.
  function stoodIn(name, stand, because, have = 0) {
    stood.push(stand.ownedId);
    if (index.equipmentFor(stand.ownedId)?.slot === 'weapon') against.weapons.push(stand.ownedId);
    const chosen = stand.ref.wikiName;
    const warning = stand.lacks === 'charges' ? notCharged(stand.ownedId)
      : stand.lacks === 'ammo' ? reason('INV_SWITCH_NO_AMMO', { chosen, fires: weaponFacts(index.equipmentFor(stand.ownedId)).takes })
        : stand.ammo === null ? null : reason('INV_SWITCH_AMMO', { chosen, wikiItem: name, fires: stand.ammo.standIn, wikiFires: stand.ammo.wiki });
    return said('substitute', have, because, {
      chosen: { ...stand.ref },
      warning,
      source: sourceOf([stand.ownedId]),
      standIn: { kind: stand.kind, variantId: stand.variantId, slot: stand.slot, cls: stand.cls, ownedId: stand.ownedId },
    });
  }
  // What the bank puts in the place of a gear switch of which nothing is found: the item that stands
  // in, or that the job is done by an item in use; null where the bank has nothing for it.
  function takenOver(ref, role) {
    const name = ref.wikiName;
    const answer = takeOver(ctx, call, ref, role, useFor(role), { weapons: against.weapons, carried: book.carried });
    if (answer === null) return null;
    if (answer.covered) return coveredSaid(name, answer.covered, 0);
    const { stand } = answer;
    const { kind } = stand;
    if (kind === 'job') return stoodIn(name, stand, reason('INV_SWITCH_JOB', { wikiItem: name, chosen: stand.ref.wikiName }));
    const gear = ['special', 'carried', 'anySpecial'].includes(kind) ? {} : { slot: stand.slot, cls: itemClass(index.equipmentFor(ref.displayId)) };
    const variant = stand.variantLabel === null ? {} : { variant: stand.variantLabel };
    return stoodIn(name, stand, reason('INV_SWITCH_ROLE', { wikiItem: name, chosen: stand.ref.wikiName, kind, ...gear, ...variant }));
  }
  // The verdict of a gear switch whose job an item in use does: worn by the setup, or packed already.
  // have: what is held of the wiki's item itself, which the setup then wears.
  const coveredSaid = (name, { ref, by, ownedId }, have) => said('covered', have, reason('INV_COVERED', { wikiItem: name, by: ref.wikiName, how: by }), {
    coveredBy: { ownedId, wikiName: ref.wikiName, by },
  });
  // The held copy of a gear switch that the setup on screen wears; null otherwise. A second copy of it
  // is not packed.
  const wornCopy = (ref) => (book === null ? null : book.worn.find((id) => ref.itemIds.includes(id)) ?? null);

  // The cell of a tool in a skilling setup; null for any other cell.
  function toolSaid(ref, need) {
    const name = ref.wikiName;
    const answer = toolOf === null ? null : toolOf(ref);
    if (answer === null) return null;
    const family = ownership.total(ref.itemIds);
    const { own = false, stand = null, covered = null } = answer;
    if (covered !== null) return coveredSaid(name, { ref: heldView(index, covered), by: answer.by, ownedId: covered }, family);
    if (stand !== null) {
      const row = index.equipmentFor(stand);
      const view = heldView(index, stand);
      const because = answer.reason ?? reason('INV_SWITCH_JOB', { wikiItem: name, chosen: view.wikiName });
      return stoodIn(name, { ownedId: stand, ref: view, kind: 'tool', variantId: null, slot: row?.slot ?? null, cls: itemClass(row), ammo: null, lacks: null }, because, family);
    }
    if (!own && answer.missing !== null) return said('missing', family, answer.missing);
    if (!own) return said('missing', 0, isSwitch(ref, index) ? reason('INV_SWITCH_MISSING', { item: name }) : reason('INV_MISSING', { item: name, price: midPrice(ctx.prices?.[namedId(ref)]) }));
    if (answer.reason !== null) return said('owned', family, answer.reason);
    return family < need ? said('partial', family, reason('INV_PARTIAL', { have: family, need })) : said('owned', family, isSwitch(ref, index) ? reason('INV_SWITCH') : reason('INV_WIKI', { have: family, need }));
  }

  // One group of item cells, by the first rule of amendment 10.2 and 10.3 that applies. role: the
  // role of a gear switch of which nothing is found (switches.js), null for any other.
  function item(ref, need, role = null) {
    const name = ref.wikiName;
    const tool = toolSaid(ref, need);
    if (tool !== null) return tool;
    // The item under the very name the wiki uses, and every version of it.
    const exact = ownership.total(ref.exactIds);
    const family = ownership.total(ref.itemIds);

    // Equipment in an inventory is a gear switch or a special-attack weapon. In bank mode one the
    // bank lacks is taken over by the bank's best item for its job, never by a consumable; and one
    // the setup wears is on the doll, not in the inventory as well.
    if (isSwitch(ref, index)) {
      const worn = wornCopy(ref);
      if (worn !== null) return coveredSaid(name, { ref: { wikiName: name }, by: 'worn', ownedId: worn }, family);
      if (family >= need) {
        const found = bankMode ? ownership.find(ref) : null;
        // What the bank holds better for the job is packed in its place, or does the job where the setup wears it.
        const better = book === null || found === null ? null : packedInstead(ctx, call, { ref, ownedId: found.ownedId, need, book, use: useFor(null), named: against.named, label: grid.label });
        if (better?.stand) return stoodIn(name, better.stand, better.because, family);
        if (better?.covered) return coveredSaid(name, better.covered, family);
        const warning = found === null ? null : found.cls === 'uncharged' ? notCharged(found.ownedId) : noAmmo(found.ownedId);
        return said('owned', family, reason('INV_SWITCH'), warning === null ? {} : { warning });
      }
      if (family > 0) return said('partial', family, reason('INV_PARTIAL', { have: family, need }));
      const over = book === null ? null : takenOver(ref, role);
      if (over !== null) return over;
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

    // Other goods of the skill that is trained: bones for the bones the wiki packs.
    const goods = bankMode ? goodsOf(call, name) : null;
    const other = bestOf(goods, index, ownership.total);
    if (other !== null) {
      return said('substitute', 0, reason('SKILL_GOODS', { wikiItem: name, chosen: other.item, noun: goods.noun }), {
        chosen: memberRef(index, { page: other.item, id: other.ids[0] }), source: sourceOf(other.ids),
      });
    }

    // Another item of its class; else one of a class the table lets stand in for it.
    const job = bankMode ? jobOfCell({ kind: 'item', ref }, ctx) : null;
    const stand = job === null ? null : nextOf(job, ownership.qty, need);
    if (stand && isText(stand.clsText)) {
      const swapped = reason('INV_SUB_CLASS', { wikiItem: name, chosen: stand.name, clsText: stand.clsText });
      const warning = stand.warn === null ? null : reason(stand.warn, { chosen: stand.name });
      return said('substitute', 0, swapped, { chosen: memberView(stand), warning, source: stand.source });
    }
    return said('missing', 0, reason('INV_MISSING', { item: name, price: midPrice(ctx.prices?.[namedId(ref)]) }));
  }

  // An inventory that packs the switches of the style the setup on screen wears is written for a
  // player who starts in another style: what the setup wears of it gives its slots to the other
  // style's gear, from what the page's setup of that style wears from the bank (takeover.js).
  function carryOtherStyle(all) {
    const rowOf = (group) => (group.cell.kind === 'item' ? index.equipmentFor(group.cell.ref.displayId) : null);
    const isPiece = (row) => isObject(row) && row.slot !== 'weapon' && row.slot !== 'ammo';
    const cls = book.worn.map((id) => index.equipmentFor(id)).filter((row) => row?.slot === 'weapon').map(itemClass)[0] ?? null;
    const given = all.filter((group) => group.verdict.status === 'covered' && group.verdict.coveredBy.by === 'worn' && isObject(rowOf(group)));
    if (cls === null || given.filter((group) => isPiece(rowOf(group)) && itemClass(rowOf(group)) === cls).length < MIN_PACKED_PIECES) return;
    const packed = {};
    for (const row of all.map(rowOf).filter(isPiece)) packed[itemClass(row)] = (packed[itemClass(row)] ?? 0) + 1;
    const table = otherStyle(ctx, call, cls, packed);
    if (table === null) return;

    // The id a group brings, where it brings one, and whether one of them does the job already.
    const brings = (group) => (group.verdict.status === 'substitute' ? group.verdict.standIn?.ownedId
      : OWN_FOUND.includes(group.verdict.status) && isObject(rowOf(group)) ? ownership.find(group.cell.ref)?.ownedId : null) ?? null;
    const done = (slot) => all.some((group) => {
      const row = index.equipmentFor(brings(group));
      return row?.slot === slot && itemClass(row) === table.combatClass;
    });
    const carry = (group, slot) => {
      const worn = done(slot) ? null : swapFor(ctx, call, table, slot, useFor(null));
      // That setup may keep an item for more than one style at once; the switch is for one (betterSwitch.js).
      const better = swapInstead(ctx, call, { table, stand: worn, use: useFor(null), label: grid.label });
      const stand = better?.stand ?? worn;
      if (stand === null) return null;
      const { wikiName } = group.cell.ref;
      const because = reason('INV_SWITCH_SWAP', { worn: group.verdict.coveredBy.wikiName, chosen: stand.ref.wikiName, slot, style: table.combatClass, variant: table.label, ...(better?.said ?? {}) });
      group.verdict = { need: group.need, ...stoodIn(wikiName, stand, because, group.verdict.have) };
      return stand;
    };
    let weapon = null;
    for (const first of [true, false]) {
      for (const group of given.filter((each) => (rowOf(each).slot === 'weapon') === first)) weapon = carry(group, rowOf(group).slot) ?? weapon;
      weapon = first ? weapon : null;
      if (!first || weapon === null || index.equipmentFor(weapon.ownedId)?.isTwoHanded === true) continue;
      // A weapon of one hand brings its shield, in a slot another item in use leaves.
      const left = all.filter((group) => group.verdict.status === 'covered' && (group.verdict.coveredBy.by !== 'worn' || rowOf(group)?.slot === 'weapon'))[0];
      if (left) carry(left, 'shield');
    }
  }

  const judge = (cell, need, role) => {
    if (cell.kind === 'class') return placeholder(cell, need);
    // What GearScape packs is for its own job (skilling/pack.js), though it can be worn: no gear in use does it.
    if (isLackingKit(cell, ctx)) return said('missing', 0, reason('INV_MISSING', { item: cell.ref.wikiName }));
    return cell.kind === 'item' ? item(cell.ref, need, role) : unresolved(cell);
  };

  const groups = new Map();
  for (const cell of all) {
    const key = groupKey(cell);
    if (!groups.has(key)) groups.set(key, { cell, need: 0 });
    // A stack needs its amount, any other cell one.
    groups.get(key).need += cell.qty ?? 1;
  }
  // The groups of a weapon first, then the others, each in wiki order: the role of a gear switch of
  // which nothing is found, where a role book is at hand.
  const roleOf = (cell) => (book === null || cell.kind !== 'item' || !isSwitch(cell.ref, index) || ownership.total(cell.ref.itemIds) > 0 ? null : jobRole(index, cell.ref, book.roleOf(cell.ref)));
  const judged = [...groups.values()].map((group) => ({ group, role: roleOf(group.cell) }));
  for (const first of [true, false]) {
    for (const { group, role } of judged.filter((entry) => (isWeaponRole(entry.role) || isWeaponCell(entry.group.cell, index)) === first)) {
      group.verdict = { need: group.need, ...judge(group.cell, group.need, role) };
    }
  }
  if (book !== null) carryOtherStyle([...groups.values()]);
  // What GearScape packs says what it is packed for, where it is found.
  for (const { cell, verdict } of groups.values()) {
    if (cell.why !== undefined && OWN_FOUND.includes(verdict.status)) verdict.reason = reason(cell.why.code, cell.why.params, cell.why.sourceUrl);
  }
  for (const group of groups.values()) {
    // The wiki's own item draws on every version of it (for a pouch also the other pouch), the
    // item under the very name the wiki uses first.
    if (OWN_FOUND.includes(group.verdict.status)) group.verdict.source = sourceOf(exactFirst(group.cell, ctx));
  }

  // The switches a switches tab adds (D25, D28), each its own group: what it holds of its copy, the
  // switch of its class it is, and for ammunition and a shield the weapon switch they go with.
  const switchVerdicts = new Map(added.map((cell) => {
    const { cls, part, variantLabel, ownedId } = cell.switchOf;
    const weapon = part === 'weapon' ? null : added.find((other) => other.switchOf.cls === cls && other.switchOf.part === 'weapon')?.ref.wikiName;
    const because = reason('INV_SWITCH_STYLE', { item: cell.ref.wikiName, part, style: cls, variant: variantLabel, ...(weapon ? { weapon } : {}) });
    return [cell, { need: cell.qty, ...said('switch', ownership.qty(ownedId), because), source: sourceOf([ownedId]) }];
  }));
  const verdictOf = (cell) => (isAdded(cell) ? switchVerdicts.get(cell) : groups.get(groupKey(cell)).verdict);
  // The cells as they stand, a switches grid laid out in its 28 (D26): a cell is drawn empty where
  // nothing of its group was found.
  if (laying) layout = layOut((cell) => emptySaid(groups.get(groupKey(cell)).verdict));

  // What the synced bank fills of each cell: what is held is handed out once over the whole
  // inventory, first to the cells of the wiki's own items, then to the placeholders, then to
  // what stands in, each in the order of the wiki (the 28, then past them). A cell takes from
  // the ids of what it is drawn as, as much as it holds (its stack, else one); a member of a
  // class that is two pages used together takes as many of each.
  const left = new Map();
  const leftOf = (id) => (left.has(id) ? left.get(id) : ownership.qty(id));
  const leftIn = (ids) => [...new Set(ids)].reduce((sum, id) => sum + leftOf(id), 0);
  // taken: id → how many of it the cell took, added to.
  function takeFrom(ids, amount, taken) {
    let got = 0;
    for (const id of new Set(ids)) {
      const n = Math.min(leftOf(id), amount - got);
      if (n > 0) {
        left.set(id, leftOf(id) - n);
        got += n;
        taken.set(id, (taken.get(id) ?? 0) + n);
      }
      if (got >= amount) break;
    }
  }
  // Pages used together fill the cells by turns, the one a cell has had least of first.
  // → { n, taken }: how much of the cell is filled, and from which ids.
  function fill(source, amount) {
    const taken = new Map();
    if (!isObject(source)) return { n: 0, taken };
    const pool = source.all ? turnOf(source) : source.pages.flat();
    takeFrom(pool, amount, taken);
    return { n: [...taken.values()].reduce((sum, n) => sum + n, 0), taken };
  }
  const turns = new Map();
  function turnOf(source) {
    const had = turns.get(source) ?? source.pages.map(() => 0);
    const open = source.pages.map((ids, i) => ({ ids, i })).filter(({ ids }) => leftIn(ids) > 0).sort((a, b) => had[a.i] - had[b.i] || a.i - b.i)[0];
    if (open === undefined) return [];
    turns.set(source, had.map((n, i) => (i === open.i ? n + 1 : n)));
    return open.ids;
  }
  // An added switch takes its copy first of all (pass -1).
  const passOf = (verdict) => (verdict.status === 'switch' ? -1 : OWN_FOUND.includes(verdict.status) ? 0 : verdict.status === 'placeholder' ? 1 : verdict.status === 'substitute' ? 2 : null);
  const placed = [...layout.cells.map((cell, i) => ['cells', i, cell]), ...layout.overflow.map((cell, i) => ['overflow', i, cell])].filter(([, , cell]) => cell !== null);
  const filled = { cells: new Map(), overflow: new Map() };
  for (const pass of [-1, 0, 1, 2]) {
    for (const [where, i, cell] of placed) {
      const verdict = verdictOf(cell);
      if (passOf(verdict) === pass) filled[where].set(i, fill(verdict.source, cell.qty ?? 1));
    }
  }
  // Where the bank runs out of the wiki's food or potion, or of what stood in for it, the next of the
  // same class fills the cells that are left (bank mode), each said for itself.
  const ownSaid = { cells: new Map(), overflow: new Map() };
  const isEmpty = ([where, i, cell]) => !isAdded(cell) && !((filled[where].get(i)?.n ?? 0) > 0);
  for (const [where, i, cell] of bankMode ? placed.filter(isEmpty) : []) {
    const { need, have, warning } = groups.get(groupKey(cell)).verdict;
    // Of the goods of the skill a place trains the best that is left, in the order of the table.
    const goods = cell.kind === 'item' ? goodsOf(call, cell.ref.wikiName) : null;
    const other = bestOf(goods, index, leftIn);
    if (other !== null) {
      filled[where].set(i, fill(sourceOf(other.ids), cell.qty ?? 1));
      const why = reason('SKILL_GOODS', { wikiItem: cell.ref.wikiName, chosen: other.item, noun: goods.noun, left: true, ...(have > 0 ? { have, need } : {}) });
      ownSaid[where].set(i, { need, ...said('substitute', have ?? 0, why, { chosen: memberRef(index, { page: other.item, id: other.ids[0] }) }) });
      continue;
    }
    const job = jobOfCell(cell, ctx);
    const next = job === null ? null : nextOf(job, leftOf);
    if (next === null || !isText(next.clsText)) continue;
    const got = fill(next.source, cell.qty ?? 1);
    filled[where].set(i, got);
    const clsText = cell.kind === 'class' ? placeholderText(cell, classIndex) : null;
    ownSaid[where].set(i, {
      need,
      ...(clsText !== null ? said('placeholder', next.have, reason('INV_PLACEHOLDER', { clsText, chosen: next.name }), { chosen: memberView(next) })
        : said('substitute', have ?? 0, reason('INV_SUB_SHORT', { wikiItem: cell.ref.wikiName, chosen: next.name, clsText: next.clsText, ...(have > 0 ? { have, need } : {}) }), {
          chosen: memberView(next),
          warning: next.warn === null ? warning ?? null : reason(next.warn, { chosen: next.name }),
        })),
    });
  }
  for (const [where, i, cell] of placed) {
    if (isAdded(cell)) continue;
    const group = groups.get(groupKey(cell));
    const got = filled[where].get(i);
    group.filled = (group.filled ?? 0) + (got?.n ?? 0);
    group.taken ??= new Map();
    if (!ownSaid[where].has(i)) for (const [id, n] of got?.taken ?? []) group.taken.set(id, (group.taken.get(id) ?? 0) + n);
  }
  // The job of a cell whose slot something else takes: done by an item in use, its own stand-in among them.
  const doneBy = ({ coveredBy: covering = null, standIn = null, chosen }) => covering ?? (standIn === null ? null : { ownedId: standIn.ownedId, wikiName: chosen.wikiName, by: 'grid' });
  // A weapon that stands in brings what it fires, where nothing it fires is worn or packed: in the slot
  // of the wiki's ammunition where that stands empty, else in the first empty one. Where none is, the
  // weapon says what to bring.
  const isFree = ([where, i, cell]) => isEmpty([where, i, cell]) && !ownSaid[where].has(i);
  const firedIds = () => [...(book?.worn ?? []), ...added.map((cell) => cell.switchOf.ownedId), ...placed.flatMap(([where, i]) => [...(filled[where].get(i)?.taken.keys() ?? [])])]
    .filter((id) => index.equipmentFor(id)?.slot === 'ammo');
  for (const group of [...groups.values()].filter(({ verdict }) => verdict.standIn?.slot === 'weapon' && verdict.warning?.code !== 'INV_SWITCH_NO_AMMO')) {
    const { ownedId, variantId } = group.verdict.standIn;
    const weaponRow = index.equipmentFor(ownedId);
    const { takes } = weaponFacts(weaponRow);
    if (takes === null) continue;
    const toBring = group.verdict.warning === null || group.verdict.warning.code === 'INV_SWITCH_AMMO';
    const say = (warning) => {
      if (toBring) group.verdict = { ...group.verdict, warning };
    };
    if (firedIds().some((id) => ammoFits(index.equipmentFor(id), weaponRow))) {
      say(null);
      continue;
    }
    const ammo = ammoFor(ctx, call, ownedId, { variantId, left: leftOf });
    if (ammo === null) continue;
    const free = call?.activity?.skilling === true ? [] : placed.filter((entry) => entry[0] === 'cells' && isFree(entry));
    const slot = free.find(([, , cell]) => cell.kind === 'item' && index.equipmentFor(cell.ref.displayId)?.slot === 'ammo') ?? free[0] ?? null;
    if (slot === null) {
      const wikiFires = weaponFacts(index.equipmentFor(group.cell.ref.displayId)).takes;
      say(reason('INV_SWITCH_AMMO', { chosen: group.verdict.chosen.wikiName, wikiItem: group.cell.ref.wikiName, fires: takes, ...(wikiFires === null ? {} : { wikiFires }) }));
      continue;
    }
    const [where, i, cell] = slot;
    const { need, have, ...rest } = groups.get(groupKey(cell)).verdict;
    const chosen = heldView(index, ammo);
    filled[where].set(i, fill(sourceOf([ammo]), 1));
    ownSaid[where].set(i, {
      need,
      ...said('substitute', have, reason('INV_SWITCH_FIRES', { weapon: group.verdict.chosen.wikiName, chosen: chosen.wikiName }), {
        chosen,
        standIn: { kind: 'ammo', variantId: null, slot: 'ammo', cls: itemClass(index.equipmentFor(ammo)), ownedId: ammo },
        coveredBy: doneBy(rest),
      }),
    });
    say(null);
  }
  // What is still empty holds more to heal with: the job of the cell is done by an item in use, or the
  // bank has nothing for it. Only in the 28; past them nothing is added. takesSpare() says which
  // activities leave such a slot free, and a fight that packs the full trip leaves it to the trip.
  const brews = healsByBrew(all, ctx) ? index.idsOfPage(BREW) : [];
  const spareOf = () => (leftIn(brews) > 0 ? { name: BREW, page: BREW, id: brews[0], have: leftIn(brews), source: sourceOf(brews) } : nextOf(FOOD, leftOf));
  const tripTakes = trip !== false && !laying && tripKind(call) !== null;
  for (const [where, i, cell] of bankMode && !tripTakes ? placed.filter((entry) => isEmpty(entry) && takesSpare(call, entry[2], ctx)) : []) {
    const next = where === 'cells' ? spareOf() : null;
    if (next === null) continue;
    const { status, need, have, ...rest } = groups.get(groupKey(cell)).verdict;
    // A later cell of an item that another stands in for: its one copy is packed before it.
    const coveredBy = doneBy(rest);
    const wikiItem = cell.ref?.wikiName ?? placeholderText(cell, classIndex) ?? cell.raw;
    const why = coveredBy !== null ? { why: coveredBy.by, by: coveredBy.wikiName } : have > 0 ? { why: 'short', have, need } : { why: status === 'unresolved' ? 'unmatched' : 'none' };
    filled[where].set(i, fill(next.source, 1));
    ownSaid[where].set(i, { need, ...said('spare', have, reason('INV_SPARE', { wikiItem, chosen: next.name, ...why }), { chosen: memberView(next), coveredBy }) });
  }
  // The item the bank fills a cell (or the cells of a group) of the wiki's own item with, where
  // none of what it took is the item under the name the wiki uses: another dose, another version
  // or the other pouch (amendment 10.6: "From my bank" draws what the bank holds). Of several,
  // the one it took most of. null where it took the wiki's own item, took nothing, or is no cell
  // of the wiki's own item: a substitute and a placeholder are drawn by `chosen`.
  const heldAsOf = (cell, verdict, taken) => {
    if (!OWN_FOUND.includes(verdict.status) || cell.kind !== 'item' || !(taken?.size > 0)) return null;
    const exact = new Set(listOf(cell.ref.exactIds));
    if ([...taken.keys()].some((id) => exact.has(id))) return null;
    const [id] = [...taken.entries()].reduce((best, entry) => (entry[1] > best[1] ? entry : best));
    return { wikiName: index.nameOf(id), kind: 'item', id, image: index.imageOf(id) };
  };
  // Of two potions used together a cell holds one, and is drawn as it.
  const drawnAs = (verdict, taken) => {
    const pages = verdict.source?.all === true && taken?.size > 0 ? verdict.source.pages : [];
    const [page] = pages.filter((ids) => ids.some((id) => taken.has(id)));
    return page === undefined ? verdict : { ...verdict, chosen: memberRef(index, { page: index.row(page[0])?.page ?? index.nameOf(page[0]), id: page[0] }) };
  };
  const annotate = (where) => (cell, i) => {
    if (cell === null) return null;
    const got = filled[where].get(i);
    const verdict = ownSaid[where].get(i) ?? drawnAs(verdictOf(cell), got?.taken);
    return cellView(cell, verdict, got?.n ?? 0, heldAsOf(cell, verdict, got?.taken));
  };

  const lineOf = (cell, verdict, taken) => {
    const shown = cellView(cell, verdict);
    return { ref: shown.ref, clsText: shown.clsText, need: shown.need, have: shown.have, status: shown.status, reason: shown.reason, heldAs: heldAsOf(cell, verdict, taken) };
  };
  const lines = [
    ...added.map((cell) => lineOf(cell, switchVerdicts.get(cell), null)),
    ...[...groups.values()].map(({ cell, verdict, taken }) => lineOf(cell, verdict, taken)),
  ];
  // One line per item that fills what the groups leave, and why: named by the item itself.
  const fillLines = new Set();
  for (const [where, i] of placed) {
    const own = ownSaid[where].get(i);
    const key = own === undefined ? null : JSON.stringify(own.reason);
    if (key === null || fillLines.has(key)) continue;
    fillLines.add(key);
    lines.push({ ref: own.chosen, clsText: null, need: null, have: null, status: own.status, reason: own.reason, heldAs: null, fills: true });
  }
  // A special-attack weapon is in the grid where a cell names it, or where it stands in for a cell
  // (the cell's chosen is that weapon).
  const standsAs = (verdict, entry) => verdict.status === 'substitute' && isObject(verdict.chosen)
    && (verdict.standIn?.ownedId === entry.ownedId || lower(verdict.chosen.wikiName) === lower(entry.ref.wikiName));
  const inGrid = (entry) => [...added, ...all].some((cell) => cell.kind === 'item'
    && (cell.ref.itemIds.includes(entry.ownedId) || lower(cell.ref.wikiName) === lower(entry.ref.wikiName) || standsAs(verdictOf(cell), entry)));
  for (const entry of bankMode ? listOf(special) : []) {
    if (inGrid(entry)) continue;
    lines.push({ ref: { ...entry.ref }, clsText: null, need: 1, have: ownership.qty(entry.ownedId), status: 'owned', reason: reason('INV_SWITCH'), heldAs: null });
  }

  // What was not found, with what it costs: the groups of cells, then the runes of the pouch.
  const costOf = (ref) => (ref ? tradeOf(ctx, ref) : { price: null, tradeable: null });
  // A group of which the bank fills no cell is not found either: what was found of it, or what
  // would stand in, went to cells the wiki lists before it. Nor is a group a stand-in fills: the
  // wiki's item was not found, and the folded line counts it with its price.
  const notFound = [
    ...[...groups.values()].filter(({ verdict, filled: some }) => !isWornOf(verdict) && (notFoundSaid(verdict) || !(some > 0) || isObject(verdict.standIn))).map(({ cell, need }) => ({
      ref: cell.ref ? refView(index, cell.ref) : null,
      clsText: cell.kind === 'class' ? placeholderText(cell, classIndex) : null,
      raw: cell.raw,
      need,
      ...costOf(cell.ref),
      inPouch: false,
    })),
    ...listOf(runePouch?.runes).flatMap((rune, i) => (runeNotFound(rune)
      ? [{ ref: rune.ref, clsText: null, raw: pouch.runes[i].wikiName, need: rune.need, ...costOf(pouch.runes[i].ref), inPouch: true }]
      : [])),
  ];

  const overflow = layout.overflow.map(annotate('overflow'));
  // The full trip (trip.js): what the bank packs in the slots the wiki's items leave, in bank mode where
  // the caller asks for it. A special-attack weapon it packs has no line of its own, and an item whose
  // every slot it takes is among what was not found.
  const packed = trip !== false && bankMode && !laying ? packTrip(ctx, call, {
    grid,
    cells: layout.cells.map(annotate('cells')),
    takenOf: (i) => filled.cells.get(i)?.taken,
    leftOf,
    worn: listOf(book?.worn),
    carried,
    required: isObject(trip) && trip.required !== undefined ? trip.required : requiredFor(ctx, call),
    composed: given?.composed === true,
    borrowed: given?.borrowed === true,
    style: isObject(trip) && trip.style !== undefined ? trip.style : call?.variant?.combatClass ?? null,
  }) : null;
  const cells = packed?.cells ?? layout.cells.map(annotate('cells'));
  if (packed !== null) {
    // The line of a carried weapon names it by its page ("Dragon dagger"), the id the trip packs by its
    // version ("Dragon dagger(p++)").
    const packedNames = listOf(special).filter((entry) => packed.packed.includes(entry.ownedId)).map((entry) => lower(entry.ref?.wikiName));
    const twice = lines.filter((line) => line.reason?.code === 'INV_SWITCH' && packedNames.includes(lower(line.ref?.wikiName)));
    for (const line of twice) lines.splice(lines.indexOf(line), 1);
    // One line per item the trip adds, with how many slots it takes: why its slot was free where it takes
    // one, what they hold where it takes several, whose slots were free for reasons of their own.
    for (const { ref, n } of listOf(packed.trip?.added)) {
      const first = packed.cells.find((cell) => cell?.status === 'trip' && lower(cell.chosen.wikiName) === lower(ref.wikiName));
      const { what, against } = first.reason.params;
      const said = n > 1 ? reason('TRIP_SLOT', { what, ...(against === undefined ? {} : { against }) }) : first.reason;
      lines.push({ ref, clsText: null, need: null, have: null, status: 'trip', reason: said, heldAs: null, fills: true, n });
    }
    const freed = new Set(packed.freed);
    const listed = new Set(notFound.map((entry) => lower(entry.raw)));
    for (const { cell, need } of groups.values()) {
      const at = layout.cells.map((each, i) => (each !== null && groupKey(each) === groupKey(cell) ? i : -1)).filter((i) => i >= 0);
      if (at.length === 0 || !at.every((i) => freed.has(i)) || listed.has(lower(cell.raw)) || layout.overflow.some((each) => each !== null && groupKey(each) === groupKey(cell))) continue;
      notFound.push({ ref: cell.ref ? refView(index, cell.ref) : null, clsText: null, raw: cell.raw, need, ...costOf(cell.ref), inPouch: false });
    }
  }
  const risk = carriesRisk(ctx, call, mode) ? inventoryRisk(ctx, call, grid, [...cells, ...overflow], carried) : null;
  return result(cells, overflow, lines, notFound, risk, packed);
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
    || classIndex.fallbacks(classId).some((fallback) => classIndex.firstFound(fallback.to, ownership, fallback.enoughIds ?? fallback.onlyIds) !== null);

  return [
    ...PACKED_CLASSES.filter((classId) => packed(classId) && !covered(classId)),
    ...STAPLE_CLASSES.filter((classId) => packed(classId) && classIndex.firstFound(classId, ownership) === null),
  ]
    .map((classId) => classIndex.text(classId))
    .filter(isText)
    .map((clsText) => reason('SUPPLY_MISSING', { clsText }));
}

// What a Slayer task asks the player to carry (amendment 10.3 with 11.5), as lines above
// whatever inventory the setup shows: also where a wiki inventory packs the item, because a
// variant can have several inventories and the line must not hang on which one is open.
// ctx, call: the pair of context.js. required: what requiredFor(ctx, call) answered; it is
// asked for here when it is not handed over.
// → [RequiredLine], in the order of the table: one line per row that names something to
// carry, and one for the row that a shield or a potion meets when a potion of it was found.
//   RequiredLine { rowId, against, ref: RefView|null, text: string|null, have: int|null,
//                  status: 'owned'|'missing'|null, conditional: boolean, reasons: [Reason] }
//   ref: the entry that was found, else the first entry of the row, under the name the table
//     gives it; a class by the first found member of it. null, with the words in `text`, for
//     what is no item: a reminder ("a light source"), and a class of which nothing was found.
//   have, status: what the bank holds of the row. null for a reminder, which names no item the
//     app could look for, and while nothing may be said of the bank: it is unknown, or the item
//     index has no item pages.
//   conditional: the row is not known to count yet: it waits for its monster or its place.
//   reasons: what the line is for, then INV_AUTOFINISH where the account is known to have the
//     auto-finish unlock of the row; the item is listed either way. A row that is required, and
//     a reminder, read "Needed for …" (INV_REQUIRED). A row of another strength carries the one
//     reason requiredFor() gave it ("Recommended against …"), which is its warning where
//     nothing of it was found: "Needed for" would overstate it.
// The row with two ways gives the potion that was found, with the row's note as its reason,
// and INV_NEEDS_SHIELD exactly in the state 'potionOnly': behind a locked shield, and where the
// potion gives immunity, there is nothing to warn of. Without a potion it has no line.
// No reason about a row is made here (MISSING_REQUIRED, REQUIRED_NOTE): they are requiredFor()'s.
export function requiredLines(ctx, call, { required = null } = {}) {
  const { index, ownership } = ctx;
  const classIndex = classesOf(ctx);
  const said = silenceOf(ctx) === null;
  const unlocked = unlockOf(ctx);
  const lines = [];

  for (const state of (required ?? requiredFor(ctx, call)).rows) {
    const { row, against, conditional } = state;
    const line = { rowId: row.id, against, ref: null, text: null, have: null, status: null, conditional, reasons: [] };

    if (state.kind === 'twoWay') {
      // A row that waits has its note among the notes of the setup, and no line.
      const member = conditional || state.potion === null || state.note === null ? null : classIndex.firstFound(state.potion.cls, ownership);
      if (member === null) continue;
      const warning = state.state === 'potionOnly' ? [reason('INV_NEEDS_SHIELD', { chosen: member.name })] : [];
      lines.push({ ...line, ref: memberRef(index, member), have: said ? member.have : null, status: said ? 'owned' : null, reasons: [state.note, ...warning] });
      continue;
    }
    if (state.kind !== 'inventory') continue;

    const entries = row.ways[0].anyOf;
    const reasons = [lineReason(state), ...(unlocked(row.autoKill) ? [reason('INV_AUTOFINISH', { against })] : [])].filter((each) => each !== null);
    if (state.reminder) {
      lines.push({ ...line, text: entries[0].name, reasons });
      continue;
    }

    // The entry the line names: the one that was found, where that may be said.
    const item = said ? state.item : null;
    const entry = (item === null ? null : entries.find((each) => each.ids.includes(item.id))) ?? entries[0];
    const member = entry.cls === null || item === null ? null : classIndex.firstFound(entry.cls, ownership);
    const ref = entry.cls === null ? namedRef(index, entry.name, item?.id ?? entry.ids[0]) : member === null ? null : memberRef(index, member);
    lines.push({
      ...line,
      ref,
      text: ref === null ? entry.name : null,
      // Not found: what the bank holds of the row all the same (copies that cannot be used).
      have: !said ? null : item === null ? ownership.total(state.ids) : item.have,
      status: !said ? null : item === null ? 'missing' : 'owned',
      reasons,
    });
  }
  return lines;
}

// The classes of the default list for a variant, in its order.
const checklistClasses = (variant) => [...STAPLE_CLASSES, ...(Object.hasOwn(BOOST_CLASSES, variant?.combatClass ?? '') ? [BOOST_CLASSES[variant.combatClass]] : [])];
// Whether the lines of the default list may say what the bank holds.
const checklistSpeaks = (ctx) => silenceOf(ctx) === null && ctx.classIndex !== null && ctx.classIndex !== undefined;

// GearScape's default list for a variant the wiki packs no inventory for (amendment 10.5). It
// is a list under its own heading and never a grid, so that it cannot be taken for a setup the
// wiki wrote.
// ctx, call: the pair of context.js; call.variant is the variant the list is for.
// → Checklist { heading: Reason (INV_GENERIC), annotated: boolean,
//               lines: [{ cls, clsText, ref: RefView|null, have: int|null, reason: Reason|null }] }
//   lines: food, a prayer restore, and the boost of the combat class of the variant; no boost
//     for a variant of several classes or of none. What a task asks the player to carry stands
//     above the list (requiredLines), and nothing against dragonfire is added here: whether a
//     monster breathes it is not something the attribute "dragon" says (plan D26).
//   clsText: the noun of the class ("food", "prayer restore"), null for a class the table of
//     classes has no words for.
//   ref, have, reason: the first found member of the class in its order, how many are held of
//     it, and INV_CLASS_FOUND; with nothing found null, 0 and INV_CLASS_NONE.
//   annotated: false while nothing may be said of the bank (it is unknown, or the item index
//     has no item pages) and without the table of classes. Every line then names its class and
//     has ref, have and reason null.
export function genericChecklist(ctx, call) {
  const { index, ownership } = ctx;
  const classIndex = classesOf(ctx);
  const annotated = checklistSpeaks(ctx);

  const lines = checklistClasses(call?.variant).map((cls) => {
    const clsText = classIndex.noun(cls) || null;
    const bare = { cls, clsText, ref: null, have: null, reason: null };
    if (!annotated || clsText === null) return bare;
    const found = classIndex.firstFound(cls, ownership);
    if (found === null) return { ...bare, have: 0, reason: reason('INV_CLASS_NONE', { clsText }) };
    return { ...bare, ref: memberRef(index, found), have: found.have, reason: reason('INV_CLASS_FOUND', { chosen: found.name, clsText, have: found.have }) };
  });
  return { heading: reason('INV_GENERIC'), annotated, lines };
}

// lines: what requiredLines() answered. ctx, call: what they were made with. required: what
// requiredFor(ctx, call) answered; asked for here when it is not handed over.
// → [string]: one line per broken rule of amendment 18.3 about the lines, each beginning with
// its rule and its row ("rule 15, the row against Rockslugs: …"); [] for sound lines.
//   15  a row with something to carry has exactly one line: `owned` with what was found of it,
//       or `missing`; without a count or a status for a reminder and while nothing may be said
//       of the bank; conditional as the row is; for the row's own reason, and with
//       INV_AUTOFINISH exactly where the account is known to have the unlock.
//   19  the row with two ways has a line exactly when a potion of it was found and the row
//       counts: the potion that was found, for the row's note, and with INV_NEEDS_SHIELD
//       exactly in the state 'potionOnly'.
// Whether a row is reported as missing is not asked here: the blockers are the setup's.
export function checkRequiredLines(lines, ctx, call, { required = null } = {}) {
  const { index, ownership } = ctx;
  const classIndex = classesOf(ctx);
  const said = silenceOf(ctx) === null;
  const unlocked = unlockOf(ctx);
  const problems = [];
  const given = listOf(lines).filter(isObject);
  const states = (required ?? requiredFor(ctx, call)).rows.filter((state) => state.kind === 'inventory' || state.kind === 'twoWay');
  const codesOf = (line) => listOf(line.reasons).map((each) => each?.code);
  const pageOfId = (id) => index.row(id)?.page ?? null;

  for (const line of given) {
    if (!states.some((state) => state.row.id === line.rowId)) problems.push(`a line of row ${line.rowId}, which asks for nothing to carry here`);
  }

  for (const state of states) {
    const potion = state.kind === 'twoWay';
    const fault = (what) => problems.push(`rule ${potion ? 19 : 15}, the row against ${state.against}: ${what}`);
    const own = given.filter((line) => line.rowId === state.row.id);

    if (potion) {
      const member = state.conditional || state.potion === null ? null : classIndex.firstFound(state.potion.cls, ownership);
      if (own.length !== (member === null ? 0 : 1)) {
        fault(`${own.length} lines, and ${member !== null ? 'a potion was found' : state.potion === null ? 'no potion was found' : 'the row is not known to count'}`);
        continue;
      }
      if (member === null) continue;
      const [line] = own;
      if (line.ref?.id !== member.id || line.ref?.wikiName !== member.page) fault('the line does not name the potion that was found');
      if (said && (line.status !== 'owned' || line.have !== member.have)) fault(`the line is ${line.status} with ${line.have}, and ${member.have} were found`);
      const warns = codesOf(line).includes('INV_NEEDS_SHIELD');
      if (warns !== (state.state === 'potionOnly')) fault(`INV_NEEDS_SHIELD ${warns ? 'stands' : 'is missing'} in the state ${state.state}`);
      if (!sameValue(listOf(line.reasons)[0], state.note)) fault('the first reason is not the note of the row');
      continue;
    }

    if (own.length !== 1) {
      fault(`${own.length} lines, and the row has one`);
      continue;
    }
    const [line] = own;
    if (line.against !== state.against) fault(`the line is against ${line.against}`);
    if (line.conditional !== state.conditional) fault(`conditional is ${line.conditional}, and should be ${state.conditional}`);
    if (state.reminder || !said) {
      if (line.have !== null || line.status !== null) fault(`a count or a status ${state.reminder ? 'on a reminder' : 'while nothing may be said of the bank'}`);
    } else if (state.item !== null) {
      if (line.status !== 'owned' || line.have !== state.item.have || !(line.have > 0)) fault(`the line is ${line.status} with ${line.have}, and ${state.item.have} were found`);
    } else if (line.status !== 'missing') {
      fault(`nothing of it was found, and the line is ${line.status}`);
    } else if (line.have !== ownership.total(state.ids)) {
      fault(`have is ${line.have}, and ${ownership.total(state.ids)} are held`);
    }
    // A reminder is words. Any other line names an item of the row, or the words of a class
    // of which nothing was found.
    const named = isObject(line.ref);
    if (state.reminder ? named || !isText(line.text) : named === isText(line.text)) fault('the line names neither an item nor its words');
    if (named && !state.ids.some((id) => id === line.ref.id || (pageOfId(id) !== null && pageOfId(id) === pageOfId(line.ref.id)))) {
      fault(`${line.ref.wikiName} is no item of the row`);
    }

    if (!sameValue(listOf(line.reasons)[0], lineReason(state))) fault('the first reason is not the one of the row');
    const has = codesOf(line).includes('INV_AUTOFINISH');
    if (has !== unlocked(state.row.autoKill)) fault(`INV_AUTOFINISH ${has ? 'stands, and the account is not known to have the unlock' : 'is missing'}`);
  }
  return problems;
}

// checklist: what genericChecklist() answered. ctx, call: what it was made with.
// → [string]: one line per broken rule of amendment 18.3 (16) about the list itself, each
// beginning with the place it is about; [] for a sound list. Its heading is INV_GENERIC; its
// lines are the classes of the variant in their order; a line is no cell of the wiki's grid
// (no status, no need); an annotated line names the first found member of its class with what
// is held of it, or says that none was found while none is held; and nothing is said while
// nothing may be said of the bank. Whether a setup may have the list at all is the setup's rule.
export function checkChecklist(checklist, ctx, call) {
  const { ownership } = ctx;
  const classIndex = classesOf(ctx);
  const annotated = checklistSpeaks(ctx);
  const problems = [];
  const lines = listOf(checklist?.lines).filter(isObject);

  if (checklist?.heading?.code !== 'INV_GENERIC') problems.push('heading: it is not INV_GENERIC');
  if (checklist?.annotated !== annotated) problems.push(`annotated is ${checklist?.annotated}, and should be ${annotated}`);
  const classes = checklistClasses(call?.variant);
  if (!sameValue(lines.map((line) => line.cls), classes)) {
    problems.push(`lines: the classes are ${lines.map((line) => line.cls).join(', ')}, and should be ${classes.join(', ')}`);
  }

  lines.forEach((line, i) => {
    const fault = (what) => problems.push(`line ${i + 1}: ${what}`);
    for (const field of ['status', 'need']) {
      if (line[field] !== undefined) fault(`a ${field}, which only a cell of the wiki's grid has`);
    }
    const noun = classIndex.noun(line.cls) || null;
    if (line.clsText !== noun) fault(`the class is called ${line.clsText}, and its noun is ${noun}`);
    if (!annotated || noun === null) {
      if (line.ref !== null || line.have !== null || line.reason !== null) {
        fault(annotated ? 'a count or a reason for a class the table has no words for' : 'a count or a reason while nothing may be said of the bank');
      }
      return;
    }
    const first = classIndex.firstFound(line.cls, ownership);
    const code = line.reason?.code;
    if (code === 'INV_CLASS_FOUND') {
      const named = line.reason.params?.chosen;
      if (first === null) fault(`${named} is named, and no member of the class is held`);
      else if (named !== first.name || line.ref?.id !== first.id) fault(`${named} is named, and the first found member of the class is ${first.name}`);
      else if (line.have !== first.have || line.reason.params.have !== first.have) fault(`have is ${line.have}, and ${first.have} are held`);
    } else if (code === 'INV_CLASS_NONE') {
      if (first !== null) fault(`INV_CLASS_NONE, and ${first.name} is held`);
      else if (line.have !== 0 || line.ref !== null) fault(`have is ${line.have}, and 0 are held`);
    } else {
      fault(`the reason is ${code ?? 'missing'}`);
    }
  });
  return problems;
}

// The risk lines of checkInventory(). fault(where, what) records one.
function checkInventoryRisk(result, grid, ctx, call, mode, carried, fault) {
  const risk = isObject(result?.risk) ? result.risk : null;
  const expected = result?.annotated === true && silenceOf(ctx) === null && carriesRisk(ctx, call, mode);
  if (risk === null) {
    if (expected) fault('risk', 'the inventory is taken to the Wilderness, and it says nothing of what it risks');
    return;
  }
  if (!expected) {
    fault('risk', 'the inventory says what it risks, and it is not taken to the Wilderness with the rule on');
    return;
  }
  const { limit } = call.risk;
  const notes = listOf(risk.notes).filter(isObject);
  const own = drawnItems([...listOf(result.cells), ...listOf(result.overflow)], carried);
  const { total: sum, priced } = drawnWorth(ctx, own);
  if (risk.total !== sum) fault('risk', `the total is ${risk.total}, and what the grid draws with a price is worth ${sum}`);
  const totals = notes.filter((entry) => entry.code === 'RISK_INV_TOTAL');
  if (priced > 0 ? totals.length !== 1 || totals[0].params?.gp !== risk.total : totals.length > 0) {
    fault('risk', priced > 0 ? 'RISK_INV_TOTAL does not stand once with the total' : 'RISK_INV_TOTAL stands, and nothing the grid draws has a price');
  }

  // One RISK_INV_ITEM per item drawn over the limit, in the form what is known of it asks for.
  const said = notes.filter((entry) => entry.code === 'RISK_INV_ITEM');
  const over = own.filter(({ id }) => !isCheap(riskOf(ctx, id), limit));
  for (const { id } of over) {
    const name = ctx.index.nameOf(id);
    const mine = said.filter((entry) => entry.params?.item === name);
    const want = invItemReason(ctx, id, limit);
    if (want === null) {
      if (mine.length > 0) fault('risk', `RISK_INV_ITEM stands for ${name}, and no form of it is true`);
    } else if (mine.length !== 1) {
      fault('risk', `${name} costs more than the limit to lose, and its RISK_INV_ITEM stands ${mine.length} times`);
    } else if (!sameValue(mine[0].params, want.params)) {
      const known = riskOf(ctx, id);
      fault('risk', `RISK_INV_ITEM of ${name} is not in the form ${known.basis === 'gone' ? 'gone' : Number.isFinite(known.loss) ? 'of its loss' : 'of what the game values it at'}`);
    }
  }
  const overNames = over.map(({ id }) => ctx.index.nameOf(id));
  for (const entry of said) {
    if (!overNames.includes(entry.params?.item)) fault('risk', `RISK_INV_ITEM stands for ${entry.params?.item}, which is nothing the grid draws that costs more than the limit to lose`);
  }
  for (const [note, code] of [['lootingBag', 'RISK_INV_LOOTING_BAG'], ['runePouch', 'RISK_INV_RUNE_POUCH']]) {
    const stands = notes.filter((entry) => entry.code === code).length;
    const named = namesAlwaysLost(grid, ctx, note);
    if (stands !== (named ? 1 : 0)) fault('risk', `${code} stands ${stands} times, and ${named ? 'a cell names one' : 'no cell names one'}`);
  }
}

// What may be drawn in the cell of some wiki items, written by hand for the check and apart from
// itemJobs.js, which decides it: for a wiki name, the names that do what it is packed for.
const ONLY_AS = [
  [/pickaxe/i, /pickaxe/i],
  [/^(bronze|iron|steel|black|mithril|adamant|rune|dragon|infernal|crystal) axe/i, /^(bronze|iron|steel|black|mithril|adamant|rune|dragon|infernal|crystal|3rd age|gilded) (felling )?axe/i],
  [/^(dramen|lunar) staff/i, /^(dramen|lunar) staff/i],
  [/chinchompa/i, /chinchompa/i],
  [/^(pet rock|rune thrownaxe|book of the dead|ring of shadows|lightbearer|unholy book|soulflame horn|dinh's bulwark|drakan's medallion|xeric's talisman)/i, /^(pet rock|rune thrownaxe|book of the dead|ring of shadows|lightbearer|unholy book|soulflame horn|dinh's bulwark|drakan's medallion|xeric's talisman)/i],
  [/^explorer's ring/i, /^explorer's ring/i],
  [/^ruby.*\(e\)/i, /^ruby.*\(e\)/i],
  [/^diamond.*\(e\)/i, /^diamond.*\(e\)/i],
  [/^sapphire.*\(e\)/i, /^sapphire.*\(e\)/i],
];
// Whether a table of the page lists both items for the slot.
const listedTogether = (activity, slot, wiki, id) => tablesOf(activity).some((variant) => {
  const alts = cellsIn(variant, slot === 'weapon' ? ['weapon', 'twoHanded'] : [slot]).flatMap(({ cell }) => altsOfCell(cell)).map(({ alt }) => listOf(alt.ref?.itemIds));
  return alts.some((ids) => ids.includes(wiki)) && alts.some((ids) => ids.includes(id));
});
// The wrong job of an item in the cell of a wiki item, in words; null where it may stand there.
function wrongJob(wikiName, name, wikiRow, row, activityId) {
  if (ONLY_AS.some(([wiki, only]) => wiki.test(wikiName) && !only.test(name))) return 'does not do what it is packed for';
  if (wikiRow?.slot === 'weapon' && itemClass(wikiRow) === 'melee' && activityId === 'boss:zulrah' && !/halberd/i.test(name)) return 'does not reach the monster';
  if (row?.slot === 'weapon' && !/axe|harpoon/i.test(wikiName) && /^(bronze|iron|steel|black|mithril|adamant|rune|dragon|infernal|crystal) (pickaxe|axe|harpoon)/i.test(name)) return 'is a tool';
  return null;
}
const givesMagic = (row) => row?.offensive?.magic > 0 || row?.bonuses?.magic_str > 0;
// The same of what stands in a cell or covers it, by the item: a piece that gives magic nothing does the
// job of a magic piece only where a table of the page lists both, or where it does what a form the lists name
// does (lesserForms.js: the imbued Black mask on a task).
function wrongFor(index, ref, id, call) {
  const activity = call?.activity;
  const [wikiRow, row] = [index.equipmentFor(ref.displayId), index.equipmentFor(id)];
  const magic = () => givesMagic(row) || doesAsListed({ index }, id, 'magic', { onTask: call?.taskCtx?.onTask === true }) || listedTogether(activity, wikiRow.slot, ref.displayId, id);
  return wrongJob(ref.wikiName, index.nameOf(id) ?? '', wikiRow, row, activity?.id)
    ?? (itemClass(wikiRow) === 'magic' && !magic() ? 'gives magic nothing' : null);
}

// The stand-in lines of checkInventory() (the set alternative plan, 5.1). placed: [where, cell,
// shown] of the wiki's cells and their annotated cells. roles: the RoleBook of the setup on
// screen, or null; read in bank mode alone. fault(where, what) records one.
function checkStandIns(placed, grid, ctx, call, mode, roles, fault) {
  const { index, ownership } = ctx;
  const book = mode === 'bank' ? roles : null;
  const isToolCell = checkToolCells(placed, book?.skill, ctx, call, { worn: book?.worn }, fault);
  const against = switchesOf([...grid.cells, ...grid.overflow], ctx, book);
  // The stand-ins of the grid, once per group of cells.
  const groups = new Map();
  for (const [, cell, shown] of placed) {
    if (isObject(shown.standIn) && !groups.has(groupKey(cell))) groups.set(groupKey(cell), shown.standIn);
  }
  const stood = [...groups.values()].map((stand) => stand.ownedId);
  // A weapon that stands in has what it fires beside it, or says that it has not.
  const ammoIn = [...listOf(book?.worn), ...against.switched, ...placed.filter(([, , shown]) => shown.held > 0).map(([, , shown]) => shown.standIn?.ownedId ?? (OWN_FOUND.includes(shown.status) ? shown.heldAs ?? shown.ref : null)?.id)]
    .filter((id) => Number.isInteger(id) && index.equipmentFor(id)?.slot === 'ammo');
  for (const [where, , shown] of book === null ? [] : placed) {
    const row = shown.standIn?.slot === 'weapon' && shown.held > 0 ? index.equipmentFor(shown.standIn.ownedId) : null;
    if (row === null || weaponFacts(row).takes === null || ammoIn.some((id) => ammoFits(index.equipmentFor(id), row))) continue;
    if (!['INV_SWITCH_AMMO', 'INV_SWITCH_NO_AMMO'].includes(shown.warning?.code)) fault(where, `${index.nameOf(shown.standIn.ownedId)} stands in without its ammunition, and does not say so`);
  }
  against.weapons.push(...stood.filter((id) => index.equipmentFor(id)?.slot === 'weapon'));
  const said = (cls) => cls ?? 'of no class';
  const roleFor = (ref) => jobRole(index, ref, book.roleOf(ref));

  for (const [where, cell, shown] of placed) {
    if (isToolCell(cell)) continue;
    const stand = isObject(shown.standIn) ? shown.standIn : null;
    const switches = cell.kind === 'item' && isSwitch(cell.ref, index) && !isLackingKit(cell, ctx);
    const covering = isObject(shown.coveredBy) ? shown.coveredBy : null;
    if (covering !== null && stand === null) {
      // The job is done: by a held item the setup wears, or that is packed or carried already.
      const doing = index.nameOf(covering.ownedId) ?? String(covering.ownedId);
      if (!['covered', 'spare', 'trip'].includes(shown.status) || !switches) fault(where, `${doing} covers a cell that is ${shown.status}${switches ? '' : ' and no gear switch'}`);
      const wrong = switches && !cell.ref.itemIds.includes(covering.ownedId) ? wrongFor(index, cell.ref, covering.ownedId, call) : null;
      if (wrong !== null) fault(where, `${doing} covers ${cell.ref.wikiName}, and ${wrong}`);
      if (book === null) fault(where, 'a covered cell without the setup on screen');
      else if (!(ownership.qty(covering.ownedId) > 0)) fault(where, `${doing} covers the cell, and it is not held`);
      else if (covering.by === 'worn' ? !book.worn.includes(covering.ownedId) : useOf(roleFor(cell.ref), book, against, stood)(covering.ownedId) === null) {
        fault(where, `${doing} covers the cell, and it is ${covering.by === 'worn' ? 'not worn' : 'free'}`);
      }
      continue;
    }
    if (stand === null) {
      if (shown.status === 'covered') fault(where, 'a covered cell that names nothing that covers it');
      if (switches && shown.status === 'substitute') fault(where, `${cell.ref.wikiName} is a gear switch, and a substitute without a stand-in`);
      // Said to be without a stand-in while the bank holds an item for its job.
      if (book !== null && switches && ['missing', 'spare'].includes(shown.status) && ownership.total(cell.ref.itemIds) === 0) {
        const role = roleFor(cell.ref);
        const could = takeOver(ctx, call, cell.ref, role, useOf(role, book, against, stood), { weapons: against.weapons, carried: book.carried });
        if (could !== null) fault(where, `${cell.ref.wikiName} is left empty, and ${could.stand ? `${could.stand.ref.wikiName} stands in for it` : `${could.covered.ref.wikiName} covers it`}`);
      }
      // Packed as the wiki wrote it while the bank holds better for its job (betterSwitch.js).
      if (book !== null && switches && shown.status === 'owned' && shown.reason?.code === 'INV_SWITCH') {
        const found = ownership.find(cell.ref);
        const could = found === null ? null : packedInstead(ctx, call, { ref: cell.ref, ownedId: found.ownedId, need: shown.need, book, use: useOf(null, book, against, stood), named: against.named, label: grid.label });
        if (could !== null) fault(where, `${cell.ref.wikiName} is packed, and ${could.stand ? `${could.stand.ref.wikiName} goes before it` : `${could.covered.ref.wikiName}, which the setup wears, does its job`}`);
      }
      continue;
    }

    const name = index.nameOf(stand.ownedId) ?? String(stand.ownedId);
    if (mode === 'recommended') fault(where, 'a stand-in in Recommended mode');
    for (const what of checkPackedInstead(ctx, call, { cell, shown, need: shown.need ?? 1 })) fault(where, what);
    if (isAmmoOf(shown)) {
      // The ammunition of a weapon that stands in, in the slot of something else.
      const row = index.equipmentFor(stand.ownedId);
      const fires = (id) => ammoFits(row, index.equipmentFor(id));
      if (row?.slot !== 'ammo' || !(ownership.qty(stand.ownedId) > 0)) fault(where, `${name} is packed as ammunition, and it is ${row?.slot === 'ammo' ? 'not held' : 'none'}`);
      else if (!stood.filter((id) => index.equipmentFor(id)?.slot === 'weapon').some(fires)) fault(where, `${name} is packed for a weapon that stands in, and none of them fires it`);
      if (shown.status !== 'substitute' || shown.held !== 1 || shown.chosen?.wikiName !== heldView(index, stand.ownedId).wikiName) fault(where, `${name} is packed as ammunition, and the cell is ${shown.status} and drawn as ${String(shown.chosen?.wikiName)}`);
      continue;
    }
    if (shown.status !== 'substitute' || !switches) fault(where, `a stand-in on a cell that is ${shown.status}${switches ? '' : ' and no gear switch'}`);
    if (!STAND_IN_KINDS.includes(stand.kind)) fault(where, `the stand-in is of the kind ${stand.kind}`);
    const held = ownership.qty(stand.ownedId);
    if (!(held > 0)) fault(where, `the stand-in ${name} is not held`);
    // Drawn as the held copy: an id of the item the cell shows.
    const chosen = isObject(shown.chosen) ? shown.chosen : null;
    const page = Number.isInteger(chosen?.id) ? index.row(chosen.id)?.page ?? null : null;
    const drawnIds = [...(page === null ? [] : index.idsOfPage(page)), ...(Number.isInteger(chosen?.id) ? [chosen.id] : [])];
    if (!drawnIds.includes(stand.ownedId)) fault(where, `drawn as ${chosen?.wikiName ?? 'nothing'}, and the stand-in is ${name}`);
    // Of the wiki item's slot and own class (D2), and of the class it says it is. An all-round piece
    // of armour may be of another class where a table lists it, or where the wiki's order places it above a
    // held item of the class (better.js), and so may a version of the item. What gives its slot to the gear
    // of another style may hand it to that style's shield.
    const row = index.equipmentFor(stand.ownedId);
    const wikiRow = switches ? index.equipmentFor(cell.ref.displayId) : null;
    const own = itemClass(row);
    const wiki = itemClass(wikiRow);
    const isSwap = stand.kind === 'swap';
    if (stand.slot !== row?.slot || (wikiRow !== null && row?.slot !== wikiRow.slot && !(isSwap && row?.slot === 'shield'))) fault(where, `the stand-in ${name} is of the slot ${row?.slot}, and ${cell.ref?.wikiName} of ${wikiRow?.slot}`);
    const isAbove = (id) => itemClass(index.equipmentFor(id)) === wiki && clearForFill(ctx.gearOrder?.compare(stand.slot, stand.ownedId, id) ?? {});
    const anyClass = isSwap || ['version', 'job'].includes(stand.kind) || (!['weapon', 'ammo'].includes(stand.slot) && (stand.kind !== 'bank' || ownership.inSlot(stand.slot).some(isAbove)));
    if (own !== wiki && !anyClass) fault(where, `the stand-in ${name} is ${said(own)}, and ${cell.ref?.wikiName} is ${said(wiki)}`);
    const wrong = isSwap || !switches ? null : wrongFor(index, cell.ref, stand.ownedId, call);
    if (wrong !== null) fault(where, `the stand-in ${name} is for ${cell.ref.wikiName}, and ${wrong}`);
    if (stand.cls !== own) fault(where, `the stand-in says it is ${said(stand.cls)}, and ${name} is ${said(own)}`);
    // Worn, carried (for a gear switch), named by a cell or standing in for another besides: one copy
    // does the job, however many are held.
    if (book !== null && held > 0) {
      const gear = roleFor(cell.ref)?.kind !== 'special';
      const uses = [
        [book.worn.includes(stand.ownedId), 'is worn by the setup on screen'],
        [gear && book.carried.some((entry) => entry?.ownedId === stand.ownedId), 'is carried by the setup on screen'],
        [against.switched.includes(stand.ownedId), 'is a switch GearScape adds'],
        [against.named.includes(stand.ownedId), 'is named by another cell of the grid'],
        [stood.filter((id) => id === stand.ownedId).length > 1, 'stands in for another cell as well'],
      ].filter(([yes]) => yes);
      if (uses.length > 0) fault(where, `the stand-in ${name} ${uses[0][1]}`);
    }
  }
}

// The grid a switches inventory stands as (the set alternative plan, 5.4), read back from its
// result: each added switch as the SwitchCell its switchOf names, and each other cell as the next
// wiki cell of its raw text that is not dropped, in grid order (cells, then overflow). A cell that
// matches none stands as one of no item, which the rules below call not the wiki's.
function laidOut(result, grid, ctx) {
  const dropped = new Set(listOf(result.dropped).map((entry) => `${entry?.where}:${entry?.at}`));
  const pool = [...grid.cells.map((cell, at) => [`cells:${at}`, cell]), ...grid.overflow.map((cell, at) => [`overflow:${at}`, cell])]
    .filter(([key, cell]) => cell !== null && !dropped.has(key)).map(([, cell]) => cell);
  const used = new Set();
  const cellOf = (shown) => {
    if (!isObject(shown)) return null;
    if (isObject(shown.switchOf)) {
      const { ownedId } = shown.switchOf;
      return { raw: null, kind: 'item', ref: heldRef(ctx.index, ownedId), qty: shown.qty, noted: false, origin: 'switches', switchOf: { ...shown.switchOf } };
    }
    const at = pool.findIndex((cell, i) => !used.has(i) && cell.raw === shown.raw);
    if (at < 0) return { raw: Symbol('not the wiki\'s'), kind: 'unresolved', ref: null, qty: null };
    used.add(at);
    return pool[at];
  };
  return { ...grid, cells: listOf(result.cells).map(cellOf), overflow: listOf(result.overflow).map(cellOf) };
}

// The layout of a switches inventory (rule 22, the set alternative plan, D26 and 5.4). grid: the
// wiki's grid; worn: the ownedIds the tab wears; roles: its RoleBook. fault(where, what) records one.
function checkLayout(result, grid, ctx, worn, roles, fault) {
  const { index, ownership } = ctx;
  const line = (where, what) => fault(where, `rule 22: ${what}`);
  const wornOf = wornCell(worn);
  const placesOf = (cells, where) => cells.map((cell, at) => ({ where, at, cell })).filter(({ cell }) => cell !== null);
  const places = [...placesOf(grid.cells, 'cells'), ...placesOf(grid.overflow, 'overflow')];
  // Dropped: exactly the cells the tab wears with every held copy.
  const dropped = listOf(result.dropped);
  const isDropped = (where, at) => dropped.some((entry) => entry?.where === where && entry?.at === at);
  for (const { where, at, cell } of places) {
    const name = cell.ref?.wikiName ?? String(cell.raw);
    if (wornOf(cell) && !isDropped(where, at)) line('dropped', `${name} is worn with every held copy, and it is not dropped`);
    if (!wornOf(cell) && isDropped(where, at)) line('dropped', `${name} is dropped, and the tab does not wear every held copy of it`);
  }
  for (const entry of dropped) {
    if (!places.some(({ where, at }) => entry?.where === where && entry?.at === at)) line('dropped', `the ${String(entry?.where)} ${String(entry?.at)} of the grid is dropped, and holds no cell`);
  }

  // The switches first, then the wiki's cells in their order; below the grid the pushed cells in
  // grid order, the grid's own overflow, then the switches that do not fit.
  const shownCells = listOf(result.cells);
  const shownOver = listOf(result.overflow);
  const isSwitchView = (view) => isObject(view?.switchOf);
  const firstWiki = shownCells.findIndex((view) => !isSwitchView(view));
  if (shownCells.some((view, i) => isSwitchView(view) && firstWiki >= 0 && i > firstWiki)) line('grid', 'a switch stands after a cell of the wiki');
  const own = places.filter(({ where, at }) => where === 'overflow' && !isDropped(where, at)).map(({ cell }) => cell.raw);
  const below = shownOver.filter((view) => !isSwitchView(view));
  const pushed = below.slice(0, Math.max(0, below.length - own.length));
  if (below.slice(pushed.length).map((view) => view?.raw).join('\n') !== own.join('\n')) line('overflow', "the grid's own overflow does not stand after the cells pushed below the grid");
  const lastWiki = shownOver.findLastIndex((view) => !isSwitchView(view));
  if (shownOver.some((view, i) => isSwitchView(view) && i < lastWiki)) line('overflow', 'a switch stands below the grid before a cell of the wiki');
  const kept = places.filter(({ where, at }) => where === 'cells' && !isDropped(where, at)).map(({ cell }) => cell.raw);
  const inCells = shownCells.filter((view) => isObject(view) && !isSwitchView(view)).map((view) => view.raw);
  const subsequence = (part, whole) => {
    let at = 0;
    for (const item of whole) if (at < part.length && part[at] === item) at += 1;
    return at === part.length;
  };
  const sorted = (list) => [...list].sort().join('\n');
  if (sorted([...inCells, ...pushed.map((view) => view?.raw)]) !== sorted(kept) || !subsequence(inCells, kept) || !subsequence(pushed.map((view) => view?.raw), kept)) {
    line('grid', "the cells and the overflow are not the switches followed by the wiki's cells without the dropped ones");
  }
  const switchViews = [...shownCells, ...shownOver].filter(isSwitchView);
  const over = shownOver.filter(isSwitchView).length;
  if (result.switches !== switchViews.length || result.switchesOver !== over || result.pushed !== pushed.length) {
    line('grid', `the counts say ${String(result.switches)} switches, ${String(result.pushed)} pushed and ${String(result.switchesOver)} below, and the grid holds ${switchViews.length}, ${pushed.length} and ${over}`);
  }
  // A pushed cell gives up its slot only where the 28 do not hold everything, and only as D26 says:
  // a cell drawn empty (or that holds food in its place), a later copy of an item, a consumable.
  const consumable = consumableCell(ctx);
  const cellOfView = (view) => grid.cells.find((cell) => cell?.raw === view?.raw) ?? grid.overflow.find((cell) => cell?.raw === view?.raw) ?? null;
  const isDrawnEmpty = (view) => emptySaid(view) && view.reason?.params?.why !== 'short';
  const pushable = (view, earlier) => isDrawnEmpty(view) || earlier.some((other) => other?.raw === view.raw) || consumable(cellOfView(view));
  if ((pushed.length > 0 || over > 0) && shownCells.some((view) => view === null)) line('grid', 'cells are pushed below the grid while a slot stands empty');
  pushed.forEach((view, i) => {
    if (!pushable(view, [...inCells.map((raw) => ({ raw })), ...pushed.slice(0, i)])) line(`overflow ${i + 1}`, `${view?.ref?.wikiName ?? String(view?.raw)} is pushed below the grid, and it is no empty, not-found, repeated or consumable cell`);
  });
  if (over > 0) {
    shownCells.forEach((view, i) => {
      if (isObject(view) && !isSwitchView(view) && pushable(view, shownCells.slice(0, i).filter((other) => isObject(other) && !isSwitchView(other)))) {
        line(`slot ${i + 1}`, `a switch stands below the grid, and ${view.ref?.wikiName ?? String(view.raw)} could give up its slot`);
      }
    });
  }

  // Each switch: of a held copy, drawn as it, holding all it says, for its reason, and in no more
  // places than held with what the tab wears and carries.
  const uses = new Map();
  for (const view of switchViews) uses.set(view.switchOf.ownedId, (uses.get(view.switchOf.ownedId) ?? 0) + (Number.isInteger(view.held) ? view.held : 0));
  for (const view of switchViews) {
    const { ownedId, cls, part, variantLabel } = view.switchOf;
    const name = index.nameOf(ownedId) ?? String(ownedId);
    const where = `switch ${name}`;
    const held = ownership.qty(ownedId);
    if (view.status !== 'switch') line(where, `the switch is ${String(view.status)}`);
    if (view.ref?.wikiName !== name || view.ref?.id !== heldRef(index, ownedId).displayId) line(where, `the switch is drawn as ${String(view.ref?.wikiName)}`);
    if (!(Number.isInteger(view.qty) && view.qty >= 1 && view.held === view.qty)) line(where, `the switch holds ${String(view.held)} of ${String(view.qty)}`);
    const why = view.reason;
    if (why?.code !== 'INV_SWITCH_STYLE' || why.params?.item !== name || why.params?.part !== part || why.params?.style !== cls || why.params?.variant !== variantLabel) {
      line(where, 'the switch does not say what it is for (INV_SWITCH_STYLE)');
    }
    if (roles === null) continue;
    const wornUses = listOf(roles.worn).filter((id) => id === ownedId).length;
    const wornAll = wornUses > 0 && wornStack(ctx, ownedId);
    const carriedUses = listOf(roles.carried).filter((entry) => entry?.ownedId === ownedId).length;
    if (wornAll || wornUses + carriedUses + uses.get(ownedId) > held) {
      const what = wornUses > 0 ? 'is worn by the setup' : carriedUses > 0 ? 'is carried by the setup' : 'takes a copy another switch takes';
      line(where, `the switch ${name} ${what}, and ${held} ${held === 1 ? 'is' : 'are'} held`);
    }
  }
}

// result: an InventoryResult. grid: the InventoryGrid it was made from. ctx, call, mode: what
// it was made with. → [string]: one line per broken rule of amendment 18.3 (10), each beginning
// with the place in the inventory it is about; [] for a sound result. The rules: the wiki's 28
// slots in wiki order; no count above what is held; no substitute in Recommended mode; what
// was not found is listed once in `notFound`, and nothing found is (10.6); and an inventory is
// annotated exactly when the bank is known and the item index has item pages, while one that
// is not annotated says nothing. special: Selection.special the inventory was annotated with.
// What it carries to the Wilderness is held as well (lines "risk: …", the Wilderness plan's
// 5.7): risk stands exactly where carriesRisk() says; its total is the worth of what the
// found-only grid draws, each cell the bank fills as the item it is drawn as, but a special-attack
// weapon the setup carries (carried, `special` unless given), price × held of each with a price;
// RISK_INV_TOTAL says it where one of them has a price, and stands nowhere else; each item drawn
// that costs more than the limit to lose has one RISK_INV_ITEM, in the form what is known of it
// asks for (a gp only for a known loss), and no other item has one; the looting bag and the rune
// pouch are said exactly where a cell names one.
// The stand-ins of switches from the bank are held as well (the set alternative plan, 5.1):
// none in Recommended mode; each on a substitute, of one of the kinds of STAND_IN_KINDS, of an id that
// is held, drawn as that item, of the slot of the wiki's item and of its class where the kind asks for
// it (and of the class it says), and, against the setup on screen of `roles` (its RoleBook), worn,
// carried for a gear switch, named by a cell or standing in for another no more often than it is held;
// a gear switch is never a substitute without one; a cell said to be covered is, by an item that is
// held and in use; and, with `roles`, no gear switch of which nothing is found is left without what
// takeOver() of takeover.js gives it. In bank mode no slot of the 28 stands empty while food is left
// in the bank, but for what takesSpare() leaves free. The tools of a skilling setup are held to checkToolCells()
// of skilling/cells.js instead (K2, K4 and K5 of the stage 3b part 2 plan), in the grid with the tool it
// carries.
// switches: { worn: [itemId] } for the grid of a "Void with switches" tab, in bank mode (the set
// alternative plan, rule 22 of 5.4): the result is held to the grid it lays out (laidOut()) by the
// rules above, an added switch counted as every drawn item is, and to the layout itself
// (checkLayout(), lines "rule 22: …"): `dropped` is exactly the wiki cells the tab wears with every
// held copy; the switches stand first and the wiki's cells after them in wiki order, below the grid
// the pushed cells in grid order, the grid's own overflow, then the switches that do not fit,
// nothing missing and nothing added; switches, pushed and switchesOver count them; a cell gives up
// its slot only where the 28 do not hold everything and only as D26 lets it; and each switch is a
// held copy drawn as itself, holding its qty, with INV_SWITCH_STYLE, and in no more places, with
// what the tab wears and carries, than it is held.
export function checkInventory(result, given, ctx, call, mode, { special = [], carried = special, roles = null, switches = null, trip = false } = {}) {
  const { ownership } = ctx;
  const classIndex = classesOf(ctx);
  const annotated = silenceOf(ctx) === null;
  const problems = [];
  const fault = (where, what) => problems.push(`${where}: ${what}`);
  const laying = mode === 'bank' && isObject(switches);
  // Whether the full trip was asked for (trip.js), as annotateInventory() packs it.
  const tripOn = trip !== false && mode === 'bank' && annotated && !laying;
  if (laying) checkLayout(result, given, ctx, listOf(switches.worn), mode === 'bank' ? roles : null, fault);
  const grid = laying ? laidOut(result, given, ctx) : gridOf(given, ctx, call, mode, roles);
  checkInventoryRisk(result, grid, ctx, call, mode, carried, fault);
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
  // What the cells hold of each item they are drawn as, against what the bank holds of it.
  const drawn = new Map();
  for (const [where, cell, shown] of placed) {
    if (shown?.status === 'trip') {
      checkTripCell(where, cell, shown, ctx, tripOn, drawn, fault);
      continue;
    }
    if ((cell === null) !== (shown === null) || (cell !== null && shown.raw !== cell.raw)) {
      fault(where, "the cell is not the wiki's");
      continue;
    }
    if (cell === null) continue;
    if (annotated) {
      if (shown.status === null) fault(where, 'no status in an annotated inventory');
      if (['substitute', 'covered', 'spare'].includes(shown.status) && mode === 'recommended') fault(where, `a ${shown.status === 'substitute' ? 'substitute' : `cell that is ${shown.status}`} in Recommended mode`);
      if (shown.status === 'spare' && (shown.held !== 1 || ![...classIndex.standIns(FOOD).flatMap((member) => member.ids), ...ctx.index.idsOfPage(BREW)].includes(shown.chosen?.id))) {
        fault(where, `the free slot holds ${String(shown.held)} of ${String(shown.chosen?.wikiName)}, which is nothing to heal with`);
      }
      // A placeholder counts the member it names, not all of its class.
      const named = shown.status === 'placeholder' && Number.isInteger(shown.chosen?.id) ? ctx.index.row(shown.chosen.id)?.page ?? null : null;
      tooMany(where, shown.have, named === null ? countedIds(cell, ctx) : [...ctx.index.idsOfPage(named), shown.chosen.id]);
      const holds = cell.qty ?? 1;
      if (!Number.isInteger(shown.held) || shown.held < 0) fault(where, `held is ${shown.held}, which is no count`);
      else if (shown.held > holds) fault(where, `held is ${shown.held}, and the cell holds ${holds}`);
      else if (shown.held > 0 && (notFoundSaid(shown) || shown.status === 'covered')) fault(where, `held is ${shown.held}, and nothing of it was found`);
      else if (shown.held > 0) {
        // A cell of the wiki's own item is drawn as what the bank fills it with: the item the
        // wiki names where none other is named, which must then be held; else the item named.
        if (OWN_FOUND.includes(shown.status) && cell.kind === 'item') {
          const heldAs = isObject(shown.heldAs) ? shown.heldAs : null;
          const asName = heldAs?.wikiName ?? cell.ref.wikiName;
          const asIds = heldAs === null ? listOf(cell.ref.exactIds) : [heldAs.id];
          if (ownership.total(asIds) === 0) fault(where, `drawn as ${asName}, which is not held`);
          else if (heldAs !== null && !countedIds(cell, ctx).includes(heldAs.id)) fault(where, `drawn as ${asName}, which is no version of ${cell.ref.wikiName}`);
        } else if (shown.heldAs !== null && shown.heldAs !== undefined) {
          fault(where, `${shown.status} names what the bank fills it with`);
        }
        // What a cell is drawn as: the item that stands in or that a placeholder names, else its own.
        const drawnAs = ['substitute', 'placeholder', 'spare'].includes(shown.status) ? shown.chosen : shown.ref;
        const name = drawnAs?.wikiName ?? '';
        // Every version of the item it is drawn as (a special-attack weapon is named by its version).
        const page = (Number.isInteger(drawnAs?.id) ? ctx.index.row(drawnAs.id)?.page : null) ?? name;
        const ids = drawnAs === shown.ref ? countedIds(cell, ctx) : [...ctx.index.idsOfPage(page), ...(Number.isInteger(drawnAs?.id) ? [drawnAs.id] : [])];
        const sum = drawn.get(lower(name)) ?? { name, held: 0, ids: [] };
        drawn.set(lower(name), { name, held: sum.held + shown.held, ids: [...sum.ids, ...ids] });
      }
    } else {
      if (shown.status !== null) fault(where, 'a status in an inventory that is not annotated');
      if (shown.need !== null || shown.have !== null || shown.held !== null) fault(where, 'a count in an inventory that is not annotated');
      if (shown.reason !== null || shown.warning !== null || shown.chosen !== null) fault(where, 'a reason in an inventory that is not annotated');
    }
  }

  const lines = listOf(result.lines);
  const pouch = result.runePouch;
  if (!annotated) {
    if (lines.length > 0) fault('lines', 'an inventory that is not annotated has lines');
    if (listOf(result.notFound).length > 0) fault('not found', 'an inventory that is not annotated lists what was not found');
    if (pouch && (pouch.pouchFound !== null || pouch.runes.some((rune) => rune.have !== null))) {
      fault('rune pouch', 'an answer in an inventory that is not annotated');
    }
    return problems;
  }

  for (const { name, held, ids } of drawn.values()) {
    const total = ownership.total(ids);
    if (held > total) fault('held', `${held} of ${name} are drawn, and ${total} ${total === 1 ? 'is' : 'are'} held`);
  }
  if (mode === 'bank') checkToolPacked(placed, roles?.skill ?? null, ctx, { worn: listOf(roles?.worn) }, fault);
  if (mode === 'bank') (isPacked(given) ? checkPack : checkPlaceGrid)(placed, given, ctx, call, { worn: listOf(roles?.worn) }, fault);
  checkStandIns(placed.filter(([, cell, shown]) => cell !== null && isObject(shown) && shown.raw === cell.raw), grid, ctx, call, mode, roles, fault);
  if (mode === 'bank' && isObject(call?.activity?.training)) {
    // Nor does one for the goods of the skill, while the bank holds any of them.
    const held = bestOf(call.activity.training.goods, ctx.index, ownership.total)?.item ?? null;
    for (const [where, cell, shown] of held === null ? [] : placed) {
      if (cell?.kind === 'item' && shown?.status === 'missing' && goodsOf(call, cell.ref.wikiName) !== null) fault(where, `K4: ${cell.ref.wikiName} is left empty, and the bank holds ${held}`);
    }
  }
  if (mode === 'bank') {
    // No slot of the 28 stands empty while food is left in the bank, where it may hold some.
    const spare = classIndex.standIns(FOOD).find(({ ids }) => ownership.total(ids)
      > [...drawn.values()].filter((each) => each.ids.some((id) => ids.includes(id))).reduce((sum, each) => sum + each.held, 0));
    for (const [where, cell, shown] of spare === undefined ? [] : placed.slice(0, SLOTS)) {
      if (cell !== null && isObject(shown) && shown.held === 0 && takesSpare(call, cell, ctx)) fault(where, `the slot is left empty, and ${spare.pages[0]} is left in the bank`);
    }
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

  // What was not found is listed once, by the cells and the runes that say so (an item of which
  // the bank fills no cell among them); nothing of which something was found is listed; and a
  // price is a price or nothing, never 0.
  const nameOf = (entry) => entry?.ref?.wikiName ?? entry?.clsText ?? entry?.raw ?? '';
  const keyOf = (inPouch, name) => `${inPouch ? 'pouch' : 'grid'}:${lower(name)}`;
  const expected = new Map();
  const found = new Set();
  const sort = (inPouch, name, missing) => (missing ? expected.set(keyOf(inPouch, name), name) : found.add(keyOf(inPouch, name)));
  // A slot GearScape packs where the wiki leaves one free names nothing of the wiki's.
  const gridCells = [...shownCells, ...listOf(result.overflow)].filter((cell) => isObject(cell) && !(cell.status === 'trip' && cell.raw === null));
  // A cell a stand-in fills holds nothing of the wiki's item, and neither does one that holds more to
  // heal with: its group is not found, unless the setup wears the wiki's item.
  const filledOf = (cell) => isWornOf(cell) || (!notFoundSaid(cell) && !['spare', 'trip'].includes(cell.status) && cell.held !== 0 && !isObject(cell.standIn));
  for (const cell of gridCells) {
    const name = nameOf(cell);
    sort(false, name, !gridCells.some((other) => lower(nameOf(other)) === lower(name) && filledOf(other)));
  }
  for (const rune of listOf(pouch?.runes)) sort(true, nameOf(rune), runeNotFound(rune));
  const listed = new Set();
  for (const entry of listOf(result.notFound)) {
    const name = nameOf(entry);
    const key = keyOf(entry?.inPouch === true, name);
    if (listed.has(key)) fault('not found', `${name} is listed twice`);
    listed.add(key);
    if (!expected.has(key)) fault('not found', found.has(key) ? `${name} is listed, and something of it was found` : `${name} is listed, and the inventory does not name it`);
    if (entry?.price !== null && !(Number.isFinite(entry?.price) && entry.price > 0)) fault('not found', `${name} has the price ${entry?.price}`);
  }
  for (const [key, name] of expected) {
    if (!listed.has(key)) fault('not found', `${name} was not found and is not listed`);
  }
  if (tripOn) checkTrip(result, placed, ctx, call, { worn: listOf(roles?.worn), carried, required: isObject(trip) && trip.required !== undefined ? trip.required : requiredFor(ctx, call) }, fault);
  else if (isObject(result.trip)) fault('trip', 'a trip where none was asked for');
  return problems;
}

// One slot of the full trip (trip.js), counted in `drawn` as the item it holds: asked for, one item of the
// bank the user did not mark as unusable, said why, and in a slot the wiki leaves free or in one of the
// wiki's cells, which keeps its raw.
function checkTripCell(where, cell, shown, ctx, tripOn, drawn, fault) {
  if (!tripOn) fault(where, 'a slot of the trip where no trip was asked for');
  if (cell !== null && shown.raw !== cell.raw) fault(where, "the cell is not the wiki's");
  if (cell === null && (shown.raw !== null || shown.ref !== null)) fault(where, 'a slot the wiki leaves free names a wiki item');
  if (shown.held !== 1) fault(where, `the trip packs ${String(shown.held)} in one slot`);
  if (shown.reason?.code !== 'TRIP_SLOT') fault(where, `the slot of the trip says ${String(shown.reason?.code)}`);
  const id = shown.chosen?.id;
  if (!Number.isInteger(id)) {
    fault(where, 'the slot of the trip holds no item');
    return;
  }
  const name = shown.chosen.wikiName ?? '';
  if (ctx.ownership.marked(id)) fault(where, `the trip packs ${name}, which the user marked as something they cannot use`);
  const ids = [...ctx.index.idsOfPage(ctx.index.row(id)?.page ?? name), id];
  const sum = drawn.get(lower(name)) ?? { name, held: 0, ids: [] };
  drawn.set(lower(name), { name, held: sum.held + 1, ids: [...sum.ids, ...ids] });
}

// The rules of the full trip (the rulings of part B, 12), worked out from the result alone: no slot of
// the 28 free while the bank has food or a prayer restore left; never more of an item than the bank
// holds, what the setup wears and carries counted; at most two slots of a boost (or a stamina, antifire
// or antipoison potion) that stands in for the wiki's own; the share of prayer restores (a third at a
// boss, half on a task, one in six below Prayer 37; one to three Saradomin brews), where the trip packs
// food while restores are left or restores while food is; what the Slayer table asks to be carried is
// packed; nothing packed for a skilling boss or place, and no food there. The line above the grid says
// what was added, and the bag is packed in order: what is needed and the special, the boost, the
// protection, restores, food, the way out last.
function checkTrip(result, placed, ctx, call, { worn, carried, required }, fault) {
  const { index, ownership } = ctx;
  const classIndex = classesOf(ctx);
  const slots = placed.slice(0, SLOTS);
  const trip = slots.filter(([, , shown]) => shown?.status === 'trip');
  const pageOfId = (id) => (Number.isInteger(id) ? index.row(id)?.page ?? index.nameOf(id) : null);
  const idOf = (shown) => (!(shown?.held > 0) ? null
    : isObject(shown.standIn) ? shown.standIn.ownedId
      : (['substitute', 'placeholder', 'spare', 'trip'].includes(shown.status) ? shown.chosen : shown.heldAs ?? shown.ref)?.id ?? null);
  const job = (id) => (Number.isInteger(id) ? classIndex.jobOf(id) : null);
  const isBrew = (id) => lower(pageOfId(id)) === lower(BREW);
  const heals = (id) => job(id) === FOOD || isBrew(id);
  const restores = (id) => job(id) === 'prayerRestore';
  const activity = call?.activity;
  const skilling = activity?.skilling === true || activity?.kind === 'skilling';
  if (skilling || /gauntlet/i.test(String(activity?.id ?? ''))) {
    for (const [where, , shown] of trip) fault(where, heals(shown.chosen?.id) ? 'food in an inventory of a skilling setup' : 'GearScape packs a slot of a setup that packs no trip');
    return;
  }

  // What the setup holds of each page: drawn, worn, and carried where no cell draws it. A cell of the
  // wiki's own item is held to every id its name stands for, as the cell counts them ("Coins" held as
  // the item Coins of another page).
  const held = new Map();
  const count = (id, n = 1, more = []) => {
    const page = pageOfId(id);
    if (page !== null) held.set(page, { n: (held.get(page)?.n ?? 0) + n, ids: [...(held.get(page)?.ids ?? []), id, ...more] });
  };
  for (const [, cell, shown] of placed) {
    const id = idOf(shown);
    const own = cell?.kind === 'item' && !isObject(shown?.standIn) && !['substitute', 'placeholder', 'spare', 'trip'].includes(shown?.status);
    if (id !== null) count(id, shown.held, own ? countedIds(cell, ctx) : []);
  }
  for (const id of worn) count(id);
  for (const entry of listOf(carried)) {
    if (Number.isInteger(entry?.ownedId) && !held.has(pageOfId(entry.ownedId))) count(entry.ownedId);
  }
  for (const [page, { n, ids }] of held) {
    const total = ownership.total([...index.idsOfPage(page), ...ids].filter((id, i, all) => all.indexOf(id) === i));
    if (n > total) fault('held', `the setup holds ${n} of ${page}, and ${total} ${total === 1 ? 'is' : 'are'} in the bank`);
  }
  // Left in the bank: more of a page than the setup holds, which the Wilderness lets the player take.
  const cheap = (id) => !carriesRisk(ctx, call, 'bank') || isCheap(riskOf(ctx, id), call.risk.limit);
  const leftOf = (ids) => ids.some((id) => {
    const page = pageOfId(id);
    return ownership.total(index.idsOfPage(page)) > (held.get(page)?.n ?? 0) && index.idsOfPage(page).some((each) => ownership.qty(each) > 0 && !ownership.marked(each) && cheap(each));
  });
  const foodIds = [...classIndex.standIns(FOOD).flatMap((member) => member.ids), ...index.idsOfPage(BREW)];
  const restoreIds = classIndex.members('prayerRestore').flatMap((member) => member.ids);
  const foodLeft = leftOf(foodIds);
  const restoreLeft = leftOf(restoreIds);

  // The share of prayer restores among the supplies.
  const supplies = slots.map(([, , shown]) => idOf(shown));
  const n = { restore: supplies.filter(restores).length, food: supplies.filter((id) => id !== null && heals(id)).length, brew: supplies.filter((id) => id !== null && isBrew(id)).length };
  const free = supplies.filter((id) => id === null).length;
  const level = sectionValue(ctx.account, 'skills')?.prayer?.level;
  const share = Number.isInteger(level) && level < 37 ? 1 / 6 : activity?.kind === 'boss' ? 1 / 3 : 1 / 2;
  const asked = Math.max(Math.round((n.restore + n.food + free) * share), Math.ceil(n.brew / 3));
  // No slot free while the bank has something to heal with, nor while it has prayer restores the share
  // still asks for: without food, no more restores than that.
  if (foodLeft || (restoreLeft && n.restore < asked)) {
    for (const [where, , shown] of slots) {
      if (idOf(shown) === null) fault(where, `the slot is free, and the bank has ${foodLeft ? 'food' : 'prayer restores'} left`);
    }
  }
  // A stand-in fills two slots at most.
  const stood = new Map();
  for (const [, , shown] of slots) {
    const of = shown?.status === 'substitute' && !isObject(shown.standIn) ? job(idOf(shown)) : null;
    if (['meleeBoost', 'rangedBoost', 'magicBoost', 'stamina', 'antifire', 'superAntifire', 'antipoison', 'antivenom'].includes(of)) stood.set(of, (stood.get(of) ?? 0) + 1);
  }
  for (const [of, n] of stood) {
    if (n > 2) fault('grid', `${n} slots of ${of} stand in for the wiki's, two at most`);
  }
  // Food packed while the share asks for more restores, and restores beyond it while food is left or
  // slots stay free.
  const tripOf = (is) => trip.filter(([, , shown]) => is(shown.chosen?.id)).length;
  if (tripOf(heals) > 0 && restoreLeft && n.restore < asked) fault('trip', `${n.restore} prayer restores of ${n.restore + n.food + free} supplies, and the share asks for ${asked}`);
  if (tripOf(restores) > 0 && (foodLeft || free > 0) && n.restore > asked) fault('trip', `${n.restore} prayer restores of ${n.restore + n.food + free} supplies, and the share asks for ${asked}`);
  // What the Slayer table asks to be carried.
  const autoKill = sectionValue(ctx.account, 'slayer')?.autoKill;
  const inUse = [...placed.map(([, , shown]) => idOf(shown)), ...worn].filter(Number.isInteger);
  for (const row of listOf(required?.inventory)) {
    if (row.reminder || row.conditional || row.row?.strength !== 'required' || !(row.item?.have > 0)) continue;
    if (isObject(autoKill) && autoKill[row.row?.autoKill] === true) continue;
    if (!inUse.some((id) => listOf(row.ids).includes(id))) fault('trip', `${index.nameOf(row.item.id)} is needed against ${row.against}, and is not packed`);
  }

  // The line above the grid, and the order of the bag.
  const lines = listOf(result.trip?.lines);
  const filled = lines.find((line) => line?.code === 'TRIP_FILLED') ?? null;
  if (trip.length > 0 && filled?.params?.n !== trip.length) fault('trip', `${trip.length} slots are packed, and the line says ${String(filled?.params?.n ?? 'nothing')}`);
  if (trip.length === 0 && filled !== null) fault('trip', 'the line says slots were packed, and none was');
  // A slot of the wiki's own cells is not called free.
  const ofWiki = trip.some(([, cell]) => cell !== null);
  if (filled !== null && (filled.params?.replaced === true) !== ofWiki) fault('trip', ofWiki ? "the line calls every slot free, and some held an item of the wiki's" : "the line says slots of the wiki's were filled, and every one was free");
  // The slots that stay free are said once, and the line counts them.
  const empty = lines.find((line) => line?.code === 'TRIP_EMPTY') ?? null;
  if (free > 0 && empty?.params?.n !== free) fault('trip', `${free} slots stay free, and the line says ${String(empty?.params?.n ?? 'nothing')}`);
  if (free === 0 && empty !== null) fault('trip', 'the line says slots stay free, and none does');
  if (isObject(result.trip) && lines.length === 0) fault('trip', 'a trip with nothing to say');
  const order = ['required', 'special', 'runes', 'boost', 'protection', 'restore', 'food', 'out'];
  const whats = trip.filter(([, , shown]) => shown.reason?.params?.why !== 'room').map(([where, , shown]) => [where, shown.reason?.params?.what]);
  whats.forEach(([where, what], i) => {
    if (what === 'out' && i !== whats.length - 1) fault(where, 'the way out is not the last slot packed');
    else if (i > 0 && what !== 'out' && order.indexOf(what) < order.indexOf(whats[i - 1][1]) && whats[i - 1][1] !== 'out') fault(where, `${what} is packed after ${whats[i - 1][1]}`);
  });
}
