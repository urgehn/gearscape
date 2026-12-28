// Account snapshots on disk: one JSON file per account in `dir`, an in-memory map as the
// working copy, and change notifications. The merge rules themselves live in shared/account.js.
// Accounts handed out by this store are shared objects: treat them as read-only.

import { readdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { MAX_UNLOCKS, applyPartial, emptyAccount, isUnlockId, normaliseRsn } from '../../shared/account.js';
import {
  MAX_DOING,
  MAX_FAVOURITES,
  addDecision,
  cleanPlaystyle,
  cleanPreferences,
  emptyPlaystyle,
  mergePlaystyle,
  removeDecision,
} from '../../shared/playstyle/model.js';
import { cleanTrading, cleanWatchEntry, mergeTrading } from '../../shared/trading/model.js';
import { inLog } from '../inLog.js';
import { readJson, writeJsonAtomic } from '../jsonFile.js';

const RSN_PREFIX = 'rsn:';
// The number of an account as RuneLite gives it: a whole number, which can be below zero.
const ACCOUNT_NUMBER = /^-?\d+$/;
const QUEST_STATES = new Set(['NOT_STARTED', 'IN_PROGRESS', 'FINISHED']);
// The states of quests set by hand (the stage 3b part 1 plan, D10): one quest at a time, by the
// game's name of the quest, which comes from the page.
const MAX_QUESTS = 400;
const MAX_QUEST_NAME = 120;
const CONTROL = /\p{Cc}/u;

// The two maps that remember which setup variant the user picked: per activity, and per Slayer
// category. Their limits keep a patch from the page from growing an account file without end.
const CHOICE_FIELDS = ['variantChoice', 'slayerVariant'];
const MAX_CHOICES = 500;
const MAX_CHOICE_KEY = 160;
const MAX_CHOICE_VALUE = 200;

const isPlainObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const byNumber = (a, b) => a - b;
const isText = (value, max) => typeof value === 'string' && value.length >= 1 && value.length <= max;

// Item ids as the account stores them: positive whole numbers, each once, in ascending order.
function idList(ids) {
  return [...new Set(ids.filter((id) => Number.isSafeInteger(id) && id > 0))].sort(byNumber);
}

// The well-formed entries of a choice map, or null for a map with more entries than one may
// hold. Such a map is refused as a whole: storing some part of it would keep choices the
// caller cannot tell from the ones that were dropped.
function cleanChoices(map) {
  const entries = Object.entries(map);
  if (entries.length > MAX_CHOICES) return null;
  return Object.fromEntries(
    entries.filter(([key, value]) => isText(key, MAX_CHOICE_KEY) && isText(value, MAX_CHOICE_VALUE)),
  );
}

// The structure of a focus choice and nothing more: no dataset is asked whether the boss or goal
// still exists. → the value when it is well formed, else null.
function cleanFocus(value) {
  if (!isPlainObject(value) || value.v !== 1 || !Number.isFinite(value.setAt)) return null;
  const target = value.target;
  if (!isPlainObject(target)) return null;
  const named = (text) => typeof text === 'string' && text !== '';
  if (target.kind === 'boss' && named(target.key)) return value;
  if (target.kind === 'goal' && named(target.goalId)) return value;
  return null;
}

// Keeps the well-formed parts of the manual fields of an account file, or of a manual patch. A
// key that is missing or of the wrong type is left out of the result, so it does not replace
// what is already stored. A file of stage 2a may hold unlocks of any boolean; a patch's unlocks
// are dropped by setManual, so that only setUnlock writes them (Getting there, plan 5.1).
function cleanManual(patch) {
  const clean = {};
  if (!isPlainObject(patch)) return clean;
  if (Array.isArray(patch.owned)) clean.owned = idList(patch.owned);
  if (Array.isArray(patch.unusable)) clean.unusable = idList(patch.unusable);
  for (const field of CHOICE_FIELDS) {
    const choices = isPlainObject(patch[field]) ? cleanChoices(patch[field]) : null;
    if (choices) clean[field] = choices;
  }
  if ('focus' in patch) {
    const focus = cleanFocus(patch.focus);
    if (focus) clean.focus = focus;
  }
  if (isPlainObject(patch.unlocks)) {
    clean.unlocks = Object.fromEntries(
      Object.entries(patch.unlocks).filter(([, done]) => typeof done === 'boolean'),
    );
  }
  if (isPlainObject(patch.quests)) {
    clean.quests = Object.fromEntries(
      Object.entries(patch.quests).filter(([, state]) => QUEST_STATES.has(state)),
    );
  }
  // The Personal Playstyle Advisor's state (Layer 2a). A file that has it revives with it; the
  // dedicated setters below are the only path that writes it (setManual drops it, like focus).
  if ('playstyle' in patch) clean.playstyle = cleanPlaystyle(patch.playstyle);
  // The GE Trading Assistant's watchlist: revived from a file, written by its own setters alone.
  if ('trading' in patch) clean.trading = cleanTrading(patch.trading);
  return clean;
}

// Rebuilds an account from file content. Returns null for anything that is not an account
// and fills in fields that an incomplete file lacks, so the rest of the app can rely on the shape.
function revive(raw) {
  if (!isPlainObject(raw) || typeof raw.id !== 'string' || raw.id === '') return null;
  const account = emptyAccount(raw.id, raw.rsn);
  if (typeof raw.mode === 'string') account.mode = raw.mode;
  if (raw.modeSource === 'exporter' || raw.modeSource === 'hiscores') account.modeSource = raw.modeSource;
  if (isPlainObject(raw.sections)) {
    for (const [name, section] of Object.entries(raw.sections)) {
      const usable =
        isPlainObject(section) &&
        typeof section.source === 'string' &&
        Number.isFinite(section.at) &&
        section.value !== undefined &&
        section.value !== null;
      if (usable) account.sections[name] = section;
    }
  }
  Object.assign(account.manual, cleanManual(raw.manual));
  if (Number.isSafeInteger(raw.revision) && raw.revision >= 0) account.revision = raw.revision;
  if (Number.isFinite(raw.updatedAt)) account.updatedAt = raw.updatedAt;
  return account;
}

// Two choice maps as one, with `own` winning where both have an entry. Two full maps can add
// up to more than a map may hold, and such a map would be refused as a whole when the file is
// read again; `own` is then kept as it is.
function mergeChoices(own, carried) {
  const merged = { ...carried, ...own };
  return Object.keys(merged).length > MAX_CHOICES ? own : merged;
}

// Folds an `rsn:` account into the hash account that turned out to be the same player (mayJoin).
// Sections go through the normal preference rules; manual entries are combined and the
// hash account's own entries win where both have one.
function absorb(target, shadow, at) {
  const carried = { sections: shadow.sections };
  if (target.mode === 'unknown') {
    carried.mode = shadow.mode;
    carried.modeSource = shadow.modeSource;
  }
  const { account } = applyPartial(target, carried, at);
  return {
    ...account,
    manual: {
      owned: idList([...account.manual.owned, ...shadow.manual.owned]),
      unlocks: { ...shadow.manual.unlocks, ...account.manual.unlocks },
      quests: { ...shadow.manual.quests, ...account.manual.quests },
      unusable: idList([...account.manual.unusable, ...shadow.manual.unusable]),
      variantChoice: mergeChoices(account.manual.variantChoice, shadow.manual.variantChoice),
      slayerVariant: mergeChoices(account.manual.slayerVariant, shadow.manual.slayerVariant),
      focus: account.manual.focus ?? shadow.manual.focus ?? null,
      // Idempotent so a crash between the write and the shadow's removal, which folds the same two
      // accounts again, never duplicates or loses playstyle history (mergePlaystyle).
      playstyle: mergePlaystyle(account.manual.playstyle, shadow.manual.playstyle),
      trading: mergeTrading(account.manual.trading, shadow.manual.trading), // idempotent too
    },
  };
}

// mayJoin(id, namedId) → true where the account known by name alone, `rsn:` and the name, is the same player as the numbered
//   one of that name. Two characters can have had one name. It is asked whenever the two would be joined and its answer is
//   never kept, since a no can hold for the moment only. Anything but true is a no, and leaves two accounts.
export function createAccountStore(dir, { now = Date.now, mayJoin = () => true } = {}) {
  // Checked here because a cycle of the sync would take this mistake for a file that cannot be written.
  if (typeof mayJoin !== 'function') throw new TypeError('createAccountStore: mayJoin must be a function');
  let accounts = new Map(); // id -> Account
  const listeners = new Set();
  const chains = new Map(); // id -> the last disk job queued for that account

  // Ids are decimal hashes (possibly negative) or `rsn:<name>`; anything else in them is
  // replaced so the id is always a legal file name. The real id is stored inside the file.
  const fileFor = (id) => path.join(dir, `${id.replace(/[^A-Za-z0-9_-]/g, '_')}.json`);

  // Runs `task` after every disk job already queued for these ids. Snapshots of one account
  // reach the disk in revision order, and a file is never deleted while a write of it is running.
  function enqueue(ids, task) {
    const run = Promise.all(ids.map((id) => chains.get(id))).then(() => task());
    const tail = run.catch(() => {}); // a failed job must not block the ones behind it
    for (const id of ids) chains.set(id, tail);
    tail.then(() => {
      for (const id of ids) if (chains.get(id) === tail) chains.delete(id);
    });
    return run;
  }

  function notify(account) {
    for (const listener of [...listeners]) {
      try {
        listener(account);
      } catch (error) {
        console.error('Account change listener failed:', inLog(error));
      }
    }
  }

  // The map is changed synchronously by the callers; only the disk work is queued. Listeners
  // hear about the change even when the write fails, because memory already holds it.
  async function persist(account, ids, task) {
    accounts.set(account.id, account);
    try {
      await enqueue(ids, task);
    } finally {
      notify(account);
    }
  }

  async function load() {
    let entries = [];
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch (error) {
      if (error.code !== 'ENOENT') throw error; // no folder yet means no accounts yet
    }
    const loaded = new Map();
    for (const entry of entries) {
      if (!entry.isFile() || !entry.name.endsWith('.json')) continue;
      let account = null;
      try {
        account = revive(await readJson(path.join(dir, entry.name)));
      } catch (error) {
        // readJson answers null for a missing or damaged file; anything it throws is an I/O
        // fault such as a lock. One unreadable snapshot must not keep the app from starting.
        console.error('Could not read an account file:', inLog(error));
      }
      if (!account) continue;
      const other = loaded.get(account.id);
      if (!other || account.revision > other.revision) loaded.set(account.id, account);
    }
    accounts = loaded;
  }

  function list() {
    return [...accounts.values()].sort((a, b) => b.updatedAt - a.updatedAt || a.id.localeCompare(b.id));
  }

  function get(id) {
    return accounts.get(id) ?? null;
  }

  function findByRsn(rsn) {
    const wanted = normaliseRsn(rsn);
    if (wanted === '') return null;
    const matches = list().filter((account) => normaliseRsn(account.rsn) === wanted);
    return matches.find((account) => !account.id.startsWith(RSN_PREFIX)) ?? matches[0] ?? null;
  }

  // The id of the account a partial is for. `accountId` names the account outright and is taken first: the number of an account,
  // or `rsn:` and the name for one that is known by name alone. Two characters can carry one name, and a name alone reaches the
  // numbered one of them (findByRsn), so whoever knows which account is meant says so. Without it the account is found as
  // before: by `accountHash`, else by the name, which is right for a name the player typed.
  // Throws a TypeError for an address that is neither, or that says something else than the name or the hash beside it:
  // data that was fetched for one account must never land on another because its address was wrong.
  function resolveId({ accountId, accountHash, rsn } = {}) {
    // Hashes stay strings end to end: as a number a 64-bit hash would lose digits.
    const hash = typeof accountHash === 'string' ? accountHash.trim() : '';
    const name = normaliseRsn(rsn);
    if (accountId !== undefined) {
      const byName = typeof accountId === 'string' && accountId.startsWith(RSN_PREFIX);
      // An id of another shape is taken where an account is stored under it, so that such an account can still be reached.
      const isNumber = !byName && typeof accountId === 'string' && (ACCOUNT_NUMBER.test(accountId) || accounts.has(accountId));
      const fits = byName ? name !== '' && accountId === `${RSN_PREFIX}${name}` && hash === '' : isNumber && (hash === '' || hash === accountId);
      if (!fits) throw new TypeError('An account is named by its number, or by rsn: and its name');
      return accountId;
    }
    if (hash !== '') return hash;
    if (name === '') throw new TypeError('An account needs an accountHash or an rsn');
    return findByRsn(name)?.id ?? `${RSN_PREFIX}${name}`;
  }

  async function apply(partial) {
    const input = isPlainObject(partial) ? partial : {};
    const id = resolveId(input);
    const at = now();
    const existing = accounts.get(id) ?? null;
    let account = existing ?? emptyAccount(id, '');
    let changed = existing === null; // a new account is a change even when it arrives empty

    // The same player, first seen by name only (hiscores) and now known under a stable id
    // (RuneLite): whenever data goes to a hash account, an `rsn:` account of that name is folded in.
    // One that is another character is left as it is, and asked about again with the next data.
    const named = id.startsWith(RSN_PREFIX)
      ? null
      : (accounts.get(`${RSN_PREFIX}${normaliseRsn(input.rsn)}`) ?? null);
    const shadow = named !== null && mayJoin(id, named.id) === true ? named : null;
    if (shadow) {
      account = absorb(account, shadow, at);
      changed = true;
    }

    const applied = applyPartial(account, input, at);
    if (!changed && !applied.changed) return { account: applied.account, changed: false };
    account = { ...applied.account, revision: (existing?.revision ?? 0) + 1, updatedAt: at };

    if (!shadow) {
      await persist(account, [id], () => writeJsonAtomic(fileFor(id), account));
      return { account, changed: true };
    }
    accounts.delete(shadow.id);
    await persist(account, [id, shadow.id], async () => {
      await writeJsonAtomic(fileFor(id), account);
      // Only once the merged account is on disk. A crash in between leaves both files and
      // the next sync with this hash merges them again.
      await rm(fileFor(shadow.id), { force: true });
    });
    return { account, changed: true, absorbedId: shadow.id };
  }

  // Stores the account with a new manual object: one atomic write, a higher revision, and the
  // listeners are told.
  async function storeManual(existing, manual) {
    const account = { ...existing, manual, revision: existing.revision + 1, updatedAt: now() };
    await persist(account, [account.id], () => writeJsonAtomic(fileFor(account.id), account));
    return account;
  }

  // Replaces the manual fields a patch holds with their well-formed parts, except unlocks, which
  // change through setUnlock alone. → the account after the change (the same object when the
  // patch holds nothing to store); null for an account the store does not hold.
  async function setManual(id, patch) {
    const existing = accounts.get(id);
    if (!existing) return null;
    const clean = cleanManual(patch);
    delete clean.unlocks;
    delete clean.focus;
    delete clean.playstyle; // written only through the dedicated playstyle setters below
    delete clean.trading; // written only through setTradeWatch and removeTradeWatch
    if (Object.keys(clean).length === 0) return existing;
    return storeManual(existing, { ...existing.manual, ...clean });
  }

  // --- The Personal Playstyle Advisor (Layer 2a) --------------------------------------------------
  // All of these write manual.playstyle as a whole through storeManual: one atomic write, a higher
  // revision, the listeners told. Each is a no-op (returns the same object, no new revision) when the
  // change would store what is already there. → the account after the change; null for an account the
  // store does not hold. The engine excludes manual.playstyle from accountDataKey, so these never
  // bust the boss or setup caches.
  const playstyleOf = (account) => cleanPlaystyle(account.manual.playstyle);
  function storePlaystyle(existing, playstyle) {
    const next = cleanPlaystyle(playstyle); // only well-formed playstyle ever reaches disk
    if (JSON.stringify(playstyleOf(existing)) === JSON.stringify(next)) return existing;
    return storeManual(existing, { ...existing.manual, playstyle: next });
  }

  // The player's stated long-term preferences (A), merged key by key: a patch sets or changes the
  // keys it names and leaves the rest. A key given as null is cleared (back to "no preference"), so
  // a "No preference" choice in the UI has an effect. Only the player's own choices reach here.
  async function setPlaystylePreferences(id, patch) {
    const existing = accounts.get(id);
    if (!existing) return null;
    const current = playstyleOf(existing);
    const next = { ...current.preferences, ...cleanPreferences(patch) };
    if (isPlainObject(patch)) for (const [key, value] of Object.entries(patch)) if (value === null) delete next[key];
    return storePlaystyle(existing, { ...current, preferences: next });
  }

  // One decision about a boss (C), stamped with the time and appended to the log (deduped, sorted,
  // capped by addDecision). A malformed decision stores nothing.
  async function appendPlaystyleDecision(id, decision) {
    const existing = accounts.get(id);
    if (!existing) return null;
    const current = playstyleOf(existing);
    const stamped = isPlainObject(decision) ? { ...decision, ts: now() } : decision;
    return storePlaystyle(existing, { ...current, decisions: addDecision(current.decisions, stamped) });
  }

  // "I'm already on this" / taking that back (the doing state, not a decision): on adds the boss key,
  // off removes it.
  async function setPlaystyleDoing(id, key, on) {
    const existing = accounts.get(id);
    if (!existing) return null;
    const current = playstyleOf(existing);
    const set = new Set(current.doing);
    if (on) set.add(key); else set.delete(key);
    return storePlaystyle(existing, { ...current, doing: [...set].slice(-MAX_DOING) });
  }

  // The whole favourites list set at once, cleaned and capped on the way to disk. The Advisor, Bosses
  // and Dashboard views all star through this (always toggling the effective list), so the first
  // per-account write imports the legacy global list as one (src/shared/playstyle/favourites.js). The
  // write also marks the account seeded, so from here on its own list stands even when empty and
  // unstarring every favourite sticks (favouritesSeeded, model.js). A non-array clears the list.
  async function setPlaystyleFavourites(id, keys) {
    const existing = accounts.get(id);
    if (!existing) return null;
    const current = playstyleOf(existing);
    return storePlaystyle(existing, { ...current, favourites: Array.isArray(keys) ? keys : [], favouritesSeeded: true });
  }

  // Undo a reversible per-boss intent by removing its decisions (removeDecision): "un-plan" removes the
  // accept (['accept']) so the card loses its Planned mark; "Bring back" un-snoozes to a clean slate
  // (['accept', 'postpone']) so neither a postpone nor an earlier accept lingers. A removal, never a
  // counter-decision, so the log gains no false accept and the boss returns to its natural lane.
  // `actions` is drawn from {'accept', 'postpone'} — the ipc layer refuses anything else, so a reject
  // (a firm fact) can never be removed this way.
  async function removePlaystyleDecision(id, key, actions) {
    const existing = accounts.get(id);
    if (!existing) return null;
    const current = playstyleOf(existing);
    return storePlaystyle(existing, { ...current, decisions: removeDecision(current.decisions, key, actions) });
  }

  // A reset: 'preferences' clears the stated preferences, 'decisions' clears the decision log,
  // 'all' clears everything playstyle (favourites and doing included).
  async function clearPlaystyle(id, scope) {
    const existing = accounts.get(id);
    if (!existing) return null;
    const current = playstyleOf(existing);
    const next =
      scope === 'all' ? emptyPlaystyle()
      : scope === 'preferences' ? { ...current, preferences: {} }
      : scope === 'decisions' ? { ...current, decisions: [] }
      : current;
    return storePlaystyle(existing, next);
  }

  // --- The GE Trading Assistant's watchlist -------------------------------------------------------
  // Written as a whole through storeManual, like the playstyle above, and likewise a no-op (same
  // object, no new revision) when nothing would change. → the account after the change; null for an
  // account the store does not hold.
  const tradingOf = (account) => cleanTrading(account.manual.trading);
  function storeTrading(existing, trading) {
    const next = cleanTrading(trading); // only well-formed trading state ever reaches disk
    if (JSON.stringify(tradingOf(existing)) === JSON.stringify(next)) return existing;
    return storeManual(existing, { ...existing.manual, trading: next });
  }

  // Watches an item, or changes the entry of a watched one. addedAt is stamped on the first add and
  // kept after. Of note, targetBuy and targetSell, a well-formed one is set, one given as null is
  // cleared and any other is left as it is. A malformed item id stores nothing.
  async function setTradeWatch(id, itemId, details) {
    const existing = accounts.get(id);
    if (!existing) return null;
    const { watchlist } = tradingOf(existing);
    const held = watchlist.find((entry) => entry.id === itemId);
    const addedAt = held?.addedAt ?? now();
    const given = isPlainObject(details) ? details : {};
    const entry = { ...held, ...cleanWatchEntry({ ...given, id: itemId, addedAt }) };
    for (const [key, value] of Object.entries(given)) {
      if (value === null && key !== 'id' && key !== 'addedAt') delete entry[key];
    }
    const next = held ? watchlist.map((other) => (other === held ? entry : other)) : [...watchlist, entry];
    return storeTrading(existing, { watchlist: next });
  }

  async function removeTradeWatch(id, itemId) {
    const existing = accounts.get(id);
    if (!existing) return null;
    const { watchlist } = tradingOf(existing);
    return storeTrading(existing, { watchlist: watchlist.filter((entry) => entry.id !== itemId) });
  }

  // The one thing the user chose to work on (Focus V1): a boss or a goal, or null to clear it.
  // The no-op is decided by the target alone, so setting the same target again neither bumps the
  // revision nor rewrites the file. → the account after the change (the same object when the
  // target is already as asked); null for an account the store does not hold. Throws a TypeError
  // for a target that is not well formed; nothing is stored then.
  async function setFocus(id, target) {
    if (target !== null && !cleanFocus({ v: 1, target, setAt: 0 })) {
      throw new TypeError('setFocus: expected a focus target or null');
    }
    const existing = accounts.get(id);
    if (!existing) return null;
    const held = existing.manual.focus?.target ?? null;
    if (JSON.stringify(held) === JSON.stringify(target)) return existing;
    const next = target === null ? null : { v: 1, target, setAt: now() };
    return storeManual(existing, { ...existing.manual, focus: next });
  }

  // One mark of "I have this" of Getting there (plan 5.1, D12) or of progress (the stage 3b part 1
  // plan, D8, D10): have true stores unlockId as true in manual.unlocks, null removes it. Nothing
  // stores false: a mark taken back is "not known" again. → the account after the change (the same
  // object when the mark is already as asked); null for an account the store does not hold. Throws
  // a TypeError for an id that is no such mark (isUnlockId), a have that is neither true nor null,
  // and a key beyond the MAX_UNLOCKS the map may hold; nothing is stored then.
  async function setUnlock(id, unlockId, have) {
    if (!isUnlockId(unlockId)) throw new TypeError('setUnlock: expected the id of a mark of Getting there or of progress');
    if (have !== true && have !== null) throw new TypeError('setUnlock: expected have as true or null');
    const existing = accounts.get(id);
    if (!existing) return null;
    const unlocks = isPlainObject(existing.manual.unlocks) ? existing.manual.unlocks : {};
    const held = Object.hasOwn(unlocks, unlockId);
    if (have === true ? held && unlocks[unlockId] === true : !held) return existing;
    if (have === true && !held && Object.keys(unlocks).length >= MAX_UNLOCKS) {
      throw new TypeError(`setUnlock: the account holds ${MAX_UNLOCKS} marks already`);
    }
    const next = { ...unlocks };
    if (have === true) next[unlockId] = true;
    else delete next[unlockId];
    return storeManual(existing, { ...existing.manual, unlocks: next });
  }

  // One quest's state set by hand (the stage 3b part 1 plan, D10): a state of the three stores it
  // under the quest's name in manual.quests, null takes it back. A synced state outranks it
  // wherever it is read (findQuestState); whether the name is a quest GearScape knows is the
  // caller's to check. → the account after the change (the same object when the state is already as
  // asked); null for an account the store does not hold. Throws a TypeError for a name that is not
  // 1 to 120 characters without a control character, a state that is none of the three nor null,
  // and a quest beyond the 400 the map may hold; nothing is stored then.
  async function setQuest(id, name, state) {
    if (!isText(name, MAX_QUEST_NAME) || CONTROL.test(name)) throw new TypeError('setQuest: expected the name of a quest');
    if (state !== null && !QUEST_STATES.has(state)) throw new TypeError('setQuest: expected a quest state or null');
    const existing = accounts.get(id);
    if (!existing) return null;
    const quests = isPlainObject(existing.manual.quests) ? existing.manual.quests : {};
    const held = Object.hasOwn(quests, name);
    if (state === null ? !held : held && quests[name] === state) return existing;
    if (state !== null && !held && Object.keys(quests).length >= MAX_QUESTS) {
      throw new TypeError(`setQuest: the account holds the states of ${MAX_QUESTS} quests already`);
    }
    const next = { ...quests };
    if (state === null) delete next[name];
    else next[name] = state;
    return storeManual(existing, { ...existing.manual, quests: next });
  }

  // Takes out every section that came from `source`, such as 'hiscores': for when what one source said turns out to be about
  // somebody else. The mode is no section and stays. → the account after the change (the same object when it holds no such
  // section, so a second call writes nothing); null for an account the store does not hold. Throws a TypeError for a source
  // that is not a name.
  async function dropSource(id, source) {
    if (typeof source !== 'string' || source === '') throw new TypeError('dropSource: expected the name of a source');
    const existing = accounts.get(id);
    if (!existing) return null;
    const kept = Object.entries(existing.sections).filter(([, section]) => section.source !== source);
    if (kept.length === Object.keys(existing.sections).length) return existing;
    const account = { ...existing, sections: Object.fromEntries(kept), revision: existing.revision + 1, updatedAt: now() };
    await persist(account, [id], () => writeJsonAtomic(fileFor(id), account));
    return account;
  }

  // Drops an account from memory at once and deletes its file once every disk job queued for it
  // has run. Listeners are not told: whoever removes an account announces what follows. Data that
  // arrives for the id afterwards makes the account anew; keeping that data out is the caller's
  // business. Resolves to whether the store knew the account; rejects when the file stays.
  async function remove(id) {
    if (typeof id !== 'string' || !accounts.delete(id)) return false;
    await enqueue([id], () => rm(fileFor(id), { force: true }));
    return true;
  }

  function onChange(cb) {
    listeners.add(cb);
    return () => listeners.delete(cb);
  }

  return {
    load, list, get, findByRsn, resolveId, apply, dropSource, setManual, setUnlock, setQuest, setFocus, remove, onChange,
    setPlaystylePreferences, appendPlaystyleDecision, removePlaystyleDecision, setPlaystyleDoing, setPlaystyleFavourites, clearPlaystyle,
    setTradeWatch, removeTradeWatch,
  };
}
