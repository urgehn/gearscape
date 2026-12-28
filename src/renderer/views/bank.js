// Bank view: the gear the active account owns, what it is worth, what was paid for it, how its price moved and whether it
// was seen in use. The main process sends the finished answer (the PortfolioView of shared/portfolio/view.js, which holds
// the BankView); the parts that draw it are in components/portfolio. From top to bottom: what it is all worth, what is not
// known, what may be worth a look, what was bought and sold, the search with the order and the filters, and the gear in the sections of its slots.
// The page of one item stands in place of all that. Where the data came from is said by a chip only where it is older than
// a day, and not of the bank while a notice says it: the Sources panel of the top bar lists it always.
import '../styles/blocks.css';
import '../styles/bank.css';
import '../styles/portfolio.css';
import { formatNumber } from '../../shared/format.js';
import { emptyState } from '../components/emptyState.js';
import { staleChip } from '../components/freshnessChip.js';
import { connectPointer } from '../components/getConnected.js';
import { MARKET_FIELDS, RECORD_ACTIONS, closedMarket } from '../components/market/handlers.js';
import { lostPast, marketQuestion } from '../components/market/question.js';
import { gearList } from '../components/portfolio/card.js';
import { dealings } from '../components/portfolio/dealings.js';
import { ACCOUNT_FIELDS, GEAR_ACTIONS, GEAR_INPUTS, closedGear } from '../components/portfolio/handlers.js';
import { itemPage } from '../components/portfolio/itemPage.js';
import { limits, limitsLabel } from '../components/portfolio/limits.js';
import { filterCounts, filterLabel, filterOf, isWithoutPrices, sortOf, sortsOf } from '../components/portfolio/list.js';
import { missingPrices } from '../components/portfolio/missingPrices.js';
import { BANK_UNKNOWN_TITLE, bankUnknownText, isOldBank, notices, otherSave, recording, statusLine, summary, worthALook } from '../components/portfolio/overview.js';
import { pastGear } from '../components/portfolio/past.js';
import { smokeGear } from '../components/portfolio/smoke.js';
import { labelOf, problemText } from '../components/portfolio/words.js';
import { otherSaveText } from '../components/otherSave.js';
import { unlockNudge } from '../components/unlockNudge.js';
import { html } from '../html.js';

// Storage is the seed vault, the looting bag and the other small containers the exporter reads.
const CONTAINER_LABELS = { bank: 'Bank', inventory: 'Inventory', equipment: 'Worn gear', storage: 'Storage' };
const NO_ACCOUNT_TEXT = 'The gear of an account is listed here once an account is connected.';
const UNLOCK_TEXT = 'Everything above works without it. It adds how prices moved over 30 days, a price chart for each item, your purchases from My Trades, which bosses need your gear, what may be worth selling, and alerts.';

const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

// The item that is open. One that was opened or closed since the page was asked for is not on it.
const openItem = (view, state) => (isRecord(view?.item) && view.item.key === state.gear ? view.item : null);

// The search and the order of the gear on one line, and under it the filters. Each position has an id, so the keyboard focus
// is found again after the view was shown anew.
function controls(view, state) {
  const [sort, filter, counts] = [sortOf(view, state), filterOf(view, state), filterCounts(view)];
  const orders = sortsOf(view).map(([name, label]) =>
    html`<button type="button" class="setup-seg filter-btn" id="bank-sort-${name}" data-action="bank-sort" data-sort="${name}" aria-pressed="${name === sort ? 'true' : 'false'}">${label}</button>`);
  // A single order is none to choose.
  const order = orders.length === 1 ? '' : html`<div class="boss-sort" role="group" aria-label="Order of the gear"><span class="boss-sort-label">Sort</span><div class="boss-sort-track">${orders}</div></div>`;
  const filters = Object.entries(counts).map(([name, count]) =>
    html`<button type="button" class="setup-seg filter-btn" id="gear-filter-${name}" data-action="gear-filter" data-filter="${name}" aria-pressed="${name === filter ? 'true' : 'false'}">${filterLabel(name, view)}${count === null ? '' : html` <span class="gear-count">${formatNumber(count)}</span>`}</button>`);
  return html`<div class="bank-bar"><input type="search" class="input-full" data-input="filter" placeholder="Search gear by name"
        aria-label="Search gear by name" autocomplete="off" spellcheck="false" value="${typeof state.filter === 'string' ? state.filter : ''}">${order}</div><div class="gear-filters" role="group" aria-label="Which gear is shown">${filters}<button type="button" class="link gear-to-limits" id="gear-to-limits" data-action="gear-limits">${limitsLabel(view)}</button></div>`;
}

// What was asked for and is about no item of this account: another one is open by now.
const pageProblem = ({ gearProblem }) => (gearProblem?.field === 'page' ? html`<div class="note-box" role="alert">${problemText(gearProblem.code)}</div>` : '');

// Nothing is known about what the account owns: there is nothing to list or to add up. While that is so because nobody can tell whose
// save RuneLite shows, no look at the bank would change it, and what does is asked.
function nothingKnown(view, state) {
  const unknown = otherSaveText(view.watch?.otherSave) === '' ? emptyState(BANK_UNKNOWN_TITLE, bankUnknownText(view)) : '';
  const asked = [unknown === '' ? marketQuestion(view.noPrices, state) : '', otherSave(view, state)].filter((part) => part !== '');
  return asked.length === 0 ? unknown : html`<div class="stack">${asked}${unknown}</div>`;
}

function page(view, state) {
  // A container whose data is older than a day says so; the Sources panel says it of all. Of a bank that is older still there is
  // a notice.
  const chips = view.bank.sources
    .filter((source) => source.section !== 'bank' || !isOldBank(source, state.now))
    .map((source) => staleChip({ label: labelOf(CONTAINER_LABELS, source.section), source: source.source, at: source.at }, state.now))
    .filter((chip) => chip !== '');
  return html`<div class="stack">
      ${pageProblem(state)}${marketQuestion(view.noPrices, state)}${view.ironman ? '' : lostPast(view.marketView, view)}${summary(view, state.now)}
      ${chips.length === 0 ? '' : html`<div class="chip-row">${chips}</div>`}
      ${notices(view, state.now)}${statusLine(view)}${recording(view, state)}
      ${worthALook(view)}${dealings(view, state)}
      <div class="gear-controls">${controls(view, state)}</div>
      ${missingPrices(view, state)}
      <div class="stack" id="bank-slots">${gearList(view, state)}</div>
      ${view.premium || view.ironman || view.bank.dataAt === null || isWithoutPrices(view) ? '' : unlockNudge('Gear Portfolio', UNLOCK_TEXT)}
      ${pastGear(view, state)}${limits(view, state)}
    </div>`;
}

export default {
  id: 'bank',
  title: 'Bank',
  // The gear list is built from the wiki datasets, so it changes when they arrive. What takes longer than the list itself,
  // the prices of 30 days ago and which bosses need the gear, comes in after it.
  reloadOn: ['data-status', 'portfolio-checked'],

  // What its entry of the navigation leads to, and an alert that was clicked: the list, with no item open.
  home: () => ({ ...closedGear(), ...closedMarket() }),

  // The item that is open, with the way back.
  crumb(view, state) {
    const item = openItem(view, state);
    return item === null ? null : { label: item.name, back: 'gear-back' };
  },

  // Resolves to the PortfolioView, with `item` while one is open, or to null while no account is active. An item that closes here, and
  // not by the way back, leaves the list to be read from its top (fromTop, which renderer/index.js takes).
  async load(api, state) {
    const view = await api.portfolio.get();
    const accountId = view?.accountId ?? null;
    // The first load has no account to compare with, and may come with something to open.
    if (state.accountId !== undefined && state.accountId !== accountId) {
      if (state.gear !== undefined) state.fromTop = true;
      for (const field of [...ACCOUNT_FIELDS, ...MARKET_FIELDS]) delete state[field];
    }
    state.accountId = accountId;
    const { gear } = state;
    if (!isRecord(view) || gear === undefined) return view;
    const item = await api.portfolio.item({ key: gear });
    if (isRecord(item) && item.accountId === accountId) {
      // The chart it opens with, for 'gear-open' to load.
      if (state.gear === gear && item.chart !== null && state.gearChart?.key !== gear) state.gearChart = { key: gear, id: item.chart.itemId, lookback: item.chart.lookback };
      return { ...view, item };
    }
    // Neither there nor in the records any more. One that was opened meanwhile was not asked for.
    if (state.gear === gear) {
      delete state.gear;
      state.fromTop = true;
    }
    return view;
  },

  // state: { now, accountId?, filter?, sort?, gearFilter?, gear?: key of the open item, gearFrom?, gearChart?, gearDrafts?, gearProblem?,
  //          priceDraft?, priceSkipped?, limitDraft?, limitProblems? }, as handlers.js of components/portfolio keeps it, the fields of
  //          components/market/handlers.js, and fromTop? of load()
  render(view, state) {
    if (!view) return connectPointer(NO_ACCOUNT_TEXT);
    const item = openItem(view, state);
    if (item !== null) return html`${pageProblem(state)}${itemPage(view, item, state)}`;
    if (view.bank.sources.length === 0) return nothingKnown(view, state);
    return page(view, state);
  },

  actions: { ...GEAR_ACTIONS, ...RECORD_ACTIONS },
  inputs: GEAR_INPUTS,

  // A smoke run writes a purchase down and takes it back (components/portfolio/smoke.js). An account whose bank is known is
  // that of a seeded profile, which has gear without a price.
  async smoke(getContext) {
    if ((getContext().data?.bank.sources ?? []).length > 0) await smokeGear(getContext, (what) => console.error(`The smoke steps of Bank failed: ${what}`));
  },
};
