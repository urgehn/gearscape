// The best trade right now, the other good ones, those to stay away from, and the page of one item the player picked. What is said
// here was settled in the main process (shared/trading/best.js): this file lays it out, the action first.
import { formatNumber } from '../../../shared/format.js';
import { html } from '../../html.js';
import { emptyState } from '../emptyState.js';
import { itemIcon } from '../itemIcon.js';
import { button, confidence, exact, gp, lastTrades, levelBadge, note, percent, problem, stat } from './parts.js';
import { tradeAlert } from './tradeAlert.js';

const PROFIT_TITLE = 'How well the last trades support a profit after tax. Not a promise';
const FILL_TITLE = 'How likely it is that the whole quantity is both bought and sold. Not a promise';
const PROMISE = 'An estimate from past trades, not a promise. You place the offers yourself, in the game.';

const head = (item, open = false) => html`<div class="getrade-best-item">${itemIcon({ name: item.name, image: item.icon })}<h3 class="getrade-best-name"${open ? html` id="getrade-page" tabindex="-1"` : ''}>${item.name}</h3></div>`;
const list = (label, lines) => html`<div><h4 class="getrade-sub">${label}</h4><ul class="getrade-points">${lines.map((line) => html`<li class="getrade-point">${line}</li>`)}</ul></div>`;

function limitText({ geLimit, limitLeft }) {
  if (geLimit === null) return 'Its buy limit is not known';
  const left = limitLeft !== null && limitLeft < geLimit ? `, ${formatNumber(limitLeft)} left` : '';
  return `Buy limit ${formatNumber(geLimit)} every 4 hours${left}`;
}

const RISK_WORDS = { low: 'Low', medium: 'Medium', high: 'High' };
const anHour = ({ profitPerHour }) => (profitPerHour === null ? 'Unknown' : html`about ${exact(profitPerHour)}`);

// Why the risk is what it is, where the labels below do not say it already.
function riskReason({ riskLevel, profitConfidence, fillConfidence }) {
  const isBelow = [...profitConfidence.factors, ...fillConfidence.factors].some(({ text }) => `${text}.` === riskLevel.why);
  return isBelow ? 'Marked with ! below' : riskLevel.why;
}

// What to expect stands beside what it would be at the most, each under its own name.
function figures(trade) {
  return html`<div class="stats-grid getrade-figures">${[
    stat('Expected profit', html`about ${exact(trade.expectedProfit)}`, trade.potentialProfit > 0 ? 'After tax. What such trades left on average' : 'At these prices, after tax', ' gold'),
    stat('Expected per hour', anHour(trade), 'Over buying and selling'),
    stat('If everything fills', exact(trade.potentialProfit), 'The most it can bring, not what to expect'),
    stat('Money you need', exact(trade.capital), 'Tied up until it is sold'),
    stat('Profit on each', gp(trade.netPerUnit), `${percent(trade.roi)} ${trade.exempt ? 'with no tax on this item' : 'after the 2% tax'}`),
    stat('Time', trade.timeText ?? 'Unknown', 'If it trades as it has done'),
    stat('Risk', RISK_WORDS[trade.riskLevel.level], riskReason(trade)),
    stat('Traded per hour', `${formatNumber(trade.volumePerHour.low)} sold, ${formatNumber(trade.volumePerHour.high)} bought`, limitText(trade)),
  ]}</div>`;
}

// What the player wants a trade to bring (prefs.js), 0 where they want nothing in particular.
const goalOf = (data) => data.prefs?.minTradeProfit ?? 0;

const actionLine = (trade) => html`<p class="getrade-action">Buy up to <strong>${formatNumber(trade.quantity)}</strong> at <strong>${gp(trade.buy)}</strong> or less each. Sell them at <strong>${gp(trade.sell)}</strong> each.</p>`;

// The labels already name what speaks against it: here stands the rest.
function otherRisks({ risks, profitConfidence, fillConfidence }) {
  const said = new Set([...profitConfidence.factors, ...fillConfidence.factors].map(({ text }) => `${text}.`));
  return risks.filter((risk) => !said.has(risk));
}

function details(trade, asOf, now) {
  return html`${actionLine(trade)}${figures(trade)}<div class="getrade-columns">${confidence('Profit confidence', PROFIT_TITLE, trade.profitConfidence)}${confidence('Fill confidence', FILL_TITLE, trade.fillConfidence)}${list('Why this trade', trade.why)}${list('What else can go wrong', otherRisks(trade))}</div><p class="getrade-fresh">${lastTrades(trade.freshness, asOf, now)}. ${PROMISE}</p>`;
}

const startButton = (id, label, primary = true) => button('trading-start', label, { id: `trading-start-${id}`, primary, data: { item: id } });

const fact = (label, value) => html`<div class="getrade-fact"><dt>${label}</dt><dd>${value}</dd></div>`;

// One of the other good trades: everything needed to put in the offers, in short.
const alternative = (trade) => html`<article class="card getrade-other">${head(trade)}${actionLine(trade)}<dl class="getrade-facts">${[
  fact('Expected profit', html`<strong>about ${exact(trade.expectedProfit)}</strong> after tax`),
  fact('Per hour', anHour(trade)),
  fact('Money tied up', html`${exact(trade.capital)}, ROI ${percent(trade.roi)}`),
  fact('Time', trade.timeText ?? 'Unknown'),
  fact('Traded per hour', `${formatNumber(trade.volumePerHour.low)} sold, ${formatNumber(trade.volumePerHour.high)} bought`),
]}</dl><p class="getrade-other-facts">${limitText(trade)}</p><p class="getrade-other-facts"><strong>Risk ${RISK_WORDS[trade.riskLevel.level]}.</strong> ${trade.riskLevel.why}</p><p class="getrade-other-facts">Profit ${levelBadge(trade.profitConfidence.level)} Fill ${levelBadge(trade.fillConfidence.level)}</p><div class="getrade-buttons">${startButton(trade.id, 'Start trade', false)}${button('trading-pick', 'Details', { id: `trading-look-${trade.id}`, data: { item: trade.id } })}</div></article>`;

const quiet = (title, text) => html`<section class="card getrade-best is-quiet">${emptyState(title, text)}</section>`;

const NO_TRADES_TITLE = 'Your recorded trades could not be read';
const NO_TRADES_TEXT = 'So items you already trade in may be recommended, and what you have used of the buy limits is not counted.';

const section = (title, text, body) => html`<div><h2 class="section-title getrade-heading">${title}</h2><p class="getrade-estimates">${text}</p></div>${body}`;
const cards = (trades) => (trades.length === 0 ? '' : html`<div class="getrade-others">${trades.map(alternative)}</div>`);

// The good ones behind the best: first those that reach what the player wants of a trade, then the rest. That there is none
// of the first is said with what the most is, and never leaves the page empty.
function opportunities({ best, alternatives }, goal) {
  const [high, other] = goal > 0 ? [alternatives.filter(({ reaches }) => reaches), alternatives.filter(({ reaches }) => !reaches)] : [[], alternatives];
  const wanted = html`the ${exact(goal)} gp you want`;
  let said = html`Expected to bring at least ${wanted} from a trade, after tax.`;
  if (!best.reaches) said = html`None right now. No trade that passes the checks is expected to bring ${wanted}. The most is about ${exact(best.expectedProfit)} gp, from ${best.name}.`;
  else if (high.length === 0) said = 'Only the one above right now.';
  const small = goal > 0 ? 'They bring less, and pass the same checks.' : 'They pass the same checks.';
  return html`${goal > 0 ? section('Higher profit opportunities', said, cards(high)) : ''}${other.length === 0 ? '' : section('Other opportunities', small, cards(other))}`;
}

const refused = (item) => html`<li class="getrade-avoided">${itemIcon({ name: item.name, image: item.icon })}<strong>${item.name}</strong> <span class="getrade-paper">${exact(item.onPaper)} on paper</span> <span class="getrade-avoided-why">${item.text}</span> ${button('trading-pick', 'Details', { id: `trading-avoid-${item.id}`, small: true, data: { item: item.id }, about: item.name })}</li>`;
const avoided = ({ avoid = [] }) => (avoid.length === 0 ? '' : section('Not recommended', 'These look best on paper of those that did not pass the checks. A large margin that nobody trades at is no profit.', html`<ul class="card getrade-avoid">${avoid.map(refused)}</ul>`));

// How much of the list was looked at. Each round takes a few more, since each item costs a request.
function progress({ checked = 0, renewing }, listed) {
  if (checked === 0) return '';
  const all = checked >= listed;
  const said = all ? `All ${formatNumber(listed)} flips checked against their last week.` : `${formatNumber(checked)} of ${formatNumber(listed)} flips checked against their last week so far. The next ones follow every few minutes.`;
  return html`<p class="getrade-estimates">${said}${renewing === true ? ' Checking the next ones now.' : ''}</p>`;
}

// state: { now, tradeProblem? }. '' where the answer holds no recommendation, or the flips are paused, which
// the page says itself.
export function bestTrade(data, state) {
  const { state: found, best, reason } = data.best ?? {};
  const listed = data.counts?.ranked ?? data.rows?.length ?? 0;
  const unread = data.tradesFailed === true ? note(NO_TRADES_TITLE, NO_TRADES_TEXT) : '';
  if (found === 'checking') return html`${unread}${quiet('Checking the best candidates', 'Each is held against its own last week. This takes a few seconds.')}`;
  if (found === 'none') return html`${unread}${quiet('No trade passes the checks right now', html`${reason} Waiting costs nothing: GearScape goes on looking by itself, further down the list every few minutes.`)}${progress(data.best, listed)}${avoided(data.best)}`;
  if (found === 'unavailable') return html`${unread}${quiet('The best trade cannot be worked out', reason)}`;
  if (found !== 'ready') return unread;
  return html`${unread}${problem(state.tradeProblem)}<section class="card getrade-best" aria-labelledby="getrade-best-title"><div class="getrade-best-top"><h2 class="card-title" id="getrade-best-title">Best opportunity</h2>${startButton(best.id, 'Start trade')}</div>${head(best)}${details(best, data.asOf, state.now)}</section>${progress(data.best, listed)}${opportunities(data.best, goalOf(data))}${avoided(data.best)}`;
}

// The last alert about the item. A price that fell and has steadied is another thing than a flip of a few hours, and the verdict
// under it is about the flip.
const alertAbout = (data, itemId) => (data.recentAlerts ?? []).find((alert) => alert.itemId === itemId);
function alertOf(data, itemId, now) {
  const alert = alertAbout(data, itemId);
  if (alert === undefined) return '';
  const other = ['flip', 'sinking'].includes(alert.kind) ? '' : html`<p class="getrade-hint">Below, GearScape judges the item as a flip of a few hours. That is another matter than a price that fell.</p>`;
  return html`<section class="card getrade-alerts">${tradeAlert(alert, now)}${other}</section>`;
}

// The page of one item, in place of the lists: the same card, with a verdict above it. picked: what
// geTrading.item() answered, null for an item it does not know or while nothing can be said. For a character without prices
// there is no verdict and no price, and the page is where a trade in the item is written down.
export function itemPage(data, state) {
  const { picked } = data;
  if (picked === null) return emptyState('This item could not be looked up', 'Its prices have not loaded, or it cannot be traded on the Grand Exchange.');
  const { item, trade, verdict, prices } = picked;
  if (verdict === null) return html`${problem(state.tradeProblem)}<section class="card getrade-best">${head(item, true)}<p class="getrade-hint">GearScape counts no profit on your trades here.</p><div class="getrade-buttons">${startButton(item.id, 'Write down a trade in it')}</div></section>`;
  const less = trade?.reaches === false ? html`It is expected to bring less than the ${exact(goalOf(data))} gp you want from a trade. ` : '';
  const said = verdict.good
    ? html`<div class="note-box getrade-verdict is-good"><strong>This trade passes every check.</strong> ${less}See below what speaks for it and what can go wrong.</div>`
    : html`<div class="note-box getrade-verdict"><strong>Not recommended.</strong> ${verdict.text}</div>`;
  let body = '';
  if (trade !== null && trade.quantity >= 1) body = details(trade, data.asOf, state.now);
  else if (prices !== null) body = html`<p class="getrade-action">Careful prices right now: buy at <strong>${gp(prices.buy)}</strong>, sell at <strong>${gp(prices.sell)}</strong>.</p>`;
  return html`${problem(state.tradeProblem)}${alertOf(data, item.id, state.now)}<section class="card getrade-best">${head(item, true)}${said}${body}<div class="getrade-buttons">${startButton(item.id, verdict.good ? 'Start trade' : 'Record a trade in it anyway', verdict.good)}</div></section>`;
}

// What a trade in an item starts from: the plan on screen, or null where there is none that could be carried out. That of an alert
// stands on the page of its item, and counts where the item is no flip.
export function planOnScreen(data, itemId) {
  const { best, alternatives = [] } = data.best ?? {};
  const alert = alertAbout(data, itemId);
  const isOfAlert = data.picked?.item.id === itemId && data.picked.verdict?.good === false && alert?.kind === 'steady';
  const trade = isOfAlert ? alert : data.picked?.item.id === itemId ? data.picked.trade : [best, ...alternatives].find((each) => each?.id === itemId);
  return trade && trade.quantity >= 1 && trade.buy >= 1 && trade.sell >= 1 ? { buy: trade.buy, sell: trade.sell, quantity: trade.quantity } : null;
}
