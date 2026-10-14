// Renderer entry: connects the frame, the views and window.gearscape to the
// page. Everything that needs the DOM is here; what can be worked out without
// it lives in frame.js, loader.js, the components and the views. This is the
// only file that writes markup into the page and the only one that listens
// for events.
import './styles/app.css';
// The bundler copies the two images into the build; each import is the address
// of the copy, as the page has to ask for it.
import logoMark from '../../assets/logo-mark.png';
import logoWordmark from '../../assets/logo-wordmark.png';
import {
  accountChip,
  errorState,
  findHandler,
  loadingState,
  navList,
  reloadsOn,
  sidebarLogo,
  syncStatus,
  viewById,
} from './frame.js';
import { BOSS_ICON_FILES, useBossIcons } from './components/bossIcon.js';
import { pictureFailed } from './components/itemIcon.js';
import { createLoader, createWriter, writeKeepingPlace } from './loader.js';
import { ACTED_ATTRIBUTE, ENTER_ATTRIBUTE, createDrawn, createMotion, holdUntilDrawn } from './motion.js';
import { roveKey } from './roving.js';
import { SEARCH_BOX_SELECTOR, isSearchKey } from './shortcuts.js';
import { createStore } from './store.js';
import { tipWiring } from './tooltips.js';
import { VIEWS } from './views/index.js';
// The look and the motion come last: they build on the stylesheets the frame and the views
// bring along above, and a rule of theirs has to win over a rule of the same weight there.
import './styles/theme.css';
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
  chip: document.getElementById('account-chip'),
  title: document.getElementById('page-title'),
  status: document.getElementById('sync-status'),
  refresh: document.getElementById('refresh'),
  content: document.getElementById('content'),
};

// What the frame shows. `view` is the router: the id of the view on screen.
const store = createStore({ view: null, sync: null, account: null, busy: false });

const viewStates = new Map(); // view id -> that view's own UI state, kept for the session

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
  // `force` is set for a navigation and for a reload a handler asked for: the user's doing.
  show: (safe, force) => motion.arriving(() => writeKeepingPlace(writer, page.content, document, safe, force), force),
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

function renderFrame(state) {
  const view = viewById(VIEWS, state.view);
  const status = syncStatus(state.sync, Date.now(), state.busy);
  setHtml(page.nav, navList(VIEWS, state.view));
  setHtml(page.chip, accountChip(state.account, state.sync));
  page.title.textContent = view === null ? 'GearScape' : view.title;
  page.status.textContent = status.text;
  page.status.title = status.text;
  page.status.dataset.tone = status.tone;
  page.refresh.disabled = state.busy;
}

function stateOf(view) {
  if (!viewStates.has(view.id)) viewStates.set(view.id, {});
  return viewStates.get(view.id);
}

function navigate(id) {
  const view = viewById(VIEWS, id);
  if (view === null) return Promise.resolve();
  store.set({ view: view.id });
  return loader.navigate(view, stateOf(view));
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

// What a handler gets to work with. A reload a handler asks for always
// rewrites the view, because the handler may have left a control (a radio
// button, a select) in a state the markup does not describe.
function context() {
  const { state, data } = loader.shown();
  return { api, state, data, navigate, reload: () => loader.reload(true), patch, focus };
}

async function loadChip() {
  try {
    const answer = await api.account.get();
    store.set({ account: answer && { rsn: answer.account.rsn, combatLevel: answer.derived.combatLevel } });
  } catch (error) {
    console.error('The account chip could not be loaded:', error);
  }
}

// The Refresh button: runs every sync provider now, then shows what they found.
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
    nav: (ctx, dataset) => ctx.navigate(dataset.view),
    reload: (ctx) => ctx.reload(),
    refresh: refreshNow,
    // The main process opens the URL only when its host is on the allow-list.
    'open-external': (ctx, dataset) => ctx.api.openExternal(dataset.url),
  },
  inputs: {},
};

// Runs the handler for a data-action or data-input name. A handler may be
// async; either way a failure is reported and never lost.
function dispatch(kind, name, call) {
  const handler = findHandler(kind, name, loader.shown().view, GLOBAL[kind]);
  if (handler === null) return;
  const failed = (error) => console.error(`Handler "${name}" failed:`, error);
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
document.addEventListener(
  'error',
  (event) => {
    if (event.target instanceof HTMLImageElement) pictureFailed(event.target);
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

async function start() {
  // The logo never changes, so it is written once and not with the frame.
  setHtml(page.logo, sidebarLogo({ mark: logoMark, wordmark: logoWordmark }));
  store.subscribe(renderFrame);
  renderFrame(store.get());

  // Subscribed before the first question is asked: an event sent earlier is
  // lost, and one sent after an answer was given must not be missed.
  api.on('account-changed', () => {
    loadChip();
    loader.reloadSoon();
  });
  api.on('sync-status', (sync) => {
    store.set({ sync });
    if (reloadsOn(loader.shown().view, 'sync-status')) loader.reloadSoon();
  });
  api.on('data-status', () => {
    if (reloadsOn(loader.shown().view, 'data-status')) loader.reloadSoon();
  });

  await Promise.all([
    // Stored the moment it arrives, so a sync-status event that follows it is never overwritten.
    api.accounts.state().then((sync) => store.set({ sync })),
    loadChip(),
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
  .catch((error) => console.error('GearScape could not start:', error))
  // Tells a smoke run that the first screen is up. It is sent after a failed
  // start too: the run then fails on the logged error instead of timing out.
  .finally(() => api.ready());
