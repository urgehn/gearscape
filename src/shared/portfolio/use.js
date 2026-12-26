// On which days GearScape saw an account use its gear: calendar days alone, never a time or a place. Pure:
// `today` and every day are arguments, and nothing given is changed in place.
//
//   { days, fights, bankDays: [day],     with a complete reading, with a fight in one, with the bank read
//     items: { [id]: { first: day, gone: day|null, banked: day|null, worn: [day], fight: [day], carried: [day] } },
//     told: { [key]: day },                                what an alert told, and when last
//     save: { xp, day, skills, other, otherDay } | null }  see save.js
//
// first: since when the item is there: the day GearScape first saw it anywhere, or saw it again after it was gone.
// gone: the first day it was missed, null while it is there. banked: the first of the bank readings in a row that had
// it in the bank, null while the newest did not. fight: worn in a fight. carried: in the inventory in a fight. Every
// list of days is sorted, holds a day once, and keeps the newest KEPT_DAYS.

import { addDays, daysBetween, isDay } from './days.js';
import { sameSkills } from './save.js';

export const USE_VERSION = 1;
export const KEPT_DAYS = 400;

// In a fight on this many days of the last MONTH, and on a third of those the account fought: used often.
const OFTEN_DAYS = 5;
const OFTEN_PART = 3;
const MONTH = 30;
// Fewer days with a fight say nothing about gear that was not seen in one. Nor do days that lie close together: from
// the first to the last it takes half of the days asked for.
export const PROOF_DAYS = 5;
export const proofSpread = (idleDays) => Math.ceil(idleDays / 2);
// Nothing noted for longer than this: the watching stopped.
const PAUSE_DAYS = 7;

const ITEM_LISTS = ['worn', 'fight', 'carried'];

export const emptyUse = () => ({ days: [], fights: [], bankDays: [], items: {}, told: {}, save: null });

// `before` itself where `after` holds the very same values: what did not change is not written to disk.
const orSame = (before, after) => (Object.keys(after).every((key) => after[key] === before[key]) ? before : after);

const newest = (days) => (days.length > KEPT_DAYS ? days.slice(-KEPT_DAYS) : days);
const earlier = (a, b) => (b < a ? b : a);
const later = (a, b) => (b > a ? b : a);

// { first, gone } of gear out of what two versions of it, or two files, say. Where the one was not gone yet when the
// other came, it was there all along. Else it had left, and only the later one counts.
function joined(a, b) {
  const [older, newer] = a.first <= b.first ? [a, b] : [b, a];
  if (older.gone !== null && older.gone < newer.first) return { first: newer.first, gone: newer.gone };
  return { first: older.first, gone: older.gone === null || newer.gone === null ? null : later(older.gone, newer.gone) };
}

// Two lists of days as one.
function union(a, b) {
  if (a.length === 0) return b;
  if (b.length === 0) return a;
  const all = [];
  let [i, j] = [0, 0];
  while (i < a.length && j < b.length) {
    const [left, right] = [a[i], b[j]];
    if (left === right) j += 1;
    if (left <= right) i += 1;
    else j += 1;
    all.push(left <= right ? left : right);
  }
  return all.concat(i < a.length ? a.slice(i) : b.slice(j));
}

// The days of both as they are kept; `own` itself where `other` has none to add.
function mergeDays(own, other) {
  const all = newest(union(own, other));
  return all.length === own.length && all.every((day, index) => day === own[index]) ? own : all;
}

const withDay = (days, day) => (days.includes(day) ? days : mergeDays(days, [day]));

// --- noting ---------------------------------------------------------------------------------------

// One reading of the account. worn, carried: the ids in worn gear and in the inventory, null unless read
// live. fighting: null where the reading does not say. held: every id in any container. inBank: those in the bank, null
// where the reading has none. bankDay: the day the bank was read, or null. bankIsLive: false where this reading has not
// the bank as it is now, but an older copy or none.
// A part of a reading still shows the use of what is in it. Yet only a complete one makes the day a
// watched one, and a fight one that counts: a fight whose gear was not seen says nothing about the rest. And only
// a complete one with the bank as it is can tell that gear is gone: an older copy may be the bank of another save.
export function observe(use, { day, worn, carried, fighting, held, inBank = null, bankDay, bankIsLive = true }, { isGear }) {
  const complete = worn !== null && carried !== null && fighting !== null;
  const [onBody, inBag] = [new Set(worn ?? []), new Set(carried ?? [])];
  const seen = new Set([...held, ...onBody, ...inBag]);
  const items = { ...use.items };
  for (const id of seen) {
    const known = items[id];
    if (known === undefined && !isGear(id)) continue;
    const item = known ?? { first: day, gone: null, banked: null, worn: [], fight: [], carried: [] };
    // Back after some days, it is not judged by those it was away. Gone for a part of a day, it was not away.
    const first = item.gone === null || item.gone === day ? earlier(item.first, day) : day;
    // What first shows up in the inventory during a fight is loot, and no gear that was brought along.
    const inUse = { worn: onBody.has(id), fight: fighting && onBody.has(id), carried: fighting && inBag.has(id) && first < day };
    const lists = ITEM_LISTS.map((list) => [list, inUse[list] ? withDay(item[list], day) : item[list]]);
    items[id] = orSame(item, { ...item, first, gone: null, ...Object.fromEntries(lists) });
  }
  if (complete && bankIsLive && bankDay === day) {
    for (const [id, item] of Object.entries(items)) if (item.gone === null && !seen.has(Number(id))) items[id] = { ...item, gone: day };
  }
  if (inBank !== null && bankDay !== null) noteBanked(items, new Set(inBank), bankDay, upTo(use.bankDays, day).at(-1) ?? bankDay);
  return orSame(use, {
    ...use,
    days: complete ? withDay(use.days, day) : use.days,
    fights: complete && fighting ? withDay(use.fights, day) : use.fights,
    bankDays: bankDay === null ? use.bankDays : withDay(use.bankDays, bankDay),
    items: orSame(use.items, items),
  });
}

// An older copy counts like any other reading of the bank, for the day it was read, as that day is among the bankDays too. Only
// one older than the newest cannot tell what is in the bank now.
function noteBanked(items, inBank, bankDay, newestDay) {
  if (bankDay < newestDay) return;
  for (const [id, item] of Object.entries(items)) {
    const since = item.banked !== null && item.banked <= bankDay ? item.banked : bankDay;
    const banked = inBank.has(Number(id)) ? since : null;
    if (banked !== item.banked) items[id] = { ...item, banked };
  }
}

// keys: of shared/portfolio/alerts.js, told of on `day`.
export function markTold(use, keys, day) {
  return orSame(use, { ...use, told: orSame(use.told, { ...use.told, ...Object.fromEntries(keys.map((key) => [key, day])) }) });
}

// known: what sameSave() (save.js) knows of the account's own save, or null.
export function setSave(use, known) {
  const same = use.save !== null && known !== null ? orSame(use.save, { ...known, skills: sameSkills(use.save.skills, known.skills) }) : known;
  return orSame(use, { ...use, save: same });
}

// --- answering ------------------------------------------------------------------------------------

// The days up to today. A later one was noted while the clock was wrong.
const upTo = (days, today) => (days.length > 0 && days.at(-1) > today ? days.filter((day) => day <= today) : days);

// How many of the days are `from` or later. Up to 800 items ask this of lists of 400 days each time the
// page is shown, so the place is looked up and not counted out.
function countFrom(days, from) {
  let [low, high] = [0, days.length];
  while (low < high) {
    const middle = (low + high) >> 1;
    if (days[middle] < from) low = middle + 1;
    else high = middle;
  }
  return days.length - low;
}

// The first of the last `count` days, today being the last of them.
const windowStart = (today, count) => addDays(today, 1 - count);

const hasStopped = (last, today) => last < addDays(today, -PAUSE_DAYS);

// Since when one of the versions is there, null where none was ever noted.
const thereSince = (items) => (items.length > 0 ? items.toSorted((a, b) => (a.first < b.first ? -1 : 1)).reduce(joined).first : null);

// ids: the family of one item; its days are those of all of them. watching: whether use is being noted.
// wornOn: the day of the last reading of worn gear where it holds one of the ids, else null.
//   state: 'worn', 'often', 'recent', 'idle' or 'unknown'. 'idle' needs proof, and what is short of it is 'unknown'.
//   lacks: what that is short of, the first that applies, else null. 'off': the recording is off. 'new': the item was
//     never noted, or idleDays have not passed yet (judgedFrom()). 'stopped': no complete reading for over a week, or
//     none ever. 'fights': too few days with a fight. 'spread': those lie too close together.
//   first: since when it is there. watchedSince: the first day the account itself was watched, or null.
//   lastWorn, lastFight: of all days noted, also before `first`. lastFight: worn or carried in a fight.
//   wornDays, fightDays, and of the account watchedDays, foughtDays: how many since `first`.
//   bankedSince: since when every reading of the bank had one of the versions that are in it now, null where none is, and
//     while use is not being noted: what the bank held later is not known then.
//   bankReads: on how many days it was read since then.
//   windowWatched, windowFights: of the account, those within the last idleDays days. thin: under half of them
//     were watched.
export function useOf(use, ids, { today, idleDays, watching, wornOn }) {
  const items = ids.map((id) => use.items[id]).filter((item) => item !== undefined);
  const daysIn = (...lists) => upTo(items.flatMap((item) => lists.map((list) => item[list])).reduce(union, []), today);
  const first = thereSince(items);
  const worn = daysIn('worn');
  const inFight = daysIn('fight', 'carried');
  const [days, fights, bankDays] = [use.days, use.fights, use.bankDays].map((list) => upTo(list, today));
  const from = windowStart(today, idleDays);
  const month = windowStart(today, MONTH);
  const lastWorn = worn.at(-1) ?? null;
  const lastFight = inFight.at(-1) ?? null;
  const sinceFirst = (list) => (first === null ? 0 : countFrom(list, first));
  const [bankedSince = null] = items.map(({ banked }) => banked).filter((day) => watching && day !== null && day <= today).sort();
  const inWindow = (list) => (first === null ? 0 : countFrom(list, later(first, from)));
  const [windowWatched, windowFights] = [days, fights].map(inWindow);

  const isWithin = (day) => day !== null && day >= from;
  const isOften = () => {
    const count = countFrom(inFight, month);
    return count >= OFTEN_DAYS && count * OFTEN_PART >= countFrom(fights, month);
  };
  const seenInUse = () => {
    if (isWithin(wornOn)) return 'worn';
    if (isOften()) return 'often';
    return isWithin(lastWorn) || isWithin(lastFight) ? 'recent' : null;
  };
  const shortOfProof = () => {
    if (!watching) return 'off';
    if (first === null || first >= from) return 'new';
    if (days.length === 0 || hasStopped(days.at(-1), today)) return 'stopped';
    // It can have been seen before, in a reading that lacked a part.
    if (days[0] >= from) return 'new';
    if (windowFights < PROOF_DAYS) return 'fights';
    return daysBetween(fights.at(-windowFights), fights.at(-1)) < proofSpread(idleDays) ? 'spread' : null;
  };

  const inUse = seenInUse();
  const lacks = inUse === null ? shortOfProof() : null;
  return {
    state: inUse ?? (lacks === null ? 'idle' : 'unknown'),
    lacks,
    first,
    watchedSince: days[0] ?? null,
    lastWorn,
    lastFight,
    wornDays: sinceFirst(worn),
    fightDays: sinceFirst(inFight),
    watchedDays: sinceFirst(days),
    foughtDays: sinceFirst(fights),
    windowWatched,
    windowFights,
    thin: windowWatched * 2 < idleDays,
    bankedSince,
    bankReads: bankedSince === null ? 0 : countFrom(bankDays, bankedSince),
  };
}

// use: of useOf(), `first` known. → since when GearScape could have seen the item in use: both were there.
export const watchedFrom = ({ first, watchedSince }) => (watchedSince > first ? watchedSince : first);
// → from which day on it can be told of the item that it was not seen in use, if the account fought enough.
export const judgedFrom = (use, idleDays) => addDays(watchedFrom(use), idleDays);

// How far the watching itself has come. days, fights: all that are noted. readyOn: from that day on gear can
// be called not seen in use, if the account fought enough; null before the first watched day.
export function watchOf(use, { today, idleDays, watching }) {
  const days = upTo(use.days, today);
  const since = days[0] ?? null;
  const last = days.at(-1) ?? null;
  const readyOn = since === null ? null : addDays(since, idleDays);
  const stateNow = () => {
    if (!watching) return 'off';
    if (last === null) return 'never';
    if (hasStopped(last, today)) return 'stopped';
    return today < readyOn ? 'started' : 'ready';
  };
  return { state: stateNow(), since, last, days: days.length, fights: upTo(use.fights, today).length, readyOn };
}

// --- two accounts that are one, and reading what a file holds ---------------------------------------

function mergeItem(own, other) {
  if (own === undefined || other === undefined) return own ?? other;
  const lists = ITEM_LISTS.map((list) => [list, mergeDays(own[list], other[list])]);
  return orSame(own, { ...own, ...joined(own, other), ...Object.fromEntries(lists) });
}

// Since when gear is in the bank by what two files say of it: from the later of their days on every reading of both had it.
// Where the one was read without it on that day or after, nothing is known until the bank is read again.
function mergeBanked(id, files) {
  const since = files.map(({ items }) => items[id]?.banked ?? null);
  const last = since.reduce((a, b) => (a === null || (b !== null && b > a) ? b : a));
  const isMissed = files.some(({ bankDays }, index) => since[index] === null && bankDays.length > 0 && bankDays.at(-1) >= last);
  return last === null || isMissed ? null : last;
}

// All that either of them knows, `own` itself where `other` has nothing to add. Days are sets, so doing it
// twice changes nothing. The save is the one `own` is known by: the other may be of another world.
export function mergeUse(own, other) {
  const items = { ...own.items };
  for (const id of new Set([...Object.keys(own.items), ...Object.keys(other.items)])) {
    const item = mergeItem(own.items[id], other.items[id]);
    items[id] = orSame(item, { ...item, banked: mergeBanked(id, [own, other]) });
  }
  const told = { ...own.told };
  for (const [key, day] of Object.entries(other.told)) if (told[key] === undefined || day > told[key]) told[key] = day;
  return orSame(own, {
    days: mergeDays(own.days, other.days),
    fights: mergeDays(own.fights, other.fights),
    bankDays: mergeDays(own.bankDays, other.bankDays),
    items: orSame(own.items, items),
    told: orSame(own.told, told),
    save: own.save ?? other.save,
  });
}

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isItemId = (key) => /^[1-9]\d*$/.test(key) && Number.isSafeInteger(Number(key));
const isXp = (value) => Number.isSafeInteger(value) && value >= 0;
const isSkills = (value) => isObject(value) && Object.values(value).every(isXp);
const isSave = (value) => isObject(value) && isXp(value.xp) && isDay(value.day)
  && (value.other === null || (isXp(value.other) && isDay(value.otherDay)));
// The other save has a day exactly where there is one. A file from before it had one of its own is taken to have
// seen both on the same.
const withOtherDay = (value) => (isObject(value) ? { ...value, otherDay: value.other === null ? null : value.otherDay ?? value.day } : value);

// The well-formed part of whatever a file held → { use, dropped }, `dropped` counting what was not kept.
// Never throws. A day that stands there twice, or is older than those kept, is no loss.
export function cleanUse(raw) {
  let dropped = 0;
  const drop = (count = 1) => { dropped += count; };
  const listOf = (value) => {
    if (value === undefined) return [];
    if (!Array.isArray(value)) {
      drop();
      return [];
    }
    const days = value.filter(isDay);
    drop(value.length - days.length);
    return newest([...new Set(days)].sort());
  };
  const entriesOf = (value) => (isObject(value) ? Object.entries(value) : []);

  const held = isObject(raw) ? raw : {};
  const items = {};
  for (const [id, item] of entriesOf(held.items)) {
    if (!isItemId(id) || !isObject(item)) {
      drop();
      continue;
    }
    const [worn, fight, carried] = ITEM_LISTS.map((list) => listOf(item[list]));
    if (!isDay(item.first)) drop();
    const [gone, banked] = [item.gone, item.banked].map((day) => {
      if ((day ?? null) !== null && !isDay(day)) drop();
      return isDay(day) ? day : null;
    });
    // Where its first day is lost the item is known since the earliest day of use that is left. Those can be earlier
    // than the first day itself, when it was gone for a while.
    const [first] = isDay(item.first) ? [item.first] : [worn[0], fight[0], carried[0]].filter(isDay).sort();
    if (first !== undefined) items[id] = { first, gone, banked, worn, fight, carried };
  }
  const told = entriesOf(held.told).filter(([, day]) => isDay(day));
  drop(entriesOf(held.told).length - told.length);
  const written = withOtherDay(held.save ?? null);
  const skills = isSkills(written?.skills) ? written.skills : null;
  const save = isSave(written) ? { xp: written.xp, day: written.day, skills, other: written.other, otherDay: written.otherDay } : null;
  // Without its skills the save is still known by its total.
  if ((save === null && written !== null) || (save !== null && skills === null && (written.skills ?? null) !== null)) drop();
  const use = { days: listOf(held.days), fights: listOf(held.fights), bankDays: listOf(held.bankDays), items, told: Object.fromEntries(told), save };
  return { use, dropped };
}
