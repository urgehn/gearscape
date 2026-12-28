// Which account a file of the exporter is of, as far as its name can say. The plugin writes one file for each name, and a name
// can go from one character to another: two are swapped, or one is given up and somebody else takes it. RuneLite's settings
// say which number has which name, but they are saved now and then, so they can be older than the file. What is said here is
// about the name alone. Whose save the file shows is for whoseIs() to decide (shared/market/whose.js).
//
//   A sitting is a row of snapshots of one name, all logged in, each at most 150 s after the one before. It ends where a
//   skill is lower than before, where the experience in all is, and with a snapshot that was refused.
//
//   Meant are the numbers the settings give the name. Where they give it to none, or were not read, these are the numbered
//   accounts the store has under it, without those the settings call something else, and else the account by name.
//
//   The name is sure where the settings give it to one number, which has no other name there, and were saved late enough: at
//   the second snapshot of the sitting or later, for a sitting of one a minute after it. And nothing says that somebody else
//   wrote this very file: no other account wrote the file of this name at that time or later, and the skills in the store of
//   none are of exactly that time. Nor does the snapshot fit a number better that had the name before: a file that was left
//   behind while GearScape was closed is told by that alone, since nobody noted when it was written. One without experience
//   cannot be told so, and leaves the name unsure where a number had it before. A number that had it, and of which nothing is
//   remembered, counts for the writer of every file from before the settings that say it has another name.
//
//   The name is an old one where the settings were saved after the snapshot and give it to nobody, and another account wrote
//   the file by one of the same two signs. Or an account that had the name has another one in the settings, and no number is
//   meant. That the settings lack the name says nothing by itself: they may have no profile of the player at all.
//
//   Another account may be meant (a rival) where the name is not sure and only one is: another one wrote this very file, or
//   the player vouched for another one. For a number also where another account wrote the file of this name last, at the time
//   the settings were saved or later, and where the snapshot fits another number better.
//
//   A snapshot fits another number better where it goes on from what is remembered of it and lies nearer to that in all than
//   to what is remembered of the one that is meant. Where that one had the name before, the snapshot can also be an older one
//   with less, which it left behind. Where nothing is remembered of the one that is meant, near is less than twice as much:
//   a main that is seen for the first time is not taken for the small character that was seen before it.
//
//   There is a rival too where it cannot be told for now whether there is one, unless the player has vouched for the one that
//   is meant. The market file of another number cannot be read, and the one that is meant never wrote the file of this name.
//   Or that of the account by this name cannot be read, which there can be beside the number. Or an account by name is meant,
//   and a number had the name of which the settings say nothing. Or the settings do not say whom the name means, and the account
//   by this name was found to be another player than the number, which nobody has written down yet.
//
//   The word of the player settles which of two is meant, and makes nothing sure. It never lets a rival in that is one by
//   what is known. Only where nothing is remembered of the one it is for, it goes before the memories of others. It is over
//   where the snapshot goes on from the memory of another number and lies nearer to that than to what is remembered of the one
//   it is for, and where settings that were saved after a later snapshot give the name to exactly one other number.
//
// An account by name and one by number are one only where that is proved (mayJoin). That the settings give the name to the
// number is no proof: somebody else can have had it before. It takes experience that fits: at least two skills that both name,
// none higher in the one and lower in the other, together less than twice as much, and the one with less was seen first. Of the
// number that has to be what RuneLite showed: the hiscores know names alone, and would only say the same name twice. Or the
// word of the player, where the experience says nothing. What is not proved stays two accounts, with nothing lost, and is asked
// again. Two characters that are alike in all of this cannot be told apart by it.
//
// All times are what the clock of this computer said. One that lies ahead of now was given by a clock that has been set back
// since. Settings of such a time still say who has which name, but make no name sure and none old. A time of that kind in a
// market file keeps a name from being sure, and proves nothing. A word of such a time is older than any snapshot. All of
// this holds for the run that saw it: after a restart such a time is known again only if it still lies ahead of the clock.
//
// Only settings() writes, and only two things. When an account last wrote the file of a name (names[name].last), into market
// files that are there or of accounts that were judged. And that an account by name was found to be the one of a number
// (names[name].joined), into the file of the number, before anything of the two is joined. Everything else that has to be written is said in the answer of nameOf(), for
// whoever judges the snapshot to write with the next change it makes of that account, by the functions right below:
//   wrote:       withWriters(file, wrote), of the account that is meant. It holds what settings() could not write, since
//                there was no file yet or it could not be read. With a snapshot that is taken, [name, its time] belongs there
//                too. It can go along with a hold as well, since the account was judged then. Until it is written it is known
//                in this run alone. Where an account without a market file changes its name and the app ends before one of its
//                snapshots was judged, nobody knows afterwards that it had the old name. Then only the one file of which the
//                store still has the skills is known for its own.
//   isWordOver:  withoutWord(file, name), of the account `wordIn`. The next snapshot may not show it again, so this goes with
//                the verdict it came with.
//   isApart:     withApart(file, name), of the account that is meant. It has to be asked before the memory of the account
//                becomes that of the snapshot, since the two can seem to fit afterwards.
// With a snapshot that is taken, withJoined(file, name) belongs there where isJoining(id, name, file) says so of the file as it
// is to be written: the first snapshot of a number is often what proves that the account by its name is the same.
// Where the player vouches for an account it is withWord(file, name, at), and withoutWord() for every other account that has a
// word about the same name: only the last word counts, and an older one would count again once that is over. A word is written
// only for an account that is among the `ids` of the snapshot. Its entry stays when the word is taken back, and any entry says
// that the account had the name: with one of a name it never had, the file of whoever has that name would be an old one.

import { normaliseRsn } from '../../shared/account.js';
import { contradicts, emptyMarket, hidesLoss, oneCharacter, withFields } from '../../shared/market/file.js';
import { CLOCK_SLACK_MS } from '../../shared/market/markets.js';
import { dayOf, isDay } from '../../shared/portfolio/days.js';
import { lacksSkill } from '../../shared/portfolio/save.js';

const RSN_PREFIX = 'rsn:';
// As long as a snapshot counts for a player who is logged in (sync/index.js): one who stands idle writes every two minutes.
export const SITTING_GAP_MS = 150_000;
// How long after the only snapshot of a sitting the settings have to be saved. RuneLite hears of a name at the login, and
// what it saves in the same moment can still be from before.
const SETTLED_MS = 60_000;
// How much less than the exporter the hiscores can say of one character: they hear of it at a logout alone.
export const HISCORES_LAG_XP = 10_000_000;

const isNumbered = (id) => !id.startsWith(RSN_PREFIX);
// What a market file can hold as a time (shared/market/file.js). It would drop the whole entry of a name with any other.
export const isTime = (value) => Number.isSafeInteger(value) && value >= 0 && isDay(dayOf(value));
const timeOrNull = (value) => (isTime(value) ? value : null);
const isXp = (value) => Number.isSafeInteger(value) && value >= 0;
const laterOf = (a, b) => (a === null || (b !== null && b > a) ? b : a);
const isFrom = (time, at) => time !== null && time >= at;

// --- what is written into a market file ------------------------------------------------------------

const entryOf = (file, name) => (Object.hasOwn(file.names, name) ? file.names[name] : null);

// The file with these fields in the entry of a name, the file itself where they stand there already.
function withEntry(file, name, fields) {
  const known = entryOf(file, name);
  if (known !== null && Object.keys(fields).every((key) => known[key] === fields[key])) return file;
  return { ...file, names: { ...file.names, [name]: { last: null, word: null, apart: false, ...known, ...fields } } };
}

// wrote: [[name, when the account last wrote its file], ...], null for a name it had without a known time. So is one that a
// market file cannot hold, as a snapshot can have it.
export const withWriters = (file, wrote) =>
  [...wrote].reduce((written, [name, at]) => (
    withEntry(written, name, { last: laterOf(entryOf(written, name)?.last ?? null, timeOrNull(at)) })
  ), file);

// The player says that the file of this name is the account's. That it was found to be another player is no longer so.
export const withWord = (file, name, at) => withEntry(file, name, { word: at, apart: false });
export const withoutWord = (file, name) => (entryOf(file, name) === null ? file : withEntry(file, name, { word: null }));

// The account is another player than the one who is known by this name alone.
export const withApart = (file, name) => withEntry(file, name, { apart: true });

// The account is the same player as the one who is known by this name alone. Said once, it is not taken back: what proved it is
// gone after the two were joined.
export const withJoined = (file, name) => withEntry(file, name, { joined: true });
// The same taken back, for when somebody else is known by that name alone since.
function withoutJoined(file, name) {
  const { joined, ...entry } = entryOf(file, name) ?? {};
  return joined === undefined ? file : withFields(file, { names: { ...file.names, [name]: entry } });
}

// Whether the market files of two accounts prove that they are two characters, for good: by where they played, or by what
// was seen of both. A memory that nobody has seen yet may be of a League, so it proves nothing.
export const areTwoCharacters = (own, named) =>
  contradicts(own, named) || (own.isSaveSeen && named.isSaveSeen && oneCharacter(own.save, named.save) === false);

export const isBlank = (file) => Object.entries(emptyMarket()).every(([field, none]) => JSON.stringify(file[field]) === JSON.stringify(none));

// --- what the store has of an account --------------------------------------------------------------

const exporterSkills = (account) => {
  const skills = account?.sections.skills;
  return skills?.source === 'exporter' ? skills : null;
};

// → what the skills of the exporter in the store say of an account's save, as the market file would remember it
// (shared/portfolio/save.js), null where there are none or they show no experience. The store asks of a section only that it is
// there, so a skill that is damaged is left out: every snapshot is held against the memories of all accounts.
export function storedSave(account) {
  const stored = exporterSkills(account);
  if (stored === null) return null;
  const named = Object.entries(stored.value).map(([name, skill]) => [name, skill?.xp]);
  const skills = Object.fromEntries(named.filter(([, xp]) => isXp(xp)));
  const xp = Object.values(skills).reduce((sum, one) => sum + one, 0);
  return xp === 0 ? null : { xp, day: dayOf(stored.at), skills, other: null, otherDay: null };
}

// → what is remembered of an account's save, null where nothing is. file: its market file. The skills in the store count only
// where the file has no save, and not where they are from before the last sight of another save: then they can be of that one.
export function memoryIn(file, account) {
  const isOlder = file.strangeAt > 0 && !(exporterSkills(account)?.at > file.strangeAt);
  return file.save ?? (isOlder ? null : storedSave(account));
}

// --- whether two accounts are one ------------------------------------------------------------------

// What an account was like when it was last seen: { xp, skills, day, at, isHeard }, null where nobody knows. at: the time on
// that day, null where only the day is known. isHeard: whether the hiscores said it, who name no total that could be compared:
// the skills they do not rank are not in it.
function glimpseIn(file, account) {
  const memory = memoryIn(file, account);
  if (memory !== null) {
    const at = file.save === null ? exporterSkills(account).at : file.judgedAt;
    return { xp: memory.xp, skills: memory.skills, day: memory.day, at: dayOf(at) === memory.day ? at : null, isHeard: false };
  }
  const { value, at, source } = account?.sections.skills ?? {};
  if (source !== 'hiscores' || !isTime(at)) return null;
  const { overall, ...rows } = value;
  const ranked = Object.entries(rows).map(([name, row]) => [name, row?.xp]).filter(([, xp]) => isXp(xp));
  return { xp: null, skills: Object.fromEntries(ranked), day: dayOf(at), at, isHeard: true };
}

// Whether the first was seen after the other, null where nobody can tell.
function isLaterThan(one, other) {
  if (one.day !== other.day) return one.day > other.day;
  return one.at === null || other.at === null ? null : one.at > other.at;
}

// Whether what two accounts were like proves that they are one character (true) or two (false), null where it proves neither.
function areOne(own, named) {
  if (own === null || named === null) return null;
  const shared = Object.keys(own.skills ?? {}).filter((name) => Object.hasOwn(named.skills ?? {}, name));
  if (shared.length < 2) return null;
  if (!oneCharacter(own, named)) return false;
  const [ownSum, namedSum] = [own, named].map(({ skills }) => shared.reduce((sum, name) => sum + skills[name], 0));
  const [less, more, low, high] = ownSum <= namedSum ? [own, named, ownSum, namedSum] : [named, own, namedSum, ownSum];
  if (high >= 2 * low) return null;
  if (high === low) return true;
  const isLessLater = isLaterThan(less, more);
  if (isLessLater !== true) return isLessLater === null ? null : true;
  return less.isHeard && high - low <= HISCORES_LAG_XP;
}

// --- the settings and the snapshots ----------------------------------------------------------------

// What the settings say of the names. key: their content, by which the same ones are known again. idsOf: the numbers of each
// name, none for a profile without one. namesOf: the names of each number. spelled: each name as they have it.
function readNames(key, savedAt, accounts) {
  const [idsOf, namesOf, spelled] = [new Map(), new Map(), new Map()];
  for (const { accountHash, rsn } of accounts) {
    const name = normaliseRsn(rsn);
    spelled.set(name, rsn);
    idsOf.set(name, idsOf.get(name) ?? new Set());
    if (accountHash === null) continue;
    idsOf.get(name).add(accountHash);
    namesOf.set(accountHash, (namesOf.get(accountHash) ?? new Set()).add(name));
  }
  return { key, savedAt, idsOf, namesOf, spelled };
}

const keyOf = (savedAt, accounts) => JSON.stringify([savedAt, accounts.map(({ accountHash, rsn }) => [accountHash, rsn])]);

// What is read of a snapshot (exporter.js).
const lookOf = ({ timestamp, loggedIn, live }) => ({ at: timestamp, isLoggedIn: loggedIn, xp: live.xp, skills: live.skills });

// Whether a snapshot has nothing less than is remembered, in all or in a single skill.
const goesOnFrom = (memory, { xp, skills }) => xp !== null && xp >= memory.xp && !lacksSkill(memory.skills, skills);

// Whether a snapshot can be one of the character of a memory at any time, before it or after it.
const canBeOf = (memory, look) => look.xp !== null && oneCharacter(memory, look) !== false;

// Whether a snapshot lies nearer to a memory in all than to `own`, that of the account that is meant. Where nothing is
// remembered of that one, near is less than twice as much, whichever of the two has more.
const isNearer = (memory, own, { xp }) =>
  Math.abs(xp - memory.xp) < (own === null ? Math.min(xp, memory.xp) : Math.abs(xp - own.xp));

// The sitting with one more snapshot in it. The same snapshot once more changes nothing, and one that does not go on from the
// others begins a sitting of its own. The first moment of a login shows every skill at 0, and so begins one too.
function sittingWith(sitting, { at, isLoggedIn, xp, skills }) {
  const goesOn = sitting !== null && isLoggedIn && at >= sitting.last && at - sitting.last <= SITTING_GAP_MS
    && !(xp !== null && sitting.xp !== null && xp < sitting.xp) && !lacksSkill(sitting.skills, skills);
  if (!goesOn) return { since: at, second: null, last: at, count: 1, withoutXpSince: xp === null ? at : null, xp, skills };
  if (at === sitting.last) return sitting;
  return {
    ...sitting,
    second: sitting.second ?? at,
    last: at,
    count: sitting.count + 1,
    withoutXpSince: xp === null ? (sitting.withoutXpSince ?? at) : null,
    // A snapshot can leave its experience out. The next one is held against the last that had some.
    xp: xp ?? sitting.xp,
    skills: skills ?? sitting.skills,
  };
}

const shownOf = ({ since, last, count, withoutXpSince }) => ({ since, last, count, withoutXpSince });

// store: the accounts (accountStore.js), read already. markets: their market files (market/store.js), loaded for the accounts
// of the store. Those of the numbers in the settings are read here. now() → the time.
export function createNames({ store, markets, now = Date.now } = {}) {
  const parts = [store?.list, store?.get, markets?.held, markets?.isLoaded, markets?.know, markets?.change, now];
  if (parts.some((part) => typeof part !== 'function')) {
    throw new TypeError('createNames: expected the accounts, their market files and a clock');
  }

  let isLookedFor = false;
  let told = readNames(keyOf(null, []), null, []);
  // The accounts whose market file was not known after the last look for it.
  let unread = new Set();
  // Account id -> name -> when it last wrote the file of that name, null where only the name is known. All of this run, also
  // of accounts that have no market file to write it into.
  const writers = new Map();
  // Account id -> the time of the skills of the exporter that the store had of it when this run first saw it. They are from the
  // file of a name nobody knows here, and the next snapshot that is taken puts its own in their place.
  const found = new Map();
  const judged = new Set(); // the accounts of which a snapshot was judged in this run
  // Name -> { look, sitting, afterWord }: its newest snapshot that was judged, the sitting it is in, null where that ended with
  // it, and { word, at }: the first snapshot that was seen after the word of that time.
  const seen = new Map();
  const ahead = new Map(); // what a time is of -> that time, where it once lay ahead of the clock

  // Whether a time was given by a clock that has been set back since. It is known for one once it lies ahead of the clock, and
  // stays known in this run, also when the clock comes to that time again. After a restart nobody knows it any more.
  function isOfWrongClock(what, time) {
    if (time > now() + CLOCK_SLACK_MS) ahead.set(what, time);
    return ahead.get(what) === time;
  }
  const isWordOfWrongClock = (id, name, at) => isOfWrongClock(`word ${id} ${name}`, at);

  // Asks of every time that is held whether it lies ahead of the clock. Else one of which nobody asked meanwhile would count
  // once the clock has come to it.
  function lookAtTimes() {
    savedAt();
    for (const id of everyone()) {
      const file = markets.held(id);
      for (const name of new Set([nameInStore(id), ...(writers.get(id)?.keys() ?? []), ...Object.keys(file.names)])) {
        provenLast(id, name);
        const word = entryOf(file, name)?.word ?? null;
        if (word !== null) isWordOfWrongClock(id, name, word);
      }
    }
  }

  // The time the settings were saved, null where it is not known.
  const savedAt = () => (told.savedAt === null || isOfWrongClock('settings', told.savedAt) ? null : told.savedAt);

  const everyone = () => [...new Set([...store.list().map(({ id }) => id), ...told.namesOf.keys()])];
  const nameInStore = (id) => normaliseRsn(store.get(id)?.rsn);
  const memoryOf = (id) => memoryIn(markets.held(id), store.get(id));

  function note(id, name, at) {
    const names = writers.get(id) ?? new Map();
    writers.set(id, names.set(name, laterOf(names.get(name) ?? null, timeOrNull(at))));
  }

  function noteFound() {
    for (const { id } of store.list()) if (!found.has(id)) found.set(id, exporterSkills(store.get(id))?.at ?? null);
  }
  noteFound();

  // Whether the skills the exporter stored of an account are from the file of exactly this time, or were as this run began.
  const hasSkillsOf = (id, at) => exporterSkills(store.get(id))?.at === at || found.get(id) === at;

  // When an account wrote the file of the name it has in the store, by the skills the exporter stored. After a change of name
  // those are still the ones from the file of the old name, and say nothing of the new one.
  function storedLast(id) {
    const at = exporterSkills(store.get(id))?.at ?? null;
    const known = [...(writers.get(id) ?? []), ...Object.entries(markets.held(id).names).map(([name, { last }]) => [name, last])];
    return known.some(([name, last]) => name !== nameInStore(id) && last === at) ? null : at;
  }

  // When an account last wrote the file of a name, by all that is known, null where nothing is.
  const lastWrote = (id, name) => [entryOf(markets.held(id), name)?.last ?? null, writers.get(id)?.get(name) ?? null]
    .reduce(laterOf, nameInStore(id) === name ? storedLast(id) : null);
  // The same, without a time that a clock gave which has been set back since.
  function provenLast(id, name) {
    const last = lastWrote(id, name);
    return last === null || isOfWrongClock(`${id} ${name}`, last) ? null : last;
  }

  // Whether an account has a name or had it, by its market file or by what this run knows. What the store called it is noted
  // with the settings.
  const hadName = (id, name) => entryOf(markets.held(id), name) !== null || (writers.get(id)?.has(name) ?? false);

  // Notes for each account of the store when it last wrote the file of the name it has there.
  function noteWriters() {
    for (const { id } of store.list()) if (nameInStore(id) !== '') note(id, nameInStore(id), storedLast(id));
  }

  // Whoever had a name until now can have written its file up to the time of the settings that say otherwise. So it can also
  // where two numbers had it meanwhile, as long as the one that gave it up has not logged in again. What is remembered of that
  // account tells whether the file is its own. Where nothing is, it is noted as if it had written the file until then.
  // given: what the new settings say, while `told` still holds the ones before.
  function noteLeavers(given) {
    for (const [id, names] of given.namesOf) {
      if (memoryOf(id) !== null) continue;
      // The settings themselves are to be later than that, and no file is of later than now, whatever their time says.
      const until = Math.ceil(Math.min(given.savedAt ?? now(), now())) - 1;
      const before = told.namesOf.get(id) ?? new Set([nameInStore(id)]);
      for (const name of before) if (name !== '' && !names.has(name)) note(id, name, until);
    }
  }

  // Reads the market files that are not known yet, also of accounts that the store does not have: that of a number in the
  // settings can say who had a name before, and beside a number there can be one of the account by its name.
  // → whether one is known now that was not known the last time.
  async function readFiles() {
    const named = everyone().filter(isNumbered).flatMap((id) => [nameInStore(id), ...(told.namesOf.get(id) ?? [])])
      .filter((name) => name !== '').map((name) => `${RSN_PREFIX}${name}`);
    const missing = [...new Set([...everyone(), ...named])].filter((id) => unread.has(id) || !markets.isLoaded(id));
    await Promise.all(missing.map((id) => markets.know({ id })));
    unread = new Set(missing.filter((id) => !markets.isLoaded(id)));
    return unread.size < missing.length;
  }

  // Writes what was noted. Nobody gets a market file because the app started, and nothing is written of an account that is no
  // longer in the store: one that went into the account of its number would get its file back.
  async function writeWriters() {
    const due = store.list().map(({ id }) => id)
      .filter((id) => writers.has(id) && markets.isLoaded(id) && (judged.has(id) || !isBlank(markets.held(id))));
    await Promise.all(due.map((id) => markets.change({ id }, (file) => withWriters(file, writers.get(id)))));
  }

  // Writes of each number that the account by its name is the same one, where that is proved. It has to be on its way before
  // the first thing of the two is joined. And takes it back where an account by that name is there again that is not proved to
  // be the same.
  async function writeJoined() {
    const given = [...told.idsOf].filter(([, ids]) => ids.size === 1).map(([name, [id]]) => [id, name]);
    const noted = everyone().filter(isNumbered)
      .flatMap((id) => Object.entries(markets.held(id).names).filter(([, { joined }]) => joined === true).map(([name]) => [id, name]));
    const isNoted = ([id, name]) => entryOf(markets.held(id), name)?.joined === true;
    const due = given.filter(([id, name]) => !isNoted([id, name]) && isJoining(id, name));
    const over = noted.filter(([id, name]) => store.get(`${RSN_PREFIX}${name}`) !== null && bondOf(id, name) !== 'one');
    await Promise.all([
      ...due.map(([id, name]) => markets.change({ id }, (file) => withJoined(file, name))),
      ...over.map(([id, name]) => markets.change({ id }, (file) => withoutJoined(file, name))),
    ]);
  }

  // Takes over what the settings say of the names, before anything else is done. → whether they are other ones than before.
  function takeSettings(time, accounts) {
    isLookedFor = true;
    noteFound();
    const at = Number.isFinite(time) ? time : null;
    const key = keyOf(time, accounts);
    if (key === told.key || (accounts.length === 0 && (at === null || told.idsOf.size > 0))) return false;
    noteWriters();
    const given = readNames(key, at, accounts);
    noteLeavers(given);
    told = given;
    // A new name is of weight for the market file. So it is written at once, and with it the last time of the old one, which
    // may have waited there since it only grew.
    for (const [id, names] of told.namesOf) for (const name of names) note(id, name, null);
    return true;
  }

  // savedAt: when RuneLite saved the settings, null where none are there. accounts: those of readRuneliteConfig(). It has to be
  // called before anything of these accounts is stored, since the store still has the names from before. → whether what is
  // known of the names changed. To find no settings is no change: before that nothing was known either. After some that had
  // names it says nothing, since the folder can be locked for a moment. A name counts from here on at once, and the answer
  // comes when what has to be written was written.
  // With every call the market files that could not be read are tried again. Once one can be read, what was noted of its
  // account meanwhile is written into it, and that is a change too, also where the settings are the same: the file can say who
  // had a name. A file that cannot be written is tried again with the next change of its account.
  async function settings({ savedAt: time, accounts }) {
    const isNew = takeSettings(time, accounts);
    const isRead = await readFiles();
    lookAtTimes();
    await writeJoined();
    if (!isNew && !isRead) return false;
    await writeWriters();
    return true;
  }

  // The accounts a name means, before the player's word.
  function meantBy(name) {
    if (name === '') return [];
    const given = [...(told.idsOf.get(name) ?? [])];
    if (given.length > 0) return given;
    const stored = store.list().map(({ id }) => id)
      .filter((id) => isNumbered(id) && nameInStore(id) === name && !told.namesOf.has(id));
    return stored.length > 0 ? stored : [`${RSN_PREFIX}${name}`];
  }

  // Every account that has a word of the player about a name, the last one first: [{ id, at }, ...].
  function wordsAbout(name) {
    // The account by this name can have the word before it is in the store: nothing was taken for it as long as it was held.
    const known = [...new Set([...everyone(), `${RSN_PREFIX}${name}`])];
    return known.map((id) => ({ id, at: entryOf(markets.held(id), name)?.word ?? null })).filter(({ at }) => at !== null)
      .sort((one, other) => other.at - one.at);
  }

  // The last word of the player about a name: { id, at, since }, null where there is none. since: a snapshot is a later one
  // than the word where it is of after this.
  function wordAbout(name) {
    const [word = null] = wordsAbout(name);
    return word && { ...word, since: isWordOfWrongClock(word.id, name, word.at) ? -Infinity : word.at };
  }

  // Whether the settings give the name to exactly this number.
  const isGivenTo = (id, name) => told.idsOf.get(name)?.size === 1 && told.idsOf.get(name).has(id);

  // Whether settings that were saved after a later snapshot than the word is of give the name to exactly one other number.
  function isOverruled(word, name, look) {
    const later = [seen.get(name)?.afterWord?.at ?? null, look?.at ?? null].filter((at) => at !== null && at > word.since);
    const saved = savedAt();
    return told.idsOf.get(name)?.size === 1 && !isGivenTo(word.id, name) && saved !== null && later.some((at) => at < saved);
  }

  // Whether the snapshot goes on from the memory of another number, and lies nearer to that than to the one's own.
  function fitsAnother(id, others, look) {
    return others.filter(isNumbered).map(memoryOf)
      .some((memory) => memory !== null && goesOnFrom(memory, look) && isNearer(memory, memoryOf(id), look));
  }

  // The same of the numbers that had the name before, of which it can also be an older file with less.
  function fitsOneBefore(id, before, look) {
    return before.map(memoryOf).some((memory) => memory !== null && canBeOf(memory, look) && isNearer(memory, memoryOf(id), look));
  }

  // Whether another account wrote the file of this name last, at the time the settings were saved or later.
  function isWrittenByAnother(id, others, name) {
    const last = others.map((other) => provenLast(other, name)).reduce(laterOf, null);
    const [own, saved] = [provenLast(id, name), savedAt()];
    return last !== null && (own === null || last >= own) && (saved === null || last >= saved);
  }

  // Whether another account wrote the file of this name before this one did, or may have. What the plugin still holds under
  // the name can be of that one then. One that is known by the name alone wrote it only where a file was seen: the player may
  // have typed the name.
  function isAfterAnother(id, others, name) {
    const own = lastWrote(id, name);
    const before = others.filter((other) => hadName(other, name) && (isNumbered(other) || lastWrote(other, name) !== null))
      .map((other) => lastWrote(other, name));
    return before.some((last) => own === null || (last !== null && last >= own));
  }

  // Whether an account had the name and has another one by now. Asked only where the settings give the name to nobody, so any
  // name they have for the account is another one.
  const isRenamed = (id, name) => told.namesOf.has(id) && hadName(id, name);

  // Whether a market file that could speak against the one that is meant cannot be read for now. That of another number can say
  // that it had the name before. This matters only to one that never wrote the file of this name: else one file that stays
  // unreadable would keep all others waiting. That of the account by this name can show another player than the number, which
  // is found by what is remembered of the number until a snapshot is taken into it.
  function isUnreadable(id, others, name) {
    const isMissing = (other) => !markets.isLoaded(other);
    return (lastWrote(id, name) === null && others.some((other) => isNumbered(other) && isMissing(other)))
      || (isNumbered(id) && !isMissing(id) && isMissing(`${RSN_PREFIX}${name}`));
  }

  // Whether the market files prove that the account of a number and the one known by this name alone are two characters. Of a
  // file that cannot be read nothing is held, and nothing proves nothing.
  const areTwo = (id, name) => isNumbered(id) && areTwoCharacters(markets.held(id), markets.held(`${RSN_PREFIX}${name}`));

  // Whether it cannot be told for now if another account is meant than this one. Each of these ends by itself, with the next
  // settings or the next file that can be read, or with the word of the player.
  function isOpen(id, others, name) {
    if (isUnreadable(id, others, name)) return true;
    // Its last file can still be lying there, and what the settings say of it would tell.
    if (!isNumbered(id)) return others.some((other) => isNumbered(other) && !told.namesOf.has(other) && hadName(other, name));
    // Once a snapshot is taken into the number, its memory has moved on and the proof is gone. So it waits for the settings,
    // by which it is written down (isApart).
    return !isGivenTo(id, name) && areTwo(id, name) && entryOf(markets.held(id), name)?.apart !== true;
  }

  // look: the snapshot that is asked about, null where there is none. sitting: the one it is in, with the snapshot in it.
  // word: what the player said of the name last (wordAbout).
  function answerFor(name, look, sitting, word = wordAbout(name)) {
    const meant = meantBy(name);
    const isPast = word !== null && isOverruled(word, name, look);
    const chosen = word !== null && !isPast && meant.includes(word.id) ? [word.id] : meant;
    const isBeaten = word !== null && look !== null && chosen.length === 1 && chosen[0] === word.id
      && memoryOf(word.id) !== null && isNumbered(word.id) && fitsAnother(word.id, everyone().filter((id) => id !== word.id), look);
    const isWordOver = isPast || isBeaten;
    const ids = isBeaten ? meant : chosen;
    const said = {
      ids, isSure: false, isOld: false, hasRival: false, name,
      word: isWordOver ? null : (word?.id ?? null), wordIn: word?.id ?? null, isWordOver, isAfterAnother: false,
    };
    if (look === null || ids.length === 0) return said;

    const [id] = ids;
    const others = everyone().filter((other) => !ids.includes(other));
    const saved = savedAt();
    const isOfOthers = said.word !== null && !ids.includes(said.word);
    const isVouched = ids.includes(said.word);
    const wroteIt = others.some((other) => hasSkillsOf(other, look.at) || isFrom(provenLast(other, name), look.at));
    const before = others.filter((other) => isNumbered(other) && hadName(other, name));
    const isOfOneBefore = fitsOneBefore(id, before, look);
    // Without experience it cannot be told from a file that one of those before left behind.
    const mayHaveWrittenIt = wroteIt || others.some((other) => isFrom(lastWrote(other, name), look.at))
      || isOfOneBefore || (look.xp === null && before.length > 0) || isUnreadable(id, others, name);

    said.isSure = isGivenTo(id, name) && told.namesOf.get(id).size === 1 && !mayHaveWrittenIt && !isOfOthers
      && saved !== null && saved >= (sitting.second ?? sitting.last + SETTLED_MS);
    said.isAfterAnother = isAfterAnother(id, others, name);
    said.isOld = saved !== null && saved > look.at && !told.idsOf.has(name) && !isVouched
      && (wroteIt || (!isNumbered(id) && others.some((other) => isRenamed(other, name))));
    // Where nothing is remembered of the one that is meant, the word of the player goes before a memory of others. Else that
    // account would never get a memory of its own.
    const fitsBetter = () => !(isVouched && memoryOf(id) === null) && (isOfOneBefore || fitsAnother(id, others, look));
    const isRival = () => wroteIt || isOfOthers || (!isVouched && isOpen(id, others, name))
      || (isNumbered(id) && (isWrittenByAnother(id, others, name) || fitsBetter()));
    said.hasRival = ids.length === 1 && !said.isSure && isRival();
    return said;
  }

  // snapshot: as parseExporterSnapshot() gives it. → what whoseIs() asks of its name, { ids, isSure, isOld, hasRival }, and
  //   name: as the market file writes it. word: the id of the account the player vouched for under this name, null where there
  //     is no word or it is over. wordIn: the id of the account whose file has it, over or not.
  //   vouched: every account that has a word about this name, the last one first, also where it does not count.
  //   isAfterAnother: whether another account wrote the file of this name before this one did.
  //   isWordOver, isApart, wrote: what is to be written, as it stands at the top.
  //   sitting: as sittingOf() gives it, with this snapshot in it. A count above 1 says that it follows on one before.
  // vouchedFor: the id of an account, for what the answer would be if the player vouched for it now.
  // Nothing is written, and to ask changes nothing: the snapshot counts for the sitting once saw() was told of it.
  function nameOf(snapshot, vouchedFor = null) {
    const [name, look] = [normaliseRsn(snapshot.rsn), lookOf(snapshot)];
    const sitting = sittingWith(seen.get(name)?.sitting ?? null, look);
    const said = answerFor(name, look, sitting, vouchedFor === null ? undefined : { id: vouchedFor, at: now(), since: now() });
    const id = said.ids.length === 1 ? said.ids[0] : null;
    return {
      ...said,
      vouched: name === '' ? [] : wordsAbout(name).map((word) => word.id),
      isApart: id !== null && isGivenTo(id, name) && areTwo(id, name),
      wrote: id === null ? [] : [...(writers.get(id) ?? [])],
      sitting: shownOf(sitting),
    };
  }

  // Told of each snapshot after its verdict, once that was written. use: 'take', 'refuse' or 'hold'.
  function saw(snapshot, use) {
    const [name, look] = [normaliseRsn(snapshot.rsn), lookOf(snapshot)];
    if (name === '') return;
    const { ids, isOld } = nameOf(snapshot);
    if (ids.length === 1 && !isOld) {
      judged.add(ids[0]);
      if (use === 'take') note(ids[0], name, look.at);
    }
    // Skills of this very time prove who wrote the file, until the next snapshot of that account takes their place.
    for (const id of everyone()) if (!ids.includes(id) && hasSkillsOf(id, look.at)) note(id, name, look.at);
    const before = seen.get(name) ?? null;
    const word = wordAbout(name);
    const isNoted = word === null || look.at <= word.since || before?.afterWord?.word === word.at;
    seen.set(name, {
      look,
      sitting: look.isLoggedIn && use !== 'refuse' ? sittingWith(before?.sitting ?? null, look) : null,
      afterWord: isNoted ? (before?.afterWord ?? null) : { word: word.at, at: look.at },
    });
  }

  // The account a name means, for whoever has no snapshot of it: { id, rsn, isSure }, null where two could be meant, or for an
  // old name. isSure and an old name are those of the newest snapshot that was judged under it in this run, and before the
  // first one nothing is sure. rsn: the name as the store spells it for this account, else as the settings do.
  function accountOf(rsn) {
    const name = normaliseRsn(rsn);
    const { look, sitting } = seen.get(name) ?? { look: null, sitting: null };
    const { ids, isSure, isOld } = answerFor(name, look, look && sittingWith(sitting, look));
    if (ids.length !== 1 || isOld) return null;
    const [id] = ids;
    return { id, rsn: nameInStore(id) === name ? store.get(id).rsn : (told.spelled.get(name) ?? rsn), isSure };
  }

  // The sitting a name is in, null before the first snapshot, and once it ended with a refusal or with nobody logged in.
  // since: the time of its first snapshot. last: of its newest, by which the caller sees whether it still goes on. count: how
  // many it has. withoutXpSince: since when it has shown no experience, null while its newest shows some.
  function sittingOf(rsn) {
    const sitting = seen.get(normaliseRsn(rsn))?.sitting ?? null;
    return sitting === null ? null : shownOf(sitting);
  }

  // What is known of the account of a number and the one by this name: they are 'one' player or 'two', or 'unproved'.
  // own: the market file of the first, as it is or as it is to be.
  function bondOf(id, name, own = markets.held(id)) {
    const namedId = `${RSN_PREFIX}${name}`;
    if (!isNumbered(id) || !markets.isLoaded(id) || !markets.isLoaded(namedId)) return 'unproved';
    const named = markets.held(namedId);
    if (contradicts(own, named) || [own, named].some((file) => entryOf(file, name)?.apart === true)) return 'two';
    // The market store joins the two files by this answer, and keeps them apart where a loss would be hidden. All else that is
    // kept under the name must stay with them, or records of the lost time would seem to be of the market of the number.
    if (hidesLoss(own, named)) return 'unproved';
    // Whoever was known by the name alone is gone. What still lies under it is of the one they were joined with.
    const isGone = store.get(namedId) === null && named.save === null;
    if (isGone && entryOf(own, name)?.joined === true) return 'one';
    if (!isGivenTo(id, name)) return 'unproved';
    // The hiscores are asked by name. What they say of the number is no more than what they list under the name, whoever has it.
    const seenAs = glimpseIn(own, store.get(id));
    const proof = areOne(seenAs?.isHeard === true ? null : seenAs, glimpseIn(named, store.get(namedId)));
    if (proof !== null) return proof ? 'one' : 'two';
    return (entryOf(own, name)?.word ?? null) === null ? 'unproved' : 'one';
  }

  // Whether something of the account by this name is still to go into the one of the number, and may. own: the market file of
  // the number as it is to be written, else as it is.
  function isJoining(id, name, own = markets.held(id)) {
    const namedId = `${RSN_PREFIX}${name}`;
    return (store.get(namedId) !== null || !isBlank(markets.held(namedId))) && bondOf(id, name, own) === 'one';
  }

  // Whether what is kept under the name of an account, `rsn:<name>`, is of the account with this number. It answers at once
  // and writes nothing. A no holds for the moment, and for good only once withApart() was written. A yes holds for whatever
  // still lies under the name when the account and its market file are gone from there: the files follow one by one.
  const mayJoin = (id, namedId) => !isNumbered(namedId) && bondOf(id, namedId.slice(RSN_PREFIX.length)) === 'one';

  // Whether the two are two characters by what is known. A no to both questions is of two of which nobody can tell.
  const areApart = (id, namedId) => !isNumbered(namedId) && bondOf(id, namedId.slice(RSN_PREFIX.length)) === 'two';

  return { settings, hasLooked: () => isLookedFor, accountOf, nameOf, saw, sittingOf, mayJoin, areApart, isJoining };
}
