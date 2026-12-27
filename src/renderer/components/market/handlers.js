// What the controls of question.js do, for every view that shows it. Where a character plays is settled by the main process
// alone: an answer goes there and comes back as done, or with a code. What is open and what came of the last answer is kept in
// the state of the view, so that a page that is drawn anew takes nothing away.
import { isHeld } from '../trading/handlers.js';
import { MARKET_NAMES } from './words.js';

// marketOpen: whether the question, or the way to change the market, is open. marketPick: the market that was picked in its
// first step. marketProblem: the code of what came of the last answer, 'saved' where it is done.
// They are of one account, so a view keeps that one in state.accountId and forgets them where load() finds another. Nothing here
// can do it in its place: the account can change while the page is loaded again after an answer.
export const MARKET_FIELDS = Object.freeze(['marketOpen', 'marketPick', 'marketProblem']);
// For the entry of the navigation that leads to such a view (`home`): nothing open, and nothing said of an answer long ago.
export const closedMarket = () => Object.fromEntries(MARKET_FIELDS.map((field) => [field, undefined]));

const KNOWN = Object.keys(MARKET_NAMES);
const ANSWERS = [...KNOWN, 'unsure'];
const TIMES = ['always', 'since', 'now', 'moved'];

const byId = (id) => `[id="${id}"]`;
const BOX = byId('market-box');
const NOTICE = byId('market-notice');

const isText = (value) => typeof value === 'string' && value !== '';

// The account whose page is drawn, or null. What the page was drawn from goes before the state: load() writes the next account
// into the state while the page of the one before still stands there, and an answer about that one must not go to the next.
// So the one the button was drawn for (data-account) is first: the data of some views names none, or names it further down.
const accountOf = ({ data, state }, drawnFor) => [drawnFor, data?.accountId, data?.active?.account?.id, state.accountId].find(isText) ?? null;

// The second click of a double click may meet a button that was not there at the first. While a change is being written down,
// also one of the gear, nothing else is begun.
const isPassedOver = (state, event) => event?.detail > 1 || state.changing === true;

const forget = (state, fields = MARKET_FIELDS) => fields.forEach((field) => delete state[field]);

// One word of the player, once, and the page as it is after it. account: that of the button. row: the place of the record it is
// about. It says there that it is done, so nothing is said of it on the page while the row is there.
async function tell(ctx, event, method, { account, ...asked }, row = null) {
  const { state } = ctx;
  const accountId = accountOf(ctx, account);
  const isOfAnother = () => state.accountId !== undefined && state.accountId !== accountId;
  const say = async (code) => {
    state.marketProblem = code;
    await ctx.reload();
    ctx.focus(NOTICE);
  };
  // A key that is held down is looked at first, since that is by when the last press was.
  if (isHeld(state, event) || isPassedOver(state, event) || accountId === null) return;
  state.changing = true;
  try {
    const answer = await ctx.api.market[method]({ accountId, ...asked });
    const code = answer?.ok === true ? 'saved' : answer?.error;
    // Another account is open by now. Its own page comes by itself, and what was said is no concern of it.
    if (!isText(code) || isOfAnother()) return;
    // What could not be written down counts all the same. After any other code nothing was changed, so what is open stays open.
    if (['saved', 'not-saved'].includes(code)) forget(state);
    if (code !== 'saved' || row === null) {
      await say(code);
      return;
    }
    await ctx.reload();
    // A record whose time gives its market by itself has no row once the word is taken back.
    if (!ctx.focus(row) && !isOfAnother()) await say(code);
  } finally {
    delete state.changing;
  }
}

export const MARKET_ACTIONS = Object.freeze({
  async 'market-answer'(ctx, { market, when, account }, event) {
    if (ANSWERS.includes(market) && TIMES.includes(when)) await tell(ctx, event, 'answer', { account, market, when });
  },

  // Opens the question or the first step of a change, and with a market its second step. The box gets the focus and none of
  // its buttons does: a key that is still held down must not answer.
  async 'market-open'(ctx, { market }, event) {
    const { state } = ctx;
    if (isPassedOver(state, event) || (state.marketClosedBy !== undefined && isHeld(state.marketClosedBy, event))) return;
    delete state.marketClosedBy;
    forget(state);
    state.marketOpen = true;
    if (KNOWN.includes(market)) state.marketPick = market;
    await ctx.reload();
    ctx.focus(BOX);
  },

  // The button that opens gets the focus, so a key that is still held down clicks that one next. By when the last press was
  // 'market-open' passes those over. It is kept for that button alone, so that any other one can be used at once.
  async 'market-close'(ctx, dataset, event) {
    const { state } = ctx;
    if (isPassedOver(state, event)) return;
    forget(state);
    state.marketClosedBy = {};
    isHeld(state.marketClosedBy, event);
    await ctx.reload();
    ctx.focus(byId('market-open'));
  },

  async 'market-undo'(ctx, { event: eventId, account }, event) {
    if (isText(eventId)) await tell(ctx, event, 'undo', { account, eventId });
  },

  // Of which market a record is. Without one the word of the player is taken back.
  async 'market-record'(ctx, { record: recordId, market, account }, event) {
    if (isText(recordId) && (market === '' || KNOWN.includes(market))) {
      await tell(ctx, event, 'record', { account, recordId, market: market === '' ? null : market }, byId(`market-row-${recordId}`));
    }
  },
});

// Those of the line of the Account view, which holds no record.
const { 'market-record': ofRecord, ...ofLine } = MARKET_ACTIONS;
export const PLAYS_ON_ACTIONS = Object.freeze(ofLine);
// Those of the question alone, for a view that has no more of it than that.
const of = (...names) => Object.freeze(Object.fromEntries(names.map((name) => [name, MARKET_ACTIONS[name]])));
export const QUESTION_ACTIONS = of('market-answer', 'market-open');
// And with the buttons beside a record, for the views that list some.
export const RECORD_ACTIONS = of('market-answer', 'market-open', 'market-record');
