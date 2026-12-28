// "What do I need" (the stage 3b part 1 plan, D14; 5.7, 5.10; amendment 15): the part of a step's
// page that says what the step needs, by the kind of its panel. A quest: its requirements with their
// marks, the items it needs with what was found of each, the enemies with the way to the boss where
// the boss list has it, its start, its place in the Optimal quest guide and the wiki's note for
// ironmen. A diary tier: its requirements, the earlier tiers of the area not done, and its rewards,
// those that matter first and the rest behind a fold. The Combat Achievement tier: the points held and
// needed and the bosses with open tasks of it. A milestone: how the account has it, its requirements,
// its bosses and its items with their price. A skill: the way to its setup, and the steps the level
// completes, each with what it needs besides. A boss and the Slayer task: the readiness lists of the boss's row, then the card of
// Getting there and the setup, drawn by the components the Bosses and the Slayer view draw them with,
// so every action of those is the Next steps view's as it is theirs.
//
// Every sentence is a reason of the catalogue; the words here are headings and labels of controls.
import '../styles/progress.css';
import { formatGp } from '../../shared/format.js';
import { reason } from '../../shared/setup/reasons.js';
import { SKILLING_SKILLS, SKILLS } from '../../shared/skills.js';
import { html } from '../html.js';
import { fold } from './fold.js';
import { isGoalId } from './goalId.js';
import { GOAL_TYPE_LABELS } from './goalRow.js';
import { gettingThere } from './gettingThere.js';
import { marketQuestion } from './market/question.js';
import { quietReasonLine, reasonLine, reasonList } from './reasonLine.js';
import { leafMarks, reqLines } from './reqLines.js';
import { setupPanel, wikiPageUrl } from './setupPanel.js';
import { unlockNudge } from './unlockNudge.js';

export const NEED_TITLE = 'What do I need';
const TITLES = {
  requirements: 'Requirements',
  items: 'Items needed',
  enemies: 'Enemies to defeat',
  rewards: 'Rewards',
  bosses: 'Bosses with open tasks of this tier',
  unlockBosses: 'Bosses',
  unlockItems: 'Items',
  completes: 'What this level completes',
  setup: 'Setup',
};
// The readiness lists of a boss's row, as the page of a boss in the Bosses view heads them.
const BOSS_GROUPS = [['blockers', 'Missing'], ['unknowns', 'Unknown'], ['cautions', 'Watch out'], ['positives', 'In your favour']];
// The four states of a boss, as the Bosses view words them: [state, word, the class of its badge].
const BOSS_STATES = [['ready', 'Ready', 'badge-green'], ['caution', 'Caution', 'badge-orange'], ['locked', 'Locked', 'badge-red'], ['unknown', 'Not known', 'badge-muted']];
// Written out in full: the stylesheet check looks for each class name in the source.
const DEPTH_CLASSES = ['goal-depth-1', 'goal-depth-2', 'goal-depth-3'];
const OTHER_REWARDS = (n) => `Other rewards (${n})`;
const SETUP_FAILED = 'The setup of this step could not be shown because of an error in GearScape. The rest of the page is not affected.';
const NO_GEAR_TABLE = 'The wiki has no gear table for this boss.';
// Without one of these two the main process builds no setup, whatever the wiki has.
const SETUP_SOURCES = ['gear-tables', 'equipment'];
// The kinds whose page draws a setup and Getting there.
export const BOSS_KINDS = Object.freeze(['bossLearn', 'bossFarm']);

const listOf = (value) => (Array.isArray(value) ? value : []);
const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isText = (value) => typeof value === 'string' && value !== '';
const records = (value) => listOf(value).filter(isRecord);
// Two reasons that say the same: the same code with the same parameters.
const sameReason = (a, b) => isRecord(a) && isRecord(b) && JSON.stringify([a.code, a.params]) === JSON.stringify([b.code, b.params]);

// A heading over a part of the card, and the part; nothing for a part that holds nothing.
const part = (title, body) => (body === '' ? '' : html`<div class="goal-part"><div class="goal-sub">${title}</div>${body}</div>`);
const depthClass = (depth) => DEPTH_CLASSES[Math.min(Math.max(Number.isInteger(depth) ? depth : 1, 1), DEPTH_CLASSES.length) - 1];

// The way to the page of a boss in the Bosses view, with its setup (the action goal-boss of the view).
const bossButton = (key, label = 'Setup') => html`<button type="button" class="btn btn-sm" data-action="goal-boss" data-boss="${key}">${label}</button>`;
// The same of a skill, whose page is in the Skilling view (the action goal-skill of the view).
const skillButton = (key) => html`<div><button type="button" class="btn btn-sm" data-action="goal-skill" data-skill="${key}">${SKILLS.find((skill) => skill.key === key).name} setup</button></div>`;
// The state of a boss as its badge: the word in the colour of the state (a state of no other form
// reads "Not known").
export function stateBadge(state) {
  const [, word, className] = BOSS_STATES.find(([known]) => known === state) ?? BOSS_STATES.at(-1);
  return html`<span class="badge ${className}">${word}</span>`;
}

// Lines in full, for reasons the page says once: one of the summary of the step is not said again.
function linesOf(reasons, now, said = []) {
  const fresh = records(reasons).filter((entry) => !said.some((other) => sameReason(other, entry)));
  return reasonList(fresh, now);
}

const requirementsPart = (leaves, now) => (records(leaves).length === 0 ? '' : part(TITLES.requirements, reqLines(leaves, now, { prefix: 'goal-req' })));

// --- A quest ------------------------------------------------------------------------------------

// The items a quest needs: each line in the wiki's own words, indented by its place in the wiki's
// list, and under it what was found of each item it links.
function itemsPart(items, now) {
  const lines = records(items).filter((item) => isText(item.text));
  if (lines.length === 0) return '';
  return part(TITLES.items, html`<div class="goal-items">${lines.map((item) => {
    const marks = records(item.links).map((link) => quietReasonLine(link.reason, now)).filter((line) => line !== '');
    return html`<div class="goal-item ${depthClass(item.depth)}">${quietReasonLine(reason('QUEST_ITEM_TEXT', { text: item.text }), now)}${
      marks.length === 0 ? '' : html`<div class="goal-item-marks">${marks}</div>`
    }</div>`;
  })}</div>`);
}

// The enemies of a quest, each with the way to its boss where the boss list has it.
function enemiesPart(enemies, now) {
  const rows = records(enemies).map((enemy) => {
    const line = quietReasonLine(enemy.reason, now);
    return line === '' ? '' : html`<div class="goal-enemy">${line}${isText(enemy.bossKey) ? bossButton(enemy.bossKey) : ''}</div>`;
  }).filter((row) => row !== '');
  return rows.length === 0 ? '' : part(TITLES.enemies, html`<div class="goal-enemies">${rows}</div>`);
}

function questBody(panel, now, said) {
  return [
    requirementsPart(panel.requirements, now),
    itemsPart(panel.items, now),
    enemiesPart(panel.enemies, now),
    linesOf([panel.start, panel.guide, panel.length, panel.ironman, ...listOf(panel.rewards)], now, said),
  ];
}

// --- A diary tier -------------------------------------------------------------------------------

function rewardLine(reward, now, quiet = false) {
  const line = quiet ? quietReasonLine(reward.reason, now) : reasonLine(reward.reason, now);
  if (line === '') return '';
  return html`<div class="goal-reward ${depthClass(reward.depth)}">${line}${isRecord(reward.matters) ? quietReasonLine(reward.matters, now) : ''}</div>`;
}

// The rewards of a tier: those that matter in sight, the rest behind the fold diaryRewards. key: where
// a view draws the rewards of several tiers (the Achievement Diaries tab), what tells their controls
// apart; the one fold opens them all, as a way of reading. folds: the open folds (openFolds). quiet:
// every line quiet, in a list (as reqLines takes it).
export function rewardsPart(rewards, now, folds = {}, key = null, quiet = false) {
  const all = records(rewards);
  const matter = all.filter((reward) => isRecord(reward.matters)).map((reward) => rewardLine(reward, now, quiet)).filter((line) => line !== '');
  const others = all.filter((reward) => !isRecord(reward.matters)).map((reward) => rewardLine(reward, now, quiet)).filter((line) => line !== '');
  if (matter.length === 0 && others.length === 0) return '';
  const rest = others.length === 0 ? '' : fold('diaryRewards', OTHER_REWARDS(others.length), folds?.diaryRewards === true, html`<div class="goal-rewards">${others}</div>`, '', key);
  return part(TITLES.rewards, html`${matter.length === 0 ? '' : html`<div class="goal-rewards">${matter}</div>`}${rest}`);
}

function diaryBody(panel, now, folds) {
  return [
    requirementsPart(panel.requirements, now),
    isRecord(panel.previous) ? reasonLine(panel.previous, now) : '',
    rewardsPart(panel.rewards, now, folds),
  ];
}

// --- The Combat Achievement tier ----------------------------------------------------------------

function caBosses(bosses, now) {
  const rows = records(bosses).filter((boss) => isText(boss.name)).map((boss) => {
    const left = Number.isInteger(boss.open) && boss.open > 0 && Number.isInteger(boss.points) ? quietReasonLine(reason('CA_GROUP_LEFT', { n: boss.open, points: boss.points }), now) : '';
    return html`<div class="goal-boss"><span class="goal-boss-name">${boss.name}</span>${isText(boss.state) ? stateBadge(boss.state) : ''}${left}${
      isText(boss.key) && isText(boss.activityId) ? bossButton(boss.key) : ''
    }</div>`;
  });
  return rows.length === 0 ? '' : part(TITLES.bosses, html`<div class="goal-bosses">${rows}</div>`);
}

function caBody(panel, now) {
  const tier = isText(panel.tier) ? panel.tier : null;
  const lines = [
    Number.isInteger(panel.points) ? reason('CA_POINTS', { points: panel.points }) : null,
    tier === null ? null : Number.isInteger(panel.need) ? reason('CA_NEXT', { need: panel.need, tier }) : reason('CA_THRESHOLD_UNKNOWN', { tier }),
    ...listOf(panel.notes),
  ];
  return [reasonList(records(lines), now), caBosses(panel.bosses, now)];
}

// --- A milestone --------------------------------------------------------------------------------

// noPrices: why the character gets no prices, null where it does. market: as goalPanel() takes it.
function unlockBody(panel, now, noPrices, market) {
  const bosses = records(panel.bosses).filter((boss) => isText(boss.key) && isText(boss.name));
  const items = records(panel.items).filter((item) => isText(item.name));
  return [
    isRecord(panel.have) ? reasonLine(panel.have, now) : '',
    requirementsPart(panel.requirements, now),
    bosses.length === 0 ? '' : part(TITLES.unlockBosses, html`<div class="goal-bosses">${bosses.map((boss) => html`<div class="goal-boss"><span class="goal-boss-name">${boss.name}</span>${bossButton(boss.key)}</div>`)}</div>`),
    // A price that is not known is no price: nothing is said of it. Where there are none for the character, it is said why.
    items.length === 0 ? '' : part(TITLES.unlockItems, html`<ul class="goal-prices">${items.map((item) => html`<li class="goal-price-item">${item.name}${
      Number.isFinite(item.price) && item.price > 0 ? html`<span class="rec-price">about ${formatGp(item.price)}</span>` : ''
    }</li>`)}</ul>${market === undefined ? '' : marketQuestion(noPrices, market)}`),
  ];
}

// --- A skill ------------------------------------------------------------------------------------

// The way to the setup of the skill, then the steps a level completes, each with its title (which opens
// it) and what it needs besides the level.
function skillBody(panel, now) {
  const own = (leaf) => leaf?.req?.t === 'skill' && leaf.req.skill === panel.skill;
  const steps = records(panel.completes).map((goal, i) => html`<div class="goal-complete"><div class="goal-head"><button type="button" class="goal-name" data-action="open-goal" data-goal="${goal.id}">${goal.title}</button>${
    Object.hasOwn(GOAL_TYPE_LABELS, goal.type) ? html`<span class="goal-type">${GOAL_TYPE_LABELS[goal.type]}</span>` : ''
  }</div>${reqLines(records(goal.leaves).filter((leaf) => !own(leaf)), now, { prefix: `goal-step-${i}` })}</div>`);
  return [
    SKILLING_SKILLS.includes(panel.skill) ? skillButton(panel.skill) : '',
    steps.length === 0 ? '' : part(TITLES.completes, html`<div class="goal-completes">${steps}</div>`),
  ];
}

// --- A boss and the Slayer task -------------------------------------------------------------------

// The readiness lists of the boss's row, each under its heading; nothing for a list without a sentence.
function bossBody(panel, now) {
  const row = isRecord(panel.row) ? panel.row : null;
  if (row === null) return [];
  return BOSS_GROUPS.map(([field, title]) => {
    const lines = reasonList(row[field], now);
    return lines === '' ? '' : part(title, lines);
  });
}

// The setup of the page: the panel of the Bosses or the Slayer view, the line that it could not be
// built, the line that the wiki has no gear table for the boss, or nothing while none is held.
function setupCard(panel, parts, state) {
  const boss = BOSS_KINDS.includes(panel.kind);
  let content = '';
  if (parts.setupFailed === true) content = html`<div class="note-box">${SETUP_FAILED}</div>`;
  else if (boss && isRecord(panel.row) && panel.row.hasSetup !== true && !listOf(parts.missing).some((name) => SETUP_SOURCES.includes(name))) content = html`<div class="note-box">${NO_GEAR_TABLE}</div>`;
  else if (isRecord(parts.setup)) content = setupPanel(boss ? parts.setup : { ...parts.setup, taskSwitch: false }, state.setup ?? { now: state.now });
  return content === '' ? '' : html`<section class="card"><div class="card-header"><div class="card-title">${TITLES.setup}</div></div>${content}</section>`;
}

// --- The head and the summary of a page -----------------------------------------------------------

// The way to a page of the wiki, where the step has one.
function wikiButton(title) {
  const url = wikiPageUrl(title);
  return url === null ? '' : html`<button type="button" class="btn btn-sm" data-action="open-external" data-url="${url}">Wiki</button>`;
}

// goal: a GoalRow. before: the ways out of the page the view has of its own (Open in Bosses), which
// stand before the way to the wiki. → the head of a step's page: its title, which takes the keyboard
// focus when the page opens (#goal-page), the label of its kind and the ways out. Next steps and
// Quests & Diaries draw the same head.
export function goalPageHead(goal, before = '') {
  const type = Object.hasOwn(GOAL_TYPE_LABELS, goal.type) ? GOAL_TYPE_LABELS[goal.type] : '';
  return html`<div class="goal-page-head" id="goal-page" tabindex="-1"><h2 class="goal-title">${goal.title}</h2>${type === '' ? '' : html`<span class="goal-type">${type}</span>`}<span class="goal-head-actions">${before}${wikiButton(goal.wikiPage)}</span></div>`;
}

// "Set as my focus" for a quest, diary or unlock goal, the one button Next steps and Quests & Diaries
// both put ahead of the Wiki button in the head (goalPageHead's `before` slot). A goal is the focus by
// its id; where this goal is already the focus (focusTarget: the account's stored target), a disabled
// "Your focus" says so; nothing for a goal of another kind or an id the main process would not take. A
// boss is the focus by its key, not a goal id, so Next steps wraps this with its own boss branch.
export const FOCUS_SET = 'Set as my focus';
export const FOCUS_IS = 'Your focus';
// A boss is the focus by its key; the same button for the boss page of Bosses and of Next steps.
export const bossFocusButton = (bossKey, focusTarget) =>
  focusTarget?.kind === 'boss' && focusTarget.key === bossKey
    ? html`<button type="button" class="btn btn-sm" disabled>${FOCUS_IS}</button>`
    : html`<button type="button" class="btn btn-sm" data-action="set-focus" data-boss-key="${bossKey}">${FOCUS_SET}</button>`;
export const FOCUS_GOAL_TYPES = ['quest', 'diary', 'unlock'];
export function goalFocusButton(goal, focusTarget) {
  if (!FOCUS_GOAL_TYPES.includes(goal?.type) || !isGoalId(goal?.id)) return '';
  if (focusTarget?.kind === 'goal' && focusTarget.goalId === goal.id) return html`<button type="button" class="btn btn-sm" disabled>${FOCUS_IS}</button>`;
  return html`<button type="button" class="btn btn-sm" data-action="set-focus" data-goal="${goal.id}">${FOCUS_SET}</button>`;
}

// said: the reasons of the summary (goalLines of goalRow.js), in full with their tags. control: the
// markup of what only the user can answer of the step, or ''. → the card under the head of a page.
export function goalSummary(said, now, control = '') {
  return html`<section class="card goal-summary"><div class="goal-lines">${records(said).map((line) => reasonLine(line, now))}</div>${control === '' ? '' : html`<div class="goal-control">${control}</div>`}</section>`;
}

// The card of the parts that are not empty, under the heading "What do I need"; nothing for none.
function needCard(parts) {
  const shown = parts.filter((entry) => entry !== '');
  return shown.length === 0 ? '' : html`<section class="card goal-need"><div class="card-header"><div class="card-title">${NEED_TITLE}</div></div><div class="goal-need-body">${shown}</div></section>`;
}

// detail: a GoalDetail { accountId, goal, panel }. parts: { setup, setupFailed, travel, travelFailed,
// missing } — the SetupView and the TravelView of the step's activity as the view holds them (null
// while none is, or one of another activity or account), whether asking for each threw, and the
// datasets the step's view names as missing. state: { now, folds, setup, travel, market } — the open folds,
// the state of the setup panel and of the card of Getting there, and the state of the view where it asks
// where the character plays (components/market/question.js). said: the reasons the summary of the
// page says already. → markup: the card "What do I need" and, for a boss and the Slayer task, the
// cards of Getting there and the setup.
export function goalPanel(detail, parts = {}, state = {}, said = []) {
  const panel = isRecord(detail?.panel) ? detail.panel : null;
  if (panel === null) return '';
  const { now } = state;
  const folds = isRecord(state.folds) ? state.folds : {};
  switch (panel.kind) {
    case 'quest': return needCard(questBody(panel, now, said));
    case 'diary': return needCard(diaryBody(panel, now, folds));
    case 'ca': return needCard(caBody(panel, now));
    case 'unlock': return needCard(unlockBody(panel, now, detail.noPrices, state.market));
    case 'skill': return needCard(skillBody(panel, now));
    case 'bossLearn':
    case 'bossFarm':
    case 'slayer':
      if (parts.locked === true) return html`${needCard(bossBody(panel, now))}${unlockNudge('The boss helper')}`;
      return html`${needCard(bossBody(panel, now))}${gettingThere(parts.travel ?? null, state.travel ?? { now }, { failed: parts.travelFailed === true })}${setupCard(panel, parts, state)}`;
    default: return '';
  }
}

// detail: a GoalDetail. → the ids of the marks its page offers, held or not: those of the step's
// leaves and of the steps a skill level completes. The only ids "I have this" and "Undo" of the page
// may send, beside the control of the step itself.
export function panelMarks(detail) {
  const panel = isRecord(detail?.panel) ? detail.panel : {};
  return [
    ...leafMarks(detail?.goal?.leaves),
    ...leafMarks(panel.requirements),
    ...records(panel.completes).flatMap((goal) => leafMarks(goal.leaves)),
  ];
}

// detail: a GoalDetail. → the ids of the steps its page opens (the steps a skill level completes).
export const panelGoals = (detail) => records(detail?.panel?.completes).map((goal) => goal.id).filter(isText);

// detail: a GoalDetail. → the key of the skill its page opens in the Skilling view; null for a step that
// is no skill, and for a skill trained by fighting, which has no page there.
export function panelSkill(detail) {
  const panel = isRecord(detail?.panel) ? detail.panel : {};
  return panel.kind === 'skill' && SKILLING_SKILLS.includes(panel.skill) ? panel.skill : null;
}

// detail: a GoalDetail. → the keys of the bosses its page opens in the Bosses view: the boss of a
// boss's step, a quest's enemies, the Combat Achievement tier's bosses and a milestone's.
export function panelBosses(detail) {
  const panel = isRecord(detail?.panel) ? detail.panel : {};
  if (BOSS_KINDS.includes(panel.kind)) return isText(panel.row?.key) ? [panel.row.key] : [];
  if (panel.kind === 'quest') return records(panel.enemies).map((enemy) => enemy.bossKey).filter(isText);
  if (panel.kind === 'ca') return records(panel.bosses).filter((boss) => isText(boss.activityId)).map((boss) => boss.key).filter(isText);
  if (panel.kind === 'unlock') return records(panel.bosses).map((boss) => boss.key).filter(isText);
  return [];
}
