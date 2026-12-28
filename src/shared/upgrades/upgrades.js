// Upgrades: what the account should get next, over the bosses open to it (the stage 3b part 2 plan,
// section 6, and the rulings of the project lead of 2026-12-12).
//
// The heart of it is ruling 1: an item is an upgrade at a boss only where GearScape itself would wear it
// there if the bank held it. So the list is made in two steps. The wiki's lists are the filter: an item the
// bank does not hold, named on a higher row than what is worn now, or where nothing is worn. Then every
// claim the filter lets through is tried: the item is put in the bank, and the walk of "From my bank"
// (selectSlots()) is asked again for that table. Whatever decides a pick there (a set that only works whole,
// a mark "I can't use this", the bank's best above a lower row, the ammunition of a weapon, the limit of a
// Wilderness setup) decides the claim with it, and no rule of it is written a second time here. A walk is a
// third of a millisecond, so all claims are tried, and the number "23 bosses" is a count of setups that
// wear the item.
//
// What the walk does not say is asked besides:
//   - Where what is worn now is on no row of the list, the lists of the wiki must not place it above the
//     item more often than below it (order.js).
//   - The setup as a whole must gain. A weapon whose ammunition the bank has not may cost more in another
//     slot than it gives, and a shield a page asks for may take the weapon for both hands away.
//   - The item must be one the account can wear: the row of wear-requirements.json is met. An item whose row
//     is unmet, not read, or not known of the account is counted and not shown.
//
// Each entry is measured against the bank as it is now, never against another entry. Nothing here looks at
// damage: the order of the list is how much higher the wiki lists the item (the weights of coverage.js).

import { IRON_MODES } from '../account.js';
import { createOwnership } from '../items/ownership.js';
import { describeReq, evaluateReq } from '../requirements/evaluate.js';
import { hasWord } from '../setup/activity.js';
import { Q_FILL, WEIGHTS, orderVariants, q } from '../setup/coverage.js';
import { refView, reqContext, tradeOf } from '../setup/context.js';
import { reason } from '../setup/reasons.js';
import { selectSlots } from '../setup/select.js';
import { losesTo } from './order.js';

// How many walks are made between two turns of the event loop (ruling 10): about 8 ms of work.
export const WALKS_A_TURN = 25;
// The groups of the page, with what stands over each. `all` is the one list of an account whose cash is not
// known, and of an ironman.
export const HEADINGS = Object.freeze({
  buy: 'You can buy now', save: 'Worth saving for', all: 'Gear to go for', unpriced: 'No price known', earn: 'To earn',
});
// How many entries of a group are shown before "Show more" (ruling 6).
export const SHOWN = Object.freeze({ buy: 10, save: 5, all: 10, unpriced: 5, earn: 5 });
// What the items of "Worth saving for" are parted by: a price up to each of these, and above.
export const PRICE_BANDS = Object.freeze([1e6, 1e7, 1e8, null]);
// The combat styles a table is written for, in the order the page's style filter shows them. An
// entry's `styles` holds those it improves, each once, in this order; the combatClass of a variant
// is one of these or null (a table of no single style).
export const COMBAT_STYLES = Object.freeze(['melee', 'ranged', 'magic']);

// The lists of a table that are no worn slot to improve: the special-attack weapons are carried, and
// ammunition goes with the weapon.
const NOT_OFFERED = ['special', 'ammo'];
// The weapons that are spent as they are used, by their category in the equipment data: what is thrown,
// and chinchompas. One costs little and a trip takes hundreds, so like ammunition they are no gear to get
// once. A blowpipe is filed under Thrown too, and fires darts: it is no such weapon.
const SPENT = ['Thrown', 'Chinchompas'];
// A table the wiki writes for free-to-play names the best a free-to-play player can wear: at Brutus a Maple
// shortbow, and no Toxic blowpipe.
const FREE_TO_PLAY = ['free-to-play'];

const listOf = (value) => (Array.isArray(value) ? value : []);
const wornSlot = (list) => (list === 'twoHanded' ? 'weapon' : list);
const round = (value) => Math.round(value * 1e4) / 1e4;
const isBlowpipe = (name) => /\bblowpipe\b/i.test(name);
const isDart = (name) => /\bdart\b/i.test(name);

// --- What a list offers ---------------------------------------------------------------------------
// The rules of what a list of the wiki can offer at all, whatever the bank holds. The table of wear
// requirements is written for the same items (scripts/data/build-wear-requirements.mjs), so it reads them
// from here.

// list: the key of a list of a gear table. → the worn slot it offers an item for (a weapon for both hands is
// a weapon), or null for a list that offers none.
export const offeredSlot = (list) => (NOT_OFFERED.includes(list) ? null : wornSlot(list));

// index: the wiki item index. list: the key of a list. id: an item id. → whether the list can offer that
// item: it is worn in the slot of the list, and it is not spent as it is used. A wiki cell can name a weapon
// and its ammunition together ("Karil's crossbow + Bolt rack"), or bolts on a row of their own in the list
// of the weapons: those are worn in the ammunition slot.
export function fitsList(index, list, id) {
  const slot = offeredSlot(list);
  const row = index.equipmentFor(id);
  if (slot === null || row?.slot !== slot) return false;
  return !SPENT.includes(row.category) || isBlowpipe(String(row.name ?? ''));
}

// cell: a cell of a list, { parts: [{ tiers: [{ alts: [{ ref }] }] }] }, as the gear table or a setup view
// holds it. → [{ ref, tier }]: the alternatives it offers, with the tier (from 1) each stands in. Of a cell
// "A + B" only the first part is the wiki's choice: the other is brought beside it. A dart named with a
// blowpipe is what the blowpipe fires.
export function offeredOf(cell) {
  const parts = listOf(cell?.parts);
  if (parts.length === 0) return [];
  const beside = parts.flatMap((part) => listOf(part.tiers)).flatMap((tier) => listOf(tier.alts)).some(({ ref }) => isBlowpipe(String(ref?.wikiName ?? '')));
  return listOf(parts[0].tiers).flatMap(({ alts }, at) => listOf(alts)
    .filter(({ ref }) => !(beside && isDart(String(ref?.wikiName ?? ''))))
    .map(({ ref }) => ({ ref, tier: at + 1 })));
}

// --- The places ---------------------------------------------------------------------------------

// bosses: [{ entry: BossEntry, state, call: SetupCall without a variant, summaries: [VariantSummary] }], one
// per boss of the catalogue in its order, as the boss list works them out; `state` is the one of its row.
// slayer: { call, summaries } of the wiki's general Slayer setup (the activity "slayer:hellhounds"), or null.
// → [UpgradePlace { activityId, name, slayer, call, summaries, members }]: where an item can be an upgrade. A
// boss counts with a setup, open to the account, and fought outside the Wilderness, where the risk mode says
// what to wear. Bosses that share one page (the three Dagannoth Kings) share its tables, and are one place;
// members: [{ activityId, name }] of each boss of it (none for the Slayer setup), the one a setup of the page
// is for opened by it (bossOf()).
export function placesOf(bosses, slayer = null) {
  const open = listOf(bosses).filter(({ entry, state, call }) => entry.activity !== null && entry.activity.skilling !== true && state !== 'locked' && call.zone !== 'in');
  const byPage = new Map();
  for (const boss of open) {
    const page = boss.entry.strategyPage ?? boss.entry.key;
    byPage.set(page, [...(byPage.get(page) ?? []), boss]);
  }
  const places = [...byPage].map(([page, [first, ...others]]) => ({
    activityId: first.entry.activity.id,
    name: others.length > 0 ? page.replace(/\/Strategies$/, '') : first.entry.name,
    slayer: false,
    call: first.call,
    summaries: first.summaries,
    members: [first, ...others].map(({ entry }) => ({ activityId: entry.activity.id, name: entry.name })),
  }));
  return slayer === null ? places : [...places, { activityId: slayer.call.activity.id, name: 'Slayer', slayer: true, call: slayer.call, summaries: slayer.summaries, members: [] }];
}

const wordsOf = (name) => String(name).toLowerCase().split(/[^a-z0-9']+/).filter((word) => word !== '');

// place: an UpgradePlace. variant: a setup of its page. → the activityId of the boss the setup is for: of
// bosses that share the page, the one whose own word its name holds ("Magic (Rex only)" is Dagannoth Rex's),
// else the place's own, that of the first of them. A setup opens on that boss in the Bosses view.
function bossOf(place, variant) {
  const members = listOf(place.members);
  if (members.length < 2) return place.activityId;
  const shared = members.map(({ name }) => wordsOf(name)).reduce((common, words) => common.filter((word) => words.includes(word)));
  const label = new Set(wordsOf([variant.label, variant.tabLabel].filter((each) => typeof each === 'string').join(' ')));
  return members.find(({ name }) => wordsOf(name).some((word) => !shared.includes(word) && label.has(word)))?.activityId ?? place.activityId;
}

// The tables of a place that say what to wear: of each combat style the whole one that fits the bank best.
// None written for a special purpose, for free-to-play, or for an account that has what this one lacks.
// → [{ place, variant, call }], call the one of the place with that variant. The portfolio asks the same
// tables where an item is needed (portfolio/needs.js).
export function tablesOf(place) {
  const byStyle = new Map();
  for (const summary of orderVariants(place.summaries)) {
    if (summary.kind !== 'table' || summary.partial || summary.special || summary.avoid || summary.requires.some(({ status }) => status === 'unmet')) continue;
    const variant = place.call.activity.variants.find(({ id }) => id === summary.id);
    if (variant === undefined || hasWord(FREE_TO_PLAY, [variant.label, variant.tabLabel, variant.style])) continue;
    const style = variant.combatClass ?? 'mixed';
    if (!byStyle.has(style)) byStyle.set(style, { place, variant, call: { ...place.call, variant } });
  }
  return [...byStyle.values()];
}

// --- What a setup is worth, by the rows of its list ------------------------------------------------

// The place a pick has in the list: its own, or that of the listed item it is worn above (better.js).
const placeOf = (pick) => (pick === null ? null : Number.isInteger(pick.wikiRow) ? { row: pick.wikiRow, tier: pick.wikiTier ?? 1 } : pick.above ?? null);
// As coverageOf() counts a slot.
function worthOf(pick) {
  if (pick === null) return 0;
  const place = placeOf(pick);
  return place === null ? Q_FILL : q(place.row, place.tier ?? 1);
}
// The worth of every slot a table lists. A weapon for both hands gives up the shield by the wiki's own
// order of the weapons, so the shield is no part of a comparison with one.
const wholeWorth = (variant, slots, withShield) => [...new Set(Object.keys(variant.gear.slots).map(wornSlot))]
  .filter((slot) => Object.hasOwn(WEIGHTS, slot) && (slot !== 'shield' || withShield))
  .reduce((sum, slot) => sum + WEIGHTS[slot] * worthOf(slots[slot].pick), 0);

// --- The filter ----------------------------------------------------------------------------------

// The items the lists of a table name above what is worn there now, which the lists offer (offeredOf(),
// fitsList()) and the bank does not hold. → [{ ref, slot, row, tier }], in the order of the lists. Where the
// table lists weapons and the account wields none of them there, the engine keeps the slot empty: there is
// no fight in that style to be better at, and the table offers a weapon alone.
function namedAbove(ctx, { variant }, worn) {
  const lists = Object.keys(variant.gear.slots);
  const armless = worn.weapon?.pick === null && lists.some((list) => offeredSlot(list) === 'weapon');
  return Object.entries(variant.gear.slots).filter(([list]) => offeredSlot(list) !== null && !(armless && offeredSlot(list) !== 'weapon')).flatMap(([list, cells]) => {
    const slot = offeredSlot(list);
    const now = placeOf(worn[slot].pick)?.row ?? Infinity;
    return cells.filter((cell) => cell.row < now).flatMap((cell) => offeredOf(cell)
      .filter(({ ref }) => ref.kind === 'item' && listOf(ref.itemIds).some((id) => fitsList(ctx.index, list, id)) && ctx.ownership.find(ref) === null)
      .map(({ ref, tier }) => ({ ref, slot, row: cell.row, tier })));
  });
}

// What an item is to this page, whatever a list calls it: "Abyssal dagger" and "Abyssal dagger (p++)" are
// two names of one item page, and buying either gives the item.
const itemKey = (ctx, ref) => (ctx.index.row(ref.displayId)?.page ?? ref.wikiName).toLowerCase();

// The id the item has once it is in the bank: one the name itself names, which can be worn in that slot as
// it is. undefined where no version of it can.
function wearableId(ctx, ref, slot) {
  const fits = (id) => ctx.index.versionClass(id) === 'usable' && ctx.index.equipmentFor(id)?.slot === slot;
  return listOf(ref.exactIds).find(fits) ?? ref.itemIds.filter((id) => !listOf(ref.alsoIds).includes(id)).find(fits);
}

// --- The proof -----------------------------------------------------------------------------------

// The context of the same account with one more item in its bank. The account it is given stays as it is.
function holding(ctx, id) {
  const { account } = ctx;
  const { bank } = account.sections;
  const more = { ...account, sections: { ...account.sections, bank: { ...bank, value: { ...bank.value, items: [...bank.value.items, { id, qty: 1 }] } } } };
  return { ...ctx, account: more, ownership: createOwnership({ account: more, index: ctx.index, sets: ctx.sets }) };
}

// ctx: the context as it is. table: { place, variant, call, worn }. found: { slot, places } of the item in
// that table, places the Map<row, tier> of where its list names it. after: the walk with the item in the bank.
// → { row, tier, from, current, gain } of the claim, or null where it does not hold.
function claimOf(ctx, id, { variant, worn }, { slot, places }, after) {
  const { pick } = after.slots[slot];
  if (pick?.ownedId !== id || !places.has(pick.wikiRow)) return null;
  const now = worn.slots[slot].pick;
  // A lesser form of a listed item (better.js) is worn in that item's place but named on no row of its
  // own, so for the row the account wears from it counts as off the table, as a fill does.
  const onTable = now !== null && Number.isInteger(now.wikiRow) && now.lesser === undefined;
  if (now !== null && !onTable && losesTo(ctx, slot, id, now.ownedId)) return null;
  const withShield = !worn.twoHanded && !after.twoHanded;
  if (round(wholeWorth(variant, after.slots, withShield) - wholeWorth(variant, worn.slots, withShield)) <= 0) return null;
  return {
    row: pick.wikiRow,
    tier: pick.wikiTier ?? 1,
    from: onTable ? now.wikiRow : null,
    current: now === null ? null : { id: now.ownedId, name: now.name },
    gain: round(WEIGHTS[slot] * (worthOf(pick) - worthOf(now))),
  };
}

// → whether what an item is better at is worth a line: two places, or one for a weapon the wiki puts first
// there. A Dragon hunter lance is worth its price for one dragon; the fourth staff of one list is not.
const isWorthALine = (slot, at) => at.length >= 2 || (slot === 'weapon' && at.length === 1 && at[0].row === 1);

// --- What can be worn, and what it costs -----------------------------------------------------------

// wear: the table wear-requirements.json. → (names, page) → its reviewed row for the first of the names
// that has one, however it is written, else the row of the item's page; null where there is none: what it
// asks is then not read. A row is named by the page the wiki answers with, so an item the wiki renames finds
// its row once the item index has the new title, though the lists write a name the row does not know.
function wearLookup(wear) {
  const reviewed = listOf(wear?.rows).filter((row) => row.reviewed === true);
  const byName = new Map(reviewed.flatMap((row) => row.names.map((name) => [name.toLowerCase(), row])));
  const byPage = new Map(reviewed.filter((row) => typeof row.page === 'string').map((row) => [row.page.toLowerCase(), row]));
  return (names, page) => names.map((name) => byName.get(name.toLowerCase())).find((row) => row !== undefined)
    ?? (typeof page === 'string' ? byPage.get(page.toLowerCase()) : undefined) ?? null;
}

// The line of a met row under an entry (ruling 4).
function wearReason({ requires, says, note }) {
  const more = typeof note === 'string' ? { note } : {};
  return requires === null ? reason('UPGRADE_WEAR_NONE', { says, ...more }) : reason('UPGRADE_WEAR', { requirement: describeReq(requires), ...more });
}

// What a milestone gives, as item ids: of alternatives the first alone. Its other ones are the better items
// that take its place (an Avernic defender counts as the Dragon defender it is made from), and the milestone
// is no way to those.
function givenBy(have) {
  if (have?.t === 'item') return listOf(have.anyOf);
  if (have?.t === 'any') return givenBy(have.of[0]);
  return have?.t === 'all' ? have.of.flatMap(givenBy) : [];
}

// The order inside a group: by the score, then at more bosses, then the cheaper, then by name.
const byScore = (a, b) => b.score - a.score || b.at.length - a.at.length || (a.price ?? Infinity) - (b.price ?? Infinity) || a.name.localeCompare(b.name, 'en');

// The groups of Next steps (STEP_GROUPS and the unknown one of src/shared/progress/rank.js), in their order.
const STEPS = ['now', 'almost', 'later', 'unknown'];
const stepRank = (entry) => (entry.step === null ? STEPS.length : STEPS.indexOf(entry.step.params.step));

// --- The list ------------------------------------------------------------------------------------

// ctx: the SetupContext of the account. places: from placesOf(). wear: the table wear-requirements.json.
// milestones: the rows of the progress catalogue ({ id, have } is read). gp: the coins of the account, null
// where that is not known. stepOf: see earnInSteps(), or null. yieldImpl: () → a promise, the turn the event
// loop gets after every place and after WALKS_A_TURN walks; where it fails, so does this.
// → UpgradesModel { state: 'ok'|'noBank', ironman, gp, order: Reason|null, groups, hidden: Reason|null,
//     none: Reason|null }, plain data.
//   groups: [{ key, heading, upTo?, shown, entries: [UpgradeEntry] }], none of them empty, in the order of
//     the page: `buy`; `save` once per price band, with upTo its highest price or null; `unpriced`; or in
//     their place `all`, without known cash, without prices, or for an ironman; then `earn`.
//   UpgradeEntry { id, name, image, slot, price: number|null, score, styles: string[], bosses, slayer,
//     reason, at, wear: Reason, goalId: string|null, step: Reason|null }. bosses: at how many it is better;
//     slayer: whether for Slayer too. styles: the combat styles it improves (a subset of COMBAT_STYLES,
//     each once; empty for an item worn only in tables of no single style), which the page's style filter
//     reads. goalId: of an entry to earn, the goal of Next steps that gives it; step: where that goal
//     stands there (earnInSteps()).
//   at: [{ activityId, name, variantId, setup, row, tier, from, current: { id, name }|null, gain, reason }],
//     every place it is better at, the most gained first, each the setup that wears it with it in the bank.
//   hidden: what the page leaves out and why. none: said where there is no entry.
export async function buildUpgrades({ ctx, places, wear, milestones = [], gp = null, stepOf = null, yieldImpl = async () => {} }) {
  const ironman = IRON_MODES.includes(ctx.account?.mode);
  if (ctx.ownership.bankKnown !== true) return { state: 'noBank', ironman, gp: null, order: null, groups: [], hidden: null, none: null };

  // What every table wears now, and what its lists name above it.
  const items = new Map();
  for (const place of places) {
    for (const table of tablesOf(place)) {
      const worn = selectSlots(ctx, table.call, { explain: false, protect: false });
      for (const { ref, slot, row, tier } of namedAbove(ctx, table, worn.slots)) {
        const key = itemKey(ctx, ref);
        if (!items.has(key)) items.set(key, { slot, names: new Map(), tables: new Map() });
        const item = items.get(key);
        if (item.slot !== slot) continue;
        item.names.set(ref.wikiName, { ref, times: (item.names.get(ref.wikiName)?.times ?? 0) + 1 });
        if (!item.tables.has(table)) item.tables.set(table, { table: { ...table, worn }, slot, places: new Map() });
        const rows = item.tables.get(table).places;
        if (!rows.has(row)) rows.set(row, tier);
      }
    }
    await yieldImpl();
  }

  // Each of them in the bank, and every table that named it walked again.
  const better = [];
  let walks = 0;
  for (const { slot, names, tables } of items.values()) {
    // Under the name the lists write most, of names written as often the first.
    const written = [...names.values()].sort((a, b) => b.times - a.times).map(({ ref }) => ref);
    const ref = written[0];
    const id = wearableId(ctx, ref, slot);
    if (id === undefined) continue;
    const with1 = holding(ctx, id);
    const byPlace = new Map();
    // The combat style of the table that won each place, so the entry can say which styles it is an
    // upgrade for. Kept beside byPlace so the places themselves stay as they were.
    const styleAt = new Map();
    for (const found of tables.values()) {
      const claim = claimOf(ctx, id, found.table, found, selectSlots(with1, found.table.call, { explain: false, protect: false }));
      const { place, variant } = found.table;
      // One table of a place counts, the one the item lifts the most.
      if (claim !== null && claim.gain > (byPlace.get(place)?.gain ?? 0)) {
        byPlace.set(place, { activityId: bossOf(place, variant), name: place.name, slayer: place.slayer, variantId: variant.id, setup: variant.label, ...claim });
        styleAt.set(place, variant.combatClass ?? null);
      }
      walks += 1;
      if (walks % WALKS_A_TURN === 0) await yieldImpl();
    }
    const at = [...byPlace.values()].sort((a, b) => b.gain - a.gain);
    // The combat styles it improves, each once, in a fixed order. An item worn only in tables of no
    // style (a mixed table) carries none, and the page treats it as one every style filter keeps.
    const styles = COMBAT_STYLES.filter((style) => [...styleAt.values()].includes(style));
    if (isWorthALine(slot, at)) better.push({ id, ref, names: written.map((each) => each.wikiName), slot, at, score: round(at.reduce((sum, { gain }) => sum + gain, 0)), styles });
  }

  const model = modelOf(ctx, better, { wear, milestones, gp: ironman ? null : gp, ironman });
  return stepOf === null ? model : earnInSteps(model, stepOf);
}

// model: from buildUpgrades(). stepOf: (goalId) → the group of Next steps the goal stands in ('now',
// 'almost', 'later' or 'unknown'), or null where Next steps does not list it. → the model with the items to
// earn in the order of those groups, the score's within each, and each with the line that says where its
// goal stands; those whose goal is not listed come last, with no line. A goal the account cannot reach yet
// is no better a way to an item than one it can (the review of the Upgrades page). The engines order the
// list the same way with Next steps as it is when the page is asked for, which the list is not built again
// for. A new object; the model it is given stays as it is.
export function earnInSteps(model, stepOf) {
  const at = model.groups.findIndex((group) => group.key === 'earn');
  if (at === -1) return model;
  const stepped = model.groups[at].entries.map((entry) => {
    const step = stepOf(entry.goalId);
    return { ...entry, step: STEPS.includes(step) ? reason('UPGRADE_EARN_STEP', { step }) : null };
  });
  const earn = { ...model.groups[at], entries: stepped.sort((a, b) => stepRank(a) - stepRank(b) || byScore(a, b)) };
  return { ...model, groups: model.groups.map((group, k) => (k === at ? earn : group)) };
}

// The items that are better, parted into what the page shows and what it counts.
function modelOf(ctx, better, { wear, milestones, gp, ironman }) {
  const rowFor = wearLookup(wear);
  const asked = reqContext(ctx, null);
  const hidden = { unmet: 0, unread: 0, unknown: 0, noGoal: 0 };
  const entries = [];
  const earn = new Map();
  for (const item of better) {
    const { price, tradeable } = tradeOf(ctx, item.ref);
    const row = rowFor(item.names, ctx.index.row(item.id)?.page);
    const status = row === null ? 'unread' : row.requires === null ? 'met' : evaluateReq(row.requires, asked).status;
    const goal = tradeable === false ? milestones.find(({ have }) => givenBy(have).some((id) => item.ref.itemIds.includes(id))) : null;
    if (goal === undefined) hidden.noGoal += 1;
    else if (status !== 'met') hidden[status] += 1;
    else if (goal === null) entries.push({ ...entryOf(ctx, item), price: ironman ? null : price, wear: wearReason(row), goalId: null, step: null });
    // A goal stands once, with the item of it that lifts the account most.
    else if ((earn.get(goal.id)?.score ?? 0) < item.score) earn.set(goal.id, { ...entryOf(ctx, item), price: null, wear: wearReason(row), goalId: `unlock:${goal.id}`, step: null });
  }

  const groups = groupsOf(entries, { gp, split: !ironman && gp !== null && ctx.prices !== null });
  if (earn.size > 0) groups.push(groupOf('earn', [...earn.values()]));
  return {
    state: 'ok',
    ironman,
    gp,
    order: reason('UPGRADE_ORDER'),
    groups,
    // An ironman reads no word of trading (ruling 5).
    hidden: Object.values(hidden).some((count) => count > 0)
      ? reason('UPGRADE_HIDDEN', { ...Object.fromEntries(Object.entries(hidden).filter(([, count]) => count > 0)), ...(ironman ? { ironman } : {}) })
      : null,
    none: groups.length === 0 ? reason('UPGRADE_NONE') : null,
  };
}

function entryOf(ctx, { id, ref, slot, at, score, styles }) {
  const bosses = at.filter(({ slayer }) => !slayer).length;
  const slayer = bosses < at.length;
  return {
    id,
    name: ref.wikiName,
    image: refView(ctx.index, ref).image,
    slot,
    score,
    styles: listOf(styles),
    bosses,
    slayer,
    reason: reason('UPGRADE_IMPROVES', { ...(bosses > 0 ? { n: bosses } : {}), ...(slayer ? { slayer } : {}) }),
    at: at.map(({ slayer: _, ...place }) => ({
      ...place,
      reason: reason('UPGRADE_AT', {
        boss: place.name, setup: place.setup, row: place.row, ...(place.current === null ? {} : { current: place.current.name }), ...(place.from === null ? {} : { was: place.from }),
      }),
    })),
  };
}

const groupOf = (key, entries, more = {}) => ({ key, heading: HEADINGS[key], ...more, shown: SHOWN[key], entries: [...entries].sort(byScore) });

// What can be bought, by price. split: whether the cash and the prices are known.
function groupsOf(entries, { gp, split }) {
  if (!split) return entries.length === 0 ? [] : [groupOf('all', entries)];
  const priced = entries.filter(({ price }) => price !== null);
  const dear = priced.filter(({ price }) => price > gp);
  const bandOf = (price) => PRICE_BANDS.find((upTo) => upTo === null || price <= upTo);
  return [
    groupOf('buy', priced.filter(({ price }) => price <= gp)),
    ...PRICE_BANDS.map((upTo) => groupOf('save', dear.filter(({ price }) => bandOf(price) === upTo), { upTo })),
    groupOf('unpriced', entries.filter(({ price }) => price === null)),
  ].filter((group) => group.entries.length > 0);
}
