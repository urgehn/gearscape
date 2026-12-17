// The Personal Playstyle Advisor data model (Layer 2a), shared by the account store (which persists
// it under manual.playstyle) and the recommendation engine (which reads it). Everything here is
// pure: no Node built-ins, no I/O, so the preload may bundle it and the tests run it directly.
//
// Three kinds of signal are kept apart on purpose (the Layer 2 design):
//   - preferences (A): the player's own long-term, editable preferences. Written only by the player.
//   - decisions (C): an append-only log of what the player chose about a specific boss — accept,
//     reject (with a reason), or postpone. Raw facts, never overwritten.
//   - doing: bosses the player marked "I'm already on this". A Layer-1-style state, NOT a decision:
//     it suppresses a boss from suggestions but says nothing about taste.
// The session interest (B) is never stored here — it lives for one session in the view only.
//
// A-trend / learned weights are Layer 2b and are not built here: a taste reject is recorded (so a
// later layer can learn from it) but is applied now only as suppression, never as an inferred weight.

// The three decisions the player can make about a boss. `already_doing` is deliberately NOT here:
// it is the `doing` state above, not a decision about a recommendation.
export const DECISION_ACTIONS = Object.freeze(['accept', 'reject', 'postpone']);
// A reject says why. Only `taste` is a statement about preference; the other three are situational
// and must never be read as dislike (the Theatre of Blood lesson of the design).
export const REJECT_REASONS = Object.freeze(['taste', 'too_hard', 'grind', 'have_drops']);

// The stated-preference axes (A). Each is optional; an unset axis makes no claim and gives no boost.
export const STYLES = Object.freeze(['melee', 'ranged', 'magic', 'mixed']);
export const SOCIAL = Object.freeze(['solo', 'group', 'either']);
export const LENGTHS = Object.freeze(['short', 'long']);
export const LEVELS = Object.freeze(['low', 'medium', 'high']);
export const REWARDS = Object.freeze(['gp', 'uniques', 'pet', 'progression']);

// Caps keep a patch or a decision stream from growing an account file without end, as the quest and
// unlock maps are capped in the store. Over the cap, the oldest decisions are dropped.
export const MAX_DECISIONS = 500;
export const MAX_FAVOURITES = 300;
export const MAX_DOING = 300;

const isPlainObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isBossKey = (value) => typeof value === 'string' && /^[a-z0-9-]{1,80}$/.test(value);
const isTs = (value) => Number.isFinite(value) && value >= 0;
const byTs = (a, b) => a.ts - b.ts;

// The empty playstyle, the shape every account carries so the rest of the app can rely on it.
export function emptyPlaystyle() {
  return { preferences: {}, decisions: [], favourites: [], doing: [] };
}

// Whether a value is a well-formed decision: a boss-key target, one of the three actions, and a
// reason that is present with a valid value exactly when the action is `reject`.
export function isDecision(value) {
  if (!isPlainObject(value)) return false;
  if (!isTs(value.ts) || !isBossKey(value.target) || !DECISION_ACTIONS.includes(value.action)) return false;
  if (value.action === 'reject') return REJECT_REASONS.includes(value.reason);
  return value.reason === undefined;
}

// The well-formed parts of a stated-preferences patch. An unknown key or a bad value is left out, so
// it neither replaces a stored value nor makes a claim. rewards is a set drawn from REWARDS.
export function cleanPreferences(patch) {
  const clean = {};
  if (!isPlainObject(patch)) return clean;
  if (STYLES.includes(patch.style)) clean.style = patch.style;
  if (SOCIAL.includes(patch.social)) clean.social = patch.social;
  if (LENGTHS.includes(patch.length)) clean.length = patch.length;
  if (typeof patch.avoidWilderness === 'boolean') clean.avoidWilderness = patch.avoidWilderness;
  if (Array.isArray(patch.rewards)) {
    const rewards = [...new Set(patch.rewards.filter((r) => REWARDS.includes(r)))];
    clean.rewards = rewards.sort((a, b) => REWARDS.indexOf(a) - REWARDS.indexOf(b));
  }
  return clean;
}

// A unique, order-free list of boss keys, bounded, in the order first seen (keeps the newest when
// the cap is reached by dropping from the front — favourites/doing rarely hit the cap).
function keyList(keys, max) {
  const seen = [...new Set((Array.isArray(keys) ? keys : []).filter(isBossKey))];
  return seen.length > max ? seen.slice(seen.length - max) : seen;
}

// A stable identity for a decision, so a merge that is re-run (crash recovery folds the same two
// accounts again, accountStore.js) never counts one decision twice.
const decisionKey = (d) => `${d.ts}|${d.target}|${d.action}|${d.reason ?? ''}`;

// Well-formed decisions, time-sorted, deduped by identity, and capped to the newest MAX_DECISIONS.
export function cleanDecisions(list) {
  const seen = new Set();
  const kept = [];
  for (const d of Array.isArray(list) ? list : []) {
    if (!isDecision(d)) continue;
    const key = decisionKey(d);
    if (seen.has(key)) continue;
    seen.add(key);
    kept.push({ ts: d.ts, target: d.target, action: d.action, ...(d.action === 'reject' ? { reason: d.reason } : {}) });
  }
  kept.sort(byTs);
  return kept.length > MAX_DECISIONS ? kept.slice(kept.length - MAX_DECISIONS) : kept;
}

// The well-formed parts of a whole playstyle object (a file's or a patch's). Each field defaults to
// empty, so a legacy file with no playstyle revives to the empty shape and nothing is dropped.
// `favouritesSeeded` is carried only when truthy: an account that has written its own favourites at
// least once is seeded, and an empty favourites list then means a deliberate zero, not "unmigrated"
// (shared/playstyle/favourites.js stops falling back to the legacy global list once seeded).
export function cleanPlaystyle(value) {
  const playstyle = emptyPlaystyle();
  if (!isPlainObject(value)) return playstyle;
  playstyle.preferences = cleanPreferences(value.preferences);
  playstyle.decisions = cleanDecisions(value.decisions);
  playstyle.favourites = keyList(value.favourites, MAX_FAVOURITES);
  playstyle.doing = keyList(value.doing, MAX_DOING);
  if (value.favouritesSeeded === true) playstyle.favouritesSeeded = true;
  return playstyle;
}

// Adds one decision to a log and returns a new, cleaned (deduped, sorted, capped) log. The caller
// stamps `ts`; a malformed decision is refused (the log is returned unchanged).
export function addDecision(decisions, decision) {
  if (!isDecision(decision)) return cleanDecisions(decisions);
  return cleanDecisions([...(Array.isArray(decisions) ? decisions : []), decision]);
}

// Removes a boss's decisions of the given action(s) and returns a cleaned log. This is how the Advisor
// undoes a reversible per-boss intent: "un-plan" removes the accept (['accept'], the card loses its
// Planned mark), and "Bring back" un-snoozes to a clean slate (['accept', 'postpone'] — the postpone
// goes AND any earlier accept, so the boss returns to its natural lane with no Planned badge and no
// "you said yes" line, even when an accept preceded the postpone). The reversal is a REMOVAL, never a
// counter-decision — so the log never holds an action the player no longer stands behind and gains no
// false accept. `actions` is a string or a list drawn from {'accept', 'postpone'}; a reject is a firm
// fact and is never removed here (the ipc layer refuses any other action).
export function removeDecision(decisions, target, actions) {
  const kill = new Set(Array.isArray(actions) ? actions : [actions]);
  const list = Array.isArray(decisions) ? decisions : [];
  return cleanDecisions(list.filter((d) => !(d && d.target === target && kill.has(d.action))));
}

// Folds a decision log into what the recommender reads. The state of a target is its LATEST decision
// by time, never by position (after a merge the array is time-sorted, but this never trusts order):
//   accepted / rejected / postponed: sets of boss keys whose latest decision is that action
//   suppressed: keys kept out of the ready and almost lanes (rejected hard, postponed snoozed)
//   tasteRejections: keys whose latest decision is a reject with reason `taste` (recorded only;
//     Layer 2b may learn from these — Layer 2a applies them only as part of `suppressed`)
export function foldDecisions(list) {
  const latest = new Map();
  for (const d of cleanDecisions(list)) latest.set(d.target, d); // cleanDecisions is time-sorted
  const accepted = new Set();
  const rejected = new Set();
  const postponed = new Set();
  const tasteRejections = new Set();
  for (const [target, d] of latest) {
    if (d.action === 'accept') accepted.add(target);
    else if (d.action === 'postpone') postponed.add(target);
    else if (d.action === 'reject') {
      rejected.add(target);
      if (d.reason === 'taste') tasteRejections.add(target);
    }
  }
  return {
    latest,
    accepted,
    rejected,
    postponed,
    tasteRejections,
    suppressed: new Set([...rejected, ...postponed]),
  };
}

// Folds an `rsn:` account's playstyle (shadow) into the hash account's (target) when the store finds
// they are the same player. The merge is IDEMPOTENT: it is re-run after a crash (accountStore.js),
// so running it twice must equal running it once. Preferences prefer the hash account per key;
// decisions are the deduped, time-sorted, capped union; favourites and doing are set unions.
export function mergePlaystyle(target, shadow) {
  const t = cleanPlaystyle(target);
  const s = cleanPlaystyle(shadow);
  return {
    preferences: { ...s.preferences, ...t.preferences },
    decisions: cleanDecisions([...s.decisions, ...t.decisions]),
    favourites: keyList([...s.favourites, ...t.favourites], MAX_FAVOURITES),
    doing: keyList([...s.doing, ...t.doing], MAX_DOING),
    // Seeded if either side was: a merge must never un-seed an account and resurrect the legacy list.
    ...(t.favouritesSeeded || s.favouritesSeeded ? { favouritesSeeded: true } : {}),
  };
}
