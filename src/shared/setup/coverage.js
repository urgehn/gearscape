// Coverage (amendment 8.2): how much of a variant's wiki lists the bank fills, and the order
// of an activity's variants that follows from it. The numbers of 8.2 stand in this file and
// nowhere else; they are judgements, and the default variant of every activity hangs on them.

import { passedModest } from './pastModest.js';
import { isTab } from './strip.js';

// How much a slot counts. The special-attack list is not worn and has no weight.
export const WEIGHTS = Object.freeze({
  weapon: 3,
  head: 1,
  body: 1,
  legs: 1,
  neck: 1,
  cape: 1,
  hands: 1,
  shield: 1,
  feet: 0.75,
  ring: 0.75,
  ammo: 0.5,
});
// What a FILL_STAT pick counts: less than any item the wiki lists.
export const Q_FILL = 0.05;

// A table that lists fewer worn slots than this, or no body or no legs, is a part of a setup:
// on the raid pages the wiki gives the weapon for each room in a table of its own. Among the
// gear tables of the boss pages, 57 list one or two slots and every other one six or more.
export const MIN_FULL_SLOTS = 6;

// A table the task prefers (it is named after the place of the task, or written for the
// Wilderness on a Wilderness task) is shown first when its coverage is at most this far below
// that of the table that would be first without it (amendment 11.6).
export const PREFER_WITHIN = 0.1;
// What a difference of exactly a tenth may be off by as a float: 0.4 - 0.3 is 0.10000000000000003.
const FLOAT_SLACK = 1e-9;

// A pick from the wiki's list loses this many hundredths per row and per tier below the first,
// and never counts less than the floor.
const ROW_STEP = 20;
const TIER_STEP = 5;
const Q_FLOOR = 10;

// The rank quality of a wiki pick: max(0.1, 1 − 0.2·(row − 1) − 0.05·(tier − 1)).
// Worked out in hundredths, so that row 5 is 0.2 and not 0.19999999999999996.
export function q(row, tier) {
  return Math.max(Q_FLOOR, 100 - ROW_STEP * (row - 1) - TIER_STEP * (tier - 1)) / 100;
}

// The two weapon lists of a gear table fill one slot.
const wornSlot = (listed) => (listed === 'twoHanded' ? 'weapon' : listed);

// listedSlots: the slots a gear table has a list for (`twoHanded` is the slot `weapon`, and
// `special` is none). → whether the table lists only a part of a setup: fewer than
// MIN_FULL_SLOTS worn slots, or no body, or no legs. Such a table is covered in full as soon as
// its one weapon is found, which says nothing about the rest of the gear: it does not compete
// with a whole setup for the default variant, and the boss list does not judge gear by it.
export function isPartialTable(listedSlots) {
  const slots = new Set((Array.isArray(listedSlots) ? listedSlots : []).map(wornSlot).filter((slot) => Object.hasOwn(WEIGHTS, slot)));
  return slots.size < MIN_FULL_SLOTS || !slots.has('body') || !slots.has('legs');
}

// picks: { [wornSlot]: { wikiRow, wikiTier, above?, lesser? } | null }, the pick of each slot. wikiRow is null
//   for a FILL_STAT pick, and a slot without a pick is null or left out. A pick worn in the place
//   of a listed item that is not as good (`above`, better.js) counts as that item does: the
//   list is covered as well with it. A lesser form of a listed item (`lesser`, lesserForms.js) stands
//   directly below that one, and counts a tier less.
// listedSlots: the slots the table has a list for; its two weapon lists are the one slot
//   `weapon`. twoHanded: the picked weapon takes both hands.
// → { coverage, filled, higher, listed }: Σ w·value / Σ w over the listed slots, where a wiki pick is
// worth q(row, tier), a fill Q_FILL and an empty slot nothing; how many slots hold a wiki pick, or
// what stands above one; how many of those hold what stands above one, which a sentence about
// `filled` has to say; how many slots were counted. The shield is not counted next to a two-handed weapon. A pick
// in a slot the table does not list is not counted. No listed slot: coverage 0.
export function coverageOf(picks, listedSlots, twoHanded) {
  const slots = [...new Set((Array.isArray(listedSlots) ? listedSlots : []).map(wornSlot))]
    .filter((slot) => Object.hasOwn(WEIGHTS, slot) && !(twoHanded && slot === 'shield'));

  let weight = 0;
  let value = 0;
  let filled = 0;
  let higher = 0;
  for (const slot of slots) {
    weight += WEIGHTS[slot];
    const pick = picks?.[slot] ?? null;
    if (pick === null) continue;
    const { row, tier } = Number.isInteger(pick.wikiRow) ? { row: pick.wikiRow, tier: pick.wikiTier } : pick.above ?? { row: null };
    const fromWiki = Number.isInteger(row);
    if (fromWiki) filled += 1;
    if (fromWiki && !Number.isInteger(pick.wikiRow)) higher += 1;
    value += WEIGHTS[slot] * (fromWiki ? q(row, (tier ?? 1) + (pick.lesser === undefined ? 0 : 1)) : Q_FILL);
  }
  return { coverage: weight === 0 ? 0 : value / weight, filled, higher, listed: slots.length };
}

const isUnmet = (summary) => Array.isArray(summary.requires) && summary.requires.some((requirement) => requirement?.status === 'unmet');
const isSpecial = (summary) => summary.special === true;
const score = (summary) => summary.coverage ?? 0;
// A weapon from the wiki's list by its row; a fill and no weapon after every row.
const weaponRow = (summary) => (Number.isInteger(summary.weapon?.wikiRow) ? summary.weapon.wikiRow : Infinity);

const isPartial = (summary) => summary.partial === true;
// Whether the weapon of the table is one its wiki list names. A fill, a special-attack weapon
// worn as the main weapon and an empty weapon slot have no row.
const holdsListedWeapon = (summary) => Number.isInteger(summary.weapon?.wikiRow);
// What the task says of a table (amendment 11.6): it must be the one shown, it is written for
// somewhere the task is not, or it is written for where the task is.
const isForced = (summary) => summary.forced === true;
const isAvoided = (summary) => summary.avoid === true;
const isPreferred = (summary) => summary.preferred === true;
// What two tables must share for one to be compared with the other by coverage alone.
const footing = (summary) => [isPartial(summary), isSpecial(summary), isAvoided(summary), isUnmet(summary), holdsListedWeapon(summary)].join();

// summaries: [VariantSummary] in wiki order. past: false leaves out the rule of a bank past a table for
// modest gear (pastModest.js), so that what it changes can be told.
// → a new list of the same summaries, the best default first. Table variants: those that list
// only a part of a setup after every whole one; then those with a special-purpose label (a
// diary task, a speedrun, a pure, one phase or one part of a fight) after every table the wiki
// wrote for everyone, however well the bank fits them; then those with an unmet requirement
// after the others; then those whose weapon is a fill or missing after every table of which a
// listed weapon was found; then by coverage; then the better weapon row; then wiki order.
// Example variants have no ranks to choose from and follow in wiki order. So a special-purpose
// table is the first only where the activity has no whole table that is none. An example the
// task forces (one written for the Wilderness, on a task that must be done there) stands after
// the forced tables and before every other table.
// The weapon stands before the coverage because a setup the wiki wrote around a weapon the
// player has is better advice than a fuller table worn with a weapon the app had to guess:
// the gear of a table is chosen for its weapon. Coverage still decides among the tables with a
// found listed weapon and among those without, and where no table has one nothing changes.
// With an unknown bank no summary has a coverage or a weapon, and what is left is: a whole
// setup, not special, not unmet, wiki order.
// A Slayer task adds three things (amendment 11.6), each a flag of the summary:
//   forced     the table is the first of all tables, whatever it is and whatever the bank
//              fills of it: the general Wilderness table on a task that must be done there; an
//              example that is forced comes next;
//   avoid      the table stands where a special-purpose one stands, behind every whole table
//              that is neither: the general Wilderness table on any other task;
//   preferred  the table is moved to the front when it stands on the footing of the table that
//              is first (both a whole setup or a part, special or not, avoided or not, unmet or
//              not, worn with a listed weapon or not) and its coverage is at most PREFER_WITHIN
//              below that table's. Of several the best is moved, and nothing passes a forced table.
// A set tab or a switches tab (setTabs.js) is left out, whatever its coverage: a tab is never the
// default (the set alternative plan, D18). The engines never hand one in; this is a guard.
export function orderVariants(summaries, { past = true } = {}) {
  const given = (Array.isArray(summaries) ? summaries : []).filter((summary) => summary !== null && typeof summary === 'object' && !isTab(summary));
  const place = new Map(given.map((summary, i) => [summary, i]));
  const tables = given.filter((summary) => summary.kind !== 'example');
  const examples = given.filter((summary) => summary.kind === 'example');
  const isDemoted = (summary) => isSpecial(summary) || isAvoided(summary);

  tables.sort((a, b) =>
    Number(isForced(b)) - Number(isForced(a))
    || Number(isPartial(a)) - Number(isPartial(b))
    || Number(isDemoted(a)) - Number(isDemoted(b))
    || Number(isUnmet(a)) - Number(isUnmet(b))
    || Number(holdsListedWeapon(b)) - Number(holdsListedWeapon(a))
    || score(b) - score(a)
    // Two rows that are both Infinity must compare as equal, not as NaN.
    || (weaponRow(a) === weaponRow(b) ? 0 : weaponRow(a) - weaponRow(b))
    || place.get(a) - place.get(b));

  const [first] = tables;
  if (first && !isForced(first) && !isPreferred(first)) {
    const at = tables.findIndex((summary) => isPreferred(summary) && footing(summary) === footing(first)
      && score(first) - score(summary) <= PREFER_WITHIN + FLOAT_SLACK);
    if (at > 0) tables.unshift(...tables.splice(at, 1));
  }
  // A bank past the modest table that is first opens the strongest table of its style (pastModest.js).
  const passed = past ? passedModest(tables) : null;
  if (passed !== null) tables.unshift(...tables.splice(tables.indexOf(passed.opens), 1));
  return [...tables.filter(isForced), ...examples.filter(isForced), ...tables.filter((summary) => !isForced(summary)), ...examples.filter((summary) => !isForced(summary))];
}
