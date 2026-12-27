// Holds what GearScape recorded while a person played against that person's own list of what the game itself showed. It takes the
// check file that Settings saves (src/shared/exchange/checkFile.js) and the list, and prints counts and kinds of difference.
//
// It is a result of a real client, and no simulation. It stands beside the figures of measure.mjs, and nothing here is ever added
// to them. Nothing it prints says who played, when, or what was traded: no item, no sum and no line of the list.
//
//   node --no-warnings scripts/ge-check/compare.mjs <check file> <list> [--gear <item>]... [--src <folder>]
//
// --gear: an item that Bank writes down. The check file has names alone, so an item counts as gear where Bank has a record of it
// or where it is named here. --src: the `src` folder of another checkout, to play the readings through the rules of that version.
//
// The list has a line for each offer, "side;item;how many;gp in all", and behind it, where two accounts were played, the number
// the check file gives the account:
//
//   # an empty line, or one that begins like this one, is passed over
//   buy;Shark;100;70000
//   sell;Abyssal whip;1;2058000;2
//
// How the list is kept stands in docs/superpowers/specs/2026-12-27-real-client-test.md, and what each figure means in README.md
// beside this file.

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CHECK_KIND, CHECK_SPAN_MS, CHECK_VERSION } from '../../src/shared/exchange/checkFile.js';
import { FOLLOWS_MS } from '../../src/shared/exchange/notes.js';
import { sellTax } from '../../src/shared/ge.js';
import { stateOf, twinsOf } from '../../src/shared/portfolio/states.js';
import { T0, WHIP, XP } from './courses.mjs';
import { followLooks } from './measure.mjs';

const MINUTE = 60_000;

// While nothing changes the notes hold the first and the last look of a picture. The plugin writes the file of a player who
// stands still this often, in minutes, so looks this far apart follow on each other.
const STILL_EVERY = 2;

// Far from every number the courses use, so that no item is taken for one of theirs.
const FIRST_NUMBER = 1_000_000;

// Something the player can put right. It is told in one sentence, without the place in the code.
class Refusal extends Error {}

// --- the check file -----------------------------------------------------------------------------

function parsed(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

const isCount = (value) => Number.isSafeInteger(value) && value >= 0;
const isMinute = (value) => typeof value === 'number' && value >= 0 && value <= CHECK_SPAN_MS / MINUTE;
const isSlot = (slot) => slot?.item === null || typeof slot?.item === 'string';
const isReading = (reading) =>
  isMinute(reading?.m) && (reading.last === null || isMinute(reading.last)) && Array.isArray(reading.offers) && reading.offers.every(isSlot);

// Whether everything is there that the comparison leans on. Without it there would be a wrong figure, or an error that names
// folders of the player's computer.
const isIntact = ({ version, unread, leftOut, readings, records }) =>
  typeof version === 'string' && version !== '' && isCount(unread) && isCount(leftOut) && Array.isArray(readings) && readings.every(isReading)
  && Array.isArray(records) && records.every((record) => typeof record?.item === 'string');

export function readCheckFile(text) {
  const file = parsed(text);
  if (file?.kind !== CHECK_KIND) throw new Refusal('The first file is no check file of GearScape. Save one in Settings and give that.');
  if (file.v !== CHECK_VERSION) {
    throw new Refusal('This check file is of another version than this script reads. Use the script of the GearScape that saved it.');
  }
  if (!isIntact(file)) throw new Refusal('This check file is damaged. Save it once more in Settings and give that.');
  return file;
}

const itemsOf = ({ readings }) => new Set(readings.flatMap(({ offers }) => offers.map(({ item }) => item)).filter((item) => item !== null));

// → (name) → a number for each item of the file. Which ones they are says nothing.
function numbersOf(file) {
  const numbers = new Map([...itemsOf(file)].map((item, index) => [item, FIRST_NUMBER + index]));
  return (item) => numbers.get(item);
}

// From the first look of a picture to the last one, in minutes.
function timesOf(first, last) {
  const times = [first];
  while (times.at(-1) + STILL_EVERY < last) times.push(times.at(-1) + STILL_EVERY);
  return last > first ? [...times, last] : times;
}

// The readings that are no part of what the account did: another save on a world of another save, as a League is. One that was
// refused on any other world may be the account's own, and then the refusal is the fault to be found. So those are played.
const isOfOtherSave = ({ taken, world }) => taken !== 'yes' && world === 'other';

// → Map(account → its looks, as followLooks() of measure.mjs takes them). idOf(name) → the number an item is played as.
//
// The picture of a reading is given when it was read, every two minutes while it stood, and at the last look before the next
// reading. When the looks in between were is not in the file, since nothing was new in them. The rules go by when an empty slot
// was seen the second time, so in some rare cases they come to another book here than they did in the app
// (test/scripts/geCompare.test.js holds which). The days are made up: the file has none.
export function looksOf(file, idOf = numbersOf(file)) {
  const accounts = Map.groupBy(file.readings, ({ account }) => account);
  return new Map([...accounts].map(([account, readings]) => {
    // Each stay is given a world of its own, so that no look goes on from one before a login.
    let world = 0;
    const looks = readings.flatMap((reading, index) => {
      if (reading.login || reading.opened) world += 1;
      const stay = world;
      const begin = reading.opened ? [{ restart: true }] : [];
      if (isOfOtherSave(reading)) return begin;
      const offers = reading.offers.map(({ slot, side, item, price, total, done, gp, state }) => ({
        slot, side, itemId: item === null ? null : idOf(item), listed: price, total, done, spent: gp, state,
      }));
      const times = timesOf(reading.m, readings[index + 1]?.last ?? reading.m);
      return [...begin, ...times.map((m) => ({ at: T0 + Math.round(m * MINUTE), world: stay, xp: XP, offers }))];
    });
    return [account, looks];
  }));
}

// How many times there were in which GearScape saw no account at all: it was closed, or nobody was logged in for longer than two
// looks can lie apart. It goes by the readings and not by what the file calls closed. A reading that has a look before it is of
// the same run as the one before: so GearScape was open from the one to the other, and saw the player up to that look.
function holesOf({ readings }) {
  const [seen, open] = [[], []];
  for (const own of Map.groupBy(readings, ({ account }) => account).values()) {
    for (const [index, { m, last }] of own.entries()) {
      seen.push([m, m]);
      if (index === 0 || last === null) continue;
      seen.push([own[index - 1].m, last]);
      open.push([own[index - 1].m, m]);
    }
  }
  const isHole = (from, to) => Math.round((to - from) * MINUTE) > FOLLOWS_MS || !open.some(([start, stop]) => start <= from && stop >= to);
  let [holes, end] = [0, null];
  for (const [start, stop] of seen.sort((a, b) => a[0] - b[0])) {
    if (end !== null && start > end && isHole(end, start)) holes += 1;
    end = Math.max(end ?? stop, stop);
  }
  return holes;
}

// --- the list of the player ---------------------------------------------------------------------

const SIDES = ['buy', 'sell'];
const WHOLE = /^[1-9]\d*$/;

// → { side, item, quantity, gp, account }, or null for a line that is wrong. Without a fifth field it is of account 1.
function offerOf(line) {
  const [written, item, ...counts] = line.split(';').map((field) => field.trim());
  const side = written.toLowerCase();
  const isWhole = counts.every((count) => WHOLE.test(count) && Number.isSafeInteger(Number(count)));
  if (!SIDES.includes(side) || !item || !isWhole || counts.length < 2 || counts.length > 3) return null;
  const [quantity, gp, account = 1] = counts.map(Number);
  return { side, item, quantity, gp, account };
}

// → { offers, bad }. bad: the numbers of the lines that are wrong, as an editor counts them. Those are in no figure.
export function readList(text) {
  const [offers, bad] = [[], []];
  for (const [index, line] of text.split('\n').map((written) => written.trim()).entries()) {
    if (line === '' || line.startsWith('#')) continue;
    const offer = offerOf(line);
    if (offer === null) bad.push(index + 1);
    else offers.push(offer);
  }
  return { offers, bad };
}

// However it was typed: phones and word processors make the apostrophe of "Ahrim's hood" a curly one.
const nameOf = (item) => item.toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/\s+/g, ' ');

// → (item) → whether it is held against Bank: Bank has a record of it, or it is one of `named`.
export function gearOf({ records }, named = []) {
  const gear = new Set([...records.map(({ item }) => item), ...named].map(nameOf));
  return (item) => gear.has(nameOf(item));
}

// --- one held against the other -----------------------------------------------------------------

// What a line of the list and a record have in common. A record is one here in the same form, with its `mark`: how sure
// GearScape is of it.
const FIELDS = ['account', 'side', 'quantity', 'gp'];
const isAlike = (line, record, but = []) =>
  nameOf(line.item) === nameOf(record.item) && FIELDS.every((field) => but.includes(field) || line[field] === record[field]);

const keyOf = ({ account, side, item, quantity, gp }) => JSON.stringify([account, side, nameOf(item), quantity, gp]);

// → how many lines of the list have another one that is the exact same. Where one of two such offers is there twice and the
// other was missed, everything agrees, and no figure can show it.
export const alikeIn = ({ offers }) => [...Map.groupBy(offers, keyOf).values()].filter((same) => same.length > 1).flat().length;

// What the player got is what was left after the tax, and the record may hold what was paid before it. Taken from each item and
// rounded down there, as in portfolio/book.js. The record has no more than the gp of them all, so it is the tax of their average:
// where they went at several prices it can be another one.
const isTaxOnly = (line, { side, quantity, gp }) => side === 'sell' && gp - line.gp === sellTax(gp / quantity) * quantity;

// Whether the record can be of that line and hold only some of it: fewer, and for much the same price each. The gp is short with
// them. A tenth leaves room for the tax of a sale and for an offer that filled at several prices, and one gp for what costs next
// to nothing. A record with more than the line, or at quite another price, is of another offer: put with a line that was missed,
// both faults would be gone.
function isShortOf(line, record) {
  const [inList, inRecord] = [line.gp / line.quantity, record.gp / record.quantity];
  return record.quantity < line.quantity && Math.abs(inList - inRecord) <= Math.max(inRecord / 10, 1);
}

// How a line and a record are put together, the strictest first. `differs`: what is counted for the pair.
// The list has a sale after the tax. So one of the account's own that differs by the tax comes before the same under another
// account, or a sale that was missed there would seem to be noted.
const STEPS = [
  { differs: null, fits: (line, record) => isAlike(line, record) },
  { differs: 'account', fits: (line, record) => isAlike(line, record, ['account']) },
  { differs: 'gp', byTax: true, fits: (line, record) => isAlike(line, record, ['gp']) && isTaxOnly(line, record) },
  { differs: 'account', fits: (line, record) => isAlike(line, record, ['account', 'gp']) && isTaxOnly(line, record) },
  { differs: 'gp', fits: (line, record) => isAlike(line, record, ['gp']) },
  { differs: 'quantity', fits: (line, record) => isAlike(line, record, ['quantity', 'gp']) && isShortOf(line, record) },
  { differs: 'side', fits: (line, record) => isAlike(line, record, ['side']) },
];

// Those nearest in gp first, or one record would take the line of another. Where two are equally near, what they hold decides, so
// that the order of the list and of the records says nothing.
const inWords = (a, b) => (a < b ? -1 : Number(a > b));
const byNearest = (a, b) => Math.abs(a.line.gp - a.record.gp) - Math.abs(b.line.gp - b.record.gp)
  || inWords(keyOf(a.line), keyOf(b.line)) || inWords(keyOf(a.record), keyOf(b.record));

// Puts each line with one record at most, and each record with one line. A record that is the exact same as one that has its line
// already can only have a line that is the exact same as well: two offers given alike are two, also where both were recorded
// wrong in the same way. Where there is none it is a double, and no looser step gets to try it. Otherwise it would be put with an
// offer that was missed, and both faults would be gone.
// → { pairs: [{ line, record, step }], twice: records, missed: lines, nobodys: records }
function matched(lines, records) {
  // Of records that are the same, one that GearScape was sure of gets its line first, and the one it doubted is the double.
  const inOrder = [...records.filter(({ mark }) => mark === 'confirmed'), ...records.filter(({ mark }) => mark !== 'confirmed')];
  const [openLines, openRecords] = [new Set(lines), new Set(inOrder)];
  const lineOf = new Map(); // a record as keyOf() has it → the line of the first of them, in the same way
  const pairs = [];
  for (const step of STEPS) {
    const candidates = [...openRecords]
      .flatMap((record) => [...openLines].filter((line) => step.fits(line, record)).map((line) => ({ line, record, step })))
      .sort(byNearest);
    for (const pair of candidates) {
      const [line, record] = [keyOf(pair.line), keyOf(pair.record)];
      if (!openLines.has(pair.line) || !openRecords.has(pair.record) || (lineOf.get(record) ?? line) !== line) continue;
      openLines.delete(pair.line);
      openRecords.delete(pair.record);
      lineOf.set(record, line);
      pairs.push(pair);
    }
  }
  const { true: twice = [], false: nobodys = [] } = Object.groupBy(openRecords, (record) => lineOf.has(keyOf(record)));
  return { pairs, twice, missed: [...openLines], nobodys };
}

// How many records that were called confirmed stand for an offer of the list that was missed: it is the exact same as the one
// they were put with, so two offers were taken for one. Each record counts once, and so does each offer.
function standingForMissed(pairs, missed) {
  const sure = pairs.filter(({ record }) => record.mark === 'confirmed').map(({ line }) => keyOf(line));
  return missed.filter((line) => {
    const index = sure.indexOf(keyOf(line));
    if (index !== -1) sure.splice(index, 1);
    return index !== -1;
  }).length;
}

// The figures of one side of GearScape against the list. None is set off against another.
function resultOf(lines, records) {
  const { pairs, twice, missed, nobodys } = matched(lines, records);
  const count = (fits) => pairs.filter(({ step }) => fits(step)).length;
  const differs = Object.fromEntries(['quantity', 'gp', 'side', 'account'].map((name) => [name, count((step) => step.differs === name)]));
  return {
    offers: lines.length,
    twice: twice.length,
    missed: missed.length,
    nobodys: nobodys.length,
    differs,
    taxOnly: count((step) => step.byTax === true),
    calledConfirmed: { twice: twice.filter(({ mark }) => mark === 'confirmed').length, missed: standingForMissed(pairs, missed) },
  };
}

// What the rules make of the readings, in the form of the list, with the state Bank would give each (portfolio/states.js).
// followLooks() writes down the gear of the courses alone. So the readings are played once for each item, which is a whip that
// time and the rest no gear: what stands in the other slots decides as well, and stays as it was.
async function recordsOfReadings(file, { src }) {
  const numberOf = numbersOf(file);
  const found = [];
  for (const item of itemsOf(file)) {
    const itemId = numberOf(item);
    for (const [account, looks] of looksOf(file, (name) => (name === item ? WHIP : numberOf(name)))) {
      const { offers } = await followLooks(looks, { src });
      found.push(...offers.map((offer) => ({ ...offer, id: `${itemId} ${offer.id}`, itemId, item, account })));
    }
  }
  return [...Map.groupBy(found, ({ account }) => account).values()].flatMap((own) => {
    const twins = twinsOf(own);
    return own.map((offer) => ({
      account: offer.account, side: offer.side, item: offer.item, quantity: offer.done, gp: offer.spent,
      mark: stateOf({ kind: 'offer', counted: offer.counted, near: false }, { offer, isTwin: twins.has(offer.id) }),
    }));
  });
}

const recordsOfBank = ({ records }) => records.map(({ account, side, item, done, gp, mark }) => ({ account, side, item, quantity: done, gp, mark }));

// file: as readCheckFile() gives it. list: as readList() does. src: as for followLooks(). isGear(item): whether Bank writes it down.
// → notes: what the notes saw and the rules make of it, every item counted. bank: what the app itself wrote down, against the gear
//   on the list. The two are never added. refused, waiting: how many readings were taken for another save, and how many nobody
//   could judge. holes: how often GearScape saw nothing. unread, leftOut: as the file has them.
export async function compare(file, { offers }, { src, isGear = gearOf(file) } = {}) {
  const takenAs = (word) => file.readings.filter(({ taken }) => taken === word).length;
  return {
    notes: resultOf(offers, await recordsOfReadings(file, { src })),
    bank: resultOf(offers.filter(({ item }) => isGear(item)), recordsOfBank(file)),
    refused: takenAs('no'),
    waiting: takenAs('waiting'),
    holes: holesOf(file),
    unread: file.unread,
    leftOut: file.leftOut,
  };
}

// --- in words -----------------------------------------------------------------------------------

const linesOf = (name, { offers, twice, missed, nobodys, differs, taxOnly, calledConfirmed }) => [
  `offers on the list: ${offers}`,
  `counted twice: ${twice}`,
  `missed: ${missed}`,
  `recorded and not on the list: ${nobodys}`,
  `another quantity: ${differs.quantity}`,
  `another gp: ${differs.gp}, of these by the sell tax alone: ${taxOnly}`,
  `a purchase for a sale, or a sale for a purchase: ${differs.side}`,
  `under the wrong account: ${differs.account}`,
  `called confirmed and counted twice: ${calledConfirmed.twice}`,
  `called confirmed and standing for one that was missed: ${calledConfirmed.missed}`,
].map((line) => `Real client, ${name}, ${line}`);

// How many readings were refused on a world of another save, as a League is. Those are refused as they should be.
const refusedElsewhere = ({ readings }) => readings.filter(({ taken, world }) => taken === 'no' && world === 'other').length;

// → the result in words. Each line with a figure says what it is of, so that none can be passed on without it.
// version: of the GearScape that saved the file. bad: as readList() gives it. src: as given to compare().
// alike: as alikeIn() gives it. otherSave: how many of the refused readings were on a world of another save.
export function report({ notes, bank, refused, waiting, holes, unread, leftOut }, { version, bad, src, alike = 0, otherSave = 0 }) {
  const isMissed = notes.missed > 0 || bank.missed > 0;
  return [
    `Real client, version ${version}. What GearScape recorded while a person played, held against their own list.`,
    ...bad.map((number) => `Real client: line ${number} of your list could not be read and is in no figure here. Put it right and run this again.`),
    ...(alike > 0
      ? [`Real client: ${alike} lines of your list have another one that is exactly alike. Where one of two such offers is there twice `
        + 'and the other was missed, no figure here shows it.']
      : []),
    '',
    `The notes: what stood in the slots, played again through the rules of ${src === undefined ? 'this checkout' : 'the folder that was given'}. Every item counts.`,
    ...linesOf('the notes', notes),
    '',
    'Bank: what the app itself wrote down. Gear alone counts.',
    ...linesOf('Bank', bank),
    ...(bank.offers < notes.offers
      ? ['The rest of the list is of items Bank has no record of. Name those that are gear with --gear, or what Bank missed of them is not counted.']
      : []),
    '',
    `Real client, readings not taken for the account's own save: ${refused}`,
    `Real client, of these on a world of another save, as a League is: ${otherSave}`,
    `Real client, readings nobody could judge: ${waiting}`,
    `Real client, times GearScape was closed or saw nothing: ${holes}`,
    ...(holes > 0 && isMissed ? ['The list has no times, so whether an offer that was missed lies in one of those cannot be told.'] : []),
    ...(unread > 0
      ? [`Real client: ${unread} ${unread === 1 ? 'line' : 'lines'} of the notes could not be read, so some offers may be missing here for that reason.`]
      : []),
    ...(leftOut > 0 ? [`Real client, readings of accounts the player removed or hid, which are not in the file: ${leftOut}`] : []),
    '',
    'This stands beside the simulated figures and is not added to them.',
  ].join('\n');
}

// --- run by itself ------------------------------------------------------------------------------

const USAGE = 'Give the check file and your list: compare.mjs <check file> <list>, and if need be --gear <item> or --src <folder>.';

function argsOf(argv) {
  const args = { files: [], named: [] };
  for (let index = 0; index < argv.length; index += 1) {
    const name = argv[index];
    if (!name.startsWith('--')) {
      args.files.push(name);
      continue;
    }
    index += 1;
    const value = argv[index];
    if (value === undefined || !['--gear', '--src'].includes(name)) throw new Refusal(USAGE);
    if (name === '--gear') args.named.push(value);
    else args.src = value;
  }
  if (args.files.length !== 2) throw new Refusal(USAGE);
  return args;
}

function textOf(file, what) {
  try {
    return readFileSync(file, 'utf8');
  } catch (error) {
    throw new Refusal(`${what} could not be opened (${error.code}).`);
  }
}

// Loads the rules of that folder and shows them one look before anything else is played. What goes wrong there names the folder,
// and a folder can name the player, so none of it is passed on.
async function checkRules(src) {
  try {
    await followLooks([{ at: T0, world: 1, xp: XP, offers: [] }], { src });
  } catch {
    throw new Refusal('The folder given with --src has no rules of GearScape in it.');
  }
}

async function main(argv) {
  const { files, named, src } = argsOf(argv);
  const file = readCheckFile(textOf(files[0], 'The check file'));
  const list = readList(textOf(files[1], 'The list'));
  await checkRules(src);
  const result = await compare(file, list, { src, isGear: gearOf(file, named) });
  console.log(report(result, { version: file.version, bad: list.bad, src, alike: alikeIn(list), otherSave: refusedElsewhere(file) }));
}

if (process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    await main(process.argv.slice(2));
  } catch (error) {
    if (!(error instanceof Refusal)) throw error;
    console.error(error.message);
    process.exitCode = 1;
  }
}
