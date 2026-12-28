// Measures what Bank counts twice and what it misses, over made-up evenings at the Grand Exchange (courses.mjs). The looks of a
// course are played through the same watch the app runs (src/main/portfolio/watch.js), and what stands in the book afterwards
// is held against what the course knows was truly traded.
//
// It is a simulation. It says how one version of the rules does against another on the same courses. It does not say how often
// Bank is right for a player, and it is no proof that the records are without fault: that takes a real client
// (docs/superpowers/specs/2026-12-27-real-client-test.md).
//
//   node scripts/ge-check/measure.mjs --seed 1 --courses 2000 [--calm] [--corrects] [--json] [--src <folder>]
//   node scripts/ge-check/measure.mjs --write-baseline --version <version> --commit <commit> [--src <folder>]
//
// --src: the `src` folder of another checkout, so that an earlier version can be measured on the courses as they are now.
// The method, and what each figure means, stands in README.md beside this file.

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createGearWatch } from '../../src/main/portfolio/watch.js';
import { emptyBook, setCounted } from '../../src/shared/portfolio/book.js';
import { dayOf } from '../../src/shared/portfolio/days.js';
import { repeatsOf } from '../../src/shared/portfolio/repeats.js';
import { sameSave } from '../../src/shared/portfolio/save.js';
import { twinsOf } from '../../src/shared/portfolio/states.js';
import { emptyUse } from '../../src/shared/portfolio/use.js';
import { marksOf } from '../../src/shared/portfolio/view.js';
import { digestOf, isGear, randomCourses, randomFrom } from './courses.mjs';

const BASELINE_FILE = fileURLToPath(new URL('./baseline.json', import.meta.url));

// The runs a baseline holds. The first is small enough to be played again by the tests; the others are the figures to go by.
const BASELINE_RUNS = [{ seed: 1, courses: 2000, inTest: true }, { seed: 1, courses: 20_000, inTest: false }, { seed: 2, courses: 20_000, inTest: false }];
// The courses the digest of a baseline is taken over.
const DIGEST_RUN = { seed: 1, courses: 50 };

const HERE = { createGearWatch, emptyBook, emptyUse, setCounted, doubts: { marksOf, repeatsOf, twinsOf } };

// → the rules of that `src` folder, those of this checkout where none is given. doubts: how a book is read by a version that says how
// sure it is of a record, null for one that does not.
async function rulesFrom(src) {
  if (src === undefined) return HERE;
  const load = (file) => import(pathToFileURL(path.resolve(src, file)).href);
  const [watch, book, use] = await Promise.all([load('main/portfolio/watch.js'), load('shared/portfolio/book.js'), load('shared/portfolio/use.js')]);
  const hasDoubts = existsSync(path.resolve(src, 'shared/portfolio/states.js'));
  const [view, repeats, states] = hasDoubts ? await Promise.all(['view', 'repeats', 'states'].map((name) => load(`shared/portfolio/${name}.js`))) : [];
  return {
    createGearWatch: watch.createGearWatch, emptyBook: book.emptyBook, emptyUse: use.emptyUse, setCounted: book.setCounted,
    doubts: hasDoubts ? { marksOf: view.marksOf, repeatsOf: repeats.repeatsOf, twinsOf: states.twinsOf } : null,
  };
}

const ACCOUNT = { id: '4821973650127784531', rsn: 'Test Main', sections: {} };

// A player whose experience never moves and whom the hiscores do not know. The experience alone tells the account from its
// other save.
const snapshotOf = ({ at, world, xp, offers }) => ({
  ok: true, rsn: ACCOUNT.rsn, loggedIn: true, timestamp: at, partial: {},
  live: { xp, skills: null, world, offers, fighting: false, worn: [], carried: [], bankIsLive: true, setups: null, leftOut: [] },
});

// Two looks further apart than this do not follow on each other.
const GAP_MS = 150_000;

// Whose save each look is of, by the experience alone. The app has a judge for that, which knows the account's number and the
// kind of the world (src/main/sync/judge.js). It is not measured here: what is, are the rules of the book. So the looks go to
// them as they went to those of 2.4.2-beta.15, whose watch judged by this very rule itself, and the figures of the two are of the
// same looks.
function judgeByExperience() {
  let save = null; // what is remembered, also over a restart
  let last = null;
  return {
    restart: () => {
      last = null;
    },
    verdictOf: ({ at, world, xp }) => {
      const follows = last !== null && world !== null && world === last.world && at >= last.at && at - last.at <= GAP_MS;
      const { own, known } = sameSave(save, { xp, skills: null, day: dayOf(at), at, hiscores: null }, follows ? last.own : null);
      save = known;
      if (xp !== null && own !== null) last = { world, at, own };
      // The character of a course plays in one market from beginning to end.
      return { use: own === true ? 'take' : 'refuse', partial: null, period: null, strangeAt: 0 };
    },
  };
}

// The two files of the account, in memory: a write never fails here.
function memoryFiles({ emptyBook: newBook, emptyUse: newUse }) {
  const held = { book: newBook(), use: newUse() };
  let ids = 0;
  const newId = () => `m${(ids += 1)}`;
  const fileOf = (name) => ({
    get: async () => held[name],
    change: async (_account, fn) => {
      const answer = await fn(held[name], { now: 0, newId });
      held[name] = answer[name];
      return answer;
    },
  });
  return {
    files: { book: fileOf('book'), use: fileOf('use') },
    book: () => held.book,
    setBook: (book) => {
      held.book = book;
    },
  };
}

// Plays the looks of one course through the watch. onLook(look, book): after each look, with the book as it then stands. → the ids of
// the records the player leaves out there, or nothing. recordOf(order id, book): the id of the record a press on that order is meant
// for, null where there is none. leftOut: a Map that is given each record the player left out, with the time of it.
// → the book in the end. It is handed on with the gear alone, as up to 2.4.2-beta.15 nothing else was written down.
export async function followLooks(looks, { src, onLook = () => {}, recordOf = () => null, leftOut = new Map() } = {}) {
  const rules = await rulesFrom(src);
  const memory = memoryFiles(rules);
  const gearBook = () => ({ ...memory.book(), offers: memory.book().offers.filter(({ itemId }) => isGear(itemId)) });
  const start = () => rules.createGearWatch({ files: memory.files, isGear: async () => isGear, isOn: () => false, isKnown: () => true });
  const judge = judgeByExperience();
  let watch = start();
  let at = 0;
  // The player presses just after the look.
  const leaveOut = (id) => {
    memory.setBook(rules.setCounted(memory.book(), id, 'no').book);
    leftOut.set(id, at + 1);
  };
  for (const look of looks) {
    if (look.restart) {
      watch = start();
      judge.restart();
      continue;
    }
    if (look.leaveOut !== undefined) {
      const id = recordOf(look.leaveOut, gearBook());
      if (id !== null) leaveOut(id);
      continue;
    }
    at = look.at;
    // An earlier version judges by itself, and is told that the hiscores gave nothing.
    await watch.seen(ACCOUNT, snapshotOf(look), { ...judge.verdictOf(look), hiscores: null });
    for (const id of (await onLook(look, gearBook())) ?? []) leaveOut(id);
  }
  return gearBook();
}

// How the app reads that book: which records it leaves out by itself, since they look like one the player left out, and how sure it is
// of each. leftOut: as for followLooks(). → { outs: Set of ids, states: Map(id → state), null for a version without }
async function readBook(book, leftOut, src) {
  const { doubts } = await rulesFrom(src);
  if (doubts === null) return { outs: new Set(), states: null };
  const repeats = doubts.repeatsOf(book.offers, { leftOutAt: ({ id }) => leftOut.get(id) ?? null });
  // Every item is one of its own here, and nothing else was written down.
  const index = { familyOf: (itemId) => ({ key: itemId }) };
  const states = doubts.marksOf({ access: 'free', index, book, trades: [], repeats, twins: doubts.twinsOf(book.offers), chosen: new Set() });
  return { outs: new Set([...repeats].filter(([, { isOut }]) => isOut).map(([id]) => id)), states };
}

// The records Bank counts: every offer the player did not leave out, and that is not left out with one of those
// (src/shared/portfolio/cost.js, repeats.js).
const countedOffers = (book, outs) => book.offers.filter(({ id, counted }) => counted !== 'no' && !outs.has(id));

const NOTHING = Object.freeze({
  offers: 0, twice: 0, missing: 0, missingWatched: 0, foreign: 0,
  quantityTwice: 0, quantityMissing: 0, quantityMissingWatched: 0, quantityForeign: 0,
  gpTwice: 0, gpMissing: 0, gpMissingWatched: 0, gpForeign: 0,
});
const NO_MARKS = Object.freeze({ confirmedTwice: 0, confirmedMissing: 0, twice: 0, missing: 0, twiceBesideRight: 0, missingBesideRight: 0 });
const NO_CORRECTIONS = Object.freeze({ presses: 0, leftOutByRule: 0, leftOutWrongly: 0 });

// Holds the book of one course against its truth.
//
// Only the records Bank counts are held against it: one the player left out is as good as not there.
// A record and an order belong together when the record stood in its slot at a look that showed the order with something done.
// A record is the record of the first order it showed. `twice`: the records of an order beyond its first. `missing`: the orders
// with something done that have no record of their own: no look showed them, or they were taken for the order before.
// `missingWatched`: those of them that a look showed with something done. `foreign`: the records that showed no order of the
// account at all, as one of another save is.
//
// The quantities and the gp are taken over each knot of records and orders that belong together, as nothing says which part of
// a record is of which order: `Twice` is what the records hold beyond all that the looks showed of the orders, `MissingWatched`
// what the looks showed beyond what the records hold, and `Missing` that and what was done when no look showed it.
// What a foreign record holds is `Foreign`, and no part of what is twice. Nothing is ever set off between two knots, and no
// figure adds what is twice to what is missing.
function judge({ truth, looks }, book, shownIn, outs) {
  // The ids of the orders are numbers or letters: as words they are both.
  const real = truth.filter(({ itemId, done }) => isGear(itemId) && done > 0).map((order) => ({ ...order, id: String(order.id) }));
  const watched = new Map(real.map(({ id }) => [id, { done: 0, spent: 0 }]));
  for (const { offers = [], ids = [] } of looks) {
    for (const [slot, id] of ids) {
      const { done, spent } = offers.find((offer) => offer.slot === slot);
      if (watched.has(String(id)) && done > watched.get(String(id)).done) watched.set(String(id), { done, spent });
    }
  }

  const records = new Map(countedOffers(book, outs).map((record) => [record.id, record]));
  const own = new Map(); // order → how many records are its own
  for (const [recordId, [first]] of shownIn) if (records.has(recordId)) own.set(first, (own.get(first) ?? 0) + 1);
  const missing = real.filter(({ id }) => !own.has(id));
  const result = {
    ...NOTHING,
    offers: real.length,
    twice: real.reduce((sum, { id }) => sum + Math.max(0, (own.get(id) ?? 0) - 1), 0),
    missing: missing.length,
    missingWatched: missing.filter(({ id }) => watched.get(id).done > 0).length,
    foreign: [...records.keys()].filter((id) => !shownIn.has(id)).length,
  };

  // The knots: records and orders, joined where one showed the other.
  const joined = new Map([...book.offers.map(({ id }) => [`record ${id}`, new Set()]), ...real.map(({ id }) => [`order ${id}`, new Set()])]);
  for (const [recordId, orderIds] of shownIn) {
    for (const orderId of orderIds) {
      joined.get(`record ${recordId}`).add(`order ${orderId}`);
      joined.get(`order ${orderId}`).add(`record ${recordId}`);
    }
  }
  const orders = new Map(real.map((order) => [order.id, order]));
  const visited = new Set();
  for (const start of joined.keys()) {
    if (visited.has(start)) continue;
    const sums = { counted: { done: 0, spent: 0 }, watched: { done: 0, spent: 0 }, all: { done: 0, spent: 0 } };
    const isForeign = start.startsWith('record') && joined.get(start).size === 0;
    const add = (name, { done, spent }) => {
      sums[name].done += done;
      sums[name].spent += spent;
    };
    const waiting = [start];
    visited.add(start);
    while (waiting.length > 0) {
      const node = waiting.pop();
      const [kind, id] = [node.slice(0, node.indexOf(' ')), node.slice(node.indexOf(' ') + 1)];
      if (kind === 'record') {
        if (records.has(id)) add('counted', records.get(id));
      } else {
        add('watched', watched.get(id));
        add('all', orders.get(id));
      }
      for (const next of joined.get(node)) {
        if (!visited.has(next)) {
          visited.add(next);
          waiting.push(next);
        }
      }
    }
    for (const [field, name] of [['done', 'quantity'], ['spent', 'gp']]) {
      const [counted, seen, all] = [sums.counted[field], sums.watched[field], sums.all[field]];
      if (isForeign) {
        result[`${name}Foreign`] += counted;
        continue;
      }
      result[`${name}Twice`] += Math.max(0, counted - seen);
      result[`${name}MissingWatched`] += Math.max(0, seen - counted);
      result[`${name}Missing`] += (all - seen) + Math.max(0, seen - counted);
    }
  }
  return result;
}

// Holds how sure the app calls itself of each record against the truth of the course.
//
// `confirmedTwice`: the records of an order beyond its first that are called confirmed. `confirmedMissing`: the orders a look showed
// that have no record of their own, where each record that showed them is called confirmed. `twice`, `missing`: the records with
// that mark. `…BesideRight`: those of them that are right after all, being the one record of one order, with all of it.
function judgeMarks({ truth }, records, shownIn, states) {
  const orders = new Map(truth.map((order) => [String(order.id), order]));
  const ownOf = Map.groupBy(records.filter(({ id }) => shownIn.has(id)), ({ id }) => shownIn.get(id)[0]);
  const isSure = ({ id }) => states.get(id) === 'confirmed';
  const showedBy = new Map();
  for (const record of records) {
    for (const orderId of shownIn.get(record.id) ?? []) showedBy.set(orderId, [...(showedBy.get(orderId) ?? []), record]);
  }
  const isRight = ({ id, done }) => {
    const [first, ...others] = shownIn.get(id) ?? [];
    return first !== undefined && others.length === 0 && ownOf.get(first).length === 1 && done === orders.get(first).done;
  };
  const marked = (state) => records.filter(({ id }) => states.get(id) === state);
  return {
    confirmedTwice: [...ownOf.values()].reduce((sum, own) => sum + own.toSorted((a, b) => a.at - b.at).slice(1).filter(isSure).length, 0),
    confirmedMissing: [...showedBy].filter(([orderId, by]) => !ownOf.has(orderId) && by.every(isSure)).length,
    twice: marked('twice').length,
    missing: marked('missing').length,
    twiceBesideRight: marked('twice').filter(isRight).length,
    missingBesideRight: marked('missing').filter(isRight).length,
  };
}

// What the player and the rule for what they left out took out of the sums. `leftOutWrongly`: the orders the rule left without any
// record that counts, though the player pressed on none of theirs.
function judgeCorrections(book, shownIn, { outs, leftOut }) {
  const orderOf = (id) => shownIn.get(id)?.[0];
  const [counted, pressed] = [new Set(countedOffers(book, outs).map(({ id }) => orderOf(id))), new Set([...leftOut.keys()].map(orderOf))];
  const lost = new Set([...outs].map(orderOf).filter((orderId) => orderId !== undefined && !counted.has(orderId) && !pressed.has(orderId)));
  return { presses: leftOut.size, leftOutByRule: outs.size, leftOutWrongly: lost.size };
}

// How often the player who corrects goes through Bank: after one look in twelve.
const LOOKS_INTO_BANK = 1 / 12;

async function measureCourse(course, { src, random = null }) {
  const shownIn = new Map(); // record id → the orders it showed, in the order it first showed them
  const leftOut = new Map();
  // The records that counted twice at that time: of each order all but the first. What the app leaves out already is not pressed on.
  async function doubledNow(book) {
    const { outs } = await readBook(book, leftOut, src);
    const own = Map.groupBy(countedOffers(book, outs).filter(({ id }) => shownIn.has(id)), ({ id }) => shownIn.get(id)[0]);
    return [...own.values()].flatMap((records) => records.toSorted((a, b) => a.at - b.at).slice(1).map(({ id }) => id));
  }
  const book = await followLooks(course.looks, {
    src,
    leftOut,
    // The newest record that showed the order.
    recordOf: (orderId, now) => now.offers.findLast(({ id }) => shownIn.get(id)?.includes(String(orderId)))?.id ?? null,
    onLook({ offers, ids }, now) {
      for (const [slot, orderId] of ids) {
        const shown = offers.find((offer) => offer.slot === slot);
        if (shown.done === 0 || !isGear(shown.itemId)) continue;
        const record = now.offers.find((offer) => offer.slot === slot && offer.inSlot);
        // Every look is written down here, so the book holds what it showed. Anything else is a fault of this measure.
        if (record === undefined || record.itemId !== shown.itemId || record.side !== shown.side || record.done !== shown.done) {
          throw new Error(`measure: the book does not hold what the look at ${slot} showed`);
        }
        const before = shownIn.get(record.id) ?? [];
        if (!before.includes(String(orderId))) shownIn.set(record.id, [...before, String(orderId)]);
      }
      return random !== null && random() < LOOKS_INTO_BANK ? doubledNow(now) : [];
    },
  });
  const { outs, states } = await readBook(book, leftOut, src);
  return {
    ...judge(course, book, shownIn, outs),
    marks: states === null ? null : judgeMarks(course, countedOffers(book, outs), shownIn, states),
    corrections: judgeCorrections(book, shownIn, { outs, leftOut }),
  };
}

// The seed of what the player does who corrects, apart from that of the courses: those are the same with and without it.
const CORRECTS_SEED = 77;

// corrects: the player looks into Bank now and then, and leaves out what is there twice. They know what they traded and press on nothing else.
// → the sums over those courses: the fields of one course, and in how many courses each fault was found at all. marks: null for a
// version that says of no record how sure it is.
export async function measureCourses(courses, { src, corrects = false } = {}) {
  const total = {
    courses: courses.length, ...NOTHING, coursesWithTwice: 0, coursesWithMissing: 0, coursesWithMissingWatched: 0, coursesWithForeign: 0,
    marks: (await rulesFrom(src)).doubts === null ? null : { ...NO_MARKS }, corrections: { ...NO_CORRECTIONS },
  };
  const random = corrects ? randomFrom(CORRECTS_SEED) : null;
  for (const course of courses) {
    const one = await measureCourse(course, { src, random });
    for (const key of Object.keys(NOTHING)) total[key] += one[key];
    for (const key of Object.keys(total.marks ?? {})) total.marks[key] += one.marks[key];
    for (const key of Object.keys(NO_CORRECTIONS)) total.corrections[key] += one.corrections[key];
    total.coursesWithTwice += Number(one.twice > 0);
    total.coursesWithMissing += Number(one.missing > 0);
    total.coursesWithMissingWatched += Number(one.missingWatched > 0);
    total.coursesWithForeign += Number(one.foreign > 0);
  }
  return total;
}

// seed, courses: which made-up evenings, and how many. isCalm: those in which every change is seen (courses.mjs).
// corrects: as for measureCourses().
export const measure = ({ seed, courses, isCalm = false, corrects, src }) => measureCourses(randomCourses({ seed, courses, isCalm }), { src, corrects });

const share = (part, whole) => (whole === 0 ? '0.00' : ((100 * part) / whole).toFixed(2));

// → the result in words. What it is comes first, in every use of it.
export function report(result, { seed, src } = {}) {
  const { courses, offers, marks, corrections } = result;
  return [
    'Simulated courses, not a real client. Made-up evenings at the Grand Exchange, played through the rules of '
      + `${src === undefined ? 'this checkout' : src}.`,
    `seed ${seed}, ${courses} courses, ${offers} orders of gear with something bought or sold`,
    `counted twice: ${result.twice} orders (${share(result.twice, offers)}%) in ${result.coursesWithTwice} courses, `
      + `${result.quantityTwice} items and ${result.gpTwice} gp too many`,
    `missing: ${result.missing} orders (${share(result.missing, offers)}%) in ${result.coursesWithMissing} courses, `
      + `${result.quantityMissing} items and ${result.gpMissing} gp too few`,
    `  of these a look showed: ${result.missingWatched} orders (${share(result.missingWatched, offers)}%) in ${result.coursesWithMissingWatched} courses, `
      + `${result.quantityMissingWatched} items and ${result.gpMissingWatched} gp`,
    `of another save: ${result.foreign} records in ${result.coursesWithForeign} courses, ${result.quantityForeign} items and ${result.gpForeign} gp that are not the account's`,
    ...(marks === null ? [] : [
      `called confirmed: ${marks.confirmedTwice} records that are there twice, and ${marks.confirmedMissing} orders that were taken for another one`,
      `marked: ${marks.twice} records as possibly twice (${marks.twiceBesideRight} of them right), ${marks.missing} as possibly short (${marks.missingBesideRight} of them right)`,
    ]),
    ...(corrections.presses === 0 ? [] : [
      `left out: ${corrections.presses} records by the player, ${corrections.leftOutByRule} with them, and ${corrections.leftOutWrongly} orders wrongly so`,
    ]),
    'These are measures of their own: none is set off against another.',
  ].join('\n');
}

function argsOf(argv) {
  const args = { seed: 1, courses: 2000 };
  for (let index = 0; index < argv.length; index += 1) {
    const name = argv[index];
    if (name === '--calm') args.isCalm = true;
    else if (name === '--corrects') args.corrects = true;
    else if (name === '--json') args.json = true;
    else if (name === '--write-baseline') args.writeBaseline = true;
    else if (['--seed', '--courses'].includes(name)) args[name.slice(2)] = Number(argv[(index += 1)]);
    else if (['--src', '--version', '--commit'].includes(name)) args[name.slice(2)] = argv[(index += 1)];
    else throw new Error(`measure: unknown argument ${name}`);
  }
  if (!Number.isSafeInteger(args.seed) || !Number.isSafeInteger(args.courses) || args.courses < 1) throw new Error('measure: --seed and --courses take whole numbers');
  return args;
}

// Measures the runs of a baseline on the rules of `src` and writes them down, with the version and the commit they are of.
async function writeBaseline({ src, version, commit }) {
  if (typeof version !== 'string' || !/^[0-9a-f]{7,40}$/.test(commit ?? '')) throw new Error('measure: --write-baseline takes --version and --commit');
  const runs = [];
  for (const run of BASELINE_RUNS) runs.push({ ...run, result: await measure({ ...run, src }) });
  const baseline = { kind: 'simulated', version, commit, coursesDigest: digestOf(DIGEST_RUN), runs };
  writeFileSync(BASELINE_FILE, `${JSON.stringify(baseline, null, 2)}\n`);
  return baseline;
}

export const readBaseline = () => JSON.parse(readFileSync(BASELINE_FILE, 'utf8'));

async function main(argv) {
  const args = argsOf(argv);
  if (args.writeBaseline) {
    const { runs } = await writeBaseline(args);
    for (const { seed, result } of runs) console.log(`${report(result, { seed, src: args.src })}\n`);
    return;
  }
  const result = await measure(args);
  console.log(args.json ? JSON.stringify(result) : report(result, args));
}

if (process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main(process.argv.slice(2));
}
