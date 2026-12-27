// Made-up evenings at the Grand Exchange, for the measure beside this file (measure.mjs): what was truly traded, and what the
// file of the plugin showed of it look by look. Nothing here comes from a game client, and how often each thing happens is
// invented. A course is plain data:
//
//   { truth: [{ id, slot, side, itemId, listed, total, done, spent }],   every order given, as it stood in the end
//     looks: [{ at, world, xp, offers, ids: [[slot, truth id]] } | { restart: true } | { leaveOut: truth id }] }
//
// offers: the filled slots as a snapshot gives them (src/shared/portfolio/book.js, seeOffers). ids: which order stands in which
// slot, which only the course knows. xp: the total experience the look shows. A look into another save of the same name, as a
// League is, shows less of it, offers that are not the account's, and no ids. restart: GearScape was closed and opened again there.
// leaveOut: the player presses "Leave out" in Bank on the newest record of that order. No made-up evening has it: only courses
// written by hand.
//
// The courses are the yardstick: change one number here and every figure measured before has to be measured again on the code
// it was taken from (README.md beside this file).

import { createHash } from 'node:crypto';

export const T0 = Date.UTC(2026, 11, 20, 12);
export const WHIP = 4151;
export const BOW = 20997;
export const LOBSTER = 379;

const GEAR = new Set([WHIP, BOW]);
// What Bank writes down. Lobsters are traded in the courses and belong in no book.
export const isGear = (itemId) => GEAR.has(itemId);

const SLOTS = 8;
const LOOKS = 60;
const WORLDS = [301, 302];

// What the account has, and what its other save has, in a world of its own.
export const XP = 200_000_000;
export const OTHER_XP = 5_000_000;
export const OTHER_WORLD = 420;

// What is asked for. Few, so that the same order often comes again: that is what is hard to tell.
const ORDERS = [
  { side: 'buy', itemId: WHIP, listed: 2_000_000, total: 10 },
  { side: 'buy', itemId: WHIP, listed: 2_000_000, total: 1 },
  { side: 'buy', itemId: BOW, listed: 9_000_000, total: 4 },
  { side: 'buy', itemId: BOW, listed: 9_000_000, total: 1 },
  { side: 'sell', itemId: WHIP, listed: 2_100_000, total: 10 },
  { side: 'sell', itemId: BOW, listed: 9_500_000, total: 1 },
  { side: 'buy', itemId: LOBSTER, listed: 150, total: 1000 },
];

// What the player does, with how often against the rest.
const CALM_ACTS = [['place', 5], ['collect', 3], ['collectAll', 1], ['abort', 1]];
const ALL_ACTS = [...CALM_ACTS, ['hop', 0.3], ['logInAgain', 0.15], ['goAway', 0.12], ['restart', 0.12], ['playOtherSave', 0.08]];

// How an order fills, with how often against the rest.
const FILLS = [['atOnce', 45], ['inTwo', 15], ['later', 20], ['laterInTwo', 10], ['never', 10]];

// → () → a number from 0 up to 1, the same row for the same seed (mulberry32).
export function randomFrom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6D2B79F5) >>> 0;
    let mixed = state;
    mixed = Math.imul(mixed ^ (mixed >>> 15), mixed | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

const asSeen = ({ slot, side, itemId, listed, total, done, spent, state }) => ({ slot, side, itemId, listed, total, done, spent, state });
const asTruth = ({ id, slot, side, itemId, listed, total, done, spent }) => ({ id, slot, side, itemId, listed, total, done, spent });

// One evening. Eight slots and 60 looks. While the player moves a look comes every 3 to 8 seconds, and of one who stands still
// only after 75 to 125. Orders are given, fill at once, in part or later, are cancelled and collected, and the same order is
// often given again in its slot. After a change of world or a login no file comes for a while, and then the slots look empty
// for up to three looks, sometimes one of them longer than the rest. The player goes away for ten minutes to eight hours, trading
// elsewhere meanwhile or not, GearScape is closed and opened again, and the player looks into another save of the same name,
// which has offers of its own.
//
// isCalm: every change is seen. No change of world, login, absence or restart, a look every 3 to 8 seconds, an order leaves its
// slot only after a look showed how it ended, and a slot is filled again only after two looks in a row showed it empty.
export function randomCourse(seed, { isCalm = false } = {}) {
  const random = randomFrom(seed);
  const int = (low, high) => low + Math.floor(random() * (high - low + 1));
  const pick = (list) => list[int(0, list.length - 1)];
  const chance = (share) => random() < share;
  const pickByWeight = (list) => {
    let left = random() * list.reduce((sum, [, weight]) => sum + weight, 0);
    for (const [name, weight] of list) {
      left -= weight;
      if (left < 0) return name;
    }
    return list.at(-1)[0];
  };

  const truth = [];
  const looks = [];
  const slots = Array(SLOTS).fill(null); // the orders that stand
  const asked = Array(SLOTS).fill(null); // what each slot was last given
  const emptyFor = Array(SLOTS).fill(2); // for how many looks in a row each slot was seen empty
  const shownFrom = Array(SLOTS).fill(0); // from which second on the file shows what stands in each slot
  let [second, world, nextLook, noFileBefore, idleUntil, isStanding, taken] = [0, WORLDS[0], 0, 0, 0, false, 0];

  const isShown = (slot) => second >= shownFrom[slot];
  const slotsWhere = (fits) => slots.flatMap((offer, slot) => (fits(offer, slot) ? [slot] : []));
  const otherWorld = () => WORLDS.find((other) => other !== world);

  function grow(offer) {
    while (offer.state === 'running' && offer.fills.length > 0 && offer.fills[0].at <= second) {
      offer.done = offer.fills.shift().done;
      offer.spent = offer.done * offer.listed;
      if (offer.done === offer.total) offer.state = 'finished';
    }
  }
  const growAll = () => slots.forEach((offer) => offer !== null && grow(offer));

  function fillsOf(total) {
    const some = total > 1 ? int(1, total - 1) : total;
    const kind = pickByWeight(FILLS);
    if (kind === 'atOnce') return [{ at: second, done: total }];
    if (kind === 'inTwo') return [{ at: second, done: some }, { at: second + int(5, 120), done: total }];
    if (kind === 'later') return [{ at: second + int(4, 90), done: chance(0.7) ? total : some }];
    if (kind === 'laterInTwo') return [{ at: second + int(4, 60), done: some }, { at: second + int(61, 200), done: total }];
    return [];
  }

  // No file for that long, and then the slots fill in.
  function logIn(away) {
    noFileBefore = second + away;
    idleUntil = noFileBefore;
    const base = noFileBefore + pick([0, 0, 1, 3, 6, 9]);
    shownFrom.fill(base);
    const filled = slotsWhere((offer) => offer !== null);
    if (filled.length > 0 && chance(0.15)) shownFrom[pick(filled)] = base + int(1, 6);
    isStanding = false;
    nextLook = Math.min(nextLook, noFileBefore);
  }

  // elsewhere: on a phone, where no file shows anything.
  const acts = {
    place({ elsewhere = false } = {}) {
      const free = slotsWhere((offer, slot) => offer === null && (elsewhere || isShown(slot)) && (!isCalm || emptyFor[slot] >= 2));
      if (free.length === 0) return;
      const slot = pick(free);
      const order = asked[slot] !== null && chance(0.6) ? asked[slot] : pick(ORDERS);
      asked[slot] = order;
      const offer = { id: truth.length + 1, slot, ...order, done: 0, spent: 0, state: 'running', fills: fillsOf(order.total), wasSeenEnded: false };
      truth.push(offer);
      slots[slot] = offer;
    },
    collect({ elsewhere = false, all = false } = {}) {
      const ended = slotsWhere((offer, slot) =>
        offer !== null && offer.state !== 'running' && (elsewhere || isShown(slot)) && (!isCalm || offer.wasSeenEnded));
      if (ended.length === 0) return;
      for (const slot of all ? ended : [pick(ended)]) {
        slots[slot] = null;
        emptyFor[slot] = 0;
      }
    },
    collectAll: (where) => acts.collect({ ...where, all: true }),
    abort({ elsewhere = false } = {}) {
      const running = slotsWhere((offer, slot) => offer !== null && offer.state === 'running' && (elsewhere || isShown(slot)));
      if (running.length > 0) slots[pick(running)].state = 'cancelled';
    },
    hop() {
      world = otherWorld();
      logIn(int(5, 9));
    },
    logInAgain: () => logIn(int(8, 25)),
    goAway() {
      const back = second + int(600, 28_800);
      if (chance(0.5)) {
        const times = Array.from({ length: int(1, 4) }, () => int(second + 1, back - 1)).sort((a, b) => a - b);
        for (const time of times) {
          second = time;
          growAll();
          acts[pick(['place', 'collect', 'collectAll', 'abort'])]({ elsewhere: true });
        }
      }
      second = back;
      growAll();
      if (chance(0.5)) looks.push({ restart: true });
      if (chance(0.3)) world = otherWorld();
      logIn(int(8, 25));
    },
    restart() {
      looks.push({ restart: true });
      isStanding = false;
      nextLook = second + int(6, 12);
    },
    // One to three looks at the other save, which may hold the very order that stands in the account's slot.
    playOtherSave() {
      second += int(5, 9);
      const theirs = chance(0.5) ? [] : [{ slot: int(0, SLOTS - 1), ...pick(ORDERS.filter(({ itemId }) => isGear(itemId))) }]
        .map((order) => ({ ...order, done: order.total, spent: order.total * order.listed, state: 'finished' }));
      for (let left = int(1, 3); left > 0; left -= 1) {
        growAll();
        looks.push({ at: T0 + second * 1000, world: OTHER_WORLD, xp: OTHER_XP, offers: theirs, ids: [] });
        taken += 1;
        second += int(3, 8);
      }
      growAll();
      logIn(int(5, 9));
    },
  };

  function look() {
    const shown = slots.filter((offer, slot) => offer !== null && isShown(slot));
    looks.push({ at: T0 + second * 1000, world, xp: XP, offers: shown.map(asSeen), ids: shown.map(({ slot, id }) => [slot, id]) });
    slots.forEach((offer, slot) => {
      emptyFor[slot] = offer === null ? emptyFor[slot] + 1 : 0;
    });
    for (const offer of shown) offer.wasSeenEnded ||= offer.state !== 'running';
    taken += 1;
    isStanding = !isCalm && chance(0.1);
    nextLook = second + (isStanding ? int(75, 125) : int(3, 8));
  }

  while (taken < LOOKS) {
    if (second >= idleUntil && chance(isStanding ? 0.05 : 0.3)) acts[pickByWeight(isCalm ? CALM_ACTS : ALL_ACTS)]();
    growAll();
    if (second >= nextLook && second >= noFileBefore) look();
    second += 1;
  }
  return { truth: truth.map(asTruth), looks };
}

// The seed of the course with that number in a run: runs of different seeds share no course.
const seedOf = (seed, index) => (Math.imul(seed, 0x9E3779B1) ^ Math.imul(index + 1, 0x85EBCA6B)) >>> 0;

export const randomCourses = ({ seed, courses, isCalm = false }) =>
  Array.from({ length: courses }, (_, index) => randomCourse(seedOf(seed, index), { isCalm }));

// What tells one set of courses from another: figures are comparable only where it is the same.
export const digestOf = (run) => createHash('sha256').update(JSON.stringify(randomCourses(run))).digest('hex');

// --- courses written by hand --------------------------------------------------------------------

// The orders of the pinned courses by their letter: A to O ask for 10 whips at 2M in slot 0, P to Z for 10 bows at 2M in slot 1.
const orderOf = (id, fields = {}) => ({
  side: 'buy', listed: 2_000_000, total: 10, ...(id < 'P' ? { slot: 0, itemId: WHIP } : { slot: 1, itemId: BOW }), ...fields,
});

// rows: [seconds, { [id]: done | [done, state] }, world = 301], or 'restart', or { leaveOut: id }, or { seconds, world, xp, theirs }
//   for a look into another save: theirs, [{ slot, done, ...fields }], are its offers. A number that is the whole order is a finished one, any
//   other number one that runs.
// offers: { [id]: fields } for an order that is not as its letter says. ends: { [id]: done } where more was done in the end than
// any look showed. unseen: [{ id, done, ...fields }], orders that no look showed.
export function handMade(rows, { offers = {}, ends = {}, unseen = [] } = {}) {
  const orders = new Map();
  const known = (id) => {
    if (!orders.has(id)) orders.set(id, { id, ...orderOf(id, offers[id]), done: 0, spent: 0 });
    return orders.get(id);
  };
  const looks = rows.map((row) => {
    if (row === 'restart') return { restart: true };
    if (row.leaveOut !== undefined) return { leaveOut: row.leaveOut };
    if (!Array.isArray(row)) {
      const theirs = row.theirs.map(({ slot, done, ...fields }) => {
        const order = { ...orderOf('A', fields), slot };
        return asSeen({ ...order, done, spent: done * order.listed, state: done === order.total ? 'finished' : 'running' });
      });
      return { at: T0 + row.seconds * 1000, world: row.world ?? OTHER_WORLD, xp: row.xp ?? OTHER_XP, offers: theirs, ids: [] };
    }
    const [seconds, shown, world = WORLDS[0]] = row;
    const seen = Object.entries(shown).map(([id, value]) => {
      const order = known(id);
      const [done, state = value === order.total ? 'finished' : 'running'] = [value].flat();
      if (done > order.done) Object.assign(order, { done, spent: done * order.listed });
      return { ...asSeen({ ...order, done, spent: done * order.listed, state }), id };
    });
    return { at: T0 + seconds * 1000, world, xp: XP, offers: seen.map(asSeen), ids: seen.map(({ slot, id }) => [slot, id]) };
  });
  for (const [id, done] of Object.entries(ends)) Object.assign(known(id), { done, spent: done * known(id).listed });
  for (const { id, done, ...fields } of unseen) orders.set(id, { id, ...orderOf(id, fields), done, spent: done * orderOf(id, fields).listed });
  return { truth: [...orders.values()].map(asTruth), looks };
}

// The courses that test/main/portfolio/watch.test.js pins, with what is true in each: where Bank is known to count an order
// twice, where it is known to miss one, and where it is right. A to O are whips in slot 0, P to Z bows beside them.
export const NAMED = [
  // One order, counted twice.
  { name: 'a finished offer stands alone, and a login to the same world shows empty slots twice', twice: 1, missing: 0,
    course: handMade([[0, { A: 10 }], [20, {}], [23, {}], [26, { A: 10 }]]) },
  { name: 'the same, beside an offer that has nothing done yet', twice: 1, missing: 0,
    course: handMade([[0, { A: 10, P: 0 }], [20, {}], [23, {}], [26, { A: 10, P: 0 }]]) },
  { name: 'its slot comes back two snapshots later than the others', twice: 1, missing: 0,
    course: handMade([[0, { A: 10, P: 5 }], [20, { P: 5 }], [23, { P: 5 }], [26, { A: 10, P: 5 }]]) },
  // Two orders, counted as one.
  { name: 'collected out of sight, and bought again within 30 seconds of the slots seen empty after the login', twice: 0, missing: 1,
    course: handMade([[0, { A: 10 }], [20, {}, 302], [23, {}, 302], [45, { B: 10 }, 302]]) },
  { name: 'collected in sight, and the look that shows them again is the first after a change of world', twice: 0, missing: 1,
    course: handMade([[0, { A: 10 }], [5, {}], [8, {}], [20, { B: 10 }, 302]]) },
  { name: 'collected and bought again so fast that one snapshot alone shows the slot empty', twice: 0, missing: 1,
    course: handMade([[0, { A: 10 }], [5, {}], [8, { B: 10 }]]) },
  { name: 'collected in sight, GearScape started anew and still shows every slot empty', twice: 0, missing: 1,
    course: handMade([[0, { A: 10 }], [5, {}], [8, {}], 'restart', [15, {}], [18, {}], [21, {}], [30, { B: 10 }]]) },
  { name: 'collected in sight, GearScape started anew and shows another offer without them in one snapshot', twice: 0, missing: 1,
    course: handMade([[0, { A: 10, P: 4 }], [5, { P: 4 }], [8, { P: 4 }], 'restart', [20, { P: 4 }], [26, { B: 10, P: 4 }]]) },
  // Two orders of whips counted as one, and the bows beside them, filled and ordered again, taken for the ones before as well.
  { name: 'a half-filled offer beside them was filled, collected and ordered again too, and had as much at once', twice: 0, missing: 2,
    course: handMade([[0, { A: 10, P: 4 }], [5, {}], [10, {}], [20, { B: 10, Q: 4 }]], { ends: { P: 10 } }) },
  // Two orders, and Bank has both.
  { name: 'the same order given again after the first was collected', twice: 0, missing: 0,
    course: handMade([[0, { A: 10 }], [75, { A: 10 }], [80, {}], [85, {}], [90, { B: 10 }]]) },
  { name: 'one that ran beside it ended and was collected with it', twice: 0, missing: 0,
    course: handMade([[0, { A: 10, P: 9 }], [5, {}], [10, {}], [20, { B: 10 }]]) },
  { name: 'it was collected alone, and ordered again before a change of world', twice: 0, missing: 0,
    course: handMade([[0, { A: 10 }], [5, {}], [10, {}], [15, { B: 0 }], [22, { B: 10 }, 302]]) },
  // One order, and the same one in a League in between, which is not the account's.
  { name: 'the player looks into a League that holds the same order, and comes back', twice: 0, missing: 0,
    course: handMade([[0, { A: 10 }], [5, { A: 10 }], { seconds: 20, theirs: [{ slot: 0, done: 10 }] }, { seconds: 25, theirs: [{ slot: 0, done: 10 }] }, [40, { A: 10 }], [45, { A: 10 }]]) },
  // One order, and Bank has it once.
  { name: 'a finished offer comes back on another world after the slots looked empty', twice: 0, missing: 0,
    course: handMade([[0, { A: 10 }], [20, {}, 302], [23, {}, 302], [26, { A: 10 }, 302]]) },
  { name: 'the same in the same world, when a running offer went and came with it', twice: 0, missing: 0,
    course: handMade([[0, { A: 10, P: 4 }], [20, {}], [23, {}], [26, { A: 10, P: 4 }]]) },
];
