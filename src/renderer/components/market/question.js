// Where a character plays, asked and said. The main game and Hardcore Worlds have prices of their own, so a page that would
// show prices asks where GearScape cannot tell, and says why there are none where it can. The Account view has a line for every
// account, with the way to change it. Pure: what stands here comes from a MarketView (shared/market/view.js) and from the drafts
// in the state of the view, { accountId?, marketOpen?, marketPick?, marketProblem? }, as handlers.js of this folder keeps them.
//
// A page has one box at most, whose id is where the keyboard goes when it is opened. Where the market cannot be read the
// character is asked about, and is never taken for one of the main game.
import '../../styles/blocks.css';
import '../../styles/market.css';
import { html } from '../../html.js';
import { button } from '../trading/parts.js';
import {
  ALWAYS_TEXTS, CHANGE, CHOOSE, CHOOSE_YOURSELF, CLOCK_TEXT, DOUBT_TEXTS, FOLLOWS_TEXT, KEEP, LATER_TEXT, LISTED_TEXT, MARKET_NAMES, MOVED_TEXTS, NOT_SURE,
  SAID_SO, TAKE_BACK, TO_ACCOUNT, WHEN_TEXTS, WHY_TEXT, clockWrongText, hardcoreText, lostText, noRatesText, noticeText, playsOnText, titleText, unsureText, waitingText,
} from './words.js';

const isKnown = (market) => Object.hasOwn(MARKET_NAMES, market);
const small = (action, label, options) => button(action, label, { small: true, ...options });
// What a button that sends something holds beside its answer: the account it is drawn for, where the state names one. By the time
// it is clicked the state may name the next one already.
const drawnFor = ({ accountId }) => (typeof accountId === 'string' && accountId !== '' ? { account: accountId } : {});

// --- the answers ----------------------------------------------------------------------------------

// [label, market, when]. The plain answer is about the present time alone ('since'), and so is sent the one that settles
// nothing, since every answer names a time.
const plain = (market) => [MARKET_NAMES[market], market, 'since'];
const always = (market) => [ALWAYS_TEXTS[market], market, 'always'];
const moved = (market) => [MOVED_TEXTS[market], market, 'moved'];
const NONE = [NOT_SURE, 'unsure', 'since'];

const ANSWERS = [plain('main'), plain('hardcore'), NONE];
// In a doubt the player can also say that it was a mistake, or that the character really moved: the two leave another past.
const DOUBT_ANSWERS = Object.freeze({
  moved: [plain('main'), plain('hardcore'), always('main'), NONE],
  'said-main': [plain('main'), always('hardcore'), moved('hardcore'), NONE],
  'said-hardcore': [plain('hardcore'), always('main'), moved('main'), NONE],
});

const answerButton = ([label, market, when], state) => small('market-answer', label, { id: `market-${market}-${when}`, data: { market, when, ...drawnFor(state) } });
const keepButton = () => small('market-close', KEEP);

// What came of the last answer. It takes the focus, since the button that was used is gone with the question.
export function marketNotice({ marketProblem: code }) {
  if (code === undefined) return '';
  const isSaved = code === 'saved';
  return html`<p class="market-notice ${isSaved ? 'form-ok' : 'form-error'}" id="market-notice" role="${isSaved ? 'status' : 'alert'}" tabindex="-1">${noticeText(code)}</p>`;
}

// --- the question ---------------------------------------------------------------------------------

// isQuiet: on the Account view, without a frame and with a way to leave it as it is.
function questionBox({ name, doubt, listed, isClockWrong }, state, isQuiet = false) {
  const isDoubt = Object.hasOwn(DOUBT_ANSWERS, doubt);
  const answers = isDoubt ? DOUBT_ANSWERS[doubt] : ANSWERS;
  const why = isDoubt ? DOUBT_TEXTS[doubt](name) : WHY_TEXT;
  const title = html`<strong class="market-title" id="market-title">${titleText(name)}</strong>`;
  return html`<div class="market-box${isQuiet ? '' : ' note-box'}" id="market-box" role="group" aria-labelledby="market-title" aria-describedby="market-why" tabindex="-1">${title}<p class="market-text" id="market-why">${why}</p>${
    listed === true ? html`<p class="market-text">${LISTED_TEXT}</p>` : ''
  }${
    isClockWrong === true ? html`<p class="market-text">${CLOCK_TEXT}</p>` : ''
  }<div class="market-buttons">${answers.map((answer) => answerButton(answer, state))}${isQuiet ? keepButton() : ''}</div><p class="market-more">${LATER_TEXT}</p></div>`;
}

const line = (text, action) => html`<p class="market-line"><span>${text}</span> ${action}</p>`;
const opener = (label) => html`<button type="button" class="link" id="market-open" data-action="market-open">${label}</button>`;

function reasonOf(view, state) {
  const { name, market, ask, isClockWrong } = view;
  const { marketOpen } = state;
  if (market === 'main') return '';
  if (market === 'hardcore') return line(hardcoreText(name), html`<button type="button" class="link" id="market-to-account" data-action="nav" data-view="account">${TO_ACCOUNT}</button>`);
  if (marketOpen !== true && ask === 'waiting') return line(isClockWrong === true ? clockWrongText(name) : waitingText(name), opener(CHOOSE_YOURSELF));
  if (marketOpen !== true && ask === 'unsure') return line(isClockWrong === true ? clockWrongText(name) : unsureText(name), opener(CHOOSE));
  return questionBox(view, state);
}

const withNotice = (state, reason) => {
  const notice = marketNotice(state);
  return notice === '' && reason === '' ? '' : html`${notice}${reason}`;
};

// By this a smoke run of a character of Hardcore Worlds finds the reason on a page.
export const SMOKE_REASON_SIGHT = '.market-line';

// What a page says in place of its prices. view: the `noPrices` of its answer, null where it has them. → markup, '' where
// there is nothing to say. After an answer the page has its prices, and only what came of it is said.
export const marketQuestion = (view, state = {}) => withNotice(state, (view ?? null) === null ? '' : reasonOf(view, state));

// The same for a page that is about something else and has a gp rate here and there: a line of its own, which asks only when it
// is told to.
export function ratesQuestion(view, state = {}) {
  const isAsking = (view ?? null) !== null && !isKnown(view.market) && state.marketOpen !== true;
  return isAsking ? withNotice(state, line(noRatesText(view.name), opener(CHOOSE))) : marketQuestion(view, state);
}

// --- the line of the Account view -----------------------------------------------------------------

const periodsOf = ({ periods }) => (Array.isArray(periods) ? periods : []);

// The markets that can be picked: the other one, and that of now where a period before this one had another or an unknown one.
function picksOf(view) {
  const hasOther = periodsOf(view).slice(0, -1).some(({ market }) => market !== view.market);
  return Object.keys(MARKET_NAMES).filter((market) => market !== view.market || hasOther);
}

// Since when the market that was picked can be meant. The present period has that of now already, so with that one only the
// time before can be put right.
function timesOf(view, picked) {
  if (picked === view.market) return ['always'];
  return periodsOf(view).length > 1 ? ['always', 'since', 'now'] : ['always', 'now'];
}

function changeSteps(view, state) {
  const { marketPick } = state;
  const picks = picksOf(view);
  if (!picks.includes(marketPick)) {
    return html`<div class="market-box" id="market-box" role="group" aria-label="${titleText(view.name)}" tabindex="-1"><div class="market-buttons">${
      picks.map((market) => small('market-open', MARKET_NAMES[market], { id: `market-pick-${market}`, data: { market } }))
    }${keepButton()}</div></div>`;
  }
  return html`<div class="market-box" id="market-box" role="group" aria-labelledby="market-title" tabindex="-1"><strong class="market-title" id="market-title">${MARKET_NAMES[marketPick]}</strong><div class="market-buttons">${
    timesOf(view, marketPick).map((when) => answerButton([WHEN_TEXTS[when], marketPick, when], state))
  }${keepButton()}</div><p class="market-more">${FOLLOWS_TEXT}</p></div>`;
}

// The file that said where the character played was damaged, so what is older than that is of no known market. One click puts
// it right, but only where the market of now is known: else there is nothing to offer that is not a guess.
// → markup, '' where nothing was lost. The Account view has it with its line, and Bank shows it once.
export function lostPast(view, state = {}) {
  if (view?.wasLost !== true) return '';
  const { name, market } = view;
  const put = isKnown(market) ? small('market-answer', ALWAYS_TEXTS[market], { id: 'market-lost', data: { market, when: 'always', ...drawnFor(state) } }) : '';
  return html`<div class="market-line"><span>${lostText(name)}</span> ${put}</div>`;
}

// Where the character plays and how that is known, for every account. view: the MarketView, null before there is one.
export function playsOn(view, state = {}) {
  if ((view ?? null) === null) return '';
  const { market, canUndo } = view;
  const isOpen = state.marketOpen === true;
  const change = isOpen ? '' : small('market-open', isKnown(market) ? CHANGE : CHOOSE);
  const undo = typeof canUndo === 'string' ? small('market-undo', TAKE_BACK, { data: { event: canUndo, ...drawnFor(state) } }) : '';
  const steps = isKnown(market) ? changeSteps(view, state) : questionBox(view, state, true);
  return html`<div class="market-plays">${marketNotice(state)}<div class="market-line"><span>${playsOnText(view)}</span> ${change}${undo}</div>${isOpen ? steps : ''}${lostPast(view, state)}</div>`;
}

// --- one record -----------------------------------------------------------------------------------

// Beside a purchase, an offer or a trade. view: the MarketView. id: of the record. market: the one it is of. isSaid: whether
// that is the word of the player. about: which record it is, for a screen reader, since the same buttons stand beside many.
// accountId: the account of the page, for a view whose data does not name it (GE Trading).
// → markup, '' where there is nothing to say of it: its market is known, or the character played in one market alone.
export function recordMarket(view, { id, market, isSaid = false, about = null, accountId = null }) {
  const row = (inside) => html`<div class="market-row" id="market-row-${id}" tabindex="-1">${inside}</div>`;
  const say = (label, as) => small('market-record', label, { id: `market-record-${id}-${as === '' ? 'back' : as}`, data: { record: id, market: as, ...drawnFor({ accountId }) }, about });
  if (isSaid) return row(html`<span>${SAID_SO}</span> ${say(TAKE_BACK, '')}`);
  const markets = isKnown(market) ? [] : Object.keys(MARKET_NAMES).filter((each) => view?.canSay?.includes(each));
  return markets.length === 0 ? '' : row(markets.map((each) => say(MARKET_NAMES[each], each)));
}
