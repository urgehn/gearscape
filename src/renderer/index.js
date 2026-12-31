// Renderer entry: connects the frame, the views and window.gearscape to the
// page. Everything that needs the DOM is here; what can be worked out without
// it lives in frame.js, loader.js, the components and the views. This is the
// only file that writes markup into the page and the only one that listens
// for events.
import './styles/app.css';
import './styles/splash.css';
// The bundler copies the two images into the build; each import is the address
// of the copy, as the page has to ask for it.
import logoMark from '../../assets/logo-mark.png';
import logoWordmark from '../../assets/logo-wordmark.png';
import {
  CHIP_ID,
  accountChip,
  accountMenuPanel,
  afterAccountEvent,
  afterUpdateStatus,
  askForUpdate,
  bannerAfter,
  errorState,
  findHandler,
  loadingState,
  navFoot,
  navList,
  navViews,
  noticeBanner,
  pageTitle,
  reloadsOn,
  sidebarLogo,
  syncStatus,
  syncStatusControl,
  taskBanner,
  updateBanner,
  viewById,
} from './frame.js';
import { createRemoval, followRuneLite, setDefaultAccount, useAccount } from './components/accountMenu.js';
import { BOSS_ICON_FILES, useBossIcons } from './components/bossIcon.js';
import { setFold } from './components/fold.js';
import { createPictureRetry, pictureFailed } from './components/itemIcon.js';
import { sourcesPanel } from './components/sources.js';
import { alertBanner, alertsAfter, alertsLeft } from './components/trading/tradeAlert.js';
import { createLoader, createWriter, writeKeepingPlace } from './loader.js';
import { ACTED_ATTRIBUTE, ENTER_ATTRIBUTE, createDrawn, createMotion, holdUntilDrawn } from './motion.js';
import { createRenewal } from './renewal.js';
import { roveKey } from './roving.js';
import { SEARCH_BOX_SELECTOR, isSearchKey } from './shortcuts.js';
import { keepSideways } from './sideways.js';
import { runSplash } from './splash.js';
import { playChime } from './sound.js';
import { createStore } from './store.js';
import { applyTheme, shownTheme } from './theme.js';
import { tipWiring } from './tooltips.js';
import { VIEWS } from './views/index.js';
// The look and the motion come last: they build on the stylesheets the frame and the views
// bring along above, and a rule of theirs has to win over a rule of the same weight there. The
// premium themes come after the look they override.
import './styles/theme.css';
import './styles/themes.css';
import './styles/motion.css';

// RuneLite's icons of the bosses (components/bossIcon.js). The bundler copies every PNG of their
// folder into the build, as it copies the logo, and each entry of this context of the folder is
// the address of a copy. The components get them by file name before anything is drawn.
const bossIconContext = import.meta.webpackContext('../../assets/boss-icons', { recursive: false, regExp: /\.png$/ });
const bossIcons = Object.fromEntries(
  bossIconContext
    .keys()
    .filter((key) => key.startsWith('./'))
    .map((key) => [key.slice(2), bossIconContext(key)]),
);
useBossIcons(bossIcons);

const api = window.gearscape;

const page = {
  logo: document.getElementById('logo'),
  nav: document.getElementById('nav'),
  navFoot: document.getElementById('nav-foot'),
  chip: document.getElementById('account-chip'),
  menu: document.getElementById('account-menu'),
  title: document.getElementById('page-title'),
  status: document.getElementById('sync-status'),
  sources: document.getElementById('sources'),
  refresh: document.getElementById('refresh'),
  update: document.getElementById('update-banner'),
  banner: document.getElementById('banner'),
  content: document.getElementById('content'),
};

// What the frame shows. `view` is the router: the id of the view on screen. `banner` is the
// payload of the last 'slayer-task-changed' that did not bring the Slayer view up, or null.
// `tradeAlerts`: the trade alerts that came since the player last put one away, { accountId, alert } each, the newest first.
// `update` is the { version, url } of a newer release the main process offered, or null for none
// or one the player dismissed.
// `sources`: whether the Sources panel of the top bar is open. `menu`: the account menu the chip
// opens, { data, failed, removing? } while it is open (data null until it has loaded; removing: the
// account whose removal it asks about), null while it is closed.
const store = createStore({ view: null, sync: null, account: null, busy: false, banner: null, notice: null, tradeAlerts: [], checkRequested: false, update: null, updateState: 'idle', updateReason: null, updatePercent: 0, updateFailedBefore: false, sources: false, menu: null, installed: null });

// The view that shows the current Slayer task. Opening it, by any means, takes the banner away:
// the view shows the task itself (plan D24).
const SLAYER_VIEW = 'slayer';

const viewStates = new Map(); // view id -> that view's own UI state, kept for the session
// What the state of every view holds as one object: the choices that are the user's way of
// reading and not one view's, kept for the session. The switch "Full list" of a setup is its
// `setupDetails` (fullListOf in components/setupPanel.js): the Bosses and the Slayer view read it.
const sharedState = {};

// Which writes into the content area animate (see motion.js): the view a navigation brings
// comes in, the control a click acted on answers, and nothing else moves. The two marks are
// attributes, which styles/motion.css reads.
const motion = createMotion({
  setEnter: (on) => page.content.toggleAttribute(ENTER_ATTRIBUTE, on),
  setActed(selector) {
    for (const element of page.content.querySelectorAll(`[${ACTED_ATTRIBUTE}]`)) element.removeAttribute(ACTED_ATTRIBUTE);
    if (selector === null) return;
    for (const element of page.content.querySelectorAll(selector)) element.setAttribute(ACTED_ATTRIBUTE, '');
    // What a control opened and the view marks `data-reveal` (the details of a slot of the setup
    // doll, which a narrow window puts below the inventory) is brought into sight.
    page.content.querySelector(`[data-reveal]:has([${ACTED_ATTRIBUTE}][aria-expanded="true"])`)?.scrollIntoView({ block: 'nearest' });
  },
});

// The card of an item of a setup (see tooltips.js). Its markup came with the view, as a
// popover named by the item's data-tip; the listeners below hand it the events of the page.
const tips = tipWiring(document);

// The one place where markup enters the page. The writer hands it markup that
// went through toString(), which escapes whatever is not the result of the
// html tag, and leaves out what an element already holds.
const writer = createWriter((element, markup) => {
  if (page.content.contains(element)) {
    motion.writing();
    tips.writing(element);
  }
  element.innerHTML = markup;
});
const setHtml = (element, safe, force = false) => writer.write(element, safe, force);

// Loads the views and keeps the one on screen up to date (see loader.js).
const loader = createLoader({
  api,
  // `force` is set for a navigation and for a reload a handler asked for: the user's doing. The
  // title of the top bar follows what the view shows (a boss that is open). A view whose open part
  // closed by itself says with `fromTop` in its state that the place on the page was of that part.
  show(safe, force) {
    if (!force && renewal.defers()) return;
    const state = loader.shown().state;
    if (state.fromTop === true) page.content.scrollTop = 0;
    delete state.fromTop;
    motion.arriving(() => keepSideways(page.content, () => writeKeepingPlace(writer, page.content, document, safe, force)), force);
    renderTitle();
    renewal.drawn();
  },
  showLoading(view) {
    motion.navigated();
    setHtml(page.content, loadingState(view.title), true);
    page.content.scrollTop = 0;
  },
  showError(view, error) {
    console.error(`View "${view.id}" failed:`, error);
    motion.arriving(() => setHtml(page.content, errorState(view.title, error), true));
  },
});

// A smoke run moves on only once the page has drawn what it shows (see motion.js): its steps
// follow each other faster than the screen is drawn. This is the one place that makes it wait;
// nothing outside a smoke run waits for a frame.
if (api.smoke) holdUntilDrawn(loader, createDrawn({ requestFrame: (run) => requestAnimationFrame(run) }));

// Loads a view that shows ages again as time goes by, while it can be seen (see renewal.js). A
// window that is minimised, hidden or covered by another one is a hidden page. The list of a
// dropdown closes when its view is written anew, so a turn is passed over while one is open.
const renewal = createRenewal({
  loader,
  isHidden: () => document.hidden,
  isBusy: () => page.content.querySelector('select:open') !== null,
});
document.addEventListener('visibilitychange', renewal.visibilityChanged);

// The title of the top bar: the view the router names, and what the view on screen says is open
// in it (view.crumb, such as the boss of the Bosses view), with the way back.
function renderTitle() {
  const view = viewById(VIEWS, store.get().view);
  const shown = loader.shown();
  const crumb = view !== null && shown.view === view && shown.data !== null && typeof view.crumb === 'function' ? view.crumb(shown.data, shown.state) : null;
  setHtml(page.title, pageTitle(view, crumb));
}

function renderFrame(state) {
  const status = syncStatus(state.sync, Date.now(), state.busy, state.account);
  // Written keeping the keyboard focus on the entry that was chosen, as the content area keeps it.
  writeKeepingPlace(writer, page.nav, document, navList(navViews(VIEWS, state.account?.mode), state.view));
  writeKeepingPlace(writer, page.navFoot, document, navFoot(VIEWS, state.view, state.installed));
  // The chip and the menu it opens keep the keyboard focus on the control that had it, as the
  // navigation does: a choice in the menu writes it anew.
  writeKeepingPlace(writer, page.chip, document, accountChip(state.account, state.sync, state.menu !== null));
  // Outside the content area as well.
  writeKeepingPlace(writer, page.menu, document, accountMenuPanel(state.menu));
  renderTitle();
  // The sync status opens where every section of the account came from and how old it is: its
  // words, a chevron, and what it opens in its name and under the pointer.
  const control = syncStatusControl(status);
  setHtml(page.status, control.markup);
  page.status.title = control.title;
  page.status.setAttribute('aria-label', control.label);
  page.status.dataset.tone = status.tone;
  page.status.setAttribute('aria-expanded', state.sources ? 'true' : 'false');
  setHtml(page.sources, state.sources ? sourcesPanel(state.account, Date.now()) : '');
  page.refresh.disabled = state.busy;
  // Outside the content area, so it is no business of the motion machine.
  setHtml(page.update, updateBanner(state));
  // The notice (silent-failure feedback) shares the banner slot with the task banner, so no new
  // element is needed in the page. It is outside the content area, so a view reload never wipes it.
  // Composed as an array (render joins it): a SafeHtml has no toString, so `a + b` would coerce to
  // "[object Object]" — the renderer must never string-concatenate two builder results.
  setHtml(page.banner, [noticeBanner(state.notice), alertBanner(state.tradeAlerts, Date.now()), taskBanner(state.banner, Date.now())]);
}

function stateOf(view) {
  if (!viewStates.has(view.id)) viewStates.set(view.id, { shared: sharedState });
  return viewStates.get(view.id);
}

// The patch that brings a view to its root (view.home), or null for a view that has none.
function homeOf(id) {
  const view = viewById(VIEWS, id);
  return typeof view?.home === 'function' ? view.home() : null;
}

// patch: an object merged into the view's own state before the view loads, such as the boss
// the Bosses view is to open (plan D23). Anything else is no patch.
function navigate(id, patch) {
  const view = viewById(VIEWS, id);
  if (view === null) return Promise.resolve();
  const state = stateOf(view);
  // A question about removing an account that the view asked (createRemoval) is taken back when
  // the view is gone to again: it does not wait there for the user's return.
  delete state.removing;
  if (patch !== null && typeof patch === 'object' && !Array.isArray(patch)) Object.assign(state, patch);
  store.set(view.id === SLAYER_VIEW ? { view: view.id, banner: null } : { view: view.id });
  const done = loader.navigate(view, state);
  renewal.navigated();
  return done;
}

// The active account the page was last told of, or null: what an event about an account is held against.
let toldOf = null;

// Follows an event about an account (afterAccountEvent): opens the view on screen anew, or loads it behind what stands there.
function followAccount(event, payload) {
  // Its prices are of the main game, and its trade is for the account it was found for.
  if (event === 'market-changed' || payload?.activeId !== toldOf) store.set({ tradeAlerts: [] });
  const shown = { accountId: toldOf, viewId: store.get().view, isChanging: loader.shown().state?.changing === true };
  const does = afterAccountEvent(shown, event, payload);
  if (event === 'account-changed') toldOf = payload?.activeId ?? null;
  if (does === 'open') navigate(store.get().view).catch((error) => console.error('The page could not be opened for another account:', error));
  if (does === 'reload') loader.reloadSoon();
}

// The page of the item an alert is about, or the list of the alerts where it is about none. The notice has done its part then.
function showAlert(itemId) {
  store.set({ tradeAlerts: [] });
  return navigate('ge-trading', viewById(VIEWS, 'ge-trading').opened(itemId))
    .catch((error) => console.error('The trade of an alert could not be shown:', error));
}

// Scrolls the view back just far enough that the start of one of its elements is in sight.
// A list that was written anew while the view was scrolled down (a search typed into a bar
// that stays in sight) is read from its first row, not from somewhere in its middle. How far
// below the top of the area the start has to stand, under such a bar, is the element's own
// scroll-margin-top. Nothing moves while the start is in sight.
function showStart(element) {
  const edge = page.content.getBoundingClientRect().top + (parseFloat(getComputedStyle(element).scrollMarginTop) || 0);
  const hidden = edge - element.getBoundingClientRect().top;
  if (hidden > 0) page.content.scrollTop -= hidden;
}

// Replaces the inside of one element of the view on screen. This is how a
// search box updates the list below it without being rendered anew itself.
// fromStart: the element is a list that is to be read from its first row (see showStart).
function patch(selector, safe, fromStart = false) {
  const element = page.content.querySelector(selector);
  if (element === null) return false;
  setHtml(element, safe, true);
  // The content area no longer holds what was last written into it as a whole.
  writer.forget(page.content);
  if (fromStart === true) showStart(element);
  return true;
}

// Puts the keyboard focus on an element of the view on screen: where a handler took away the
// control that had it (a button in a list it wrote anew). Returns whether the element is there.
function focus(selector) {
  const element = page.content.querySelector(selector);
  if (!(element instanceof HTMLElement)) return false;
  element.focus();
  return true;
}

// Whether the view on screen holds an element. It only reads: a smoke step looks with it for what
// the page drew (Getting there: smokeSeesWay of components/gettingThere.js).
function seen(selector) {
  return page.content.querySelector(selector) !== null;
}

// What a handler gets to work with. A reload a handler asks for always
// rewrites the view, because the handler may have left a control (a radio
// button, a select) in a state the markup does not describe.
function context() {
  const { state, data } = loader.shown();
  return { api, state, data, navigate, reload: () => loader.reload(true), patch, focus, seen };
}

// Where each section of an account came from and when: what the Sources panel lists.
const sectionsOf = (account) =>
  Object.fromEntries(
    Object.entries(account?.sections ?? {})
      .filter(([, section]) => section !== null && typeof section === 'object' && section.value !== null && section.value !== undefined)
      .map(([key, section]) => [key, { source: section.source, at: section.at }]),
  );

// The chip shows the name and the levels; the id is the account on screen, which a banner
// about a Slayer task must be of. The sources of its sections are for the Sources panel.
async function loadChip() {
  try {
    const answer = await api.account.get();
    store.set({
      account: answer && {
        id: answer.account.id,
        rsn: answer.account.rsn,
        mode: answer.account.mode,
        combatLevel: answer.derived.combatLevel,
        totalLevel: answer.derived.totalLevel,
        sections: sectionsOf(answer.account),
      },
    });
  } catch (error) {
    console.error('The account chip could not be loaded:', error);
  }
}

// Loads what the account menu shows, while it is open: the sync state, the settings and the known
// accounts. A menu closed meanwhile stays closed, and a question it asks stays asked.
async function loadMenu() {
  if (store.get().menu === null) return;
  try {
    const [sync, settings, accounts] = await Promise.all([api.accounts.state(), api.settings.get(), api.accounts.list()]);
    if (store.get().menu !== null) store.set({ menu: { ...store.get().menu, data: { sync, settings, accounts }, failed: false } });
  } catch (error) {
    console.error('The account menu could not be loaded:', error);
    if (store.get().menu !== null) store.set({ menu: { ...store.get().menu, data: null, failed: true } });
  }
}

// The account chip: opens the account menu, or closes it. Opened, the menu takes the keyboard
// focus, on the way of choosing that is in effect: it is a dialog over the view.
async function toggleMenu() {
  if (store.get().menu !== null) {
    store.set({ menu: null });
    return;
  }
  store.set({ menu: { data: null, failed: false }, sources: false });
  await loadMenu();
  if (store.get().menu === null) return;
  const target = page.menu.querySelector('[aria-pressed="true"]') ?? page.menu.querySelector('button, select');
  if (target instanceof HTMLElement) target.focus();
}

// Closes the account menu. The keyboard focus that was in it, or on the chip, goes back to the chip.
function closeMenu() {
  const inside = page.menu.contains(document.activeElement) || page.chip.contains(document.activeElement);
  store.set({ menu: null });
  if (inside) document.getElementById(CHIP_ID)?.focus();
}

// After a choice in the account menu: the menu, the chip and the view on screen show what it changed.
async function afterAccountChoice(ctx, change) {
  try {
    await change;
  } finally {
    await Promise.all([loadMenu(), loadChip(), ctx.reload()]);
  }
}

// The question before an account is removed (components/accountMenu.js), in the panel the chip
// opens and in the head of the Account view; the page is what it gets from here.
const removal = createRemoval({
  store,
  inPanel: (target) => target instanceof Node && page.menu.contains(target),
  focusInPanel(selector) {
    const element = page.menu.querySelector(selector);
    if (element instanceof HTMLElement) element.focus();
    return element instanceof HTMLElement;
  },
  refresh: () => Promise.all([loadMenu(), loadChip()]),
});

// "Manage accounts": the accounts in Settings, with the list of every one of them open. The keyboard
// focus goes to the title of the section, which brings it into sight from its top.
async function manageAccounts(ctx) {
  store.set({ menu: null });
  setFold({ shared: sharedState }, 'account-list', true);
  await ctx.navigate('settings');
  ctx.focus('[id="settings-accounts-title"]');
}

// The button "Sync now": runs every sync provider now, then shows what they found.
async function refreshNow() {
  if (store.get().busy) return;
  store.set({ busy: true });
  try {
    store.set({ sync: await api.sync.refresh() });
  } finally {
    store.set({ busy: false });
  }
  await Promise.all([loadChip(), loader.reload()]);
}

// Handlers every view can use. A view's own handler of the same name wins.
const GLOBAL = {
  actions: {
    // An entry of the navigation leads to the view's root: a view that shows a part of itself (a
    // boss the Bosses view opened) says with `home` what to merge into its state for that, so its
    // entry, also the one of the view on screen, goes back to its list.
    nav: (ctx, dataset) => ctx.navigate(dataset.view, homeOf(dataset.view)),
    reload: (ctx) => ctx.reload(),
    // The version at the foot of the sidebar: About in Settings, with what each version brought.
    about: async (ctx) => {
      setFold({ shared: sharedState }, 'news', true);
      await ctx.navigate('settings');
      ctx.focus('[id="fold-news"]');
    },
    refresh: refreshNow,
    // The main process opens the URL only when its host is on the allow-list, and returns false for
    // anything it would not open (so the Buy and Download links can fail). A false is surfaced rather
    // than swallowed: the player is told it did not open and where to go by hand. A thrown error is
    // caught by dispatch and shown as the generic notice.
    'open-external': async (ctx, dataset) => {
      const opened = await ctx.api.openExternal(dataset.url);
      if (opened === false) store.set({ notice: { text: `Couldn't open your browser. Go to ${dataset.url}`, tone: 'error' } });
    },
    // "Open setup" of the banner and of the task card: the Slayer view, which takes the banner away.
    'open-slayer': (ctx) => ctx.navigate(SLAYER_VIEW),
    'dismiss-banner': () => {
      store.set({ banner: null });
    },
    // "Dismiss" of the silent-failure notice.
    'dismiss-notice': () => {
      store.set({ notice: null });
    },
    // The notice of a trade alert: to the page of its item, to the list of them all, or away.
    'trade-alert-open': (ctx, { item }) => showAlert(Number(item)),
    'trade-alert-list': () => showAlert(null),
    'dismiss-trade-alert': () => {
      store.set({ tradeAlerts: [] });
    },
    // "Check for updates": asks the main process. Its answer is told to the player, which that of a
    // check of the background is not (frame.js).
    'check-update': (ctx) => {
      store.set(askForUpdate(store.get()));
      ctx.api.update.check();
    },
    // "Restart to update": the downloaded release is installed and the app relaunches.
    'restart-update': (ctx) => {
      store.set({ updateState: 'installing' });
      ctx.api.update.install();
    },
    // "Dismiss" of the update banner. It stays gone until the main process offers again, and a fresh
    // offer of the same version while it is dismissed brings it back, which is the point: the player
    // can put it off and be reminded. Dismissing also clears any update-in-progress state.
    'dismiss-update': () => {
      store.set({ update: null, updateState: 'idle' });
    },
    // The sync status of the top bar: opens or closes the Sources panel under it.
    sources: () => {
      store.set({ sources: !store.get().sources, menu: null });
    },
    // The account chip and the account menu it opens (components/accountMenu.js).
    'account-menu': toggleMenu,
    'account-follow': (ctx) => afterAccountChoice(ctx, followRuneLite(ctx)),
    'account-use': (ctx, dataset) => afterAccountChoice(ctx, useAccount(ctx, dataset)),
    // "Add an account by name": the Account view, with its menu open and the focus in the field.
    'account-add': async (ctx) => {
      store.set({ menu: null });
      setFold({ shared: sharedState }, 'accounts', true);
      await ctx.navigate('account');
      ctx.focus('[data-input="rsn"]');
    },
    // "Remove from GearScape" in the account menu: the control on the row of an account asks first,
    // in the menu itself; Cancel takes the question back, Remove removes the account.
    'account-remove-ask': (ctx, dataset, event) => removal.ask(ctx, removal.menuOf(event), dataset.id),
    'account-remove-cancel': (ctx, dataset, event) => removal.ask(ctx, removal.menuOf(event), null, dataset.id),
    'account-remove': (ctx, dataset, event) => removal.confirm(ctx, removal.menuOf(event), dataset),
    'account-manage': manageAccounts,
    // Opens or closes a fold of the view on screen ("Why this setup", "Key", …; components/fold.js).
    // Whether it is open is kept for the session in the state every view shares, and the view is
    // shown again, so what it holds fades in under the acted mark. A fold whose keys open each on
    // its own (an area of the diaries) is turned over for the key of its control.
    fold: (ctx, dataset) => (setFold(ctx.state, dataset.fold, null, dataset.key ?? null) ? ctx.reload() : undefined),
  },
  inputs: {
    // The account to show while nobody is logged in, from the account menu of the chip.
    'default-account': (ctx, value) => afterAccountChoice(ctx, setDefaultAccount(ctx, value)),
  },
};

// A Slayer task changed (amendment 11.8). The payload says what to show and whether the Slayer
// view is asked for; bannerAfter() weighs it against what is on screen. The view is brought up
// where it is asked for, or loaded again where it is on screen already. Nothing else moves: the
// window is not raised or focused.
function taskChanged(payload) {
  const { banner, view, account } = store.get();
  // A finished task is a completion, so it is one of the things the completion sound marks.
  if (payload?.kind === 'done') chimeIfOn();
  const next = bannerAfter(payload, { banner, viewId: view, accountId: account?.id ?? null });
  store.set({ banner: next.banner });
  if (!next.open) return;
  const shown = view === SLAYER_VIEW ? loader.reload() : navigate(SLAYER_VIEW);
  shown.catch((error) => console.error('The Slayer view could not be brought up:', error));
}

// Plays the completion sound unless it is muted. The setting is read each time: completions are
// rare, and this way a change takes effect without a restart. The default, and anything but a
// stored false, plays. A failure to read the setting is logged and nothing is played.
//
// One sync cycle can finish several things at once — a Slayer task and a quest, say, each its own
// event — so the chimes are coalesced: one sounds and the rest within a short window are passed
// over, for a single cue rather than a stack of overlapping ones.
const CHIME_COALESCE_MS = 500;
let lastChimeAt = 0;
function chimeIfOn() {
  api.settings
    .get()
    .then((settings) => {
      if (settings?.completionSound === false) return;
      const now = Date.now();
      if (now - lastChimeAt < CHIME_COALESCE_MS) return;
      lastChimeAt = now;
      playChime();
    })
    .catch((error) => console.error('The completion sound could not be played:', error));
}

// Runs the handler for a data-action or data-input name. A handler may be
// async; either way a failure is reported and never lost.
function dispatch(kind, name, call) {
  const handler = findHandler(kind, name, loader.shown().view, GLOBAL[kind]);
  if (handler === null) return;
  // A failed handler is logged for the developer and surfaced to the player as a transient notice,
  // so a click that did nothing no longer looks like a click that worked. The message is honest and
  // generic — it never stands in for a success. A handler that reloads its view in a finally still
  // does so, showing the true state beside the notice; one that throws before any reload leaves the
  // view as it was, which is correct — nothing changed.
  const failed = (error) => {
    console.error(`Handler "${name}" failed:`, error);
    store.set({ notice: { text: 'Something went wrong. Please try again.', tone: 'error' } });
  };
  try {
    Promise.resolve(call(handler, context())).catch(failed);
  } catch (error) {
    failed(error);
  }
}

const closest = (event, selector) => (event.target instanceof Element ? event.target.closest(selector) : null);

// One listener per kind of event for the whole page. Markup names its handler
// in data-action or data-input and never carries code.
document.addEventListener('click', (event) => {
  // A click anywhere but in the Sources panel or on the control that opens it closes the panel;
  // the same for the account menu and the chip.
  if (store.get().sources && closest(event, '#sources, #sync-status') === null) store.set({ sources: false });
  if (store.get().menu !== null && closest(event, '#account-menu, #account-chip') === null) store.set({ menu: null });
  const element = closest(event, '[data-action]');
  if (element === null || element.disabled) return;
  if (page.content.contains(element)) motion.clicked(element.dataset);
  dispatch('actions', element.dataset.action, (handler, ctx) => handler(ctx, element.dataset, event));
});

document.addEventListener('input', (event) => {
  const element = closest(event, '[data-input]');
  if (element === null) return;
  motion.typed();
  const value = element.type === 'checkbox' ? element.checked : element.value;
  dispatch('inputs', element.dataset.input, (handler, ctx) => handler(ctx, value, element));
});

// Enter in a field that names an action in data-enter runs that action, as a
// click on the button next to it would.
document.addEventListener('keydown', (event) => {
  if (event.key !== 'Enter' || event.isComposing) return;
  const element = closest(event, '[data-enter]');
  if (element === null) return;
  event.preventDefault();
  dispatch('actions', element.dataset.enter, (handler, ctx) => handler(ctx, element.dataset, event));
});

// Ctrl+F, and "/" outside a field, lead to the search box of the view on screen (see
// shortcuts.js), with what it holds selected so that typing replaces it. A view without a
// search box leaves both keys alone.
document.addEventListener('keydown', (event) => {
  if (!isSearchKey(event)) return;
  const box = page.content.querySelector(SEARCH_BOX_SELECTOR);
  if (!(box instanceof HTMLInputElement)) return;
  event.preventDefault();
  box.focus();
  box.select();
});

// 'error' does not bubble, so it is caught on the way down. An image the wiki
// could not deliver (offline, a renamed file) is hidden instead of shown broken,
// after a portrait has asked for the wiki's file itself (see itemIcon.js).
const retryPicture = createPictureRetry({
  // A picture of its own: the one in the page is hidden while it is missing, and Chromium loads no hidden one.
  load: (url) => new Promise((resolve, reject) => Object.assign(new Image(), { onload: resolve, onerror: reject, src: url })),
  wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
});

document.addEventListener(
  'error',
  (event) => {
    if (!(event.target instanceof HTMLImageElement)) return;
    pictureFailed(event.target);
    if (event.target.classList.contains('is-missing') && !api.smoke) retryPicture(event.target);
  },
  true,
);

// The card of an item of a setup: the pointer, the focus, a press and Escape (see tooltips.js).
document.addEventListener('pointerover', tips.pointerover);
document.addEventListener('pointerout', tips.pointerout);
document.addEventListener('focusin', tips.focusin);
document.addEventListener('focusout', tips.focusout);
document.addEventListener('pointerdown', tips.pointerdown);
// Escape closes a card; the arrow keys move between the items of a panel of a setup, which is
// one stop of the Tab key (see roving.js).
document.addEventListener('keydown', (event) => {
  tips.keydown(event);
  roveKey(event);
});

// Escape closes the Sources panel of the top bar and the account menu, and the focus goes back to
// the control that opened what it was in. A question of the menu is taken back first, and one of
// the Account view's menu while no panel is open.
document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape') return;
  if (store.get().sources) store.set({ sources: false });
  const back = removal.takeBack(context());
  if (back !== null) back.catch((error) => console.error('The question could not be taken back:', error));
  else if (store.get().menu !== null) closeMenu();
});
// 'scroll' does not bubble either. A card stands by its item; when the page moves under it, it goes.
document.addEventListener('scroll', tips.scroll, true);

// What a view does in a smoke run once it is on screen (view.smoke; most views
// have none). It gets `context` itself, not one context: each of its steps
// loads the view anew, so it asks for the context of the moment before each.
// Steps that throw are logged, which fails the run, and the next view still
// gets its turn.
async function smokeSteps(view) {
  try {
    await view?.smoke?.(context);
  } catch (error) {
    console.error(`The smoke steps of the view "${view.id}" failed:`, error);
  }
}

// The two task changes of a seeded smoke run (plan D37). The main process stores a new task as a
// sync of the exporter would (window.gearscape.smokeStep); its watcher sends the event, and this
// page has to answer it by itself, with nothing but its own subscription and frame. The tasks
// are the ones src/main/smoke.js stores for the two steps (smokeTaskSection). What does not come
// about within SMOKE_STEP_MS is logged as an error, which fails the run.
const DASHBOARD_VIEW = 'dashboard';
const SMOKE_STEP_MS = 5000;
const SMOKE_POLL_MS = 50;
const OPEN_SLAYER = '[data-action="open-slayer"]';

// Resolves to true once ready() is, or to false when SMOKE_STEP_MS have passed.
async function smokeSoon(ready) {
  const until = Date.now() + SMOKE_STEP_MS;
  while (!ready()) {
    if (Date.now() >= until) return false;
    await new Promise((resolve) => {
      setTimeout(resolve, SMOKE_POLL_MS);
    });
  }
  return true;
}

// Whether the view on screen is `id`, by the router and by what the loader last drew.
const onScreen = (id) => store.get().view === id && loader.shown().view?.id === id;
const bannerEmpty = () => page.banner.childElementCount === 0;
// The Slayer view is on screen and its task card shows the task `name`, of the tier `tier` when
// one is given.
function slayerShows(name, tier = null) {
  const task = loader.shown().data?.slayer?.task;
  return onScreen(SLAYER_VIEW)
    && task?.name === name
    && (tier === null || task.tier === tier)
    && page.content.querySelector('.task-name')?.textContent === name;
}

async function smokeTaskChanges() {
  const failed = (step, what) => console.error(`The smoke step "${step}" failed: ${what}`);

  // A new task from the exporter, with the setting on: the Slayer view comes up by itself.
  await navigate(DASHBOARD_VIEW);
  await api.smokeStep('new-task');
  if (!(await smokeSoon(() => slayerShows('Banshees') && bannerEmpty()))) {
    failed('new-task', `the Slayer view did not come up with the new task within ${SMOKE_STEP_MS} ms, or a banner was left`);
  }

  // The same with the setting off: a banner, and the view stays where it is until its button
  // is used.
  await navigate(DASHBOARD_VIEW);
  await api.smokeStep('new-task-quiet');
  if (!(await smokeSoon(() => page.banner.querySelector(OPEN_SLAYER) !== null))) {
    failed('new-task-quiet', `no banner with "Open setup" came within ${SMOKE_STEP_MS} ms`);
    return;
  }
  if (!onScreen(DASHBOARD_VIEW)) {
    failed('new-task-quiet', `the view changed by itself to "${store.get().view}"`);
    return;
  }
  // A click, as the user would give it: through the page's own listener and the global action.
  page.banner.querySelector(OPEN_SLAYER).click();
  if (!(await smokeSoon(() => slayerShows('Trolls', 'T1') && bannerEmpty()))) {
    failed('new-task-quiet', `"Open setup" did not bring up the Slayer view with the new task within ${SMOKE_STEP_MS} ms, or the banner stayed`);
  }
}

async function start() {
  // The opening animation. It fills the overlay's logo and lifts away on its own; a smoke run
  // removes it at once so the view sweep is untouched. Purely visual — the app boots underneath.
  runSplash(document.getElementById('splash'), { mark: logoMark, wordmark: logoWordmark, smoke: api.smoke });

  // The logo never changes, so it is written once and not with the frame.
  setHtml(page.logo, sidebarLogo({ mark: logoMark, wordmark: logoWordmark }));
  store.subscribe(renderFrame);
  renderFrame(store.get());

  // Subscribed before the first question is asked: an event sent earlier is
  // lost, and one sent after an answer was given must not be missed.
  api.on('account-changed', (payload) => {
    // A banner speaks of one account: it goes when another one becomes the active account.
    const { banner } = store.get();
    if (banner !== null && payload?.activeId !== banner.accountId) store.set({ banner: null });
    loadChip();
    followAccount('account-changed', payload);
  });
  // Where an account plays, or only the question about it, is another one now (main/market/desk.js).
  api.on('market-changed', (payload) => followAccount('market-changed', payload));
  api.on('slayer-task-changed', taskChanged);
  // The active account finished a quest, a diary tier or a Combat Achievement task: mark it with
  // the completion sound. Nothing on screen changes; the next sync reloads the views as ever.
  api.on('progress-completed', () => chimeIfOn());
  api.on('sync-status', (sync) => {
    store.set({ sync });
    if (reloadsOn(loader.shown().view, 'sync-status')) loader.reloadSoon();
    // An account menu that is open shows the accounts as they are now: one may have been removed.
    loadMenu();
  });
  api.on('data-status', () => {
    // What arrives while a dropdown is open waits for the next turn of the renewal.
    if (reloadsOn(loader.shown().view, 'data-status') && !renewal.holds()) loader.reloadSoon();
  });
  // The histories behind the best trade have arrived (main/trading/desk.js).
  api.on('trading-checked', () => {
    if (reloadsOn(loader.shown().view, 'trading-checked') && !renewal.holds()) loader.reloadSoon();
  });
  // Something was bought, sold or put up in the Grand Exchange, and it is written down (main/portfolio/watch.js).
  api.on('trades-seen', ({ accountId, itemIds }) => {
    if (accountId !== store.get().account?.id) return;
    store.set({ tradeAlerts: alertsLeft(store.get().tradeAlerts, itemIds) });
    if (reloadsOn(loader.shown().view, 'trades-seen') && !renewal.holds()) loader.reloadSoon();
  });
  // A trade alert was sent (main/trading/alerts.js): it stands on top of whichever page is open.
  api.on('trading-alert', (payload) => {
    store.set({ tradeAlerts: alertsAfter(store.get().tradeAlerts, payload, toldOf) });
    if (reloadsOn(loader.shown().view, 'trading-alert') && !renewal.holds()) loader.reloadSoon();
  });
  // A trade alert was clicked: the page of its item.
  api.on('trading-open', ({ itemId }) => showAlert(itemId));
  // What the portfolio of an account waited for is there, or did not come (main/portfolio/desk.js).
  api.on('portfolio-checked', ({ accountId }) => {
    if (accountId !== store.get().account?.id) return;
    if (reloadsOn(loader.shown().view, 'portfolio-checked') && !renewal.holds()) loader.reloadSoon();
  });
  // An alert of the gear was clicked. It can speak of several items, so Bank opens at its start.
  api.on('portfolio-open', () => navigate('bank', homeOf('bank'))
    .catch((error) => console.error('Bank could not be shown for an alert:', error)));
  // A newer version can be had and is being downloaded (packaged builds only). The whole payload is
  // kept, so Dismiss can clear it and a later offer bring it back.
  api.on('update-available', (update) => store.set({ update }));
  // How that and the checks go (main/updater.js). A successful install starts the app anew.
  api.on('update-status', (payload) => store.set(afterUpdateStatus(store.get(), payload)));

  await Promise.all([
    // Stored the moment it arrives, so a sync-status event that follows it is never overwritten.
    api.accounts.state().then((sync) => {
      store.set({ sync });
      toldOf ??= sync?.activeId ?? null;
    }),
    loadChip(),
    // Which build runs here and since when, and the look the app wears: the theme is put on the root
    // before the first view is drawn.
    // A stored premium theme is painted as the default while the app is locked (a failed licence
    // check counts as locked).
    Promise.all([api.settings.get(), api.license?.get?.().catch(() => null)]).then(([settings, license]) => {
      store.set({ installed: settings?.installed ?? null });
      applyTheme(shownTheme(settings?.theme, license?.unlocked === true));
    }).catch((error) => console.error('The settings could not be loaded:', error)),
  ]);
  if (VIEWS.length > 0) await navigate(VIEWS[0].id);

  // A smoke run opens every other view once as well, and each view that has
  // steps of its own for such a run takes them while it is on screen. A view
  // whose load or render throws logs an error, and any error fails the run.
  if (api.smoke) {
    await smokeSteps(VIEWS[0]);
    for (const view of VIEWS.slice(1)) {
      await navigate(view.id);
      await smokeSteps(view);
    }
    // With an account on screen (the seeded pass) the page then answers two task changes.
    if (store.get().account !== null) {
      await smokeTaskChanges().catch((error) => console.error('The smoke task changes failed:', error));
    }
    // It also waits for the logo. A bundled image that does not arrive (a
    // wrong address, a policy that refuses it) is hidden without a word by the
    // listener above, so it is reported here.
    for (const image of page.logo.querySelectorAll('img')) {
      await image.decode().catch(() => console.error(`The image ${image.src} did not load`));
    }
    // And for every icon of a boss the table names, whether a view showed it or not.
    for (const file of BOSS_ICON_FILES) {
      if (typeof bossIcons[file] !== 'string') {
        console.error(`The boss icon ${file} is not in the build`);
        continue;
      }
      const image = new Image();
      image.src = bossIcons[file];
      await image.decode().catch(() => console.error(`The image ${image.src} did not load`));
    }
  }
}

start()
  .catch((error) => console.error('PvMCore could not start:', error))
  // Tells a smoke run that the first screen is up. It is sent after a failed
  // start too: the run then fails on the logged error instead of timing out.
  .finally(() => api.ready());
