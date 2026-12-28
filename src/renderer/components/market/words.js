// Every text about where a character plays: the question, what stands in its place while there is nothing to answer, and the
// line of the Account view. No other file of this folder holds one, so that they can be read, and held by a test, together.
//
// They say why there are no prices and never guess: a market that is not known is called that, and nothing here says of it
// that it is the main game. name: of the character as the page shows it. It can be missing.
import { problemText } from '../portfolio/words.js';

const hasName = (name) => typeof name === 'string' && name !== '';
const nameOf = (name) => (hasName(name) ? name : 'this character');

// --- the markets, and what a player says of them --------------------------------------------------

export const MARKET_NAMES = Object.freeze({ main: 'Main game', hardcore: 'Hardcore Worlds' });
export const ALWAYS_TEXTS = Object.freeze({ main: 'It was always the main game', hardcore: 'It was always Hardcore Worlds' });
export const MOVED_TEXTS = Object.freeze({ main: 'It moved to the main game', hardcore: 'It moved to Hardcore Worlds' });
export const NOT_SURE = "I'm not sure";

// --- the question ---------------------------------------------------------------------------------

export const titleText = (name) => `Where does ${nameOf(name)} play?`;
export const WHY_TEXT = "Hardcore Worlds have their own prices. GearScape can't tell where this character plays, so it shows no prices until you choose.";
export const LATER_TEXT = 'You can change this later on the Account page.';
export const LISTED_TEXT =
  "You're listed on the Hardcore Worlds hiscores, and the levels match. That doesn't settle it, because characters that move to the main game stay on that list.";

// While the clock of the computer is wrong, no world the character is seen on tells anything (shared/market/worlds.js).
export const CLOCK_TEXT = "Your computer's clock is wrong, so GearScape can't find this out by itself.";

// What the game showed and what the player had said do not go together.
export const DOUBT_TEXTS = Object.freeze({
  moved: (name) => `${hasName(name) ? name : 'This character'} played on Hardcore Worlds and is now on an ordinary world. Where does it play now?`,
  'said-main': (name) => `You chose the main game for ${nameOf(name)}, but GearScape saw it on a Hardcore world. Where does it play?`,
  'said-hardcore': (name) => `You chose Hardcore Worlds for ${nameOf(name)}, but GearScape saw it on an ordinary world. Where does it play?`,
});

// --- the lines in its place -----------------------------------------------------------------------

export const waitingText = (name) =>
  `GearScape doesn't know yet where ${nameOf(name)} plays, so there are no prices. It finds out by itself when you play with RuneLite open.`;
export const CHOOSE_YOURSELF = 'Choose it yourself';
export const unsureText = (name) => `There are no prices, because GearScape doesn't know where ${nameOf(name)} plays.`;
// In place of both, so that nothing is promised that cannot come.
export const clockWrongText = (name) => `${unsureText(name)} It can't find out by itself while your computer's clock is wrong.`;
export const CHOOSE = 'Choose';
export const noRatesText = (name) => `No gp rates, because GearScape doesn't know where ${nameOf(name)} plays.`;
export const hardcoreText = (name) => `GearScape has no prices for Hardcore Worlds yet. Those of the main game would be wrong for ${nameOf(name)}.`;
export const TO_ACCOUNT = 'Change where it plays';

// --- the line of the Account view and its steps ---------------------------------------------------

const PROOFS = Object.freeze({ seen: ', seen in the game', history: ', seen in the game', player: ', chosen by you' });

// basis: on what a known market rests. One that is not known rests on nothing, also where the player had chosen before.
export function playsOnText({ market, basis }) {
  if (!Object.hasOwn(MARKET_NAMES, market)) return 'Plays on: not known';
  return `Plays on: ${MARKET_NAMES[market]}${Object.hasOwn(PROOFS, basis) ? PROOFS[basis] : ''}`;
}

export const CHANGE = 'Change';
export const KEEP = 'Keep it as it is';
// Since when it plays where the player says, by the word that is sent for it.
export const WHEN_TEXTS = Object.freeze({ always: 'It was always so', since: 'Since it moved', now: 'From now on' });
export const FOLLOWS_TEXT = 'Prices follow your new answer. What you paid and your trades stay as they are.';
export const TAKE_BACK = 'Take it back';
export const lostText = (name) => `GearScape lost what it knew about where ${nameOf(name)} played. Older trades are listed but not counted.`;

// Beside a record the player spoke of, and beside one that is spoken of where its trade stands.
export const SAID_SO = 'You said so';
export const IN_MY_TRADES = 'You can say where this was in My Trades.';

// --- what came of an answer -----------------------------------------------------------------------

const NOTICES = Object.freeze({
  saved: 'Saved. You can change it on the Account page.',
  'not-saved': "GearScape couldn't save that. It counts until you close GearScape.",
  // "From now on", where now is not known.
  'clock-wrong': "Your computer's clock is wrong, so GearScape can't tell from when this counts. Set the clock right and try again.",
});
// By its code. After any other one nothing was changed, which the portfolio has a sentence for.
export const noticeText = (code) => (Object.hasOwn(NOTICES, code) ? NOTICES[code] : problemText(''));
