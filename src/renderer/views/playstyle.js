// The Personal Playstyle Advisor view (Layer 2a): the one screen where the app acts like a personal
// OSRS assistant. It never presents a guess as a fact. The main process (engines.playstyle) hands it
// four lanes — what the player can do now (Ready now), what they are almost ready for (Almost there),
// long-term goals they meet the stats for but face a big gear, supply or access climb to reach
// (Long-term goals), and locked or not-yet-checked bosses to explore (Goals to work toward) — plus a
// snoozed list and the bosses they are already on. Each
// card explains itself in three registers the player can tell apart at a glance: account facts, what
// the player told the app, and hedged notes about the activity.
//
// The player answers a card with four actions, kept strictly apart (the Layer 2 design):
//   Yes, I'll do this (accept)   Not for me (reject, with a reason)   Later (postpone)   I'm on this (doing)
// A reject asks why; only "It's not my thing" is a statement about taste. Accept marks the card
// "Planned" and the same button undoes it; Planned is kept apart from "I'm on this" (doing) and is not
// read as a lasting preference. Postpone is never dislike — a snoozed card stays visible, and "Bring
// back" is a clean un-snooze (it removes the postpone and any earlier accept, never recording one), so
// a brought-back boss is never shown as Planned or as a "yes". "I'm on this" is a state, not a
// judgement. Accept, Planned and Bring back all change their minds without leaving a decision the
// player did not make in the log.
//
// The player also states long-term preferences at the top (combat style, solo/team, encounter length, and
// whether to avoid the Wilderness). These are the player's own words, shown back as such, and only
// ever set by the player. (Only the gp reward preference is shown and scored. Uniques, pet and
// progression stay stored but are neither shown nor scored.)
import '../styles/blocks.css';
import '../styles/playstyle.css';
import '../styles/provenance.css';
import { toggleFavourite } from '../../shared/playstyle/favourites.js';
import { LENGTHS, REJECT_REASONS, REWARDS, SOCIAL, STYLES } from '../../shared/playstyle/model.js';
import { PROVENANCE_LABELS } from '../../shared/setup/reasons.js';
import { tierBadge } from '../components/badges.js';
import { bossPortrait } from '../components/bossPortrait.js';
import { connectPointer } from '../components/getConnected.js';
import { MARKET_FIELDS, QUESTION_ACTIONS, closedMarket } from '../components/market/handlers.js';
import { ratesQuestion } from '../components/market/question.js';
import { PROVENANCE_CLASSES } from '../components/reasonLine.js';
import { html, raw } from '../html.js';
import { openBossPatch } from './bosses.js';

const NO_ACCOUNT_TEXT = 'Your personal boss recommendations appear here once an account is connected.';
const COLD_WELCOME =
  'This is Playstyle, your personal boss advisor. Tell it what you enjoy and it lines up bosses to match — what you can do now, what you are close to, and a few to aim for. It only ever goes on what the game shows and what you tell it, and you can change your mind on anything.';

const LANES = [
  ['ready', 'Ready now', 'Bosses your gear and stats already cover.'],
  ['almost', 'Almost there', 'Close now — the gap is gear, supplies or access you can cover soon.'],
  // Elite+ caution rows: the stat floor is met but the practical climb is big. Kept apart from Discovery
  // (below), which is about content that is locked or not checked, not content that is far away.
  ['longTerm', 'Long-term goals', 'You meet the stats, but the gear, supplies or access is a big climb — pinnacle bosses to build toward.'],
  // Discovery draws from what the lanes above do NOT cover — bosses whose requirements are not met yet
  // (locked) or that cannot be checked from your account yet (unknown). So it reads as longer-term
  // goals, not sideways variety at your level; the title and blurb say that plainly. The qualification
  // logic is unchanged — only the presentation now matches what the lane actually holds.
  ['discovery', 'Goals to work toward', 'Locked or not checked yet — bosses to explore as you unlock them.'],
];

// Lanes that show at most LANE_CAP cards with a Show all / Show fewer control. A lane opts in by its
// id here (e.g. a later "longTerm" lane). Discovery is already capped upstream and Snoozed has its own
// renderer, so neither is listed.
const LANE_CAP = 12;
const PAGINATED_LANES = new Set(['ready', 'almost', 'longTerm']);

// How a readiness state reads on a card, and the badge class it borrows from the Bosses view.
const STATE_BADGE = {
  ready: ['Ready', 'badge-green'],
  caution: ['Almost', 'badge-orange'],
  unknown: ['Not known', 'badge-muted'],
  locked: ['Locked', 'badge-red'],
};

// The stated-preference controls: each axis, its label, and its options (value → label). An empty
// value means "no preference", which clears the axis.
const STYLE_LABELS = { melee: 'Melee', ranged: 'Ranged', magic: 'Magic', mixed: 'Mixed (switch styles)' };
const SOCIAL_LABELS = { solo: 'Solo', group: 'Team', either: 'Either' };
const LENGTH_LABELS = { short: 'Short', long: 'Long' };
const SELECTS = [
  ['style', 'Combat style', STYLES, STYLE_LABELS],
  ['social', 'Solo or team', SOCIAL, SOCIAL_LABELS],
  ['length', 'Encounter length', LENGTHS, LENGTH_LABELS],
];
// How each reject reason reads on its button.
const REASON_LABELS = { taste: "It's not my thing", too_hard: 'Too hard right now', grind: "Don't want the grind", have_drops: 'Already have the drops' };

const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isText = (value) => typeof value === 'string' && value !== '';
const listOf = (value) => (Array.isArray(value) ? value : []);
const isBossKey = (value) => isText(value) && /^[a-z0-9-]{1,80}$/.test(value);

// Every boss key on screen, so a handler never acts on a key the view is not currently showing.
function keysOnScreen(view) {
  const lanes = isRecord(view?.lanes) ? view.lanes : {};
  const laneKeys = [...listOf(lanes.ready), ...listOf(lanes.almost), ...listOf(lanes.longTerm), ...listOf(lanes.discovery), ...listOf(lanes.snoozed)].map((rec) => rec.key);
  return new Set([...laneKeys, ...listOf(view?.doing).map((rec) => rec.key)]);
}

// --- Preferences --------------------------------------------------------------------------------

function prefSelect([axis, label, values, labels], preferences) {
  const current = preferences?.[axis] ?? '';
  const option = (value, text) => html`<option value="${value}" ${value === current ? 'selected' : ''}>${text}</option>`;
  return html`<label class="ps-pref"><span class="ps-pref-label">${label}</span><select class="ps-pref-select" data-input="ps-pref" data-axis="${axis}">${
    option('', 'No preference')
  }${values.map((value) => option(value, labels[value]))}</select></label>`;
}

// `extra` is a fixed attribute literal written in this file (never player input), so it is passed raw.
function prefCheckbox(axis, label, on, extra = '') {
  return html`<label class="ps-pref-check"><input type="checkbox" data-input="ps-pref" data-axis="${axis}" ${raw(extra)} ${on ? 'checked' : ''}><span>${label}</span></label>`;
}

function prefPanel(view) {
  const preferences = isRecord(view.preferences) ? view.preferences : {};
  const hasAny = Object.keys(preferences).length > 0;
  // Only the gp reward control is shown: the recommender scores gp (catalogue rewardGp) and nothing
  // else. Other stored reward values (uniques, pet, progression) are kept untouched but neither shown
  // nor scored, so no control implies an effect the app does not have. That goes for gp too where the account gets no rates.
  const hasRates = (view.noPrices ?? null) === null;
  const gpBox = hasRates ? prefCheckbox('reward', 'GP rewards', listOf(preferences.rewards).includes('gp'), 'data-reward="gp"') : '';
  return html`<section class="card ps-prefs"><div class="card-header"><div class="card-title">What you enjoy</div>${
    hasAny ? html`<button type="button" class="btn btn-sm" data-action="ps-clear" data-scope="preferences">Clear</button>` : ''
  }</div>
    <div class="ps-pref-grid">${SELECTS.map((select) => prefSelect(select, preferences))}</div>
    <div class="ps-pref-checks">${prefCheckbox('avoidWilderness', 'Rather avoid the Wilderness', preferences.avoidWilderness === true)}${gpBox}</div>
  </section>`;
}

// --- Cards --------------------------------------------------------------------------------------

// The full class per register, written out so the stylesheet check sees each one used.
const WHY_CLASS = { fact: 'ps-why-fact', you: 'ps-why-you', guess: 'ps-why-guess' };

function whyList(rec) {
  const why = listOf(rec.why);
  if (why.length === 0) return '';
  return html`<ul class="ps-why">${why.map((line) => html`<li class="ps-why-line ${WHY_CLASS[line.register] ?? ''}" data-register="${line.register}">${line.text}</li>`)}</ul>`;
}

// Personalised Discovery evidence: fixed templates, no taste words. Boss kill count is EXPERIENCE with
// a boss, never enjoyment. The experience line is account data (ACCOUNT mark); every mechanics line rests
// on authored catalogue estimates (ESTIMATE mark). Dynamic text goes through html (escaped), never raw.
const EXPERIENCE_WORD = { minimal: 'a little', modest: 'some', substantial: 'plenty of', extensive: 'a lot of' };
const AXIS_PHRASE = {
  difficulty: 'a similar overall difficulty',
  prayerSwitching: 'prayer switching',
  prayerStyles: 'the protection prayers it needs',
  specialAttacks: 'special attacks to watch for',
  gearSwitching: 'gear switching',
};

const provenanceMark = (source) =>
  html`<span class="reason-src ${PROVENANCE_CLASSES[source]}" role="img" aria-label="${PROVENANCE_LABELS[source]}" title="${PROVENANCE_LABELS[source]}"></span>`;

function joinPhrases(phrases) {
  if (phrases.length <= 1) return phrases.join('');
  return `${phrases.slice(0, -1).join(', ')} and ${phrases[phrases.length - 1]}`;
}

function discoveryEvidence(rec) {
  const d = rec.discovery;
  if (!isRecord(d)) return '';
  const lines = [];
  const anchor = isText(d.anchorName) ? d.anchorName : null;
  const expWord = Object.hasOwn(EXPERIENCE_WORD, d.kcTier) ? EXPERIENCE_WORD[d.kcTier] : null;
  if (anchor !== null && expWord !== null) {
    lines.push(html`<p class="ps-disc-line">${provenanceMark('ACCOUNT')}<span>You have ${expWord} experience with ${anchor}.</span></p>`);
  }
  const axes = listOf(d.matched).filter((axis) => Object.hasOwn(AXIS_PHRASE, axis)).map((axis) => AXIS_PHRASE[axis]);
  if (axes.length > 0) {
    lines.push(html`<p class="ps-disc-line">${provenanceMark('ESTIMATE')}<span>It shares ${joinPhrases(axes)} with bosses you already fight.</span></p>`);
  }
  if (d.catalogueConfidence === 'estimated' || d.catalogueConfidence === 'reviewed-estimate') {
    lines.push(html`<p class="ps-disc-line ps-disc-hedge">${provenanceMark('ESTIMATE')}<span>Based on our estimate of each boss's mechanics.</span></p>`);
  }
  if (lines.length === 0) return '';
  return html`<div class="ps-discovery">${lines}</div>`;
}

// A compact key for the two provenance marks the Discovery evidence uses, shown once at the top of
// the lane so the marks are not a mystery where the player first meets them. Mirrors the setup
// doll's source legend (components/setupDoll.js): the mark is decorative (aria-hidden) because the
// label names the source in words. Account is a kill-count fact; Estimate is the app's own read of
// a boss's mechanics, and the copy says so plainly rather than claiming a verified fact.
function discoveryLegend() {
  return html`<ul class="ps-legend" aria-label="What the marks mean">
    <li><span class="reason-src ${PROVENANCE_CLASSES.ACCOUNT}" aria-hidden="true"></span><span>${PROVENANCE_LABELS.ACCOUNT} — from the boss kill counts on your account.</span></li>
    <li><span class="reason-src ${PROVENANCE_CLASSES.ESTIMATE}" aria-hidden="true"></span><span>${PROVENANCE_LABELS.ESTIMATE} — our read of each boss's mechanics, not a confirmed fact.</span></li>
  </ul>`;
}

function stateBadge(rec, lane) {
  const [mapped, cls] = STATE_BADGE[rec.state] ?? STATE_BADGE.unknown;
  // A long-term card is not "almost" anything; match the Bosses view's "Caution".
  const label = rec.state === 'caution' && lane === 'longTerm' ? 'Caution' : mapped;
  return html`<span class="badge ${cls}">${label}</span>`;
}

function favButton(rec) {
  return html`<button type="button" class="btn btn-sm ps-fav ${rec.favourite ? 'ps-fav-on' : ''}" data-action="ps-fav" data-key="${rec.key}" data-on="${rec.favourite ? 'true' : 'false'}" aria-pressed="${rec.favourite ? 'true' : 'false'}" title="${rec.favourite ? 'Remove star' : 'Star this'}">${rec.favourite ? '★ Starred' : '☆ Star'}</button>`;
}

// The reason buttons under a card whose "Not for me" is open.
function rejectReasons(rec) {
  return html`<div class="ps-reasons">${REJECT_REASONS.map((reason) =>
    html`<button type="button" class="btn btn-sm ps-reason" data-action="ps-reject-reason" data-key="${rec.key}" data-reason="${reason}">${REASON_LABELS[reason]}</button>`)}</div>`;
}

// The accept control: a plain "Yes, I'll do this" that marks the card Planned, or — once planned — a
// "Planned ✓" toggle that undoes it (ps-unplan removes the accept from the log, never a counter-note).
function acceptButton(rec, planned) {
  return planned
    ? html`<button type="button" class="btn btn-sm ps-planned" data-action="ps-unplan" data-key="${rec.key}" aria-pressed="true" title="Undo — take this off your planned list">Planned ✓</button>`
    : html`<button type="button" class="btn btn-sm btn-primary" data-action="ps-decide" data-decision="accept" data-key="${rec.key}">Yes, I'll do this</button>`;
}

// The "go" actions of a card, kept in their own row apart from the four decision buttons: open the
// boss's setup in Bosses, or make it the account's Focus (disabled once it already is).
function goRow(rec, focusKey) {
  const isFocus = isText(focusKey) && rec.key === focusKey;
  return html`<div class="ps-go">
      <button type="button" class="btn btn-sm" data-action="ps-open-setup" data-key="${rec.key}">Open setup</button>${
        isFocus
          ? html`<button type="button" class="btn btn-sm" disabled>Your focus</button>`
          : html`<button type="button" class="btn btn-sm" data-action="ps-set-focus" data-key="${rec.key}">Set as my focus</button>`
      }
    </div>`;
}

// A suggestion card (ready / almost / discovery). `rejecting` is true while its reasons are open. A
// boss whose latest decision is an accept is Planned: a gold badge marks it and the accept button
// becomes its undo. Planned stays in its own lane (accept never moves a card to "I'm on this").
// focusKey: the boss key that is the account's current focus, or null; that card's "Set as my focus"
// reads "Your focus" and is disabled. lane: the lane id, so a long-term caution card reads "Caution".
function recCard(rec, rejecting, focusKey, lane) {
  const planned = rec.decision?.action === 'accept';
  return html`<article class="card ps-card" id="ps-card-${rec.key}">
    <div class="ps-card-head">${bossPortrait({ key: rec.key, name: rec.name, image: rec.image }, 'row')}
      <div class="ps-card-title"><span class="ps-card-name">${rec.name}</span>${tierBadge(rec.tier)}${stateBadge(rec, lane)}${
        rec.wilderness ? html`<span class="badge badge-red">Wilderness</span>` : ''
      }${rec.onTask ? html`<span class="badge badge-blue">On task</span>` : ''}${
        planned ? html`<span class="badge badge-gold">Planned</span>` : ''
      }</div>
      ${favButton(rec)}
    </div>
    ${whyList(rec)}
    ${lane === 'discovery' ? discoveryEvidence(rec) : ''}
    <div class="ps-actions">
      ${acceptButton(rec, planned)}
      <button type="button" class="btn btn-sm" data-action="ps-decide" data-decision="postpone" data-key="${rec.key}">Later</button>
      <button type="button" class="btn btn-sm" data-action="ps-doing" data-key="${rec.key}">I'm on this</button>
      <button type="button" class="btn btn-sm ${rejecting ? 'ps-reject-open' : ''}" data-action="ps-reject" data-key="${rec.key}" aria-expanded="${rejecting ? 'true' : 'false'}">Not for me</button>
    </div>
    ${goRow(rec, focusKey)}
    ${rejecting ? rejectReasons(rec) : ''}
  </article>`;
}

// A snoozed card: it stays visible and offers a way back, so a postpone never reads as a rejection.
function snoozedCard(rec, rejecting) {
  return html`<article class="card ps-card ps-card-snoozed" id="ps-card-${rec.key}">
    <div class="ps-card-head">${bossPortrait({ key: rec.key, name: rec.name, image: rec.image }, 'row')}
      <div class="ps-card-title"><span class="ps-card-name">${rec.name}</span><span class="badge badge-muted">Set aside</span></div>
    </div>
    ${whyList(rec)}
    <div class="ps-actions">
      <button type="button" class="btn btn-sm btn-primary" data-action="ps-bringback" data-key="${rec.key}">Bring back</button>
      <button type="button" class="btn btn-sm ${rejecting ? 'ps-reject-open' : ''}" data-action="ps-reject" data-key="${rec.key}" aria-expanded="${rejecting ? 'true' : 'false'}">Not for me</button>
    </div>
    ${rejecting ? rejectReasons(rec) : ''}
  </article>`;
}

// The "Show all N" / "Show fewer" row under a capped lane.
function moreRow(id, expanded, total) {
  return html`<div class="ps-lane-more"><button type="button" class="btn btn-sm" data-action="ps-show-more" data-lane="${id}" aria-expanded="${expanded ? 'true' : 'false'}">${
    expanded ? 'Show fewer' : `Show all ${total}`
  }</button></div>`;
}

function lane([id, title, blurb], view, state) {
  const recs = listOf(view.lanes?.[id]);
  if (recs.length === 0) return '';
  // Only a lane named in PAGINATED_LANES is capped; it reads its expanded flag from state.expanded.
  const capped = PAGINATED_LANES.has(id) && recs.length > LANE_CAP;
  const expanded = capped && state.expanded?.[id] === true;
  const shown = capped && !expanded ? recs.slice(0, LANE_CAP) : recs;
  const total = Number.isInteger(view.counts?.[id]) ? view.counts[id] : recs.length;
  // The provenance key sits at the top of the Discovery lane, shown only when at least one card
  // actually renders evidence lines (not merely carries a discovery object), so it never explains
  // marks the player cannot see — and never on a cold start.
  const legend = id === 'discovery' && shown.some((rec) => discoveryEvidence(rec) !== '') ? discoveryLegend() : '';
  return html`<section class="ps-lane" id="ps-lane-${id}"><div class="ps-lane-head"><h2 class="ps-lane-title">${title}</h2><p class="ps-lane-blurb">${blurb}</p></div>${legend}
    <div class="ps-cards">${shown.map((rec) => recCard(rec, state.rejecting === rec.key, view.focusKey, id))}</div>${capped ? moreRow(id, expanded, total) : ''}</section>`;
}

function snoozedSection(view, state) {
  const recs = listOf(view.lanes?.snoozed);
  if (recs.length === 0) return '';
  return html`<section class="ps-lane" id="ps-lane-snoozed"><div class="ps-lane-head"><h2 class="ps-lane-title">Set aside</h2><p class="ps-lane-blurb">You said later to these — bring any back when you want.</p></div>
    <div class="ps-cards">${recs.map((rec) => snoozedCard(rec, state.rejecting === rec.key))}</div></section>`;
}

function doingSection(view) {
  const recs = listOf(view.doing);
  if (recs.length === 0) return '';
  return html`<section class="ps-lane" id="ps-lane-doing"><div class="ps-lane-head"><h2 class="ps-lane-title">Already on it</h2><p class="ps-lane-blurb">Bosses you told me you're working on — kept out of the suggestions.</p></div>
    <div class="ps-doing">${recs.map((rec) => html`<div class="ps-doing-item" id="ps-doing-${rec.key}">${bossPortrait({ key: rec.key, name: rec.name, image: rec.image }, 'row')}<span class="ps-doing-name">${rec.name}</span><button type="button" class="btn btn-sm" data-action="ps-undoing" data-key="${rec.key}">I've stopped</button></div>`)}</div></section>`;
}

function emptyLanes(view) {
  const { ready = 0, almost = 0, longTerm = 0, discovery = 0 } = isRecord(view.counts) ? view.counts : {};
  return ready + almost + longTerm + discovery === 0;
}

const view = {
  id: 'playstyle',
  title: 'Playstyle',
  // The lanes are built from the wiki datasets, so they change when those arrive.
  reloadOn: ['data-status'],

  home() {
    return { rejecting: undefined, expanded: {}, ...closedMarket() };
  },

  // Resolves to { view: PlaystyleView | null }. view is null while no account is active.
  async load(api, state) {
    const [playstyle, account] = await Promise.all([api.playstyle.get(), api.account.get().catch(() => null)]);
    const accountId = isRecord(playstyle) && isText(playstyle.accountId) ? playstyle.accountId : null;
    // The open reason picker belongs to the account on screen, and so does the question where it plays; drop them when the
    // account changes.
    if (state.accountId !== accountId) {
      for (const field of ['rejecting', ...MARKET_FIELDS]) delete state[field];
      state.expanded = {};
      state.accountId = accountId;
    }
    // A reason picker for a boss no longer on screen must not linger.
    if (isText(state.rejecting) && !keysOnScreen(playstyle).has(state.rejecting)) delete state.rejecting;
    if (!isRecord(playstyle)) return { view: playstyle };
    // The boss the account is focused on, if its focus is a boss (the card for it reads "Your focus").
    const target = account?.account?.manual?.focus?.target;
    const focusKey = isRecord(target) && target.kind === 'boss' && isText(target.key) ? target.key : null;
    return { view: { ...playstyle, focusKey } };
  },

  // state: { now, accountId?, rejecting?: bossKey }
  render(data, state) {
    const view = data?.view;
    if (!isRecord(view)) return connectPointer(NO_ACCOUNT_TEXT);
    return html`<div class="stack ps-view">
      ${view.cold === true ? html`<div class="note-box ps-welcome">${COLD_WELCOME}</div>` : ''}
      ${ratesQuestion(view.noPrices, state)}
      ${prefPanel(view)}
      ${emptyLanes(view) ? html`<div class="note-box">No boss suggestions yet. Connect a bank export, or check back once your account data has synced.</div>` : ''}
      ${LANES.map((spec) => lane(spec, view, state))}
      ${snoozedSection(view, state)}
      ${doingSection(view)}
    </div>`;
  },

  actions: {
    ...QUESTION_ACTIONS,

    // Yes/Later on a card: records an accept or a postpone for the boss, for the account on screen.
    async 'ps-decide'(ctx, dataset) {
      const v = ctx.data?.view;
      if (!isRecord(v) || !isText(v.accountId) || !keysOnScreen(v).has(dataset.key)) return;
      if (dataset.decision !== 'accept' && dataset.decision !== 'postpone') return;
      delete ctx.state.rejecting;
      try {
        await ctx.api.playstyle.decide(dataset.key, dataset.decision, undefined, v.accountId);
      } finally {
        await ctx.reload();
      }
    },

    // "Open setup": jumps to this boss in the Bosses view.
    async 'ps-open-setup'(ctx, dataset) {
      const v = ctx.data?.view;
      if (!isRecord(v) || !isText(v.accountId) || !keysOnScreen(v).has(dataset.key)) return;
      await ctx.navigate('bosses', openBossPatch(v.accountId, dataset.key));
    },

    // "Set as my focus": makes this boss the account's Focus (the channel the Bosses page uses). A
    // boss that already is the focus is left alone; a refused set (null) still reloads.
    async 'ps-set-focus'(ctx, dataset) {
      const v = ctx.data?.view;
      if (!isRecord(v) || !isText(v.accountId) || !keysOnScreen(v).has(dataset.key) || dataset.key === v.focusKey) return;
      try {
        await ctx.api.account.setFocus({ kind: 'boss', key: dataset.key }, v.accountId);
      } finally {
        await ctx.reload();
      }
    },

    // "Not for me": opens (or closes) the reason buttons for this card. A reject is only recorded
    // once the player picks a reason, so it is never a one-click dislike.
    'ps-reject'(ctx, dataset) {
      const v = ctx.data?.view;
      if (!isRecord(v) || !keysOnScreen(v).has(dataset.key)) return undefined;
      ctx.state.rejecting = ctx.state.rejecting === dataset.key ? undefined : dataset.key;
      return ctx.reload();
    },

    // "Show all N" / "Show fewer" under a capped lane: toggles that lane's expansion (view state only).
    'ps-show-more'(ctx, dataset) {
      if (!PAGINATED_LANES.has(dataset.lane)) return undefined;
      const expanded = isRecord(ctx.state.expanded) ? ctx.state.expanded : {};
      ctx.state.expanded = { ...expanded, [dataset.lane]: expanded[dataset.lane] !== true };
      return ctx.reload();
    },

    // A reason chosen: records the reject with that reason.
    async 'ps-reject-reason'(ctx, dataset) {
      const v = ctx.data?.view;
      if (!isRecord(v) || !isText(v.accountId) || !keysOnScreen(v).has(dataset.key) || !REJECT_REASONS.includes(dataset.reason)) return;
      delete ctx.state.rejecting;
      try {
        await ctx.api.playstyle.decide(dataset.key, 'reject', dataset.reason, v.accountId);
      } finally {
        await ctx.reload();
      }
    },

    // "I'm on this": marks the boss as something the player is already doing (a state, not a decision).
    async 'ps-doing'(ctx, dataset) {
      const v = ctx.data?.view;
      if (!isRecord(v) || !isText(v.accountId) || !keysOnScreen(v).has(dataset.key)) return;
      delete ctx.state.rejecting;
      try {
        await ctx.api.playstyle.setDoing(dataset.key, true, v.accountId);
      } finally {
        await ctx.reload();
      }
    },

    // "I've stopped": takes a boss out of the already-doing list, back into the suggestions.
    async 'ps-undoing'(ctx, dataset) {
      const v = ctx.data?.view;
      if (!isRecord(v) || !isText(v.accountId) || !keysOnScreen(v).has(dataset.key)) return;
      try {
        await ctx.api.playstyle.setDoing(dataset.key, false, v.accountId);
      } finally {
        await ctx.reload();
      }
    },

    // "Bring back" on a snoozed card: a clean un-snooze. It removes the postpone AND any earlier accept
    // from the log (never records anything), so the boss returns to its natural lane with no Planned
    // badge and no "you said yes" line — even when an accept preceded the postpone.
    async 'ps-bringback'(ctx, dataset) {
      const v = ctx.data?.view;
      if (!isRecord(v) || !isText(v.accountId) || !keysOnScreen(v).has(dataset.key)) return;
      delete ctx.state.rejecting;
      try {
        await ctx.api.playstyle.undecide(dataset.key, ['accept', 'postpone'], v.accountId);
      } finally {
        await ctx.reload();
      }
    },

    // "Planned ✓" on an accepted card: undo the accept. It removes the accept from the log (never a
    // counter-decision), so the card drops its Planned mark and the player can change their mind.
    async 'ps-unplan'(ctx, dataset) {
      const v = ctx.data?.view;
      if (!isRecord(v) || !isText(v.accountId) || !keysOnScreen(v).has(dataset.key)) return;
      delete ctx.state.rejecting;
      try {
        await ctx.api.playstyle.undecide(dataset.key, ['accept'], v.accountId);
      } finally {
        await ctx.reload();
      }
    },

    // Star / unstar a boss as a per-account favourite. The whole list is written (toggled from the
    // effective favourites), so the first star on an account imports the legacy global list rather
    // than dropping it (shared/playstyle/favourites.js). The favourites are re-read fresh first (the
    // view's own copy can be stale between a quick second press and its reload), so two fast presses
    // each toggle from what the one before saved, as the Bosses view does (bosses.js boss-favorite).
    async 'ps-fav'(ctx, dataset) {
      const v = ctx.data?.view;
      if (!isRecord(v) || !isText(v.accountId) || !keysOnScreen(v).has(dataset.key)) return;
      try {
        const fresh = await ctx.api.playstyle.get();
        const base = listOf(isRecord(fresh) ? fresh.favourites : v.favourites);
        await ctx.api.playstyle.setFavourites(toggleFavourite(base, dataset.key), v.accountId);
      } finally {
        await ctx.reload();
      }
    },

    // Clear the stated preferences (the "Clear" control of the preferences panel).
    async 'ps-clear'(ctx, dataset) {
      const v = ctx.data?.view;
      const scope = dataset.scope;
      if (!isRecord(v) || !isText(v.accountId) || !['preferences', 'decisions', 'all'].includes(scope)) return;
      try {
        await ctx.api.playstyle.clear(scope, v.accountId);
      } finally {
        await ctx.reload();
      }
    },
  },

  inputs: {
    // A stated preference changed. style/social/length come from a select ('' clears the axis) and
    // avoidWilderness and GP rewards are checkboxes. The 'reward' branch edits only the one reward's
    // membership in the stored set, so other stored rewards are preserved. Only the player's own
    // choices reach here.
    async 'ps-pref'(ctx, value, element) {
      const v = ctx.data?.view;
      const axis = element?.dataset?.axis;
      if (!isRecord(v) || !isText(v.accountId) || !isText(axis)) return;
      let patch;
      if (axis === 'reward') {
        const reward = element.dataset.reward;
        if (!REWARDS.includes(reward)) return;
        const current = listOf(v.preferences?.rewards);
        patch = { rewards: value === true ? [...new Set([...current, reward])] : current.filter((r) => r !== reward) };
      } else if (axis === 'avoidWilderness') {
        patch = { avoidWilderness: value === true };
      } else if (['style', 'social', 'length'].includes(axis)) {
        patch = { [axis]: value === '' ? null : value };
      } else {
        return;
      }
      try {
        await ctx.api.playstyle.setPreferences(patch, v.accountId);
      } finally {
        await ctx.reload();
      }
    },
  },

  // A smoke run opens the view; there is nothing to click through that the actions above do not
  // already cover under test. The lanes render from whatever the seeded account has.
};

export { isBossKey, keysOnScreen };
export default view;
