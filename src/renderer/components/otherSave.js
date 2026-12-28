// What is said while RuneLite shows another save than the own one of an account, on Bank, on the page of an item and on the
// Account page: nothing of that save is counted, and where only the player can tell, they can say that it is their own. An
// account whose own save is shown reads none of it. Pure.
import '../styles/blocks.css';
import '../styles/portfolio.css';
import { html } from '../html.js';
import { problemAt } from './portfolio/history.js';
import { button } from './trading/parts.js';

const nameOf = (name) => (typeof name === 'string' && name !== '' ? name : null);

// Where it can be the account's own as well as another one.
const cannotTell = (name) => `GearScape can't tell yet if RuneLite shows ${name === null ? "this character's" : `${name}'s`} own save, so nothing of it is counted here.`;
const another = (name) => `RuneLite shows another save of ${name ?? 'this character'}, so nothing of it is counted here.`;
// By why the save is not taken (main/sync/judge.js). What is not here passes by itself: a name the account no longer has, and a
// save the hiscores have not answered about yet.
const TEXTS = Object.freeze({
  'other-mode': another,
  experience: another,
  'hardcore-on-main': another,
  'two-names': (name) => `Two of your accounts had the ${name === null ? 'same name' : `name ${name}`}. Is this one playing now?`,
  'first-sight': (name, isKnown) => (isKnown
    ? cannotTell(name)
    : `GearScape hasn't seen ${name ?? 'this character'} before and can't tell whose save this is yet.`),
  'in-doubt': cannotTell,
  'no-experience': (name) => `RuneLite doesn't show ${name === null ? "this character's" : `${name}'s`} experience yet, so GearScape waits with it.`,
});

// otherSave: false | { why, canClaim, isKnown, name }, as the judge has it. isKnown: whether something of the account is stored.
// → the text, '' where there is nothing to say
export function otherSaveText(otherSave) {
  const { why, isKnown, name } = otherSave || {};
  return Object.hasOwn(TEXTS, why ?? '') ? TEXTS[why](nameOf(name), isKnown) : '';
}

// Either line can take the keyboard: the button goes with the line it stood in, and another may come in its place.
const line = (text, control, refused, isBox) => html`<div class="gear-watch-line${isBox ? ' note-box' : ''}" id="own-save" tabindex="-1"><span>${text}</span>${control}${refused}</div>`;
// That the word of the player could not be taken. RuneLite may show another save by now, or none, and the line be gone.
const refusedIn = (state) => problemAt(state, null, 'save');

// isAsked: whether the page asks where the character plays, and the answer settles this too (main/market/desk.js).
export function otherSaveLine(otherSave, state, { isAsked = false } = {}) {
  const text = otherSaveText(otherSave);
  const refused = refusedIn(state);
  if (text === '') return refused;
  return line(text, otherSave.canClaim === true && !isAsked ? button('gear-own-save', 'This is my own save', { small: true }) : '', refused, true);
}

// While the word of the player holds. name: the name it is of, null where there is no such word.
export function ownSaidLine(name, state) {
  if (nameOf(name) === null) return '';
  return line(html`You said that RuneLite shows ${name}'s own save.`, button('gear-own-save', 'Take it back', { small: true, data: { own: 'no' } }), refusedIn(state), false);
}

// parts: the parts of the newest snapshot that were kept out, since they may be copies from another save.
// → what a page says of a bank that is not known because of that, '' where it was not kept out
export const leftOutText = (parts) => (Array.isArray(parts) && parts.includes('bank')
  ? 'Your bank may be from another save, such as a League, so GearScape waits for a new look. Open your bank in RuneLite with GearScape running.'
  : '');
