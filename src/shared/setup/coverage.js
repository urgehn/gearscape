// Coverage (amendment 8.2): how much of a variant's wiki lists the bank fills, and the order
// of an activity's variants that follows from it. The numbers of 8.2 stand in this file and
// nowhere else; they are judgements, and the default variant of every activity hangs on them.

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

// picks: { [wornSlot]: { wikiRow, wikiTier } | null }, the pick of each slot. wikiRow is null
//   for a FILL_STAT pick, and a slot without a pick is null or left out.
// listedSlots: the slots the table has a list for; its two weapon lists are the one slot
//   `weapon`. twoHanded: the picked weapon takes both hands.
// → { coverage, filled, listed }: Σ w·value / Σ w over the listed slots, where a wiki pick is
// worth q(row, tier), a fill Q_FILL and an empty slot nothing; how many slots hold a wiki pick;
// how many slots were counted. The shield is not counted next to a two-handed weapon. A pick
// in a slot the table does not list is not counted. No listed slot: coverage 0.
export function coverageOf(picks, listedSlots, twoHanded) {
  const slots = [...new Set((Array.isArray(listedSlots) ? listedSlots : []).map(wornSlot))]
    .filter((slot) => Object.hasOwn(WEIGHTS, slot) && !(twoHanded && slot === 'shield'));

  let weight = 0;
  let value = 0;
  let filled = 0;
  for (const slot of slots) {
    weight += WEIGHTS[slot];
    const pick = picks?.[slot] ?? null;
    if (pick === null) continue;
    const fromWiki = Number.isInteger(pick.wikiRow);
    if (fromWiki) filled += 1;
    value += WEIGHTS[slot] * (fromWiki ? q(pick.wikiRow, pick.wikiTier ?? 1) : Q_FILL);
  }
  return { coverage: weight === 0 ? 0 : value / weight, filled, listed: slots.length };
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

// summaries: [VariantSummary] in wiki order.
// → a new list of the same summaries, the best default first. Table variants: those that list
// only a part of a setup after every whole one; then those with a special-purpose label (a
// diary task, a speedrun, a pure, one phase or one part of a fight) after every table the wiki
// wrote for everyone, however well the bank fits them; then those with an unmet requirement
// after the others; then those whose weapon is a fill or missing after every table of which a
// listed weapon was found; then by coverage; then the better weapon row; then wiki order.
// Example variants have no ranks to choose from and follow in wiki order. So a special-purpose
// table is the first only where the activity has no whole table that is none.
// The weapon stands before the coverage because a setup the wiki wrote around a weapon the
// player has is better advice than a fuller table worn with a weapon the app had to guess:
// the gear of a table is chosen for its weapon. Coverage still decides among the tables with a
// found listed weapon and among those without, and where no table has one nothing changes.
// With an unknown bank no summary has a coverage or a weapon, and what is left is: a whole
// setup, not special, not unmet, wiki order.
export function orderVariants(summaries) {
  const given = (Array.isArray(summaries) ? summaries : []).filter((summary) => summary !== null && typeof summary === 'object');
  const place = new Map(given.map((summary, i) => [summary, i]));
  const tables = given.filter((summary) => summary.kind !== 'example');
  const examples = given.filter((summary) => summary.kind === 'example');

  tables.sort((a, b) =>
    Number(isPartial(a)) - Number(isPartial(b))
    || Number(isSpecial(a)) - Number(isSpecial(b))
    || Number(isUnmet(a)) - Number(isUnmet(b))
    || Number(holdsListedWeapon(b)) - Number(holdsListedWeapon(a))
    || score(b) - score(a)
    // Two rows that are both Infinity must compare as equal, not as NaN.
    || (weaponRow(a) === weaponRow(b) ? 0 : weaponRow(a) - weaponRow(b))
    || place.get(a) - place.get(b));
  return [...tables, ...examples];
}
