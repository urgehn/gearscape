// Readiness (amendment 13.2 to 13.7): one row of the boss list. For one boss and one account
// it says whether the account may try the boss (`ready`), may try it with something to mind
// (`caution`), is kept out by a requirement (`locked`), or whether that is not known
// (`unknown`), and gives the reasons in four lists: positives, blockers, cautions, unknowns.
//
// The state hangs on the hard requirements and the cautions alone. What the account lacks is
// named as levels, quests and items; the row holds no damage figure and no kill-time estimate.
// Every statement is a Reason of the catalogue.

import { sectionValue } from '../account.js';
import { describeReq, evaluateReq } from '../requirements/evaluate.js';
import { defaultVariantId, readinessVariantId, summariseVariants } from '../setup/buildSetup.js';
import { reqContext } from '../setup/context.js';
import { supplyGaps } from '../setup/inventory.js';
import { reason } from '../setup/reasons.js';
import { SKILLS } from '../skills.js';
import { LADDER_TIERS } from './ladder.js';

// The order of the list (amendment 13.4).
const STATES = ['ready', 'caution', 'unknown', 'locked'];
// What is said in place of the requirements when the wiki's pages about them are missing.
const ALL_REQUIREMENTS = "the wiki's requirements for this boss";
// The two lists of a gear table a weapon is picked from.
const WEAPON_LISTS = ['weapon', 'twoHanded'];

const SKILL_NAMES = new Map(SKILLS.map(({ key, name }) => [key, name]));

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isNumber = (value) => typeof value === 'number' && Number.isFinite(value);
const isText = (value) => typeof value === 'string' && value.trim() !== '';
const listOf = (value) => (Array.isArray(value) ? value : []);
const lower = (value) => (typeof value === 'string' ? value.toLowerCase() : '');
const compareText = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

// A number of a section that maps names to numbers, null when the section or the name is missing.
function numberIn(account, section, name) {
  const table = sectionValue(account, section);
  const value = isObject(table) && typeof name === 'string' && Object.hasOwn(table, name) ? table[name] : null;
  return isNumber(value) ? value : null;
}

// entry: a BossEntry. → the kill count of the boss: the higher of the hiscores activity and
// the count RuneLite keeps, null when neither source has the boss.
export function killCount(entry, account) {
  const counts = [numberIn(account, 'activities', entry?.hiscores), numberIn(account, 'rlKillcount', entry?.rlKey)].filter((count) => count !== null);
  return counts.length > 0 ? Math.max(...counts) : null;
}

// Whether a requirement is met by something that is looked for in the synced containers and by
// nothing else: an item, an amount of coins, or several of those. What the app can say of such
// a requirement that is not met is that it was not found there.
function isLookedFor(req) {
  if (req?.t === 'item' || req?.t === 'gp') return true;
  return (req?.t === 'all' || req?.t === 'any') && listOf(req.of).length > 0 && listOf(req.of).every(isLookedFor);
}

// The hard requirements, each with its answer and the sentence for it. An item or coins that
// are not there are "not found in your synced bank", and only when bank, inventory and worn
// items are all known (the evaluator answers "not known" before that); any other requirement
// that is not met is "Missing".
function hardOf(entry, reqCtx) {
  return listOf(entry.hard).map((req) => {
    const { status, have } = evaluateReq(req, reqCtx);
    const text = describeReq(req);
    if (status === 'met') return { req, status, reason: reason('REQ_MET', { text }) };
    if (status === 'unmet') return { req, status, reason: isLookedFor(req) ? reason('REQ_NOT_FOUND', { text }) : reason('REQ_MISSING', { text, have }) };
    return { req, status: 'unknown', reason: reason('REQ_UNKNOWN', { text }) };
  });
}

// The recommended levels of the ladder against the account's (amendment 13.3). A block is
// satisfied when one of its alternatives has every level met. Of a block that is not, the
// alternative with the fewest levels short is the one named, the first of several; a level
// that is not known is neither met nor short.
// → { soft, short: [Reason], ok: Reason|null }
function softOf(entry, account) {
  const skills = sectionValue(account, 'skills');
  const levelOf = (skill) => {
    const level = isObject(skills) && Object.hasOwn(skills, skill) ? skills[skill]?.level : null;
    return isNumber(level) ? level : null;
  };

  const blocks = listOf(entry.soft).map((alternatives, block) => listOf(alternatives).map((levels, alt) => listOf(levels).map(({ skill, level }) => {
    const have = levelOf(skill);
    return { skill, have, recommended: level, status: have === null ? 'unknown' : have >= level ? 'met' : 'short', block, alt };
  })));

  const count = (levels, status) => levels.filter((item) => item.status === status).length;
  const short = [];
  let met = 0;
  let satisfied = 0;
  for (const alternatives of blocks) {
    const enough = alternatives.find((levels) => levels.length > 0 && count(levels, 'met') === levels.length);
    if (enough) {
      satisfied += 1;
      met += enough.length;
      continue;
    }
    const [nearest] = [...alternatives].sort((a, b) => count(a, 'short') - count(b, 'short'));
    for (const item of listOf(nearest).filter((candidate) => candidate.status === 'short')) {
      short.push(reason('STAT_SHORT', { skill: SKILL_NAMES.get(item.skill) ?? item.skill, have: item.have, recommended: item.recommended }));
    }
  }
  return {
    soft: blocks.flat(2),
    short,
    ok: blocks.length > 0 && satisfied === blocks.length ? reason('STAT_OK', { n: met }) : null,
  };
}

// The weapons the variant's lists offer for the setup: every alternative of every part of a
// weapon cell that is a weapon, as the slot walk reads the lists (it wears a weapon of a first
// part, and one the wiki writes behind a "+" where no first part is found).
function listedWeapons(variant) {
  const cells = WEAPON_LISTS.flatMap((list) => listOf(variant.gear?.slots?.[list]));
  return cells
    .flatMap((cell) => listOf(cell.parts).flatMap((part) => listOf(part?.tiers).flatMap((tier) => listOf(tier.alts))))
    .map((alt) => alt.ref)
    .filter((ref) => ref?.kind !== 'text' && ref?.slotOk === true);
}

// The wiki file of the picture of an item named `name`: that of the first item of the name, null
// for a name that is no item's (the index then names no picture).
function imageOfName(index, name) {
  const [id] = [...(index?.idsOfName?.(name) ?? []), ...(index?.equipmentIdsOfName?.(name) ?? [])];
  return id === undefined ? null : index.imageOf(id) ?? null;
}

// The gear of the variant the list judges by (amendment 13.3), and what of the wiki's supplies
// for it was not found. The variant is the gear table the account chose for the boss, else the
// table that fits the bank best. An example loadout has no ranks, no coverage and no weapon
// row: it can say nothing about gear, so a stored choice that is one does not decide. Neither
// does a table that lists only a part of a setup, while the boss has a whole one, nor a table
// with a special-purpose label (a diary task, a speedrun), while the boss has a whole table
// that the wiki wrote for everyone.
// A weapon from the wiki's list is said to be one; a weapon that is not, or none, is a gap
// when the lists name weapons and none of them was found, in any part of any cell. Where one
// was found and passed over (broken, marked, listed for a set the account lacks) neither
// sentence is true, and none is given; and none where the table lists no weapon at all.
// The gear of a skilling boss is not judged: its tables list tools and outfits, of which the
// catalogue's sentences about a weapon, food and prayer say nothing true.
// What a Slayer task of the boss asks for and was not found (the rows of required items,
// amendment 11.5) is read from the summary of the same variant, so the list and the setup
// behind it name the same items. The weapon carries the wiki file of its picture, for the list
// to show it by.
// → { gear, ok: Reason|null, missingRequired: [Reason], supplies: [Reason] } | null without a
// known bank or a gear table, and for a skilling boss.
function gearOf(entry, ctx, call, summaries) {
  const { activity } = entry;
  if (ctx.ownership.bankKnown !== true || !isObject(activity) || activity.skilling === true) return null;
  const all = Array.isArray(summaries) ? summaries : summariseVariants(ctx, call);
  const tables = all.filter((summary) => summary.kind === 'table');
  // A table that lists only a part of a setup (one weapon for one room of a raid) decides as
  // little as an example does while the boss has a whole setup; a special-purpose table as
  // little while the boss has a whole one that is none.
  const hasWhole = tables.some((summary) => summary.partial !== true);
  const hasWholePlain = tables.some((summary) => summary.partial !== true && summary.special !== true);
  const decides = (summary) => !(hasWhole && summary.partial === true) && !(hasWholePlain && summary.special === true);
  const chosen = defaultVariantId(activity, all, ctx.account);
  const wanted = chosen?.by === 'user' && tables.some((summary) => summary.id === chosen.variantId && decides(summary))
    ? chosen.variantId
    : readinessVariantId(all);
  const summary = tables.find((candidate) => candidate.id === wanted);
  const variant = listOf(activity.variants).find((candidate) => candidate.id === wanted);
  if (!summary || !variant) return null;

  // A weapon the wiki's list names has a row; a fill has none.
  const fromWiki = Number.isInteger(summary.weapon?.wikiRow);
  // A copy that is broken or marked as not usable is found too.
  const offered = listedWeapons(variant);
  const noneFound = offered.length > 0 && !offered.some((ref) => ctx.ownership.find(ref) !== null);
  const gaps = !fromWiki && noneFound ? [reason('GEAR_GAP', { variant: summary.label })] : [];
  return {
    gear: {
      variantId: summary.id,
      variant: summary.label,
      coverage: summary.coverage,
      filled: summary.filled,
      listed: summary.listed,
      weapon: summary.weapon === null ? null : { name: summary.weapon.name, wikiRow: summary.weapon.wikiRow, image: imageOfName(ctx.index, summary.weapon.name) },
      gaps,
    },
    ok: fromWiki
      ? reason('GEAR_OK', { filled: summary.filled, listed: summary.listed, weapon: summary.weapon.name, row: summary.weapon.wikiRow })
      : null,
    missingRequired: listOf(summary.missingRequired),
    supplies: supplyGaps(ctx, { ...call, variant }),
  };
}

// The Combat Achievement tasks of the boss the account has done (amendment 13.6): joined by
// task name and tier, without regard to case. null without the account's task lists, and when
// a tier the boss has a task in has no list: what is done there is not known.
function combatAchievementsOf(entry, account) {
  const tasks = listOf(entry.caTasks);
  const done = new Map();
  for (const tier of listOf(sectionValue(account, 'ca')?.tiers)) {
    if (!isObject(tier) || !Array.isArray(tier.tasks)) continue;
    const names = done.get(lower(tier.name)) ?? new Set();
    for (const task of tier.tasks) if (task?.completed === true) names.add(lower(task.name));
    done.set(lower(tier.name), names);
  }
  if (tasks.length === 0 || !tasks.every((task) => done.has(lower(task.tier)))) return null;
  return { done: tasks.filter((task) => done.get(lower(task.tier)).has(lower(task.name))).length, total: tasks.length };
}

// The rate of the wiki's money making guide for the boss (amendment 13.7). It is the guide's
// own figure, shown as such: it is in none of the four lists and decides no state and no order.
function guideOf(entry) {
  if (!isObject(entry.guide)) return null;
  const { gpPerHour, page } = entry.guide;
  return { gpPerHour, page, reason: reason('GP_GUIDE', { gp: gpPerHour, page }) };
}

// entry: a BossEntry of the catalogue. ctx, call: the pair of setup/context.js; call.activity
// is entry.activity, call.taskCtx the entry's own bossOnTask(), and call.kcOf answers a boss
// key with killCount(). summaries: summariseVariants(ctx, call), null for an entry without an
// activity; they are made here when the entry has one and none are given.
// → ReadinessResult {
//     bossKey, state: 'ready'|'caution'|'unknown'|'locked', stateReason: Reason, tier,
//     hard: [{ req, status, reason }],                       [] when entry.hard is null
//     soft: [{ skill, have, recommended, status: 'met'|'short'|'unknown', block, alt }],
//     gear: { variantId, variant, coverage, filled, listed, weapon: { name, wikiRow, image }|null, gaps: [Reason] } | null,
//     supplies: [Reason],
//     experience: { kc, pb, ca: { done, total }|null, reason: Reason },
//     guide: { gpPerHour, page, reason: Reason } | null,
//     positives, blockers, cautions, unknowns: [Reason]
//   }
// The result is plain data. Building it twice from the same arguments gives the same.
export function buildReadiness(entry, ctx, call, summaries) {
  const account = ctx.account ?? null;
  const hard = hardOf(entry, reqContext(ctx, call));
  const { soft, short, ok: statOk } = softOf(entry, account);
  const judged = gearOf(entry, ctx, call, summaries);

  const kc = killCount(entry, account);
  const pb = numberIn(account, 'rlPersonalBest', entry.rlKey);
  const kills = isNumber(kc) && kc > 0 ? reason('EXPERIENCE', { kc, pb }) : null;
  const ca = combatAchievementsOf(entry, account);

  const having = (status) => hard.filter((item) => item.status === status).map((item) => item.reason);
  const positives = [
    ...having('met'),
    ...(statOk ? [statOk] : []),
    ...(judged?.ok ? [judged.ok] : []),
    ...(kills ? [kills] : []),
    ...(ca !== null && ca.done > 0 ? [reason('CA_PROGRESS', ca)] : []),
  ];
  const blockers = having('unmet');
  // A required item that was not found is something to mind, not a lock: the boss can be
  // tried, and the setup says what is missing. It blocks in the setup alone.
  const cautions = [...short, ...(judged?.gear.gaps ?? []), ...(judged?.missingRequired ?? []), ...(judged?.supplies ?? [])];
  // The requirements first: they lead to the state `unknown`, an unknown bank does not.
  const unknowns = [
    ...(Array.isArray(entry.hard) ? having('unknown') : [reason('REQ_UNKNOWN', { text: ALL_REQUIREMENTS })]),
    ...(ctx.ownership.bankKnown === true ? [] : [reason('BANK_UNKNOWN')]),
  ];

  const requirementUnknown = unknowns[0]?.code === 'REQ_UNKNOWN';
  const state = blockers.length > 0 ? 'locked' : requirementUnknown ? 'unknown' : cautions.length > 0 ? 'caution' : 'ready';
  // What led to the state; for a ready boss the first thing that speaks for it.
  const experience = kills ?? reason('EXPERIENCE_NONE');
  const stateReason = { locked: blockers[0], unknown: unknowns[0], caution: cautions[0], ready: positives[0] ?? experience }[state];

  return {
    bossKey: entry.key,
    state,
    stateReason,
    tier: entry.tier ?? null,
    hard,
    soft,
    gear: judged?.gear ?? null,
    supplies: judged?.supplies ?? [],
    experience: { kc, pb, ca, reason: experience },
    guide: guideOf(entry),
    positives,
    blockers,
    cautions,
    unknowns,
  };
}

// The place of a value in an order; a value the order does not have comes after all it has.
const placeIn = (order, value) => (order.includes(value) ? order.indexOf(value) : order.length);
const nameOf = (row) => lower(isText(row?.name) ? row.name : row?.bossKey);

// rows: ReadinessResults, with the boss's `name` where the caller added it.
// → a new list of the same rows: by state (ready, caution, unknown, locked), then by ladder tier
// (Easy to Grandmaster, a boss without a tier last), then by name without regard to case; a row
// without a name by its key.
export function sortReadiness(rows) {
  return listOf(rows).filter(isObject).sort((a, b) =>
    placeIn(STATES, a.state) - placeIn(STATES, b.state)
    || placeIn(LADDER_TIERS, a.tier) - placeIn(LADDER_TIERS, b.tier)
    || compareText(nameOf(a), nameOf(b)));
}
