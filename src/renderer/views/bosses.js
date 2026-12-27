// Bosses view: every boss of the hiscores with whether the active account is ready for it and
// why, and, for one boss at a time, its setup. The main process sends the finished view models
// (a BossListView and a SetupView); this file lays them out, searches, filters and orders the
// list (see bossSearch.js) and keeps which boss is open. Every sentence about the account is a
// reason of the catalogue; what the view writes itself are headings, labels of controls and
// notices about the app's own data.
import '../styles/blocks.css';
import '../styles/bosses.css';
import '../styles/boss-tools.css';
import { LADDER_TIERS } from '../../shared/bosses/ladder.js';
import { formatNumber } from '../../shared/format.js';
import { TASTE_BOSSES, isTasteBoss } from '../../shared/licensing/freeTier.js';
import { effectiveFavourites, toggleFavourite } from '../../shared/playstyle/favourites.js';
import { GEAR_SLOTS } from '../../shared/setup/gearCell.js';
import { reason } from '../../shared/setup/reasons.js';
import { SKILLS } from '../../shared/skills.js';
import { tierBadge } from '../components/badges.js';
import { bossFocusButton } from '../components/goalPanel.js';
import { bossPortrait } from '../components/bossPortrait.js';
import { emptyState } from '../components/emptyState.js';
import { connectPointer } from '../components/getConnected.js';
import { copySetup } from '../components/copySetup.js';
import { fold, foldOpen, foldToggle, openFolds, setFold } from '../components/fold.js';
import { MARKET_FIELDS, QUESTION_ACTIONS, closedMarket } from '../components/market/handlers.js';
import { ratesQuestion } from '../components/market/question.js';
import { staleChip } from '../components/freshnessChip.js';
import { drawnPlaces, gettingThere, smokeNoWay, smokeSeesWay, travelActions } from '../components/gettingThere.js';
import { bossFacts, bossTile, favoriteStar, whyOf } from '../components/bossRow.js';
import { quietReasonLine, quietReasonList, reasonLine, reasonList, reasonText } from '../components/reasonLine.js';
import { SETUP_MODES, fullListOf, setupPanel, smokeSeesRisk, toggleFullList, toggleRiskMode, wikiPageUrl } from '../components/setupPanel.js';
import { unlockNudge } from '../components/unlockNudge.js';
import { datasetLabel } from '../datasetLabels.js';
import { html } from '../html.js';
import { BOSS_SORTS, FULL_STATES, bossSortOf, groupRows, searchRows, sortRows } from './bossSearch.js';

// The orders of the list as the switch names them.
const SORT_LABELS = { name: 'A-Z', tier: 'Difficulty', state: 'Readiness' };
const SEARCH_LABEL = 'Search bosses by name';
// The selector that finds the search box in the page.
const SEARCH_BOX = '[data-input="boss-search"]';

// The four states in the order of the filter: [state, how it is worded, the class of its badge].
const STATES = [
  ['ready', 'Ready', 'badge-green'],
  ['caution', 'Caution', 'badge-orange'],
  ['locked', 'Locked', 'badge-red'],
  ['unknown', 'Not known', 'badge-muted'],
];
const FILTERS_LABEL = 'Filters';
// Written out in full: the stylesheet check looks for each class name in the source.
const LEVEL_CLASSES = { met: 'brs-item met', short: 'brs-item unmet', unknown: 'brs-item' };
const SKILL_NAMES = new Map(SKILLS.map(({ key, name }) => [key, name]));

// What load() ties to the account the list came back for. The filter is not account data.
// travelOpen: the places of the open boss whose other ways are shown (Getting there). asked: the
// setup of a boss another view opened it on (openBossPatch). The last ones are of the question where the character plays.
const ACCOUNT_FIELDS = ['open', 'onTask', 'expanded', 'inventoryTab', 'travelOpen', 'asked', ...MARKET_FIELDS];
// The kill count and the Combat Achievements stand on lines of their own, so a row does not
// say them a second time among its positives.
const SAID_ABOVE = ['EXPERIENCE', 'CA_PROGRESS'];
// Without one of these two the main process builds no setup, whatever the wiki has.
const SETUP_SOURCES = ['gear-tables', 'equipment'];

const NO_ACCOUNT_TEXT = 'The bosses an account is ready for are listed here once an account is connected.';
// The four lists of a boss, as a player reads them: [the field of the row, the heading].
const GROUPS = [['blockers', 'Missing'], ['unknowns', 'Unknown'], ['cautions', 'Watch out']];
const POSITIVES_TITLE = 'In your favour';
const NO_GEAR_TABLE = 'The wiki has no gear table for this boss.';
const SETUP_FAILED = 'The setup of this boss could not be shown because of an error in GearScape. The rest of the page is not affected.';

const listOf = (value) => (Array.isArray(value) ? value : []);
const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isText = (value) => typeof value === 'string' && value !== '';
// Two reasons that say the same: the same code with the same parameters.
const sameReason = (a, b) => a === b || JSON.stringify([a.code, a.params]) === JSON.stringify([b.code, b.params]);
const isDigits = (value) => typeof value === 'string' && /^\d+$/.test(value);

// A filter as the view keeps it: { state, tier, noKills, favorite }, with '' for "All". A value
// that none of the options has is no filter, which is also what the select then shows.
function filterOf(filter) {
  const given = isRecord(filter) ? filter : {};
  return {
    state: STATES.some(([state]) => state === given.state) ? given.state : '',
    tier: LADDER_TIERS.includes(given.tier) ? given.tier : '',
    noKills: given.noKills === true,
    favorite: given.favorite === true,
  };
}

const hasKills = (row) => Number.isFinite(row?.experience?.kc) && row.experience.kc > 0;

// The boss keys the player starred, as a set, from what load() read off the settings.
const favoritesOf = (data) => new Set(listOf(data?.favorites));

// What is typed into the search box, as the view state keeps it. It is no setting and belongs
// to no account: it lives for the session.
const queryOf = (state) => (typeof state.query === 'string' ? state.query : '');

// rows: the rows of a BossListView. filter: { state?, tier?, noKills?, favorite? }. favorites: the
// set of starred boss keys, needed only when the Favorites filter is on.
// → the rows the filters leave, in the order given, as a new list. "No kills recorded" keeps a
// row whose kill count is 0 and one whose count is not known.
export function filterRows(rows, filter, favorites = new Set()) {
  const { state, tier, noKills, favorite } = filterOf(filter);
  return listOf(rows).filter(
    (row) =>
      (state === '' || row?.state === state) &&
      (tier === '' || row?.tier === tier) &&
      (!noKills || !hasKills(row)) &&
      (!favorite || favorites.has(row?.key)),
  );
}

// The id of the card of the setup on the page of a boss. A view that opens a boss for its setup (the
// Upgrades page) puts the keyboard focus there, which brings the card into sight below the head.
export const BOSS_SETUP_ID = 'boss-setup';

// accountId: the account of the list a boss was chosen from; key: that boss. variantId: the setup to
// open it on, where the navigation names one (the Upgrades page: the table where an item would be
// worn), else null for the one the account chose. slot: a slot of that setup to open (the Upgrades
// page: the slot of the item), else null. → the patch a navigation to this view merges into
// its state to open the boss (renderer/index.js, navigate). It names the account, so that load()
// keeps the boss open when the list it gets is that account's and drops it when another one has
// become active since; and it holds every field load() ties to an account, so that nothing of
// another account or of the boss that was open before is kept: no switch, no row expanded but the
// slot it names, no inventory tab, no setup asked for before.
export function openBossPatch(accountId, key, variantId = null, slot = null) {
  const asked = isText(variantId) ? { boss: key, variantId } : undefined;
  const expanded = GEAR_SLOTS.includes(slot) ? { [slot]: true } : undefined;
  return { ...Object.fromEntries(ACCOUNT_FIELDS.map((field) => [field, undefined])), accountId, open: key, asked, expanded };
}

// accountId: the account of the list the Dashboard showed. → the patch a navigation to this view
// merges into its state to show the list filtered to the bosses that are ready ("All N ready" of
// the Dashboard): no boss open, nothing of a boss that was open kept, no search, and the state as
// the one filter.
export function readyListPatch(accountId) {
  return { ...Object.fromEntries(ACCOUNT_FIELDS.map((field) => [field, undefined])), accountId, query: '', filter: { state: 'ready', tier: '', noKills: false } };
}

// The row of the list a boss key names, null when it names none.
function rowOf(list, key) {
  if (!isText(key)) return null;
  return listOf(list?.rows).find((row) => isRecord(row) && row.key === key) ?? null;
}

// Whether the switch "I am on a Slayer task for this boss" is on for one boss. The view state
// keeps the switches as a map by boss key, so that the switch of one boss says nothing about
// the next one that is opened.
function onTaskFor(state, key) {
  const { onTask } = state;
  return isRecord(onTask) && isText(key) && Object.hasOwn(onTask, key) && onTask[key] === true;
}

// state: the view state. → the state of the setup panel: { now, expanded, inventoryTab, onTask,
// details, folds, bring }. The view state itself is never handed to the panel: its `onTask` is a
// map, and a map would read as "on" for every boss. `details`: the setup is shown as the full
// list of its slot rows, not as the wiki draws it, and `folds` the folds that are open: choices
// the state shares with every view that shows a setup (fullListOf of setupPanel.js, fold.js).
// `bring`: what the boss asks the player to bring is headed "Bring", as there is no task.
export function panelState(state) {
  return {
    now: state.now,
    expanded: state.expanded,
    inventoryTab: state.inventoryTab,
    onTask: onTaskFor(state, state.open),
    details: fullListOf(state),
    folds: openFolds(state),
    bring: true,
  };
}

// Whether what is behind the "more" control of a row of the list is shown. The view state keeps
// the rows that are open as a map by boss key; it lives for the session and belongs to no account.
function moreOpen(state, key) {
  const { more } = state;
  return isRecord(more) && isText(key) && Object.hasOwn(more, key) && more[key] === true;
}

// A state that is none of the four is not known.
export function stateBadge(state) {
  const [, label, className] = STATES.find(([known]) => known === state) ?? STATES.find(([known]) => known === 'unknown');
  return html`<span class="badge ${className}">${label}</span>`;
}

// The account's Slayer task is a task for the boss (BossRow.onTask, amendment 11.4). Only a
// task that is known to count is marked: 'unknown' is not yes.
const onTaskBadge = (row) => (row.onTask === true ? html`<span class="badge badge-gold">On task</span>` : '');

// Where the boss is fought, where that is the Wilderness (BossRow.wilderness, the Wilderness plan's
// D16): in it, or reached through it (the King Black Dragon). A quiet tag beside the tier, and no
// figure: the list is built without prices, and a figure without its notes would mislead. What a
// setup there risks is said on the setup. A zone the view does not know is no tag.
const WILDERNESS_ZONES = { in: 'Wilderness', approach: 'Through the Wilderness' };
const wildernessBadge = (row) => {
  const zone = row.wilderness?.zone;
  return typeof zone === 'string' && Object.hasOwn(WILDERNESS_ZONES, zone) ? html`<span class="badge badge-muted">${WILDERNESS_ZONES[zone]}</span>` : '';
};

const pressed = (yes) => (yes ? 'true' : 'false');

function wikiButton(title) {
  const url = wikiPageUrl(title);
  return url === null ? '' : html`<button type="button" class="btn btn-sm" data-action="open-external" data-url="${url}">Wiki</button>`;
}

// What the app says about its own data above the list and above a boss: which wiki datasets
// have not arrived, and how many rows of the boss table could not be built. The Dashboard says
// the same above its ready bosses.
export function listNotices(list) {
  const missing = listOf(list.missing).map(datasetLabel).join(', ');
  const errors = Number.isInteger(list.errors) && list.errors > 0 ? list.errors : 0;
  return html`${
    missing === ''
      ? ''
      : html`<div class="note-box">Some wiki data is not downloaded yet: ${missing}. Rows may be incomplete. Check the connection, then use Update wiki data under Settings.</div>`
  }${
    errors === 0
      ? ''
      : html`<div class="note-box">${errors === 1 ? '1 boss' : `${formatNumber(errors)} bosses`} could not be shown because of an error in GearScape. The other rows are not affected.</div>`
  }`;
}

// Where the bank the rows are judged by came from, and how old it is, where it is older than a
// day: the Sources panel of the top bar says it always. Nothing for a bank that was never
// synced: the rows say that themselves.
function bankChip(bank, now) {
  if (bank?.known !== true) return '';
  const chip = staleChip({ label: 'Bank', source: bank.source, at: bank.at }, now);
  return chip === '' ? '' : html`<div class="chip-row">${chip}</div>`;
}

// The line CA_PROGRESS of a boss. The main process sends the two counts and puts the line among
// the positives once a task is done; the view shows it whenever the counts are known
// (amendment 13.6), so it is made from the counts here.
function caReason(ca) {
  if (!isRecord(ca) || !Number.isInteger(ca.done) || !Number.isInteger(ca.total)) return null;
  return reason('CA_PROGRESS', { done: ca.done, total: ca.total });
}

// The lines about the boss itself: the kill count, the Combat Achievements done there, and the
// rate of the wiki's money making guide with the way to that guide. line: how a sentence is
// drawn (reasonLine on the page of the boss, quietReasonLine in the list). link: whether the
// rate is followed by the way to the guide; the page of the boss has its button "Guide" in the
// head. Nothing where none of the three is known.
function bossLines(row, now, line = reasonLine, link = true) {
  const guide = isRecord(row.guide) ? row.guide : null;
  const rate = guide === null ? '' : line(guide.reason, now);
  const url = guide === null || !link ? null : wikiPageUrl(guide.page);
  const kills = line(row.experience?.reason, now);
  const ca = line(caReason(row.experience?.ca), now);
  if (kills === '' && ca === '' && rate === '') return '';
  return html`<div class="boss-lines">${kills}${ca}${
    rate === ''
      ? ''
      : html`<div class="boss-guide">${rate}${
          url === null ? '' : html`<button type="button" class="link" data-action="open-external" data-url="${url}">Wiki guide</button>`
        }</div>`
  }</div>`;
}

const positivesOf = (row) => listOf(row.positives).filter((entry) => !SAID_ABOVE.includes(entry?.code));

function level(item) {
  const className = Object.hasOwn(LEVEL_CLASSES, item.status) ? LEVEL_CLASSES[item.status] : LEVEL_CLASSES.unknown;
  // A level that is not known is shown as a dash, never as 0.
  // The skill and the level the wiki recommends; the level of the account stands behind it.
  return html`<span class="${className}">${SKILL_NAMES.get(item.skill) ?? item.skill} <strong>${formatNumber(item.recommended)}</strong> <span class="brs-has">(${formatNumber(item.have)})</span></span>`;
}

// What stands between two levels that go together, and between two alternatives.
const AND = html`<span class="boss-and">+</span>`;
const OR = html`<span class="boss-or">or</span>`;
const joined = (items, sign) => items.flatMap((entry, i) => (i === 0 ? [entry] : [sign, entry]));

// The levels the wiki's ladder recommends, next to those of the account. Every block is
// recommended; inside a block one alternative is enough, and an alternative is all of its
// levels together: "Attack + Strength or Magic".
function levels(soft) {
  const items = listOf(soft).filter(isRecord);
  if (items.length === 0) return '';
  const blocks = [...Map.groupBy(items, (item) => item.block).values()].map((block) => [...Map.groupBy(block, (item) => item.alt).values()]);
  return html`<div class="boss-rec-stats"><span class="boss-levels-title">Recommended levels (yours in brackets)</span>${blocks.map(
    (alternatives) =>
      html`<span class="boss-block">${joined(alternatives.map((alternative) => html`<span class="boss-alt">${joined(alternative.map(level), AND)}</span>`), OR)}</span>`,
  )}</div>`;
}

// The tags of a boss: the tier where the ladder lists it, where it is fought where that is the
// Wilderness, and "On task" where the account's Slayer task is a task for it.
const bossTags = (row) => html`<span class="boss-tags">${tierBadge(row.tier)}${wildernessBadge(row)}${onTaskBadge(row)}</span>`;

// A "Free guide" badge on one of the five taste bosses, shown only while the account is not
// unlocked, so a buyer never sees it. It tells a new user which bosses they can open in full
// before they meet the paywall, so the paid line is understood before it is hit.
const freeBadge = (row, unlocked) => (unlocked === true || !isTasteBoss(row.key) ? '' : html`<span class="badge badge-free">Free guide</span>`);

// The names of the taste bosses the account can open in full, in the panel's order and without
// the one named by exceptKey, as a sentence for the unlock nudge; empty when the list holds none.
function freeBossHint(list, exceptKey) {
  const names = new Map(listOf(list?.rows).filter(isRecord).map((r) => [r.key, r.name]));
  const free = [...TASTE_BOSSES].filter((key) => key !== exceptKey && names.has(key)).map((key) => names.get(key));
  if (free.length === 0) return '';
  const joined = free.length === 1 ? free[0] : `${free.slice(0, -1).join(', ')} and ${free[free.length - 1]}`;
  return `Try the full guide free on ${joined}.`;
}

// The badges of a row: its state, its tags, and, while not unlocked, a "Free guide" mark on a
// taste boss. The tags share one column of the list and wrap there (boss-rows.css), so a badge
// never pushes the row onto a second grid line.
const rowBadges = (row, unlocked) => html`${stateBadge(row.state)}${bossTags(row)}${freeBadge(row, unlocked)}`;

// What is behind the "more" control of a row: the kill count, the Combat Achievements and the
// guide's rate, every reason of the four lists, and the recommended levels. A row that is ready
// or needs care puts what speaks for the boss first; any other what stops the account, then
// what is not known, as the line under its name does. Each sentence once: what the line under
// the name says already (whyOf) is not said again.
function rowMore(row, now) {
  const said = [...whyOf(row)];
  const fresh = (reasons) => listOf(reasons).filter(isRecord).filter((entry) => {
    if (said.some((other) => sameReason(other, entry))) return false;
    said.push(entry);
    return true;
  });
  const order = FULL_STATES.includes(row.state)
    ? [positivesOf(row), row.cautions, row.unknowns, row.blockers]
    : [row.blockers, row.unknowns, row.cautions, positivesOf(row)];
  return html`${bossLines(row, now, quietReasonLine)}${order.map((reasons) => quietReasonList(fresh(reasons), now))}${levels(row.soft)}`;
}

// One tile of the grid of the list (components/bossRow.js). Its name opens the boss, and the tile
// is that button's area: the lists in full are read there, the setup where the wiki has a gear
// table, and the way to the wiki. A tile that is ready or needs care keeps the surface of a card,
// so those tiles stand out of the grid. A state that is none of the four is not known.
function listRow(row, state, favorites, unlocked) {
  const open = moreOpen(state, row.key);
  return bossTile(row, {
    now: state.now,
    open,
    full: FULL_STATES.includes(row.state),
    favorite: favorites.has(row.key),
    badges: rowBadges(row, unlocked),
    body: open ? rowMore(row, state.now) : '',
  });
}

// What the list shows in place of rows when the search and the filters leave none. A search
// that finds nothing comes with the way to take it back.
function noMatch(typed, filter) {
  if (typed === '') {
    // The Favorites filter on and nothing starred: say so, and the way back to every boss.
    if (filter.favorite) {
      return emptyState(
        'No favorites yet',
        'Star a boss to keep it here.',
        html`<button type="button" class="btn" data-action="boss-fav-filter">Show all bosses</button>`,
      );
    }
    return emptyState('No boss matches', 'No boss of the list matches the filters above.');
  }
  const filtered = filter.state !== '' || filter.tier !== '' || filter.noKills || filter.favorite;
  return emptyState(
    'No boss matches',
    filtered ? `Nothing was found for "${typed}" with the filters above.` : `Nothing was found for "${typed}".`,
    html`<button type="button" class="btn" data-action="boss-search-clear">Clear search</button>`,
  );
}

// The inside of the list: how many rows the search and the filters leave, then those rows in
// the order chosen, under a search those first that a word of the search begins. This is the
// part a search or a filter replaces. sort: one of BOSS_SORTS.
function bossRows(list, state, sort, favorites = new Set(), unlocked = false) {
  const all = listOf(list.rows).filter(isRecord);
  if (all.length === 0) return emptyState('No bosses', 'The list of bosses is empty.');
  const typed = queryOf(state).trim();
  const shown = sortRows(searchRows(filterRows(all, state.filter, favorites), typed), sort, typed);
  return html`<div class="boss-count" role="status">${formatNumber(shown.length)} of ${formatNumber(all.length)}</div>${
    shown.length === 0
      ? noMatch(typed, filterOf(state.filter))
      : groupRows(shown, sort).map(
          (group) =>
            // The class is that of the heading "Not yet", which was the only one for a while.
            html`${group.heading === null ? '' : html`<h3 class="boss-not-yet">${group.heading}</h3>`}<div class="boss-grid">${group.rows.map((row) => listRow(row, state, favorites, unlocked))}</div>`,
        )
  }`;
}

// The search box. It stands in an element of its own, so that "Clear search" can write it anew.
function searchBox(state) {
  return html`<input type="search" class="input-full" data-input="boss-search" placeholder="${SEARCH_LABEL}" aria-label="${SEARCH_LABEL}" autocomplete="off" spellcheck="false" value="${queryOf(state)}">`;
}

// The switch between the orders of the list: its label, and the track its three positions
// stand in. The pressed one is the one in effect. Each button has an id, so the keyboard focus
// is found again after the list was loaded in its new order.
function sortSwitch(sort) {
  return html`<div class="boss-sort" role="group" aria-label="Order of the list"><span class="boss-sort-label">Sort</span><div class="boss-sort-track">${BOSS_SORTS.map(
    (name) =>
      html`<button type="button" class="setup-seg" id="boss-sort-${name}" data-action="boss-sort" data-sort="${name}" aria-pressed="${
        name === sort ? 'true' : 'false'
      }">${SORT_LABELS[name]}</button>`,
  )}</div></div>`;
}

function filterSelect(input, label, chosen, entries) {
  return html`<label class="boss-filter">${label}<select class="input-full input-inline" data-input="${input}"><option value=""${
    chosen === '' ? html` selected` : ''
  }>All</option>${entries.map(([value, text]) => html`<option value="${value}"${value === chosen ? html` selected` : ''}>${text}</option>`)}</select></label>`;
}

// The state as a filter: "All" and one position per state, the one in effect pressed; a state
// pressed again is no filter either. "All" says in sight that the list is not filtered by state,
// and is the way back from "All N ready" of the Dashboard. Each has an id, so the keyboard focus is
// found again after the positions were written anew. It stands in an element of its own, which a
// change of the filter writes anew.
const ALL_STATES = 'All';
function stateChips(filter) {
  return [['', ALL_STATES], ...STATES].map(
    ([state, label]) =>
      html`<button type="button" class="setup-seg" id="boss-state-${state === '' ? 'all' : state}" data-action="boss-state" data-state="${state}" aria-pressed="${pressed(filter.state === state)}">${label}</button>`,
  );
}

// The Favorites filter as a chip beside the states. On, it keeps only the starred bosses; pressed
// again, it is no filter. It stands apart from the states (which pick one of five and clear one
// another) because it combines with them, and with the search and the order. It carries the star a
// row does, gold and filled once the filter is on. It has an id, so the keyboard focus is found
// again after it was written anew.
function favSeg(filter) {
  return html`<button type="button" class="setup-seg boss-fav-seg${filter.favorite ? ' boss-fav-seg-on' : ''}" id="boss-fav-seg" data-action="boss-fav-filter" aria-pressed="${pressed(filter.favorite)}"><span class="boss-fav-seg-star" aria-hidden="true"></span>Favorites</button>`;
}

// How many of the filters behind "Filters" are set: " (1)", or nothing. The starred bosses are a
// chip in the bar, not one of these, so they are not counted here.
const filterCount = (filter) => {
  const set = (filter.tier !== '' ? 1 : 0) + (filter.noKills ? 1 : 0);
  return set === 0 ? '' : ` (${set})`;
};

// The filters a player sets less often, behind one control that counts those that are set: the
// difficulty and the bosses without a kill. (The starred bosses have their own chip in the bar.)
// The control stands at the end of the bar; opened, the filters are a line of the bar of their own,
// under it, in the page and over nothing: a panel over the list that opened beside a control at the
// end of the bar ran out of a narrow window, and stayed open over the rows. → { toggle, line };
// line is nothing while closed.
function moreFilters(filter, open) {
  return {
    toggle: foldToggle('filters', html`${FILTERS_LABEL}<span class="boss-filter-count" id="boss-filter-count">${filterCount(filter)}</span>`, open, 'boss-filters-toggle'),
    line: open
      ? html`<div class="boss-filter-line" role="group" aria-label="${FILTERS_LABEL}">${filterSelect('boss-tier', 'Difficulty', filter.tier, LADDER_TIERS.map((tier) => [tier, tier]))}<label class="boss-filter"><input type="checkbox" data-input="boss-no-kills"${
          filter.noKills ? html` checked` : ''
        }> No kills recorded</label></div>`
      : '',
  };
}

// The list with what stands above it. The search, the state, the order and the control of the
// other filters are one bar (boss-bar) that stays in sight while the rows scroll under it; the
// other filters, while they are open, are its second line.
function listView(list, state, sort, favorites, unlocked) {
  const filter = filterOf(state.filter);
  const more = moreFilters(filter, foldOpen(state, 'filters'));
  return html`<div class="stack">
    ${listNotices(list)}
    ${ratesQuestion(list.noPrices, state)}
    ${bankChip(list.bank, state.now)}
    <div class="boss-bar">
      <div class="boss-search" id="boss-search">${searchBox(state)}</div>
      <div class="boss-states" id="boss-states" role="group" aria-label="State">${stateChips(filter)}</div>
      <div class="boss-fav-filter" id="boss-fav-filter">${favSeg(filter)}</div>
      ${sortSwitch(sort)}
      ${more.toggle}
      ${more.line}
    </div>
    <div class="boss-list" id="boss-list">${bossRows(list, state, sort, favorites, unlocked)}</div>
  </div>`;
}

// One of the lists of a boss under its heading, in full; nothing for a list without a sentence:
// a heading over "None" said nothing a player looks for.
function reasonGroup(title, reasons, now) {
  const lines = reasonList(reasons, now);
  return lines === '' ? '' : html`<div class="boss-group"><div class="boss-group-title">${title}</div>${lines}</div>`;
}

// What speaks for the boss. For a boss that is ready it is folded to one line that opens: the
// state says it already. open: whether that fold is open.
function positivesGroup(row, now, open) {
  const lines = reasonList(positivesOf(row), now);
  if (lines === '') return '';
  if (row.state !== 'ready') return html`<div class="boss-group"><div class="boss-group-title">${POSITIVES_TITLE}</div>${lines}</div>`;
  return fold('positives', `${POSITIVES_TITLE} (${positivesOf(row).length})`, open, lines, 'boss-group boss-positives');
}

// What is known of the boss in full (the kill count, the Combat Achievements done there and the
// guide's rate, whose figures the head shows), the lists of a boss that hold something (what is
// missing, what is not known, what to watch out for, what is in the account's favour), and the
// levels the wiki's ladder recommends as chips. Nothing for a boss of which nothing is said.
function readinessCard(row, state) {
  const { now } = state;
  const parts = [
    bossLines(row, now, reasonLine, false),
    ...GROUPS.map(([field, title]) => reasonGroup(title, row[field], now)),
    positivesGroup(row, now, foldOpen(state, 'positives')),
  ].filter((part) => part !== '');
  return parts.length === 0 ? '' : html`<section class="card boss-readiness">${parts}</section>`;
}

// The banner above the page of a boss: the requirements state as one line (locked, caution or
// ready). It is the state of the row; the paywall nudge below is a different thing. A boss whose
// state is not known has none. The sentence is the reason of the state, where the row has one.
const BANNERS = {
  locked: ['Not unlocked yet', 'M12 2a5 5 0 0 0-5 5v3H6a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V11a1 1 0 0 0-1-1h-1V7a5 5 0 0 0-5-5zm-3 8V7a3 3 0 0 1 6 0v3H9z'],
  caution: ['Ready, with care', 'M12 2 1 21h22L12 2zm1 15h-2v-2h2v2zm0-4h-2V9h2v4z'],
  ready: ['You meet the requirements', 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm-2 15-5-5 1.4-1.4L10 14.2l7.6-7.6L19 8l-9 9z'],
};

function unlockBanner(row, now) {
  const banner = Object.hasOwn(BANNERS, row.state) ? BANNERS[row.state] : null;
  if (banner === null) return '';
  const said = isRecord(row.stateReason) ? reasonText(row.stateReason, now) : '';
  return html`<div class="unlock-banner ${row.state}"><svg class="ub-icon" viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false"><path d="${banner[1]}" fill="currentColor"/></svg><div class="ub-body"><span class="ub-title">${banner[0]}</span>${said === '' ? '' : html`<span class="ub-req">${said}</span>`}</div></div>`;
}

const DANGERS = ['high', 'medium', 'low'];

// What the row says of the fights of the boss, where the catalogue holds it: mechanics (each a
// name, a sentence and a danger) and common mistakes (sentences). The catalogue has neither today,
// so nothing is drawn; nothing is made up here.
function mechanicsCard(row) {
  const mechanics = listOf(row.mechanics).filter((entry) => isRecord(entry) && isText(entry.name));
  const mistakes = listOf(row.mistakes).filter(isText);
  if (mechanics.length === 0 && mistakes.length === 0) return '';
  const items = mechanics.length === 0 ? '' : html`<div class="mechanics-list">${mechanics.map(
    (entry) => html`<div class="mechanic-item mech-danger ${DANGERS.includes(entry.danger) ? entry.danger : 'low'}"><span class="mech-name">${entry.name}</span>${isText(entry.text) ? html`<span class="mech-desc">${entry.text}</span>` : ''}</div>`,
  )}</div>`;
  const slips = mistakes.length === 0 ? '' : html`<div class="mistake-list">${mistakes.map((text) => html`<div class="mistake-item">${text}</div>`)}</div>`;
  return html`<section class="card boss-mechanics">${items}${slips}</section>`;
}

// What stands in the place of the setup of the open boss: the panel, the line that the wiki
// has no gear table, the line that the setup could not be built, or nothing while the setup
// that arrived is not this boss's.
function setupOf(row, data, state) {
  const { list, setup } = data;
  // The answer for another account, or for the boss that was open a moment ago, is not shown.
  const mine = isRecord(setup) && setup.accountId === list.accountId && setup.activity?.id === row.activityId;
  // While the gear tables or the equipment data have not arrived no boss has a setup, and
  // that says nothing about the wiki. The panel then names what is missing.
  const dataMissing = listOf(list.missing).some((name) => SETUP_SOURCES.includes(name));
  if (row.hasSetup !== true && !dataMissing) return html`<div class="note-box">${NO_GEAR_TABLE}</div>`;
  if (data.setupFailed === true) return html`<div class="note-box">${SETUP_FAILED}</div>`;
  return mine ? setupPanel(setup, panelState(state)) : '';
}

// The TravelView on screen when it is the one of the open boss, built for the account of the
// list; null while another one (an answer that came late) or none is held.
function travelOf(row, data) {
  const { list, travel } = data;
  return isRecord(travel) && travel.accountId === list?.accountId && travel.subject?.id === row?.activityId ? travel : null;
}

// What the card of Getting there is handed of the view state: the places whose other ways are
// open, and the folds that are open (fold.js).
const travelState = (state) => ({ now: state.now, open: isRecord(state.travelOpen) ? state.travelOpen : {}, folds: openFolds(state) });

// Where the open boss is and the ways there (components/gettingThere.js), or the line that it
// could not be shown; nothing while no view of this boss is held.
const travelCard = (row, data, state) => gettingThere(travelOf(row, data), travelState(state), { failed: data.travelFailed === true });

// The way to the wiki's money making guide of a boss, where it has one.
function guideButton(row) {
  const url = isRecord(row.guide) ? wikiPageUrl(row.guide.page) : null;
  return url === null ? '' : html`<button type="button" class="btn btn-sm" data-action="open-external" data-url="${url}">Guide</button>`;
}

// One boss: one line with its portrait, its name, its state, its tags, what is known of it (the
// kill count, the Combat Achievements done there and the guide's rate, as figures) and the ways
// to the wiki; then a card that says what is known of it in full and the lists that hold
// something, so every sentence is read on the page and reached with the keyboard; then where it is
// and the ways there (Getting there: you travel before you fight); then its setup. The way back to
// the list is the crumb of the top bar (view.crumb).
function detail(row, data, state, favorites) {
  const { now } = state;
  const setup = setupOf(row, data, state);
  // On a locked paid boss the setup is withheld, so the gear fill (how much of the setup the bank
  // covers) is shown too, as a taste of what the account already has toward it. The full loadout
  // stays paid. An unlocked boss shows its gear on the setup below, so the header stays lean.
  const { facts } = bossFacts(row, now, data.locked === true ? ['kc', 'ca', 'gp', 'gear'] : ['kc', 'ca', 'gp'], false);
  return html`<div class="stack">
    ${listNotices(data.list)}
    ${ratesQuestion(data.list.noPrices, state)}
    ${unlockBanner(row, now)}
    <section class="card boss-title-card"><div class="boss-detail-title-row">${bossPortrait(row, 'head')}<h2 class="boss-title">${row.name}</h2>${stateBadge(row.state)}${bossTags(row)}${freeBadge(row, data.unlocked)}${facts}<span class="boss-head-actions">${favoriteStar(row, favorites.has(row.key))}${guideButton(row)}${wikiButton(row.wikiPage)}${bossFocusButton(row.key, data.focusTarget ?? null)}</span></div>${levels(row.soft)}</section>
    ${bankChip(data.list.bank, now)}
    ${readinessCard(row, state)}
    ${mechanicsCard(row)}
    ${data.locked === true ? unlockNudge('The boss helper', freeBossHint(data.list, row.key)) : travelCard(row, data, state)}
    ${data.locked === true || setup === '' ? '' : html`<section class="card" id="${BOSS_SETUP_ID}" tabindex="-1"><div class="card-header"><div class="card-title">Setup</div></div>${setup}</section>`}
  </div>`;
}

// Writes the rows anew after the search or a filter changed. Only the list is replaced, so the
// control that was used keeps the focus and, in the search box, the caret. The bar the controls
// stand in stays in sight, so the list may be scrolled far down at that moment: it is shown
// from its first row.
function patchList(ctx) {
  if (isRecord(ctx.data?.list)) ctx.patch('#boss-list', bossRows(ctx.data.list, ctx.state, bossSortOf(ctx.data.sort), favoritesOf(ctx.data), ctx.data.unlocked === true), true);
}

// A filter changed. The list is written anew, and so are the positions of the state and the
// count of the other filters, which say what is set.
function setFilter(ctx, change) {
  ctx.state.filter = filterOf({ ...filterOf(ctx.state.filter), ...change });
  if (!isRecord(ctx.data?.list)) return;
  patchList(ctx);
  ctx.patch('#boss-states', html`${stateChips(ctx.state.filter)}`);
  ctx.patch('#boss-fav-filter', favSeg(ctx.state.filter));
  ctx.patch('#boss-filter-count', filterCount(ctx.state.filter));
}

// The row of the boss that is open in the view a handler was called from, null when none is.
const openRow = (ctx) => rowOf(ctx.data?.list, ctx.state.open);

// The SetupView on screen: the setup of the boss that is open, built for the account of the list;
// null while none is (no boss open, or an answer that came late for another boss or account).
function shownSetup(ctx) {
  const open = openRow(ctx);
  const { list, setup } = isRecord(ctx.data) ? ctx.data : {};
  if (open === null || !isRecord(setup) || setup.accountId !== list?.accountId || setup.activity?.id !== open.activityId) return null;
  return setup;
}

// The account the setup on screen was built for, null while no setup of an account is shown.
// What a control of that setup stores is stored for this account: the main process changes
// nothing when another one has become the active account since the setup was drawn.
function shownFor(ctx) {
  const setup = ctx.data?.setup;
  return isRecord(setup) && isText(setup.accountId) ? setup.accountId : null;
}

function forgetSetupState(state) {
  delete state.expanded;
  delete state.inventoryTab;
}

// The setup a navigation asked the open boss to be shown on (openBossPatch), as the id of its
// variant; null for none, for one asked for another boss and for one of another form.
function askedOf(state, open) {
  const { asked } = state;
  return isRecord(asked) && asked.boss === open.key && isText(asked.variantId) ? asked.variantId : null;
}

// The TravelView of the boss that is open in the view a handler was called from, as it is drawn;
// null while none is.
function shownTravel(ctx) {
  const open = openRow(ctx);
  return open === null ? null : travelOf(open, ctx.data ?? {});
}

// The setup of the open boss and the ways there are asked for side by side, each in its own try:
// one that cannot be built must not take the other with it.
async function setupFor(api, state, open) {
  try {
    // No variant is remembered and sent: the choice the account stored selects it, so it can
    // neither be lost nor reach another account through the view state. The one exception is the
    // setup a navigation asked for (askedOf), while that boss stays open; the view state ties it to
    // the account of the list.
    const setup = await api.setup.get(`boss:${open.key}`, askedOf(state, open), { onTask: onTaskFor(state, open.key) });
    // A paid boss while locked: the engine answers { locked: true } and the page shows the nudge.
    if (isRecord(setup) && setup.locked === true) return { setup: null, setupFailed: false, locked: true };
    return { setup, setupFailed: false };
  } catch (error) {
    // A setup that cannot be built must not take the list with it: the boss stays open,
    // so a load that failed as a whole would fail again on every try, until the app is
    // closed. The boss is shown without its setup and says so; the error is in the log.
    console.error(`The setup of the boss "${open.key}" could not be loaded:`, error);
    return { setup: null, setupFailed: true };
  }
}

async function travelFor(api, open) {
  try {
    const travel = await api.travel.get(`boss:${open.key}`);
    if (isRecord(travel) && travel.locked === true) return { travel: null, travelFailed: false, locked: true };
    return { travel, travelFailed: false };
  } catch (error) {
    // The page of the boss stays, with its setup; the card says the ways could not be shown.
    console.error(`Getting there for the boss "${open.key}" could not be loaded:`, error);
    return { travel: null, travelFailed: true };
  }
}

const view = {
  id: 'bosses',
  title: 'Bosses',
  // The rows are built from the wiki datasets, so they change when those arrive; a sync tick is
  // also heard, so an open setup's live-gear glow (what the player is wearing or holding now)
  // tracks the account. A sync reload is not forced, so it keeps the scroll and the chosen variant.
  reloadOn: ['data-status', 'sync-status'],

  // What an entry of the navigation merges into the state (renderer/index.js, the action 'nav'):
  // the list, with no boss open and nothing of a boss kept. The search, the filters and the rows
  // that are open stay as the player left them.
  home() {
    return { open: undefined, expanded: undefined, inventoryTab: undefined, travelOpen: undefined, asked: undefined, ...closedMarket() };
  },

  // What the top bar says after the title of the view while a boss is open: its name, with the
  // way back to the list (frame.js, pageTitle). null while the list is on screen.
  crumb(data, state) {
    const open = isRecord(data?.list) ? rowOf(data.list, state?.open) : null;
    return open === null ? null : { label: open.name, back: 'close-boss' };
  },

  // Resolves to { list: BossListView|null, setup: SetupView|null, setupFailed: boolean } and,
  // while a boss of the list is open, { travel: TravelView|null, travelFailed: boolean }. list
  // is null while no account is active; setup and travel are asked for only while a boss of the
  // list is open, side by side; setupFailed and travelFailed say that asking for one threw.
  // `accountPromise`, when given (by loadWithOrder), is the account fetch already in flight for the
  // favourites, so an open boss reads its focus from that one fetch rather than asking again.
  async load(api, state, accountPromise = null) {
    const list = await api.bosses.list();
    // The view state lives for the session and belongs to no account, so it is tied to one
    // here: what was open, expanded or switched on for one account is gone before anything is
    // asked for the next. Above all the on-task switch, which would put a Slayer helmet into
    // the setup of an account that is off task.
    const accountId = list?.accountId ?? null;
    if (state.accountId !== accountId) {
      for (const field of ACCOUNT_FIELDS) delete state[field];
      state.accountId = accountId;
    }
    // The license says whether to mark the taste bosses "Free guide" in the grid and the nudge.
    // A license that cannot be read counts as not unlocked, as the paid views treat it.
    let unlocked = false;
    try {
      unlocked = (await api.license.get())?.unlocked === true;
    } catch {
      unlocked = false;
    }
    const open = rowOf(list, state.open);
    if (open === null) return { list, unlocked, setup: null, setupFailed: false };
    const [setup, travel, account] = await Promise.all([setupFor(api, state, open), travelFor(api, open), accountPromise ?? api.account.get().catch(() => null)]);
    // The stored focus is { v, target, setAt }; the page needs the bare target to say "Your focus".
    const focusTarget = account?.account?.manual?.focus?.target ?? null;
    // locked is set when either answer was the engine's { locked: true }; it is absent otherwise.
    const locked = setup.locked === true || travel.locked === true;
    return { list, unlocked, ...(focusTarget === null ? {} : { focusTarget }), ...setup, ...travel, ...(locked ? { locked: true } : {}) };
  },

  // state: { now, accountId?, open?: bossKey, onTask?: { [bossKey]: true }, expanded?,
  //          inventoryTab?, filter?: { state, tier, noKills }, query?: string,
  //          shared?: { setupDetails?: boolean }, more?: { [bossKey]: true },
  //          asked?: { boss: bossKey, variantId } }
  // An `open` that names no row of the list is treated as not set. `query` is what stands in
  // the search box; the view is rendered with it, so the box keeps its text when the list is
  // loaded again behind it. A `sort` the data does not carry is A to Z.
  render(data, state) {
    const list = data?.list ?? null;
    if (!isRecord(list)) return connectPointer(NO_ACCOUNT_TEXT);
    const open = rowOf(list, state.open);
    const favorites = favoritesOf(data);
    return open === null
      ? listView(list, state, bossSortOf(data.sort), favorites, data.unlocked === true)
      : detail(open, { list, setup: data.setup ?? null, setupFailed: data.setupFailed, travel: data.travel ?? null, travelFailed: data.travelFailed, locked: data.locked === true, unlocked: data.unlocked === true, focusTarget: data.focusTarget ?? null }, state, favorites);
  },

  actions: {
    // Opens a boss of the list on screen. What was expanded belonged to another setup. The
    // view is shown through navigate, which starts it from its top: a reload keeps the scroll
    // position, and a boss opened from far down the list would come up somewhere in its middle.
    'open-boss'(ctx, dataset) {
      if (rowOf(ctx.data?.list, dataset.boss) === null) return undefined;
      ctx.state.open = dataset.boss;
      forgetSetupState(ctx.state);
      // The places that were open, and a setup asked for, belonged to the boss that was open before.
      delete ctx.state.travelOpen;
      delete ctx.state.asked;
      return ctx.navigate(view.id);
    },

    'close-boss'(ctx) {
      delete ctx.state.open;
      delete ctx.state.asked;
      return ctx.reload();
    },

    // The mode is a setting of the app: it holds for every setup and every account. The view
    // is shown again even when saving failed, as the main process keeps the change for the session.
    async 'setup-mode'(ctx, dataset) {
      if (!SETUP_MODES.some(([mode]) => mode === dataset.mode)) return;
      try {
        await ctx.api.settings.set({ setupMode: dataset.mode });
      } finally {
        await ctx.reload();
      }
    },

    // Stores the variant as the account's choice for the boss. Nothing of it is kept here, and a
    // setup a navigation asked for gives way to it.
    async 'setup-variant'(ctx, dataset) {
      const open = openRow(ctx);
      const accountId = shownFor(ctx);
      if (open === null || accountId === null || !isText(dataset.variant)) return;
      try {
        await ctx.api.setup.choose(`boss:${open.key}`, dataset.variant, accountId);
      } finally {
        forgetSetupState(ctx.state);
        delete ctx.state.asked;
        // A setup chosen from "More setups" stands in the row now: the list has done its work.
        if (foldOpen(ctx.state, 'setups')) setFold(ctx.state, 'setups', false);
        await ctx.reload();
      }
    },

    // A slot of the setup: a row of the full list, or a slot of the doll (which has the lists of
    // the two-handed and the special-attack weapons too).
    'setup-toggle'(ctx, dataset) {
      const { state } = ctx;
      if (!GEAR_SLOTS.includes(dataset.slot)) return undefined;
      const expanded = isRecord(state.expanded) ? state.expanded : {};
      state.expanded = { ...expanded, [dataset.slot]: expanded[dataset.slot] !== true };
      return ctx.reload();
    },

    // "I can't use this": adds the item to the marks of the account, unless it is marked already.
    async 'setup-unusable'(ctx, dataset) {
      const accountId = shownFor(ctx);
      if (!isDigits(dataset.item) || accountId === null) return;
      const id = Number(dataset.item);
      const unusable = listOf(ctx.data.setup.unusable);
      try {
        if (!unusable.includes(id)) await ctx.api.account.setManual({ unusable: [...unusable, id] }, accountId);
      } finally {
        await ctx.reload();
      }
    },

    'setup-inventory'(ctx, dataset) {
      if (!isDigits(dataset.index)) return undefined;
      ctx.state.inventoryTab = Number(dataset.index);
      return ctx.reload();
    },

    // Flips the switch of the boss that is open, and of no other.
    'setup-on-task'(ctx) {
      const { state } = ctx;
      const open = openRow(ctx);
      if (open === null) return undefined;
      const { [open.key]: on, ...others } = isRecord(state.onTask) ? state.onTask : {};
      state.onTask = on === true ? others : { ...others, [open.key]: true };
      return ctx.reload();
    },

    // The switch "Wilderness risk mode" of the setup on screen: a setting of the app, kept per
    // activity, so it holds for this boss alone, for every account and after a restart. The view
    // is shown again even when saving failed (toggleRiskMode).
    'setup-risk'(ctx) {
      return toggleRiskMode(ctx, shownSetup(ctx));
    },

    // "Copy to RuneLite" of the setup on screen (copySetup.js).
    'setup-copy'(ctx, dataset) {
      return copySetup(ctx, shownSetup(ctx), dataset.format);
    },

    // The order of the list is a setting of the app: it holds for every account and is there
    // again after a restart. Choosing the order the list is in already does nothing. The view
    // is shown again even when saving failed, as the main process keeps the change for the
    // session.
    async 'boss-sort'(ctx, dataset) {
      if (!BOSS_SORTS.includes(dataset.sort)) return;
      if (isRecord(ctx.data) && bossSortOf(ctx.data.sort) === dataset.sort) return;
      try {
        await ctx.api.settings.set({ bossSort: dataset.sort });
      } finally {
        await ctx.reload();
      }
    },

    // The star of a boss, on its row or on its page: adds the boss to the active account's favourites
    // (manual.playstyle.favourites), or, pressed again, takes it out. A favourite is per-account now
    // and shows on the Dashboard, the Playstyle advisor and under the Favorites filter. Only a boss of
    // the list on screen is starred. The clicked star is flipped at once, before the save and the
    // reload, so it answers the press without waiting; the reload then writes the true state over it.
    // The toggle reads the favourites fresh (account + settings) rather than from the view's own data,
    // which is a reload behind: two quick presses then each act on what the one before saved, not both
    // on the stale list (toggleRiskMode). The whole list is written, so the first star on an account
    // imports the legacy global list rather than dropping it (shared/playstyle/favourites.js). The view
    // is shown again even when saving failed, as the main process keeps the change for the session.
    async 'boss-favorite'(ctx, dataset, event) {
      const row = rowOf(ctx.data?.list, dataset.boss);
      if (row === null) return;
      const accountId = ctx.data?.list?.accountId;
      if (typeof accountId !== 'string') return;
      // The star is its own control: keep the click from reaching the tile behind it, which opens the
      // boss. (The star sits over the tile's area, so this is belt and braces.)
      if (event && typeof event.stopPropagation === 'function') event.stopPropagation();
      // Flip the clicked star at once (gold and filled, or back), so it does not wait on the round
      // trip. The new state comes from the star's own aria-pressed, not from ctx.data, which is a
      // reload behind: two quick presses then each flip the one before, the same way the saved list
      // toggles (so the star does not stick on while the second save takes it off). A smoke run calls
      // this with no event and skips the flip; the reload below sets it right.
      const target = event?.target;
      const button = target && typeof target.closest === 'function' ? target.closest('.boss-fav') : null;
      let nowFavorite = null;
      if (button !== null && typeof button.getAttribute === 'function') {
        nowFavorite = button.getAttribute('aria-pressed') !== 'true';
        button.classList.toggle('boss-fav-on', nowFavorite);
        button.setAttribute('aria-pressed', nowFavorite ? 'true' : 'false');
        button.setAttribute('aria-label', nowFavorite ? `Remove ${row.name} from favorites` : `Add ${row.name} to favorites`);
        button.setAttribute('title', nowFavorite ? 'Remove from favorites' : 'Add to favorites');
      }
      try {
        const [account, settings] = await Promise.all([ctx.api.account.get(), ctx.api.settings.get()]);
        const ps = account?.account?.manual?.playstyle;
        const base = effectiveFavourites(ps?.favourites, settings?.favoriteBosses, ps?.favouritesSeeded === true);
        await ctx.api.playstyle.setFavourites(toggleFavourite(base, dataset.boss), accountId);
      } finally {
        await ctx.reload();
        // Put the keyboard focus back on the star the reload wrote anew; only for a real press (the
        // smoke pass has no event and no focus to keep). When the Favorites filter is on and the star
        // was just taken off, its row is gone after the reload, so send the focus to the chip instead.
        if (event) {
          const gone = nowFavorite === false && filterOf(ctx.state.filter).favorite === true;
          ctx.focus(gone ? '[id="boss-fav-seg"]' : `[data-action="boss-favorite"][data-boss="${dataset.boss}"]`);
        }
      }
    },

    // "Set as my focus", on the page of a boss: the focus is the boss by its key. Only a boss of the
    // list on screen is taken. The view is shown again even when saving failed.
    async 'set-focus'(ctx, dataset) {
      const list = ctx.data?.list;
      if (rowOf(list, dataset.bossKey) === null || typeof list?.accountId !== 'string') return;
      try {
        await ctx.api.account.setFocus({ kind: 'boss', key: dataset.bossKey }, list.accountId);
      } finally {
        await ctx.reload();
      }
    },

    // "Clear search", under a search that found nothing. The box stands outside the list, so
    // it is written anew as well: it would go on showing the text. The button that was pressed
    // goes with the list, so the keyboard focus is put into the box, ready for the next name.
    'boss-search-clear'(ctx) {
      ctx.state.query = '';
      ctx.patch('#boss-search', searchBox(ctx.state));
      patchList(ctx);
      ctx.focus(SEARCH_BOX);
    },

    // The switch "Panel | List" of a setup: the full list of its slot rows, or the setup as the
    // wiki draws it. It is how the user likes to read a setup, so it holds for every boss and
    // every account, and in the Slayer view as well, for the session (`state.shared`).
    'setup-details'(ctx, dataset) {
      toggleFullList(ctx.state, dataset?.show);
      return ctx.reload();
    },

    // A position of the state: that state as the filter, or, pressed again, no filter; "All" (an
    // empty state) no filter. The focus stays on the position, which was written anew.
    'boss-state'(ctx, dataset) {
      if (dataset.state !== '' && !STATES.some(([state]) => state === dataset.state)) return;
      setFilter(ctx, { state: filterOf(ctx.state.filter).state === dataset.state ? '' : dataset.state });
      ctx.focus(`[id="boss-state-${dataset.state === '' ? 'all' : dataset.state}"]`);
    },

    // The Favorites chip: starred bosses alone, or, pressed again, no such filter. It is its own
    // control, so it combines with a state rather than clearing it. The focus stays on the chip,
    // which was written anew; the "Show all bosses" button of the empty favorites list fires it too.
    'boss-fav-filter'(ctx) {
      setFilter(ctx, { favorite: !filterOf(ctx.state.filter).favorite });
      ctx.focus('[id="boss-fav-seg"]');
    },

    // Shows or hides what is behind the "more" control of a row. Only the list is written anew,
    // where it stands (a row far down stays where it is), and the focus goes back to the control.
    'boss-more'(ctx, dataset) {
      const list = ctx.data?.list;
      if (rowOf(list, dataset.boss) === null) return;
      const { [dataset.boss]: open, ...others } = isRecord(ctx.state.more) ? ctx.state.more : {};
      ctx.state.more = open === true ? others : { ...others, [dataset.boss]: true };
      ctx.patch('#boss-list', bossRows(list, ctx.state, bossSortOf(ctx.data.sort), favoritesOf(ctx.data), ctx.data.unlocked === true));
      ctx.focus(`[id="boss-more-${dataset.boss}"]`);
    },

    // Getting there of the open boss: the other ways of a place, and "I have this" (gettingThere.js).
    ...travelActions(shownTravel),
    ...QUESTION_ACTIONS,
  },

  inputs: {
    'boss-tier': (ctx, value) => setFilter(ctx, { tier: value }),
    'boss-no-kills': (ctx, value) => setFilter(ctx, { noKills: value === true }),
    // Typing searches at once. Escape empties the box: it is a search field, and the browser
    // then reports the empty text like any other.
    'boss-search'(ctx, value) {
      ctx.state.query = typeof value === 'string' ? value : '';
      patchList(ctx);
    },
  },

  // What a smoke run does once the view is on screen: it opens the first boss that has a
  // setup and is no boss of the Wilderness (smokeBoss), shows the setup from the bank with the
  // weapon slot opened and as the wiki recommends it, shows it as the full list of its slot rows
  // and as the wiki draws it again, and goes back to the list. getContext() gives the handler
  // context of the moment; it is read again after every step, because every step loads the view
  // anew.
  async smoke(getContext) {
    const first = smokeBoss(getContext().data?.list);
    if (!first) return;
    await view.actions['open-boss'](getContext(), { boss: first.key });
    await travelSmoke(getContext, `the page of the boss "${isText(first.name) ? first.name : first.key}"`);
    const steps = [
      ['setup-mode', { mode: 'bank' }],
      ['setup-toggle', { slot: 'weapon' }],
      ['setup-mode', { mode: 'recommended' }],
      ['setup-mode', { mode: 'bank' }],
      ['setup-details', {}],
      ['setup-details', {}],
      ['close-boss', {}],
    ];
    for (const [action, dataset] of steps) await view.actions[action](getContext(), dataset);
  },
};

// The boss the smoke steps open first: the first row of the list that has a setup and is not
// fought in the Wilderness nor reached through it, whose Getting there the seeded profile holds
// (scripts/smoke-profile.mjs); null for none. src/main/smoke.js asks the engines for the same row.
function smokeBoss(list) {
  return listOf(list?.rows).find((row) => row?.hasSetup === true && !isRecord(row.wilderness)) ?? null;
}

// What a smoke run does at the first boss of the list that has a setup and a zone (the Wilderness
// plan, task 9): it opens the boss, shows the setup from the bank, flips the switch "Wilderness risk
// mode" off and on again, shows it as the wiki recommends it and from the bank again, and goes back
// to the list. Where the page does not show the switch and its line in bank mode, or the loss of an
// alternative in Recommended, it logs one line for each (smokeSeesRisk), which fails the run: the
// seeded profile holds the six Wilderness pages of the fixtures, and prices. For a character that gets no prices it looks for
// the reason and for the setup that is held back instead.
async function wildernessSmoke(getContext) {
  const row = listOf(getContext().data?.list?.rows).find((entry) => entry?.hasSetup === true && isRecord(entry.wilderness));
  if (!row) return;
  const where = `the page of the Wilderness boss "${isText(row.name) ? row.name : row.key}"`;
  const hasPrices = !isRecord(getContext().data.list.noPrices);
  await view.actions['open-boss'](getContext(), { boss: row.key });
  await view.actions['setup-mode'](getContext(), { mode: 'bank' });
  smokeSeesRisk(getContext(), 'bank', where, { hasPrices });
  for (const isOn of [false, true]) {
    await view.actions['setup-risk'](getContext(), {});
    smokeSeesRisk(getContext(), 'bank', where, { hasPrices, isOn });
  }
  await view.actions['setup-mode'](getContext(), { mode: 'recommended' });
  smokeSeesRisk(getContext(), 'recommended', where, { hasPrices });
  await view.actions['setup-mode'](getContext(), { mode: 'bank' });
  await view.actions['close-boss'](getContext(), {});
}

// What a smoke run does in Getting there of the boss it opened: it opens the other ways of the
// first place, where the page must then show a way (a suggestion or another way), and the fold of
// the ways that need an unlock, and closes both again, so the state is left as it was found. Where
// no place of the boss is drawn with its route, or the page shows no way, it logs one line, which
// fails the run: the seeded profile holds the travel page of the boss's place. where: the words
// that name the page in that line.
async function travelSmoke(getContext, where) {
  const places = drawnPlaces(shownTravel(getContext()));
  if (places.length === 0) {
    smokeNoWay(where);
    return;
  }
  await view.actions['travel-place'](getContext(), { place: '0' });
  smokeSeesWay(getContext(), where);
  if (places.some((place) => listOf(place.route?.locked).length > 0)) {
    for (let turn = 0; turn < 2; turn += 1) {
      setFold(getContext().state, 'routeLocked');
      await getContext().reload();
    }
  }
  await view.actions['travel-place'](getContext(), { place: '0' });
}

// === THE ORDER AND THE SEARCH, AROUND THE VIEW ABOVE ===
// load() and smoke() above are as they were before the list could be ordered and searched.
// What the two need for that is added here, around them, and not written into them.

// Resolves to what view.load() resolves to, and beside it `sort: 'name'|'tier'|'state'`: the
// order of the list, a setting of the app, so it is there again after a restart. A setting
// that is none of the three is A to Z. The list and the settings are asked for together.
async function loadWithOrder(api, state) {
  // One account fetch, shared with view.load: it needs the account for favourites, and an open boss
  // reads its focus from the same fetch (bosses.js load). A failed (or absent) account read is null,
  // which leaves the favourites to fall back to the legacy global list.
  const accountPromise = api.account?.get ? api.account.get().catch(() => null) : Promise.resolve(null);
  const [data, settings, account] = await Promise.all([view.load(api, state, accountPromise), api.settings.get(), accountPromise]);
  // Favourites are per-account (manual.playstyle.favourites); an account that has not written its own
  // yet shows the legacy global list (shared/playstyle/favourites.js), so nothing starred before
  // Layer 2a is lost.
  const ps = account?.account?.manual?.playstyle;
  const favorites = effectiveFavourites(ps?.favourites, settings?.favoriteBosses, ps?.favouritesSeeded === true);
  return { ...data, sort: bossSortOf(settings?.bossSort), favorites };
}

// The steps of view.smoke(), those of the first Wilderness boss, and then, on the list it went back
// to: a search for the boss view.smoke() opened, the list in each of its orders with that search in
// the box, and the search taken back.
async function smokeWithSearch(getContext) {
  await view.smoke(getContext);
  await wildernessSmoke(getContext);
  const first = smokeBoss(getContext().data?.list);
  if (!first) return;
  view.inputs['boss-search'](getContext(), first.name);
  for (const sort of ['tier', 'state', 'name']) await view.actions['boss-sort'](getContext(), { sort });
  view.actions['boss-search-clear'](getContext(), {});
  // Star the first boss and take the star off again, so the setting is left as it was found.
  await view.actions['boss-favorite'](getContext(), { boss: first.key });
  await view.actions['boss-favorite'](getContext(), { boss: first.key });
}

export default { ...view, load: loadWithOrder, smoke: smokeWithSearch };
