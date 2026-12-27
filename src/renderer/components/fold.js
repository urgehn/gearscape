// Fold: a part of a view that stays closed until it is asked for, behind one control that says
// what it holds ("Why this setup", "Key", "Wiki examples (3)"). What is folded is reference
// material, not what a player opens the view for: the sentences in it are the same, only shown
// later.
//
// Whether a fold is open is a choice of how the user reads the app, not of one view: it is kept
// in the object `shared` that renderer/index.js gives the state of every view, for the session,
// as the switch between the panel and the list of a setup is (setupPanel.js). The global action
// 'fold' (renderer/index.js) turns one over and shows the view again, so what was opened fades
// in under the acted mark (styles/motion.css).
import '../styles/fold.css';
import { html } from '../html.js';

// The folds the app has, by name. Only these can be turned over.
export const FOLDS = Object.freeze([
  'why', // the lines that say why a setup is the one shown (setupPanel.js)
  'key', // what the marks of a setup mean (setupDoll.js)
  'examples', // the wiki's other examples of a setup's page, and its other inventories beside one of the setup's own (setupDoll.js)
  'copy', // the setup as text for two RuneLite plugins (copySetup.js)
  'setups', // the setups of a page that are not whole gear tables (setupPanel.js)
  'positives', // what speaks for a boss that is ready (views/bosses.js)
  'filters', // the filters of the boss list that are not its state (views/bosses.js)
  'datasets', // the table of the wiki's datasets (views/settings.js)
  'check', // the file for a test against the game (checkFile.js)
  'runelite', // the field of another RuneLite folder, while everything is found (views/settings.js)
  'accounts', // the accounts the app knows, and how one is chosen (views/account.js)
  'account-list', // every account the app knows, with a box to show or hide each (views/settings.js)
  'news', // what each version of the app brought (views/settings.js)
  'license', // the whole text of RuneLite's license (views/settings.js)
  'notFound', // what "From my bank" did not find of a wiki inventory, under each inventory it draws (foundOnly.js)
  'routeLocked', // the ways to a place that need an unlock, under each place of Getting there (gettingThere.js)
  'placesLocked', // the places of Getting there the account cannot enter yet (gettingThere.js)
  'placesElsewhere', // a Konar task's other places, where kills do not count (gettingThere.js)
  'risk', // the wiki's rules of a death in the Wilderness, under a Wilderness setup (setupPanel.js)
  'goalGroup', // the steps whose state the sync cannot give, "State not known" (views/next.js)
  'diaryRewards', // the rewards of a diary tier that matter to none of what GearScape follows (goalPanel.js, diaryList.js)
  'diaryArea', // an area of the Achievement Diaries with its four tiers, each area by its own key (diaryList.js)
  'skillPlaces', // the places of a skill the account cannot go to yet, and those without a setup (views/skilling.js)
  'caGroup', // the Combat Achievement tasks of one boss, each boss by its own key (caList.js)
  'gearPast', // the gear with records that is no longer in the bank (portfolio/past.js)
  'gearDealings', // the purchases and sales before the newest ones (portfolio/dealings.js)
  'gearLimits', // from what value gear counts, whether its use is noted, and the alerts (portfolio/limits.js)
]);

// The folds a view draws once per key whose keys open and close each on its own: twelve areas of the
// diaries, some ninety bosses of the Combat Achievements, of which the user opens the one to read.
// Their state is { [key]: true } of the keys open. (A fold of one key for all, as notFound, is a
// choice of how to read every place it stands, and opens with any of its controls.)
export const KEYED_FOLDS = Object.freeze(['diaryArea', 'caGroup']);
// A key of such a fold, as the ids of its controls carry it.
const FOLD_KEY = /^[a-z0-9-]{1,80}$/;

const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isKey = (key) => typeof key === 'string' && FOLD_KEY.test(key);
const foldsOf = (state) => (isRecord(state?.shared) && isRecord(state.shared.folds) ? state.shared.folds : null);
// The keys open of a keyed fold, as the shared state holds them.
const keysOf = (folds, name) => (isRecord(folds?.[name]) ? Object.fromEntries(Object.entries(folds[name]).filter(([key, open]) => isKey(key) && open === true)) : {});

// state: the state of a view. key: the key of a keyed fold (KEYED_FOLDS), else not given.
// → whether the fold `name` is open. A state without the shared object, a name that is no fold and
// a keyed fold without a key of its form read as closed.
export function foldOpen(state, name, key = null) {
  const folds = foldsOf(state);
  if (folds === null || !FOLDS.includes(name)) return false;
  if (KEYED_FOLDS.includes(name)) return isKey(key) && Object.hasOwn(keysOf(folds, name), key);
  return folds[name] === true;
}

// → { [name]: true } of the folds that are open, and { [name]: { [key]: true } } of the keys open of
// a keyed fold: what a component that draws several of them is handed, so it never sees the state
// of the view itself.
export function openFolds(state) {
  const folds = foldsOf(state);
  return Object.fromEntries(FOLDS.flatMap((name) => {
    if (!KEYED_FOLDS.includes(name)) return foldOpen(state, name) ? [[name, true]] : [];
    const keys = keysOf(folds, name);
    return Object.keys(keys).length > 0 ? [[name, keys]] : [];
  }));
}

// Opens or closes the fold `name` in `state.shared`; a state without that object is given one.
// open: true or false sets it, anything else turns it over. key: the key of a keyed fold, which
// needs one; any other fold leaves it aside. → whether it did anything.
export function setFold(state, name, open = null, key = null) {
  if (!FOLDS.includes(name) || !isRecord(state)) return false;
  const keyed = KEYED_FOLDS.includes(name);
  if (keyed && !isKey(key)) return false;
  const shared = isRecord(state.shared) ? state.shared : {};
  const folds = isRecord(shared.folds) ? shared.folds : {};
  if (keyed) {
    const { [key]: was, ...others } = keysOf(folds, name);
    const now = typeof open === 'boolean' ? open : was !== true;
    shared.folds = { ...folds, [name]: now ? { ...others, [key]: true } : others };
  } else {
    shared.folds = { ...folds, [name]: typeof open === 'boolean' ? open : folds[name] !== true };
  }
  state.shared = shared;
  return true;
}

// The control of a fold: what it holds in words, and a chevron that turns as it opens.
// className: a class of its own beside fold-toggle, for where it stands. Its id, 'fold-<name>',
// is how the keyboard focus finds it again once the view was shown anew around it (a view
// draws each fold once): turning a fold over with the keyboard leaves the focus on its control.
// key: for a fold a view draws more than once (what was not found, under each inventory of a
// setup; an area of the diaries), what tells this control from the others: its id is then
// 'fold-<name>-<key>', and `data-key` makes the attributes the acted mark finds it by its own.
// Every control of a fold of one key for all turns the one fold over; that of a keyed fold
// (KEYED_FOLDS) its own key.
export function foldToggle(name, label, open, className = '', key = null) {
  const id = key === null ? `fold-${name}` : `fold-${name}-${key}`;
  return html`<button type="button" class="fold-toggle${className === '' ? '' : ` ${className}`}" id="${id}" data-action="fold" data-fold="${name}"${
    key === null ? '' : html` data-key="${key}"`
  } aria-expanded="${open ? 'true' : 'false'}"><span class="fold-sign" aria-hidden="true"></span>${label}</button>`;
}

// A fold as one block: its control, and below it what it holds while it is open. Nothing for a
// fold that holds nothing. className: a class of its own beside fold. key: as foldToggle's.
export function fold(name, label, open, body, className = '', key = null) {
  if (body === '' || body === null || body === undefined || (Array.isArray(body) && body.length === 0)) return '';
  return html`<div class="fold${className === '' ? '' : ` ${className}`}">${foldToggle(name, label, open, '', key)}${open ? html`<div class="fold-body">${body}</div>` : ''}</div>`;
}
