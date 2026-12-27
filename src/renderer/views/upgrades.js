// Upgrades view (stage 3b part 2 plan, 6.4; the rulings of the project lead for Upgrades): what the account
// should get next for the bosses open to it, as a short list. Each row is an item, its slot and its price,
// and at how many bosses it is better than what the bank gives; opened, it names those bosses with the
// wiki's choice it is there, each with the way to that boss's setup in the Bosses view, and what it takes
// to wear it. The main process sends the finished list (an UpgradesView of engines.js); this file lays it
// out and keeps which rows are open and how much of each group is shown. Every sentence about the account
// is a reason of the catalogue; what the view writes itself are headings, labels of controls and notices
// about the app's own data. An ironman reads no price and no word of buying (ruling 5).
import '../styles/blocks.css';
import '../styles/progress.css';
import '../styles/upgrades.css';
import { formatAge, formatGp, formatNumber } from '../../shared/format.js';
import { emptyState } from '../components/emptyState.js';
import { staleChip } from '../components/freshnessChip.js';
import { connectPointer } from '../components/getConnected.js';
import { itemIcon } from '../components/itemIcon.js';
import { MARKET_FIELDS, QUESTION_ACTIONS, closedMarket } from '../components/market/handlers.js';
import { marketQuestion } from '../components/market/question.js';
import { quietReasonLine, reasonText } from '../components/reasonLine.js';
import { unlockNudge } from '../components/unlockNudge.js';
import { datasetLabel } from '../datasetLabels.js';
import { html } from '../html.js';
import { BOSS_SETUP_ID, openBossPatch } from './bosses.js';
import { nextGoalPatch } from './next.js';

// What load() ties to the account the list came back for: the rows opened, how much of each group is
// shown, the rows whose every place is shown, and the question where the character plays.
const ACCOUNT_FIELDS = ['opened', 'shown', 'places', 'styles', ...MARKET_FIELDS];
// Without one of these two the main process has no table to look in, whatever the wiki has.
const SETUP_SOURCES = ['gear-tables', 'equipment'];
// How many places of an opened row are named before "Show all".
const PLACES_SHOWN = 5;
// How often load() asks for the list while another account than the list's is active.
const ASKS = 3;
// The band of "Worth saving for" above the highest price of PRICE_BANDS (shared/upgrades/upgrades.js).
const ABOVE_BANDS = 'Above 100M';

const NO_ACCOUNT_TEXT = 'What to get next for your gear is shown here once an account is connected.';
const BANK_UNKNOWN_TITLE = 'Bank not known';
// The words of the Bank view: the list is the bank's, so it is asked for the same way.
const BANK_UNKNOWN_TEXT = 'Open your bank once in RuneLite, then log out or install Account Data Exporter.';
const NONE_TITLE = 'No upgrades found';
const NONE_FOR_STYLE_TITLE = 'No upgrades for those styles';
const NONE_FOR_STYLE_TEXT = 'None of the upgrades found are for the combat styles you ticked. Untick a style, or tick another, to see the rest.';
const MORE_LABEL = 'Show more';
const SETUP_LABEL = 'Setup';
const GOAL_LABEL = 'Open in Next steps';
// The combat styles the list can be narrowed to, in the order the bar shows them: [key, label, the
// data-input of the box]. The engine writes an entry's `styles` with the same keys (its COMBAT_STYLES).
const STYLE_FILTERS = Object.freeze([
  Object.freeze(['magic', 'Magic', 'upgrade-style-magic']),
  Object.freeze(['ranged', 'Ranged', 'upgrade-style-ranged']),
  Object.freeze(['melee', 'Melee', 'upgrade-style-melee']),
]);
const COMBAT_STYLES = STYLE_FILTERS.map(([key]) => key);

// The orders the list can be shown in: [key, label]. 'best' is the order the main process sends
// (its weighted pick). The others reorder the entries within each group, so the groups and the
// bands of "Worth saving for" stay. The price orders are not offered where the page has no price: to
// an ironman, who buys nothing, and to a character that gets none (noPrices).
const UPGRADE_SORTS = Object.freeze([
  Object.freeze(['best', 'Best picks']),
  Object.freeze(['setups', 'Most setups']),
  Object.freeze(['price', 'Lowest price']),
  Object.freeze(['perSetup', 'Price per setup']),
]);
const PRICE_SORTS = ['price', 'perSetup'];
const isBare = (view) => view?.ironman === true || (view?.noPrices ?? null) !== null;
const sortKeys = (bare) => UPGRADE_SORTS.filter(([key]) => !bare || !PRICE_SORTS.includes(key));
// The order in force: state.upgradeSort when it is one the account can use, else 'best'.
const sortOf = (state, bare) => (sortKeys(bare).some(([key]) => key === state?.upgradeSort) ? state.upgradeSort : 'best');

// The slot an item is worn in, by the key of the list.
const SLOT_LABELS = {
  weapon: 'Weapon',
  shield: 'Shield',
  head: 'Head',
  cape: 'Cape',
  neck: 'Neck',
  ammo: 'Ammunition',
  body: 'Body',
  legs: 'Legs',
  hands: 'Hands',
  feet: 'Feet',
  ring: 'Ring',
};

const listOf = (value) => (Array.isArray(value) ? value : []);
const records = (value) => listOf(value).filter(isRecord);
const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isText = (value) => typeof value === 'string' && value !== '';
const isDigits = (value) => typeof value === 'string' && /^\d+$/.test(value);
const isPrice = (value) => typeof value === 'number' && Number.isFinite(value);
const flagsOf = (state, name) => (isRecord(state?.[name]) ? state[name] : {});
const slotLabel = (slot) => (Object.hasOwn(SLOT_LABELS, slot) ? SLOT_LABELS[slot] : String(slot));
const bossKeyOf = (activityId) => (isText(activityId) && activityId.startsWith('boss:') ? activityId.slice('boss:'.length) : null);

// --- The combat-style filter --------------------------------------------------------------------

// The styles ticked now, as a list. None ticked means every style: the whole list is shown.
const stylesTicked = (state) => { const flags = flagsOf(state, 'styles'); return COMBAT_STYLES.filter((key) => flags[key] === true); };
// Whether an entry is shown under the ticked styles. With none ticked, every entry is. An entry of
// no combat style (worn only in tables of no single style) is kept whatever is ticked; otherwise it
// must share one of its styles with those ticked.
function entryInStyles(entry, ticked) {
  if (ticked.length === 0) return true;
  const styles = listOf(entry.styles).filter((style) => COMBAT_STYLES.includes(style));
  return styles.length === 0 || styles.some((style) => ticked.includes(style));
}
// The view with each group's entries cut to the ones the ticked styles keep. The same object when
// nothing is ticked; otherwise a shallow copy, the groups and entries themselves left as they are.
function forStyles(view, state) {
  const ticked = stylesTicked(state);
  if (!isRecord(view) || ticked.length === 0) return view;
  return { ...view, groups: groupsOf(view).map((group) => ({ ...group, entries: entriesOf(group).filter((entry) => entryInStyles(entry, ticked)) })) };
}
// The bar of checkboxes that narrow the list to combat styles. Drawn only where the list, before the
// filter, holds an entry, so an empty page carries no filter. Each box keeps its state across reloads.
function styleBar(view, state) {
  if (!groupsOf(view).some((group) => entriesOf(group).length > 0)) return '';
  const flags = flagsOf(state, 'styles');
  return html`<div class="upgrade-filters" role="group" aria-label="Show upgrades for combat styles">${
    STYLE_FILTERS.map(([key, label, input]) => html`<label class="upgrade-filter"><input type="checkbox" data-input="${input}"${flags[key] === true ? html` checked` : ''}> ${label}</label>`)
  }</div>`;
}

// --- What the view holds ------------------------------------------------------------------------

// The id a group goes by in the state and in the ids of its controls: its key, and for a band of "Worth
// saving for" the highest price of the band ("save-10000000"), or "save-top" above the highest.
const groupId = (group) => (group.key === 'save' ? `save-${Number.isInteger(group.upTo) ? group.upTo : 'top'}` : group.key);
const groupsOf = (view) => records(view?.groups).filter((group) => isText(group.key));
const entriesOf = (group) => records(group.entries);
// How many entries a group shows: what the main process says at first, as many again for each "Show more".
function shownOf(state, group) {
  const first = Number.isInteger(group.shown) && group.shown > 0 ? group.shown : entriesOf(group).length;
  const shown = flagsOf(state, 'shown')[groupId(group)];
  return Number.isInteger(shown) && shown >= first ? shown : first;
}
// How many bosses an entry is better at: the places listed under it. The sort by "most setups"
// and the price-per-setup both read this.
const placeCount = (entry) => records(entry.at).length;
// The entries of a group in the order chosen; the main-process order for 'best'. Ties keep the
// main-process order, so a re-sort never shuffles equals. 'price' and 'perSetup' put an entry of
// no known price last. The counts and which entries belong to the group are unchanged; only order.
function orderedEntries(group, state, bare) {
  const entries = entriesOf(group);
  const sort = sortOf(state, bare);
  if (sort === 'best') return entries;
  const rank = {
    setups: (entry) => -placeCount(entry),
    price: (entry) => (isPrice(entry.price) ? entry.price : Infinity),
    perSetup: (entry) => (isPrice(entry.price) && placeCount(entry) > 0 ? entry.price / placeCount(entry) : Infinity),
  }[sort];
  return entries
    .map((entry, i) => ({ entry, i }))
    .sort((a, b) => rank(a.entry) - rank(b.entry) || a.i - b.i)
    .map((pair) => pair.entry);
}
const shownEntries = (state, group, bare) => orderedEntries(group, state, bare).slice(0, shownOf(state, group));

// The entries on screen, and the one of them an id names (a data-item); null for one not on screen.
const onScreen = (view, state) => groupsOf(view).flatMap((group) => shownEntries(state, group, isBare(view)));
const entryOf = (view, state, item) => (isDigits(item) ? onScreen(view, state).find((entry) => String(entry.id) === item) ?? null : null);
const isOpen = (state, entry) => flagsOf(state, 'opened')[String(entry.id)] === true;
const allPlaces = (state, entry) => flagsOf(state, 'places')[String(entry.id)] === true;
// The places of an opened row that are named: five, or all of them.
const placesOf = (state, entry) => (allPlaces(state, entry) ? records(entry.at) : records(entry.at).slice(0, PLACES_SHOWN));

// --- The top of the page ------------------------------------------------------------------------

// What the app says about its own data: which wiki datasets have not arrived.
function notices(view) {
  const missing = listOf(view.missing).map(datasetLabel).join(', ');
  return missing === '' ? '' : html`<div class="note-box">Some wiki data is not downloaded yet: ${missing}. The list may be incomplete. Check the connection, then use Update wiki data under Settings.</div>`;
}

// How old the bank the list is judged by is, where it is older than a day.
function bankChip(bank, now) {
  if (bank?.known !== true) return '';
  const chip = staleChip({ label: 'Bank', source: bank.source, at: bank.at }, now);
  return chip === '' ? '' : html`<div class="chip-row">${chip}</div>`;
}

const fact = (label, value, title = '') => html`<span class="upgrades-fact"><span class="upgrades-fact-label">${label}</span><span class="upgrades-fact-val"${title === '' ? '' : html` title="${title}"`}>${value}</span></span>`;

// The cash the list is parted by and how old the prices are. Nothing for an ironman, who buys nothing.
function facts(view, now) {
  if (view.ironman === true) return '';
  const cash = isPrice(view.gp) ? fact('Cash', formatGp(view.gp), `${formatNumber(view.gp)} gp in coins and platinum tokens`) : fact('Cash', 'not known');
  const prices = isPrice(view.pricesAt) ? fact('Prices', formatAge(view.pricesAt, now)) : '';
  return html`<div class="upgrades-facts">${cash}${prices}</div>`;
}

// --- The rows -----------------------------------------------------------------------------------

// The price of an entry, with the exact amount under the pointer; nothing for an ironman's or one not known.
const priceOf = (entry) => (isPrice(entry.price) ? html`<span class="upgrade-dot" aria-hidden="true">·</span><span class="upgrade-price" title="${formatNumber(entry.price)} gp">${formatGp(entry.price)}</span>` : '');

// One place an entry is better at: the boss, the setup and the wiki's choice it is there, and the way to
// that setup. The wiki's general Slayer setup is no page of the app, so it has none.
function placeLine(entry, at, now) {
  const button = bossKeyOf(at.activityId) === null
    ? ''
    : html`<button type="button" class="btn btn-sm upgrade-setup" data-action="upgrade-setup" data-item="${entry.id}" data-place="${at.activityId}" aria-label="Setup at ${at.name}: ${at.setup}">${SETUP_LABEL}</button>`;
  return html`<div class="upgrade-place">${quietReasonLine(at.reason, now)}${button}</div>`;
}

// What an opened row holds: the places, five at first, then what it takes to wear the item, and for an
// entry to earn where its goal stands in Next steps and the way to it.
function moreOf(entry, state) {
  const all = records(entry.at);
  const toggle = all.length > PLACES_SHOWN
    ? html`<button type="button" class="btn btn-sm upgrade-places" id="upgrade-places-${entry.id}" data-action="upgrade-places" data-item="${entry.id}" aria-expanded="${allPlaces(state, entry) ? 'true' : 'false'}">${allPlaces(state, entry) ? 'Show fewer' : `Show all ${formatNumber(all.length)}`}</button>`
    : '';
  const goal = isText(entry.goalId) ? html`<button type="button" class="btn btn-sm upgrade-goal" data-action="upgrade-goal" data-item="${entry.id}">${GOAL_LABEL}</button>` : '';
  return html`<div class="upgrade-more-of" id="upgrade-of-${entry.id}"><div class="upgrade-places-list">${placesOf(state, entry).map((at) => placeLine(entry, at, state.now))}</div>${toggle}${
    quietReasonLine(entry.wear, state.now)
  }${isRecord(entry.step) ? quietReasonLine(entry.step, state.now) : ''}${goal}</div>`;
}

// One entry: its head is the one control that opens it, and reads as the item, its slot and its price,
// with at how many bosses it is better under it.
function entryRow(entry, state) {
  const open = isOpen(state, entry);
  return html`<div class="upgrade-row"><button type="button" class="upgrade-head" id="upgrade-${entry.id}" data-action="upgrade-open" data-item="${entry.id}" aria-expanded="${open ? 'true' : 'false'}"><span class="upgrade-icon" aria-hidden="true">${
    itemIcon({ name: entry.name, image: entry.image })
  }</span><span class="upgrade-words"><span class="upgrade-line"><span class="upgrade-name">${entry.name}</span><span class="upgrade-dot" aria-hidden="true">·</span><span class="upgrade-slot">${
    slotLabel(entry.slot)
  }</span>${priceOf(entry)}</span><span class="upgrade-improves">${reasonText(entry.reason, state.now)}</span></span><span class="upgrade-chevron" aria-hidden="true"></span></button>${open ? moreOf(entry, state) : ''}</div>`;
}

// The quiet heading of a band of "Worth saving for".
const bandTitle = (group) => (Number.isInteger(group.upTo) ? `Up to ${formatGp(group.upTo)}` : ABOVE_BANDS);
// What a group is called where it is named alone: its heading, and for a band the band too.
const groupName = (group) => (group.key === 'save' ? `${group.heading}, ${bandTitle(group).charAt(0).toLowerCase()}${bandTitle(group).slice(1)}` : group.heading);

// The rows a group shows, and "Show more" where it holds more, named by the group for a reader that hears
// the button alone.
function rowsOf(group, state, bare) {
  const shown = shownEntries(state, group, bare);
  const id = groupId(group);
  return html`<div class="upgrade-rows">${shown.map((entry) => entryRow(entry, state))}</div>${
    entriesOf(group).length > shown.length
      ? html`<button type="button" class="btn btn-sm upgrade-more" id="upgrade-more-${id}" data-action="upgrade-more" data-group="${id}" aria-label="${MORE_LABEL}: ${groupName(group)}">${MORE_LABEL}</button>`
      : ''
  }`;
}

// A card of a group. Its title is a heading, which a screen reader can go from one to the next of.
const card = (key, heading, n, content) => html`<section class="card upgrades-group" id="upgrades-group-${key}"><div class="card-header"><div class="card-title" role="heading" aria-level="2">${heading}<span class="card-count">${formatNumber(n)}</span></div></div>${content}</section>`;

// The groups as cards, in the order the main process sends them. The bands of "Worth saving for" stand
// in one card under quiet headings, so that no heading stands twice.
function cards(view, state) {
  const bare = isBare(view);
  const groups = groupsOf(view).filter((group) => entriesOf(group).length > 0);
  const bands = groups.filter((group) => group.key === 'save');
  return groups.map((group) => {
    if (group.key !== 'save') return card(group.key, group.heading, entriesOf(group).length, rowsOf(group, state, bare));
    if (group !== bands[0]) return '';
    const total = bands.reduce((sum, band) => sum + entriesOf(band).length, 0);
    return card('save', group.heading, total, bands.map((band) => html`<div class="upgrade-band roadmap-phase"><div class="upgrade-band-title"><span class="roadmap-dot" aria-hidden="true"></span>${bandTitle(band)}</div>${rowsOf(band, state, bare)}</div>`));
  });
}

// Where there is no entry: that nothing was found, unless the tables it is found in have not arrived,
// which the notice above says.
function noneOf(view, now) {
  if (groupsOf(view).some((group) => entriesOf(group).length > 0) || listOf(view.missing).some((name) => SETUP_SOURCES.includes(name))) return '';
  const text = reasonText(view.none, now);
  return text === '' ? '' : emptyState(NONE_TITLE, text);
}

// What was left out is said under the list, and under "No upgrades found" too: nothing found is then not
// all there is. The style filter cuts the groups to one style or more; where it leaves nothing, a line of
// its own says so, so that an empty page is not read as no upgrades at all.
// The control that orders the list. Drawn only where the list, before the style filter, holds an
// entry, as the style bar is, so an empty page carries no control. The order lives for the session.
function sortBar(view, state) {
  if (!groupsOf(view).some((group) => entriesOf(group).length > 0)) return '';
  const bare = isBare(view);
  const current = sortOf(state, bare);
  return html`<div class="upgrades-sort"><label class="upgrades-sort-label" for="upgrade-sort">Sort</label><select class="input-full input-inline" id="upgrade-sort" data-input="upgrade-sort">${
    sortKeys(bare).map(([key, label]) => html`<option value="${key}"${key === current ? html` selected` : ''}>${label}</option>`)
  }</select></div>`;
}

function listView(view, state) {
  const filtered = forStyles(view, state);
  const listedAll = groupsOf(view).some((group) => entriesOf(group).length > 0);
  const listed = groupsOf(filtered).some((group) => entriesOf(group).length > 0);
  return html`<div class="stack upgrades">
    ${notices(view)}
    ${view.ironman === true ? '' : marketQuestion(view.noPrices, state)}
    ${bankChip(view.bank, state.now)}
    ${facts(view, state.now)}
    ${styleBar(view, state)}
    ${sortBar(view, state)}
    ${listed && sortOf(state, isBare(view)) === 'best' ? html`<div class="upgrades-order">${quietReasonLine(view.order, state.now)}</div>` : ''}
    ${cards(filtered, state)}
    ${noneOf(view, state.now)}
    ${listedAll && !listed ? emptyState(NONE_FOR_STYLE_TITLE, NONE_FOR_STYLE_TEXT) : ''}
    ${isRecord(view.hidden) ? html`<div class="upgrades-hidden">${quietReasonLine(view.hidden, state.now)}</div>` : ''}
  </div>`;
}

// --- The view -----------------------------------------------------------------------------------

// What a smoke run looks for: the places of an opened row, and the setup the Bosses view opens.
export const SMOKE_UPGRADES_SIGHTS = Object.freeze({ places: '.upgrade-place', setup: '.setup-panel' });
const smokeFailed = (what) => console.error(`The smoke steps of Upgrades failed: ${what}`);

// Turns over the flag of an entry in a map of the state ('opened', 'places').
function toggle(state, name, entry) {
  const flags = { ...flagsOf(state, name) };
  if (flags[String(entry.id)] === true) delete flags[String(entry.id)];
  else flags[String(entry.id)] = true;
  state[name] = flags;
}

const view = {
  id: 'upgrades',
  title: 'Upgrades',
  // The list is built from the wiki datasets, so it changes when those arrive; a sync tick is also
  // heard, so an open setup's live-gear glow tracks the account's worn and inventory items.
  reloadOn: ['data-status', 'sync-status'],

  // What an entry of the navigation merges into the state: the question where the character plays is closed.
  home: closedMarket,

  // Resolves to { upgrades: UpgradesView|null }, null while no account is active. The main process builds
  // the list when it is first asked for and keeps it until what it is made of changes. The list it answers
  // with is that of the account active when it was asked for, and the list of an account takes a second or
  // two to build: where another account is active once it comes, it is asked for again (up to ASKS times),
  // so that no list stands under the name of another account.
  async load(api, state) {
    // Upgrades is paid: the license is read here, and the main process answers { locked: true } on its own
    // for a locked account. A license that cannot be read counts as locked.
    let unlocked = false;
    try {
      unlocked = (await api.license.get())?.unlocked === true;
    } catch {
      unlocked = false;
    }
    let upgrades = await api.upgrades.get();
    if (isRecord(upgrades) && upgrades.locked === true) unlocked = false;
    for (let asked = 1; unlocked && asked < ASKS && isRecord(upgrades) && upgrades.accountId !== (await api.accounts.state())?.activeId; asked += 1) {
      upgrades = await api.upgrades.get();
    }
    // The view state lives for the session. It is tied to an account here: the rows opened and how much
    // was shown are gone before the list of another account is shown.
    const accountId = isRecord(upgrades) && isText(upgrades.accountId) ? upgrades.accountId : null;
    if (state.accountId !== accountId) {
      for (const field of ACCOUNT_FIELDS) delete state[field];
      state.accountId = accountId;
    }
    return { upgrades, unlocked };
  },

  // state: { now, accountId?, opened?: { [itemId]: true }, shown?: { [groupId]: n }, places?: { [itemId]: true } }
  render(data, state) {
    if (data?.unlocked === false || data?.upgrades?.locked === true) return unlockNudge('Upgrades');
    const upgrades = data?.upgrades ?? null;
    if (!isRecord(upgrades)) return connectPointer(NO_ACCOUNT_TEXT);
    if (upgrades.state === 'noBank') return html`<div class="stack upgrades">${notices(upgrades)}${emptyState(BANK_UNKNOWN_TITLE, BANK_UNKNOWN_TEXT)}</div>`;
    return listView(upgrades, state);
  },

  actions: {
    ...QUESTION_ACTIONS,

    // The head of a row opens it, and closes it again. Only a row on screen is taken. The head keeps the
    // keyboard focus, as it is written anew with its id.
    'upgrade-open'(ctx, dataset) {
      const entry = entryOf(forStyles(ctx.data?.upgrades, ctx.state), ctx.state, dataset.item);
      if (entry === null) return undefined;
      toggle(ctx.state, 'opened', entry);
      return ctx.reload();
    },

    // "Show all 9" and "Show fewer" of the places of an opened row.
    'upgrade-places'(ctx, dataset) {
      const entry = entryOf(forStyles(ctx.data?.upgrades, ctx.state), ctx.state, dataset.item);
      if (entry === null || !isOpen(ctx.state, entry) || records(entry.at).length <= PLACES_SHOWN) return undefined;
      toggle(ctx.state, 'places', entry);
      return ctx.reload();
    },

    // "Show more" of a group: as many again as it showed at first. The focus goes to the first of them.
    async 'upgrade-more'(ctx, dataset) {
      const group = groupsOf(forStyles(ctx.data?.upgrades, ctx.state)).find((each) => groupId(each) === dataset.group);
      if (group === undefined) return;
      const before = shownOf(ctx.state, group);
      const entries = entriesOf(group);
      if (entries.length <= before) return;
      ctx.state.shown = { ...flagsOf(ctx.state, 'shown'), [groupId(group)]: before + (Number.isInteger(group.shown) && group.shown > 0 ? group.shown : entries.length) };
      await ctx.reload();
      ctx.focus(`[id="upgrade-${entries[before].id}"]`);
    },

    // "Setup" of a place of an opened row: that boss in the Bosses view, on the setup the item is worn in,
    // with the slot of the item open, which says what is worn there now and why. The page of the boss opens
    // at its top; the keyboard focus goes to that slot, which brings it into sight, or to the setup where the
    // setup draws no such slot. ("From my bank" names what the bank holds; the item itself stands in the
    // wiki's list of the slot, which "Recommended (wiki)" shows.)
    async 'upgrade-setup'(ctx, dataset) {
      const upgrades = forStyles(ctx.data?.upgrades, ctx.state);
      const entry = entryOf(upgrades, ctx.state, dataset.item);
      if (entry === null || !isOpen(ctx.state, entry)) return;
      const at = placesOf(ctx.state, entry).find((place) => place.activityId === dataset.place);
      const key = bossKeyOf(at?.activityId);
      if (key === null || !isText(at.variantId)) return;
      await ctx.navigate('bosses', openBossPatch(upgrades.accountId, key, at.variantId, entry.slot));
      if (ctx.focus(`[id="doll-${entry.slot}"]`) !== true) ctx.focus(`[id="${BOSS_SETUP_ID}"]`);
    },

    // The goal an entry to earn is given by, on its page in Next steps.
    'upgrade-goal'(ctx, dataset) {
      const upgrades = forStyles(ctx.data?.upgrades, ctx.state);
      const entry = entryOf(upgrades, ctx.state, dataset.item);
      if (entry === null || !isOpen(ctx.state, entry) || !isText(entry.goalId)) return undefined;
      return ctx.navigate('next', nextGoalPatch(upgrades.accountId, entry.goalId));
    },
  },

  // The boxes of the style filter, and the order select. A style box turns its style on or off; the
  // select changes the order. Both show the list again. The style flags are tied to the account like
  // the rows opened; the order is a plain preference, so it is not cleared when the account changes.
  inputs: {
    'upgrade-sort'(ctx, value) {
      if (!sortKeys(isBare(ctx.data?.upgrades)).some(([key]) => key === value)) return undefined;
      ctx.state.upgradeSort = value;
      return ctx.reload();
    },
    ...Object.fromEntries(STYLE_FILTERS.map(([key, , input]) => [input, (ctx, value) => {
      ctx.state.styles = { ...flagsOf(ctx.state, 'styles'), [key]: value === true };
      return ctx.reload();
    }])),
  },

  // What a smoke run does once the view is on screen: it opens the first entry that is better at a boss,
  // where the page must name its places, and opens that boss on the setup the item is worn in, where the
  // Bosses view must draw that setup. What is not drawn is logged, which fails the run. Nothing is done
  // while no account is active, or for a bank nobody synced. getContext() gives the handler context of
  // the moment; it is read again after every step, because every step loads a view anew.
  async smoke(getContext) {
    // The same view the actions read: with a style ticked, the list the steps work through is the
    // one on screen, so the entry they open is one the actions can open too.
    const upgrades = forStyles(getContext().data?.upgrades, getContext().state);
    if (!isRecord(upgrades) || upgrades.state !== 'ok') return;
    const entry = onScreen(upgrades, getContext().state).find((each) => records(each.at).slice(0, PLACES_SHOWN).some((at) => bossKeyOf(at.activityId) !== null));
    if (entry === undefined) {
      smokeFailed('no entry is better at a boss');
      return;
    }
    await view.actions['upgrade-open'](getContext(), { item: String(entry.id) });
    if (getContext().seen?.(SMOKE_UPGRADES_SIGHTS.places) !== true) smokeFailed(`the row of "${entry.name}" names no place`);
    const at = records(entry.at).slice(0, PLACES_SHOWN).find((place) => bossKeyOf(place.activityId) !== null);
    await view.actions['upgrade-setup'](getContext(), { item: String(entry.id), place: at.activityId });
    if (getContext().seen?.(SMOKE_UPGRADES_SIGHTS.setup) !== true) smokeFailed(`"${at.name}" shows no setup`);
    else if (getContext().data?.setup?.chosen?.variantId !== at.variantId) smokeFailed(`"${at.name}" is not shown on the setup "${at.setup}"`);
  },
};

export default view;
