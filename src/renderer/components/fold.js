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
  'setups', // the setups of a page that are not whole gear tables (setupPanel.js)
  'positives', // what speaks for a boss that is ready (views/bosses.js)
  'filters', // the filters of the boss list that are not its state (views/bosses.js)
  'datasets', // the table of the wiki's datasets (views/settings.js)
  'runelite', // the field of another RuneLite folder, while everything is found (views/settings.js)
  'accounts', // the accounts the app knows, and how one is chosen (views/account.js)
  'account-list', // every account the app knows, with a box to show or hide each (views/settings.js)
  'license', // the whole text of RuneLite's license (views/settings.js)
  'notFound', // what "From my bank" did not find of a wiki inventory, under each inventory it draws (foundOnly.js)
  'routeLocked', // the ways to a place that need an unlock, under each place of Getting there (gettingThere.js)
  'placesLocked', // the places of Getting there the account cannot enter yet (gettingThere.js)
  'placesElsewhere', // a Konar task's other places, where kills do not count (gettingThere.js)
  'risk', // the wiki's rules of a death in the Wilderness, under a Wilderness setup (setupPanel.js)
  'goalGroup', // the steps whose state the sync cannot give, "State not known" (views/next.js)
  'diaryRewards', // the rewards of a diary tier that matter to none of what GearScape follows (goalPanel.js)
]);

const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

// state: the state of a view. → whether the fold `name` is open. A state without the shared
// object, and a name that is no fold, read as closed.
export function foldOpen(state, name) {
  const folds = isRecord(state?.shared) && isRecord(state.shared.folds) ? state.shared.folds : null;
  return folds !== null && FOLDS.includes(name) && folds[name] === true;
}

// → { [name]: true } of the folds that are open: what a component that draws several of them is
// handed, so it never sees the state of the view itself.
export function openFolds(state) {
  return Object.fromEntries(FOLDS.filter((name) => foldOpen(state, name)).map((name) => [name, true]));
}

// Opens or closes the fold `name` in `state.shared`; a state without that object is given one.
// open: true or false sets it, anything else turns it over. → whether it did anything.
export function setFold(state, name, open = null) {
  if (!FOLDS.includes(name) || !isRecord(state)) return false;
  const shared = isRecord(state.shared) ? state.shared : {};
  const folds = isRecord(shared.folds) ? shared.folds : {};
  shared.folds = { ...folds, [name]: typeof open === 'boolean' ? open : folds[name] !== true };
  state.shared = shared;
  return true;
}

// The control of a fold: what it holds in words, and a chevron that turns as it opens.
// className: a class of its own beside fold-toggle, for where it stands. Its id, 'fold-<name>',
// is how the keyboard focus finds it again once the view was shown anew around it (a view
// draws each fold once): turning a fold over with the keyboard leaves the focus on its control.
// key: for the one fold a view draws more than once (what was not found, under each inventory
// of a setup), what tells this control from the others: its id is then 'fold-<name>-<key>',
// and `data-key` makes the attributes the acted mark finds it by its own. Every control of
// such a fold turns the one fold over.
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
