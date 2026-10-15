// The Achievement Diaries tab of Quests & Diaries (the stage 3b part 1 plan, 5.10, D15): the notice of
// wiki data not downloaded, the notes (that the sync gives tiers and not tasks, always; that the tiers
// are not known, without the exporter), "Closest" (up to five tiers, each with its title, which opens
// its page, its gap and the requirements of it not known, "not known" with their mark), then every area
// as a fold of its own with its four tiers: whether each is done (the exporter's, else the user's mark,
// else not known, with "I have this" where the sync has no diaries), how far the account is from it,
// what it requires with the marks and notes, the rewards that matter and a fold of the rest, and the way
// to its page. Every sentence is a reason of the catalogue; the words here are headings, labels of
// controls and of states.
import '../styles/progress.css';
import { diaryAreaSlug } from '../../shared/account.js';
import { describeReq } from '../../shared/requirements/evaluate.js';
import { html } from '../html.js';
import { fold } from './fold.js';
import { NEED_TITLE, rewardsPart } from './goalPanel.js';
import { cardCount, datasetNotice } from './questList.js';
import { quietReasonLine, reasonList } from './reasonLine.js';
import { leafMarks, markButton, markOf, reqLines } from './reqLines.js';

// The tiers of an area, as their headings name them.
export const DIARY_TIER_LABELS = Object.freeze({ easy: 'Easy', medium: 'Medium', hard: 'Hard', elite: 'Elite' });
// A tier's state as a word; written out in full, as the stylesheet check looks for each class name.
const DONE_BADGES = { true: ['badge-green', 'Done'], false: ['badge-muted', 'Not done'], null: ['badge-muted', 'Not known'] };
const TITLES = { closest: 'Closest', areas: 'Areas' };
// The note that says how the closest are chosen stands in their card, not among the others.
const CLOSEST_NOTE = 'DIARY_CLOSEST';

const listOf = (value) => (Array.isArray(value) ? value : []);
const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isText = (value) => typeof value === 'string' && value !== '';
const records = (value) => listOf(value).filter(isRecord);
const isKey = (value) => typeof value === 'string' && /^[a-z0-9-]{1,80}$/.test(value);

// area: an area of a DiariesView. → the key its fold is kept by: the slug of the goal ids of its tiers
// ("diary:<slug>:<tier>"), else of its name.
export function areaKey(area) {
  const fromGoal = String(records(area?.tiers)[0]?.goalId ?? '').split(':')[1];
  return isKey(fromGoal) ? fromGoal : diaryAreaSlug(area?.area);
}

const tierLabel = (tier) => (Object.hasOwn(DIARY_TIER_LABELS, tier) ? DIARY_TIER_LABELS[tier] : '');
const areaOpen = (folds, key) => isRecord(folds?.diaryArea) && Object.hasOwn(folds.diaryArea, key) && folds.diaryArea[key] === true;
// The requirements of a tier that are not known: those a closest tier lists.
const unknownLeaves = (tier) => records(tier?.requirements).filter((leaf) => leaf.status === 'unknown' && leaf.soft !== true);

// The tier of an area a closest entry names.
function tierOf(view, entry) {
  const area = records(view?.areas).find((candidate) => candidate.area === entry.area);
  return records(area?.tiers).find((tier) => tier.tier === entry.tier) ?? null;
}

// --- Closest --------------------------------------------------------------------------------------

function closestRow(view, entry, i, now) {
  const leaves = unknownLeaves(tierOf(view, entry));
  const gap = isRecord(entry.gap) ? quietReasonLine(entry.gap.line, now) : '';
  return html`<div class="goal-row diary-closest-row"><div class="goal-head"><button type="button" class="goal-name" id="closest-open-${i}" data-action="quests-open" data-goal="${entry.goalId}">${describeReq({ t: 'diary', area: entry.area, tier: entry.tier })}</button></div>${
    gap === '' ? '' : html`<div class="goal-lines">${gap}</div>`
  }${leaves.length === 0 ? '' : reqLines(leaves, now, { prefix: `closest-${i}`, quiet: true })}</div>`;
}

function closestCard(view, now) {
  const entries = records(view.closest).filter((entry) => isText(entry.goalId));
  if (entries.length === 0) return '';
  const note = records(view.notes).filter((entry) => entry.code === CLOSEST_NOTE).map((entry) => quietReasonLine(entry, now));
  return html`<section class="card diary-closest"><div class="card-header"><div class="card-title">${TITLES.closest}</div></div>${
    note.length === 0 ? '' : html`<div class="progress-sub">${note}</div>`
  }<div class="goal-rows">${entries.map((entry, i) => closestRow(view, entry, i, now))}</div></section>`;
}

// --- The areas ------------------------------------------------------------------------------------

// One tier of an open area: its name, its state as a word, its mark where the sync has no diaries,
// the way to its page; then its gap, its requirement lines and its rewards.
function tierBlock(tier, key, now, folds) {
  const [badge, word] = DONE_BADGES[tier.done === true ? 'true' : tier.done === false ? 'false' : 'null'];
  const mark = markOf(tier.mark);
  const gap = isRecord(tier.gap) ? quietReasonLine(tier.gap.line, now) : '';
  return html`<div class="diary-tier"><div class="goal-head"><span class="diary-tier-name">${tierLabel(tier.tier)}</span><span class="badge ${badge}">${word}</span>${
    mark === null ? '' : markButton(mark, `diary-mark-${key}-${tier.tier}`)
  }<button type="button" class="btn btn-sm" id="diary-open-${key}-${tier.tier}" data-action="quests-open" data-goal="${tier.goalId}">${NEED_TITLE}</button></div>${
    gap === '' ? '' : html`<div class="goal-lines">${gap}</div>`
  }${reqLines(tier.requirements, now, { prefix: `diary-${key}-${tier.tier}`, quiet: true })}${rewardsPart(tier.rewards, now, folds, `${key}-${tier.tier}`, true)}</div>`;
}

function areaFold(area, now, folds) {
  const key = areaKey(area);
  const tiers = records(area.tiers).filter((tier) => isText(tier.goalId) && tierLabel(tier.tier) !== '');
  const open = areaOpen(folds, key);
  // The fold is drawn closed without building what it holds.
  const body = open ? html`<div class="diary-tiers">${tiers.map((tier) => tierBlock(tier, key, now, folds))}</div>` : html`<div class="diary-tiers"></div>`;
  return fold('diaryArea', area.area, open, body, 'diary-area', key);
}

// view: a DiariesView (5.7). state: { now, folds } — the open folds (openFolds of fold.js). → the body
// of the Achievement Diaries tab.
export function diaryList(view, state = {}) {
  const { now } = state;
  const folds = isRecord(state.folds) ? state.folds : {};
  const notes = reasonList(records(view?.notes).filter((entry) => entry.code !== CLOSEST_NOTE), now);
  const areas = records(view?.areas).filter((area) => isText(area.area));
  return html`${datasetNotice(view?.missing)}${notes === '' ? '' : html`<div class="progress-notes">${notes}</div>`}${closestCard(view ?? {}, now)}${
    areas.length === 0 ? '' : html`<section class="card diary-areas"><div class="card-header"><div class="card-title">${TITLES.areas}${cardCount(areas.length)}</div></div><div class="diary-area-list">${areas.map((area) => areaFold(area, now, folds))}</div></section>`
  }`;
}

// The tiers on screen: those of the areas open.
const openTiers = (view, folds) => records(view?.areas).filter((area) => areaOpen(folds, areaKey(area))).flatMap((area) => records(area.tiers));

// view: a DiariesView. folds: the open folds. → the ids of the marks on screen, held or not: the
// unknown requirements of the closest tiers, and in each area open the tiers' own marks and those of
// their requirements. The only ids "I have this" and "Undo" of the tab may send.
export function diaryMarksOnScreen(view, folds = {}) {
  const closest = records(view?.closest).flatMap((entry) => leafMarks(unknownLeaves(tierOf(view, entry))));
  const tiers = openTiers(view, folds);
  return new Set([
    ...closest,
    ...tiers.map((tier) => markOf(tier.mark)).filter((mark) => mark !== null).map((mark) => mark.id),
    ...tiers.flatMap((tier) => leafMarks(tier.requirements)),
  ]);
}

// view: a DiariesView. folds: the open folds. → the goal ids of the tiers whose page the tab opens:
// the closest, and the tiers of the areas open.
export function diaryGoalsOnScreen(view, folds = {}) {
  return new Set([...records(view?.closest), ...openTiers(view, folds)].map((entry) => entry.goalId).filter(isText));
}
