// Skilling view (stage 3b part 2 plan, 5.2 and 5.3): the skills that are not trained by fighting as a
// grid, and one skill at a time with the setups it offers: its general setup, the places whose wiki page
// has a gear table of its own, and its bosses. The main process sends the finished view models (a
// SkillsView, a SkillView and a SetupView); this file lays them out and keeps which skill and which of
// its setups are open. The setup is drawn by the panel the Bosses and the Slayer view draw theirs with,
// and the row that picks it is the one of the setups a Slayer task offers. Every sentence about the
// account is a reason of the catalogue; what the view writes itself are headings, labels of controls
// and notices about the app's own data.
import '../styles/blocks.css';
import '../styles/bosses.css';
import '../styles/slayer.css';
import '../styles/skilling.css';
import { formatNumber } from '../../shared/format.js';
import { GEAR_SLOTS } from '../../shared/setup/gearCell.js';
import { skillIconUrl } from '../../shared/skills.js';
import { emptyState } from '../components/emptyState.js';
import { fold, foldOpen, openFolds, setFold } from '../components/fold.js';
import { staleChip } from '../components/freshnessChip.js';
import { connectPointer } from '../components/getConnected.js';
import { itemIcon } from '../components/itemIcon.js';
import { MARKET_FIELDS, QUESTION_ACTIONS, closedMarket } from '../components/market/handlers.js';
import { quietReasonLine } from '../components/reasonLine.js';
import { SETUP_MODES, fullListOf, setupPanel, toggleFullList, toggleRiskMode, wikiPageUrl } from '../components/setupPanel.js';
import { datasetLabel } from '../datasetLabels.js';
import { html } from '../html.js';

// What load() ties to the account the skills came back for: the skill open, which of its setups, and
// what was opened on it.
const ACCOUNT_FIELDS = ['skill', 'place', 'expanded', 'inventoryTab', ...MARKET_FIELDS];
const MAX_LEVEL = 99;
// Without one of these two the main process builds no setup of a place, whatever the wiki has.
const SETUP_SOURCES = ['gear-tables', 'equipment'];
// Where a place lies, where that is the Wilderness, as the boss list words it.
const WILDERNESS_ZONES = { in: 'Wilderness', approach: 'Through the Wilderness' };

const NO_ACCOUNT_TEXT = 'The skills of an account and what to wear for each are shown here once an account is connected.';
const CHOICES_LABEL = 'Setup';
const CHOICES_TITLE = 'Setup for this skill';
const MORE_PLACES = 'More places';
const SHOW_GENERAL = 'Show the general setup';
const NO_GEAR_TABLE = 'The wiki has no gear table for this boss.';
const SKILL_FAILED = 'This skill could not be shown because of an error in GearScape. The other skills are not affected.';
const SETUP_FAILED = 'The setup of this skill could not be shown because of an error in GearScape. The rest of the page is not affected.';

const listOf = (value) => (Array.isArray(value) ? value : []);
const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isText = (value) => typeof value === 'string' && value !== '';
const isDigits = (value) => typeof value === 'string' && /^\d+$/.test(value);
const pressed = (yes) => (yes ? 'true' : 'false');

// accountId: the account of what a skill was chosen from (a step of Next steps). key: that skill. → the
// patch a navigation to this view merges into its state to open the skill on its general setup: nothing
// of another account, or of the skill that was open before, is kept.
export function openSkillPatch(accountId, key) {
  return { ...Object.fromEntries(ACCOUNT_FIELDS.map((field) => [field, undefined])), accountId, skill: key };
}

// --- What the view holds ------------------------------------------------------------------------

// The row of the grid a skill's key names, null when it names none.
const rowOf = (list, key) => (isText(key) ? listOf(list?.skills).find((row) => isRecord(row) && row.key === key) ?? null : null);

// The SkillView on screen: the one of the skill that is open, built for the account of the grid; null
// while another one (an answer that came late) or none is held.
function shownSkill(data, state) {
  const skill = data?.skill;
  const open = rowOf(data?.list, state?.skill);
  return open !== null && isRecord(skill) && skill.accountId === data.list.accountId && skill.skill?.key === open.key ? skill : null;
}

const choicesOf = (skill) => listOf(skill?.choices).filter(isRecord);

// The setup of a skill that is on screen: the one that was picked, else the first, its general setup.
const chosenOf = (skill, state) => choicesOf(skill).find((choice) => choice.activityId === state?.place) ?? choicesOf(skill)[0] ?? null;

// Whether a place has no setup because its page has none, and not because the pages are not here.
const withoutTable = (skill, choice) => choice?.state === 'noTable' && !listOf(skill?.missing).some((name) => SETUP_SOURCES.includes(name));

// The SetupView on screen when it is the setup that is picked, built for the account of the grid.
function shownSetup(data, state) {
  const skill = shownSkill(data, state);
  const choice = chosenOf(skill, state);
  const setup = data?.setup;
  return choice !== null && isRecord(setup) && setup.accountId === skill.accountId && setup.activity?.id === choice.activityId ? setup : null;
}

// --- The grid -----------------------------------------------------------------------------------

// What the app says about its own data: which wiki datasets have not arrived.
function notices(view) {
  const missing = listOf(view.missing).map(datasetLabel).join(', ');
  return missing === '' ? '' : html`<div class="note-box">Some wiki data is not downloaded yet: ${missing}. Parts of this page may be incomplete. Check the connection, then use Update wiki data under Settings.</div>`;
}

// How old the bank the tools and the setups are taken from is, where it is older than a day.
function bankChip(bank, now) {
  if (bank?.known !== true) return '';
  const chip = staleChip({ label: 'Bank', source: bank.source, at: bank.at }, now);
  return chip === '' ? '' : html`<div class="chip-row">${chip}</div>`;
}

// The wiki's icon of a skill, as the skills of the Account view have it. The name stands beside it.
const skillIcon = (name) => html`<img class="skill-tile-icon" src="${skillIconUrl(name)}" alt="" width="25" height="25" loading="lazy">`;
const levelClass = (level) => (level === null ? 'level-unknown' : level >= MAX_LEVEL ? 'level-max' : 'level-known');
const levelOf = (row) => (Number.isInteger(row?.level) ? row.level : null);
const placesText = (n) => (Number.isInteger(n) && n > 0 ? `${formatNumber(n)} ${n === 1 ? 'place' : 'places'}` : '');

// One skill as one button: its icon and name, how many places it has, the tool the account uses for it
// and its level. A level that is not known is "?", never 1.
function skillTile(row) {
  const level = levelOf(row);
  const tool = isRecord(row.tool) ? row.tool : null;
  const places = placesText(row.places);
  const spoken = [row.name, level === null ? 'level not known' : `level ${level}`, places, tool?.wikiName ?? ''].filter((part) => part !== '').join(', ');
  return html`<button type="button" class="skill-tile" id="skill-${row.key}" data-action="open-skill" data-skill="${row.key}" aria-label="${spoken}">${skillIcon(row.name)}<span class="skill-tile-words"><span class="skill-tile-name">${row.name}</span><span class="skill-tile-places">${places}</span></span>${
    tool === null ? '' : html`<span class="skill-tile-tool" title="${tool.wikiName}">${itemIcon({ name: tool.wikiName, image: tool.image })}</span>`
  }<span class="skill-tile-level ${levelClass(level)}">${level ?? '?'}</span></button>`;
}

// Where the gear of the seven other skills is: the one line under the grid.
const FIGHTING = html`<p class="skilling-fighting">Attack, Strength, Defence, Hitpoints, Ranged, Magic and Slayer are trained by fighting. Their gear is under <button type="button" class="link" data-action="nav" data-view="slayer">Slayer</button> and <button type="button" class="link" data-action="nav" data-view="bosses">Bosses</button>.</p>`;

function gridView(list, now) {
  const skills = listOf(list.skills).filter(isRecord);
  return html`<div class="stack">
    <div class="section-header"><div class="section-title">Skilling</div><div class="section-desc">Pick a skill to see its gear and setup.</div></div>
    ${notices(list)}
    ${bankChip(list.bank, now)}
    ${skills.length === 0 ? emptyState('No skills', 'The list of skills is empty.') : html`<div class="skilling-grid">${skills.map(skillTile)}</div>`}
    ${FIGHTING}
  </div>`;
}

// --- The page of a skill ------------------------------------------------------------------------

// What a choice asks that the account is known not to have ("needs Mining 50"), and what is not known
// ("Eagles' Peak: not known").
const asked = (choice, status) => listOf(choice.requires).filter((entry) => isRecord(entry) && entry.status === status).map((entry) => entry.text);
const needsOf = (choice) => asked(choice, 'unmet').map((text) => `needs ${text}`);
const unsureOf = (choice) => asked(choice, 'unknown').map((text) => `${text}: not known`);

// One setup to pick: its name, where it lies in the Wilderness, what the account lacks for it and, in
// full, what is not known of that; in the row the last stands under the pointer until it is on screen.
// index: its place among the choices, which names its id, so the keyboard focus finds it again in the row
// as in the list.
function choiceButton(choice, index, { shown, full }) {
  const zone = choice.wilderness?.zone;
  const unsure = unsureOf(choice);
  return html`<button type="button" class="setup-seg setup-pick" id="skilling-choice-${index}" data-action="skilling-choose" data-choice="${choice.activityId}" aria-pressed="${pressed(shown)}"${
    full || unsure.length === 0 ? '' : html` title="${unsure.join(' · ')}"`
  }><span class="setup-pick-label">${choice.label}</span>${typeof zone === 'string' && Object.hasOwn(WILDERNESS_ZONES, zone) ? html`<span class="setup-pick-word">${WILDERNESS_ZONES[zone]}</span>` : ''}${
    needsOf(choice).map((need) => html`<span class="setup-pick-need">${need}</span>`)
  }${full ? unsure.map((text) => html`<span class="setup-pick-word">${text}</span>`) : ''}</button>`;
}

// The setups of the skill as one row, the general one first and the one on screen pressed, and behind "More
// places (2)" those the account cannot go to yet and those whose page has no gear table, each with what it
// needs. One of them that is on screen stands in the row while the list is closed, as the setups of a boss
// do. A setup that waits for its wiki data keeps its place. Nothing for a skill with its general setup alone.
function choicesRow(skill, state, open) {
  const choices = choicesOf(skill);
  if (choices.length < 2) return '';
  const chosen = chosenOf(skill, state);
  const closed = (choice) => choice.kind !== 'general' && (choice.state === 'locked' || withoutTable(skill, choice));
  const more = choices.filter(closed);
  const row = choices.filter((choice) => !closed(choice) || (choice === chosen && !open));
  const button = (choice, full) => choiceButton(choice, choices.indexOf(choice), { shown: choice === chosen, full: full || choice === chosen });
  return html`<div class="slayer-killing"><span class="task-fact-label">${CHOICES_LABEL}</span><div class="slayer-choices" role="group" aria-label="${CHOICES_TITLE}">${row.map((choice) => button(choice, false))}</div></div>${
    fold('skillPlaces', `${MORE_PLACES} (${more.length})`, open, more.length === 0 ? '' : html`<div class="setup-more-list" role="group" aria-label="${MORE_PLACES}">${more.map((choice) => button(choice, true))}</div>`)
  }`;
}

// The card under the head: which setup is on screen, what the next level completes, the next tool, and
// that an outfit kept in the player's house is not seen. Each is said where it is of use: the goal on the
// general setup, the tool where the setup is worked with it, the house where an outfit of the bank is worn.
// Nothing for a skill of which nothing is said.
function skillCard(skill, setup, state) {
  const row = choicesRow(skill, state, foldOpen(state, 'skillPlaces'));
  const choice = chosenOf(skill, state);
  const lines = [
    choice?.kind === 'general' ? skill.goal : null,
    ...(choice?.tool === true ? listOf(skill.next) : []),
    choice?.outfit === true && setup?.result?.mode === 'bank' ? skill.house : null,
  ].map((line) => quietReasonLine(line, state.now)).filter((line) => line !== '');
  if (row === '' && lines.length === 0) return '';
  return html`<section class="card task-card skill-card">${row}${lines.length === 0 ? '' : html`<div class="skill-lines">${lines}</div>`}</section>`;
}

// state: the view state. → the state of the setup panel, as the Slayer view hands it; the place is named in
// the row above.
const panelState = (state) => ({ now: state.now, expanded: state.expanded, inventoryTab: state.inventoryTab, details: fullListOf(state), folds: openFolds(state), named: true, market: state });

// The setup that is picked; that its page has no gear table, with the way to the general setup; or that
// it could not be built. Nothing while another one is held.
function setupCard(data, skill, state) {
  const choice = chosenOf(skill, state);
  const setup = shownSetup(data, state);
  let content = '';
  if (withoutTable(skill, choice)) {
    const note = quietReasonLine(choice.note, state.now);
    content = html`<div class="note-box">${note === '' ? NO_GEAR_TABLE : note}</div><button type="button" class="btn btn-sm skill-general" data-action="skilling-choose" data-choice="${choicesOf(skill)[0].activityId}">${SHOW_GENERAL}</button>`;
  } else if (data.setupFailed === true) content = html`<div class="note-box">${SETUP_FAILED}</div>`;
  else if (setup !== null) content = setupPanel({ ...setup, taskSwitch: false }, panelState(state));
  return content === '' ? '' : html`<section class="card"><div class="card-header"><div class="card-title">Setup</div></div>${content}</section>`;
}

// The way to a page of the wiki: that of the place or the boss on screen, as the Bosses view has it, and the
// training guide of the skill. A place that is a part of the guide has the one button.
function wikiButton(title, label) {
  const url = wikiPageUrl(title);
  return url === null ? '' : html`<button type="button" class="btn btn-sm" data-action="open-external" data-url="${url}" title="${title} on the wiki">${label}</button>`;
}
function wikiButtons(skill, state) {
  const page = chosenOf(skill, state)?.page ?? null;
  return html`${page === null || page === skill?.guide ? '' : wikiButton(page, 'Wiki')}${wikiButton(skill?.guide, 'Wiki guide')}`;
}

// One skill: its head, which takes the keyboard focus when the page opens, then the row that picks the
// setup, then the setup. The way back to the grid is the crumb of the top bar (view.crumb).
function skillPage(row, data, state) {
  const skill = shownSkill(data, state);
  const level = levelOf(skill ?? row);
  return html`<div class="stack">
    ${notices(skill ?? data.list)}
    <div class="boss-detail-head" id="skill-page" tabindex="-1">${skillIcon(row.name)}<h2 class="boss-title">${row.name}</h2><span class="skill-head-level">${level === null ? 'Level not known' : `Level ${level}`}</span><span class="boss-head-actions">${wikiButtons(skill, state)}</span></div>
    ${bankChip(data.list.bank, state.now)}
    ${data.skillFailed === true ? html`<div class="note-box">${SKILL_FAILED}</div>` : ''}
    ${skill === null ? '' : html`${skillCard(skill, shownSetup(data, state), state)}${setupCard(data, skill, state)}`}
  </div>`;
}

// --- Loading ------------------------------------------------------------------------------------

async function setupFor(api, activityId) {
  try {
    // No variant is sent: the choice the account stored selects it.
    return { setup: await api.setup.get(activityId, null), setupFailed: false };
  } catch (error) {
    // The skill stays on screen and says its setup could not be shown; the error is in the log.
    console.error(`The setup "${activityId}" of a skill could not be loaded:`, error);
    return { setup: null, setupFailed: true };
  }
}

function forgetSetupState(state) {
  for (const field of ['expanded', 'inventoryTab', ...MARKET_FIELDS]) delete state[field];
}

// The skills a smoke run opens, and how many of their places.
const SMOKE_SKILLS = ['mining', 'woodcutting', 'cooking'];
const SMOKE_PLACES = 2;
export const SMOKE_SKILLING_SIGHT = '.setup-panel';
const smokeFailed = (what) => console.error(`The smoke steps of Skilling failed: ${what}`);

const view = {
  id: 'skilling',
  title: 'Skilling',
  // The setups are built from the wiki datasets, so they change when those arrive.
  reloadOn: ['data-status'],

  // What its entry of the navigation merges into its state: the grid, with no skill open.
  home() {
    return { skill: undefined, place: undefined, expanded: undefined, inventoryTab: undefined, ...closedMarket() };
  },

  // What the top bar says after the title while a skill is open: its name, with the way back.
  crumb(data, state) {
    const open = rowOf(data?.list, state?.skill);
    return open === null ? null : { label: open.name, back: 'close-skill' };
  },

  // Resolves to { list: SkillsView|null, skill: SkillView|null, skillFailed, setup: SetupView|null,
  // setupFailed }. list is null while no account is active; skill is asked for while one of the grid is
  // open, then the setup of it that is picked; skillFailed and setupFailed say that asking for one threw.
  async load(api, state) {
    const list = await api.skilling.list();
    const base = { list, skill: null, skillFailed: false, setup: null, setupFailed: false };
    // The view state lives for the session. It is tied to an account here: the skill open, and what was
    // opened on it, are gone before anything is asked for another account.
    const accountId = isRecord(list) && isText(list.accountId) ? list.accountId : null;
    if (state.accountId !== accountId) {
      for (const field of ACCOUNT_FIELDS) delete state[field];
      state.accountId = accountId;
    }
    const open = rowOf(list, state.skill);
    if (open === null) return base;
    let skill;
    try {
      skill = await api.skilling.get(open.key);
    } catch (error) {
      console.error(`The skill "${open.key}" could not be loaded:`, error);
      return { ...base, skillFailed: true };
    }
    const choice = chosenOf(skill, state);
    if (choice === null || withoutTable(skill, choice)) return { ...base, skill };
    return { ...base, skill, ...(await setupFor(api, choice.activityId)) };
  },

  // state: { now, accountId?, skill?: key, place?: activityId, expanded?, inventoryTab?,
  //          shared?: { setupDetails?, folds? } }
  // A `skill` that is none of the grid is treated as not set, and so is a `place` the skill does not have.
  render(data, state) {
    const list = data?.list ?? null;
    if (!isRecord(list)) return connectPointer(NO_ACCOUNT_TEXT);
    const open = rowOf(list, state.skill);
    return open === null ? gridView(list, state.now) : skillPage(open, data, state);
  },

  actions: {
    // Opens a skill of the grid on its general setup. The page is shown through navigate, which starts
    // it from its top, as a boss is; the keyboard focus goes to its head.
    async 'open-skill'(ctx, dataset) {
      if (rowOf(ctx.data?.list, dataset.skill) === null) return;
      ctx.state.skill = dataset.skill;
      delete ctx.state.place;
      forgetSetupState(ctx.state);
      await ctx.navigate(view.id);
      ctx.focus('[id="skill-page"]');
    },

    // The way back to the grid, from the crumb of the top bar. The focus goes to the skill that was open.
    async 'close-skill'(ctx) {
      const was = rowOf(ctx.data?.list, ctx.state.skill);
      for (const field of ACCOUNT_FIELDS) delete ctx.state[field];
      await ctx.reload();
      if (was !== null) ctx.focus(`[id="skill-${was.key}"]`);
    },

    // Shows another setup of the skill. Only one of the skill on screen is taken. What was expanded
    // belonged to the setup before, and one picked from "More places" stands in the row now.
    async 'skilling-choose'(ctx, dataset) {
      const index = choicesOf(shownSkill(ctx.data, ctx.state)).findIndex((choice) => choice.activityId === dataset.choice);
      if (index < 0) return;
      ctx.state.place = dataset.choice;
      forgetSetupState(ctx.state);
      if (foldOpen(ctx.state, 'skillPlaces')) setFold(ctx.state, 'skillPlaces', false);
      await ctx.reload();
      ctx.focus(`[id="skilling-choice-${index}"]`);
    },

    // The controls of the setup, as the Bosses and the Slayer view have them. The mode is a setting of
    // the app: it holds for every setup and every account. The view is shown again even when saving
    // failed, as the main process keeps the change for the session.
    async 'setup-mode'(ctx, dataset) {
      if (!SETUP_MODES.some(([mode]) => mode === dataset.mode)) return;
      try {
        await ctx.api.settings.set({ setupMode: dataset.mode });
      } finally {
        await ctx.reload();
      }
    },

    // Stores the variant as the account's choice for the setup on screen.
    async 'setup-variant'(ctx, dataset) {
      const setup = shownSetup(ctx.data, ctx.state);
      if (setup === null || !isText(dataset.variant)) return;
      try {
        await ctx.api.setup.choose(setup.activity.id, dataset.variant, setup.accountId);
      } finally {
        forgetSetupState(ctx.state);
        if (foldOpen(ctx.state, 'setups')) setFold(ctx.state, 'setups', false);
        await ctx.reload();
      }
    },

    'setup-details'(ctx, dataset) {
      toggleFullList(ctx.state, dataset?.show);
      return ctx.reload();
    },

    'setup-toggle'(ctx, dataset) {
      if (!GEAR_SLOTS.includes(dataset.slot)) return undefined;
      const expanded = isRecord(ctx.state.expanded) ? ctx.state.expanded : {};
      ctx.state.expanded = { ...expanded, [dataset.slot]: expanded[dataset.slot] !== true };
      return ctx.reload();
    },

    // "I can't use this": adds the item to the marks of the account the setup was built for.
    async 'setup-unusable'(ctx, dataset) {
      const setup = shownSetup(ctx.data, ctx.state);
      if (!isDigits(dataset.item) || setup === null) return;
      const id = Number(dataset.item);
      const unusable = listOf(setup.unusable);
      try {
        if (!unusable.includes(id)) await ctx.api.account.setManual({ unusable: [...unusable, id] }, setup.accountId);
      } finally {
        await ctx.reload();
      }
    },

    'setup-inventory'(ctx, dataset) {
      if (!isDigits(dataset.index)) return undefined;
      ctx.state.inventoryTab = Number(dataset.index);
      return ctx.reload();
    },

    // The switch "Wilderness risk mode" of a place in the Wilderness, kept for that place.
    'setup-risk'(ctx) {
      return toggleRiskMode(ctx, shownSetup(ctx.data, ctx.state));
    },

    ...QUESTION_ACTIONS,
  },

  inputs: {},

  // What a smoke run does once the view is on screen: it opens three skills on their general setup and
  // the first place open to the account of two of them, where the page must draw the setup panel each
  // time, shows the first setup of each skill as the wiki's lists and from the bank again, and goes back
  // to the grid. What the page does not draw is logged, which fails the run. Nothing is done while no
  // account is active. getContext() gives the handler context of the moment; it is read again after every
  // step, because every step loads the view anew.
  async smoke(getContext) {
    if (!isRecord(getContext().data?.list)) return;
    const sees = (what) => {
      if (getContext().seen?.(SMOKE_SKILLING_SIGHT) !== true) smokeFailed(`${what} shows no setup`);
    };
    let places = 0;
    for (const key of SMOKE_SKILLS) {
      await view.actions['open-skill'](getContext(), { skill: key });
      sees(`the page of the skill "${key}"`);
      await view.actions['setup-mode'](getContext(), { mode: 'recommended' });
      await view.actions['setup-mode'](getContext(), { mode: 'bank' });
      const { data, state } = getContext();
      const place = choicesOf(shownSkill(data, state)).find((choice) => choice.kind === 'place' && choice.state === 'open');
      if (place !== undefined && places < SMOKE_PLACES) {
        places += 1;
        await view.actions['skilling-choose'](getContext(), { choice: place.activityId });
        sees(`the place "${place.label}"`);
      }
      await view.actions['close-skill'](getContext(), {});
    }
    if (places < SMOKE_PLACES) smokeFailed(`${places} of ${SMOKE_PLACES} places are open to the account`);
  },
};

export default view;
