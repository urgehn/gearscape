// Account snapshot: its shape, how player names are compared, and the rules for merging
// what the sync providers report (spec sections 4 and 5.4).
// Pure logic with no Node, Electron or DOM imports, so main and renderer can both use it.

import { slugOf } from './format.js';
import { emptyPlaystyle } from './playstyle/model.js';
import { emptyTrading } from './trading/model.js';

// Sources allowed per section, most trusted first. A source that is not listed for a
// section is never stored there.
export const SECTION_SOURCES = Object.freeze({
  skills: Object.freeze(['exporter', 'hiscores']),
  activities: Object.freeze(['hiscores']),
  bank: Object.freeze(['exporter', 'questhelper']),
  inventory: Object.freeze(['exporter']),
  equipment: Object.freeze(['exporter']),
  quests: Object.freeze(['exporter']),
  // The game's own count of the account's quest points, { points }, where the exporter's file
  // carries one (the stage 3b part 1 plan, D9).
  questPoints: Object.freeze(['exporter']),
  diaries: Object.freeze(['exporter']),
  ca: Object.freeze(['exporter']),
  slayer: Object.freeze(['exporter', 'runelite']),
  rlKillcount: Object.freeze(['runelite']),
  rlPersonalBest: Object.freeze(['runelite']),
  // Seed vault, looting bag, seed box, tackle box, forestry kit and huntsman's kit as one item list.
  storage: Object.freeze(['exporter']),
});

// A trusted source that has been quiet for longer than this may be replaced by newer data from
// a less trusted one.
export const STALE_MS = 24 * 60 * 60 * 1000;

// Sources that date a section with the modification time of RuneLite's profile file. That one
// file holds every account and RuneLite rewrites it every few minutes, so for these sources a
// new time with the same value is the same capture again, not a newer one: the stored section
// stays as it is. Their `at` is therefore the time of the read that first showed the value,
// which the UI words as "changed", not as "captured".
export const FILE_DATED_SOURCES = Object.freeze(['questhelper', 'runelite']);

// The marks of "I have this", kept in manual.unlocks: those of Getting there (plan 5.1, D12),
// 'travel:' and what is marked, then '@' and the key of a place for a mark kept per place; and
// those of progress (the stage 3b part 1 plan, D8 and D10), 'progress:' and the kind of mark
// (a milestone, a requirement only the user can answer, a diary tier, a Combat Achievement tier),
// then what is marked. Lower-case letters, digits, space and : ' ( ) , . & - only, at most 200
// characters. The ids come from the page, so each must keep this form; the map holds at most
// MAX_UNLOCKS of them.
const UNLOCK_ID = /^(?:travel:[a-z0-9 :'(),.&-]+(?:@[a-z0-9 :'(),.&-]+)?|progress:(?:milestone|manual|diary|ca):[a-z0-9 :'(),.&-]+)$/;
const MAX_UNLOCK_ID = 200;
export const MAX_UNLOCKS = 500;

// → whether value is the id of a mark of "I have this": of Getting there or of progress.
export function isUnlockId(value) {
  return typeof value === 'string' && value.length <= MAX_UNLOCK_ID && UNLOCK_ID.test(value);
}

const MANUAL_MARK = 'progress:manual:';

// text: the words of a requirement only the user can answer (a `manual` leaf). → the id of its
// mark: 'progress:manual:' and the slug of the words, at most 200 characters in all; null for
// words without a letter or a digit, which no mark can stand for.
export function manualMarkId(text) {
  const slug = slugOf(text, MAX_UNLOCK_ID - MANUAL_MARK.length);
  return slug === '' ? null : `${MANUAL_MARK}${slug}`;
}

// The slug of a diary area, however a page or the game writes it: "Kourend & Kebos", "Kourend and
// Kebos" and "Kourend & Kebos Diary" are all 'kourend-and-kebos'. '' for what is no area.
export function diaryAreaSlug(area) {
  return typeof area === 'string' ? slugOf(area.replace(/\s+diary\s*$/i, '').replace(/&/g, ' and ')) : '';
}

// → the id of the mark of a diary tier ('easy', 'medium', 'hard' or 'elite'), which answers its
// leaves where the sync has no diaries (D8): 'progress:diary:<area slug>:<tier>'; null for an area
// without a slug.
export function diaryMarkId(area, tier) {
  const slug = diaryAreaSlug(area);
  const tierSlug = slugOf(tier);
  return slug === '' || tierSlug === '' ? null : `progress:diary:${slug}:${tierSlug}`;
}

// → the id of the mark of a Combat Achievement tier ("Elite"), which answers a `ca` leaf where the
// sync has no Combat Achievements (D8): 'progress:ca:<tier slug>'; null for no tier.
export function caMarkId(tier) {
  const slug = slugOf(tier);
  return slug === '' ? null : `progress:ca:${slug}`;
}

// 'unknown' is left out on purpose: a provider that does not know the mode has nothing to apply.
const KNOWN_MODES = new Set(['main', 'ironman', 'hardcore', 'ultimate', 'group']);
// The modes of an account that buys nothing from another player: it is shown no price and no word of buying.
export const IRON_MODES = Object.freeze(['ironman', 'hardcore', 'ultimate', 'group']);

// Display form of a name: as the source spelled it, but with single plain spaces.
// RuneLite hands out names with non-breaking spaces, which would break a hiscores lookup.
function tidyRsn(rsn) {
  return typeof rsn === 'string' ? rsn.replace(/[\s\u00a0]+/g, ' ').trim() : '';
}

// Comparison form of a name. The game treats space, underscore, hyphen and the
// non-breaking space as one character and ignores case.
export function normaliseRsn(rsn) {
  return typeof rsn === 'string' ? tidyRsn(rsn.replace(/[_-]/g, ' ')).toLowerCase() : '';
}

export function emptyAccount(id, rsn) {
  return {
    id,
    rsn: tidyRsn(rsn),
    mode: 'unknown',
    modeSource: null,
    sections: {},
    // What the user told the app by hand. `unusable` lists item ids marked "I can't use this";
    // `variantChoice` maps an activity id to the setup variant picked for it, and `slayerVariant`
    // a lower-case Slayer category to 'generic' or a variant id. `focus` is the one thing the
    // player picked to work towards, or null.
    // `playstyle` is the Personal Playstyle Advisor's per-account state (preferences, the decision
    // log, favourites and "already doing"); see shared/playstyle/model.js.
    // `trading` is the GE Trading Assistant's per-account watchlist; see shared/trading/model.js.
    manual: { owned: [], unlocks: {}, quests: {}, unusable: [], variantChoice: {}, slayerVariant: {}, focus: null, playstyle: emptyPlaystyle(), trading: emptyTrading() },
    revision: 0,
    updatedAt: 0,
  };
}

// Decides whether `candidate` should replace `current` (which may be absent) in section `name`.
// `heard` maps a source to the newest capture time it has delivered for this account, in any
// section. Staleness is judged by that time: the exporter dates a bank by when the bank was last
// opened, so the bank of a plugin that reported a second ago can be days old without being stale.
export function sectionWins(candidate, current, name, now, heard = {}) {
  const order = Object.hasOwn(SECTION_SOURCES, name) ? SECTION_SOURCES[name] : null;
  if (!order) return false;
  const candidateRank = order.indexOf(candidate.source);
  if (candidateRank === -1) return false;
  if (!current) return true;
  const currentRank = order.indexOf(current.source);
  if (currentRank === -1) return true; // stored by an older version; any listed source is better
  if (candidateRank === currentRank) return candidate.at >= current.at;

  const stale = (section) => {
    const heardAt = Object.hasOwn(heard, section.source) ? heard[section.source] : null;
    const lastAt = Number.isFinite(heardAt) && heardAt > section.at ? heardAt : section.at;
    return now - lastAt > STALE_MS;
  };
  if (candidateRank < currentRank) {
    // The candidate is the more trusted one: it loses only when it is stale and the other is newer.
    return !(stale(candidate) && current.at > candidate.at);
  }
  return stale(current) && candidate.at > current.at;
}

function isSection(section) {
  return (
    section !== null &&
    typeof section === 'object' &&
    typeof section.source === 'string' &&
    Number.isFinite(section.at) &&
    section.value !== undefined &&
    section.value !== null
  );
}

// Structural equality for JSON-shaped values, the only kind a section holds.
function sameJson(a, b) {
  if (a === b) return true;
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const keys = Object.keys(a);
  if (keys.length !== Object.keys(b).length) return false;
  return keys.every((key) => Object.hasOwn(b, key) && sameJson(a[key], b[key]));
}

// True when the candidate says nothing the stored section does not say already. For a
// file-dated source that includes the same value under a newer file time.
function isRepeat(candidate, current) {
  if (candidate.source !== current.source || !sameJson(candidate.value, current.value)) return false;
  return candidate.at === current.at || FILE_DATED_SOURCES.includes(candidate.source);
}

// The newest capture time per source, over the sections an account holds and a partial brings.
function lastHeard(...sectionMaps) {
  const heard = Object.create(null); // sources are strings read from files
  for (const sections of sectionMaps) {
    for (const section of Object.values(sections ?? {})) {
      if (isSection(section) && !(heard[section.source] >= section.at)) heard[section.source] = section.at;
    }
  }
  return heard;
}

// Merges one provider result into an account. Returns the input account itself, with
// `changed: false`, when the partial brought nothing new; otherwise a new account one
// revision later. Neither argument is modified.
export function applyPartial(account, partial, now) {
  let changed = false;
  let { rsn, mode, modeSource } = account;

  const partialRsn = tidyRsn(partial.rsn);
  if (partialRsn !== '' && partialRsn !== rsn) {
    rsn = partialRsn;
    changed = true;
  }

  // The exporter reads the mode from the game client; the hiscores probe only infers it.
  // Once the exporter has spoken, hiscores may no longer overrule it.
  const fromExporter = partial.modeSource === 'exporter';
  if (KNOWN_MODES.has(partial.mode) && (fromExporter || account.modeSource !== 'exporter')) {
    const source = fromExporter || partial.modeSource === 'hiscores' ? partial.modeSource : null;
    if (partial.mode !== mode || source !== modeSource) {
      mode = partial.mode;
      modeSource = source;
      changed = true;
    }
  }

  const heard = lastHeard(account.sections, partial.sections);
  const sections = { ...account.sections };
  for (const [name, candidate] of Object.entries(partial.sections ?? {})) {
    if (!isSection(candidate)) continue;
    const current = Object.hasOwn(account.sections, name) ? account.sections[name] : undefined;
    // Checked first, so a repeat keeps the stored capture time and is not a change.
    if (current && isRepeat(candidate, current)) continue;
    if (!sectionWins(candidate, current, name, now, heard)) continue;
    // Copied so that later changes to the provider's object cannot reach the account.
    sections[name] = { value: structuredClone(candidate.value), at: candidate.at, source: candidate.source };
    changed = true;
  }

  if (!changed) return { account, changed: false };
  return {
    account: { ...account, rsn, mode, modeSource, sections, revision: account.revision + 1, updatedAt: now },
    changed: true,
  };
}

export function sectionValue(account, name) {
  const sections = account?.sections;
  if (!sections || !Object.hasOwn(sections, name)) return null;
  return sections[name]?.value ?? null;
}

export function accountSummary(account) {
  const has = (name) => sectionValue(account, name) !== null;
  return {
    id: account.id,
    rsn: account.rsn,
    mode: account.mode,
    updatedAt: account.updatedAt,
    has: { skills: has('skills'), bank: has('bank'), quests: has('quests') },
  };
}
