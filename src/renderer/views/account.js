// Account view: who the active account is and what the app knows about it.
// Skills, kill counts, slayer state and quest, diary and combat achievement
// progress, each with the source and the age of its data. While no account is
// active it offers the ways to get one: pick a known account or add one by name.
// (Once an account is shown, the same form to add another one is under Settings.)
import '../styles/blocks.css';
import '../styles/account.css';
import { formatNumber } from '../../shared/format.js';
import { SKILL_KEYS } from '../../shared/skills.js';
import { currentTask } from '../../shared/slayer/taskName.js';
import { bossIconImg, bossIconOfHiscores } from '../components/bossIcon.js';
import { emptyState } from '../components/emptyState.js';
import { freshnessChip } from '../components/freshnessChip.js';
import { skillGrid } from '../components/skillGrid.js';
import { html } from '../html.js';
import { addAccount, addForm, rsnInput } from './addAccount.js';

const PLUGIN_HUB_URL = 'https://runelite.net/plugin-hub';

// Label and badge colour per account mode.
const MODES = {
  main: ['Main', 'badge-gold'],
  ironman: ['Ironman', 'badge-blue'],
  hardcore: ['Hardcore ironman', 'badge-red'],
  ultimate: ['Ultimate ironman', 'badge-purple'],
  group: ['Group ironman', 'badge-green'],
  unknown: ['Mode unknown', 'badge-muted'],
};

// The sections an account can hold, in the order their chips are shown.
const SECTION_LABELS = [
  ['skills', 'Skills'],
  ['activities', 'Kill counts'],
  ['bank', 'Bank'],
  ['inventory', 'Inventory'],
  ['equipment', 'Worn gear'],
  ['storage', 'Storage'],
  ['quests', 'Quests'],
  ['diaries', 'Diaries'],
  ['ca', 'Combat achievements'],
  ['slayer', 'Slayer'],
  ['rlKillcount', 'RuneLite kill counts'],
  ['rlPersonalBest', 'Personal bests'],
];

const NO_ACCOUNT_TEXT =
  'Log in to the game through RuneLite and the account appears here by itself. ' +
  'Without RuneLite, add an account by its name: skills and kill counts then come from the official hiscores.';

// What the sync orchestrator records as the hiscores error when the hiscores answered that
// they list no player of that name (NOT_FOUND in src/main/sync/index.js).
const NOT_LISTED = 'not found on hiscores';

// The hiscores activity that counts the filled slots of the collection log. It is the only
// thing any source says about the log, so it is shown as a total with that said next to it.
const COLLECTION_LOG = 'Collections Logged';
const COLLECTION_LOG_TEXT =
  'The items in your collection log are not available from RuneLite files or the hiscores; only the total is shown.';

const DIARY_TIERS = ['easy', 'medium', 'hard', 'elite'];
const TIER_LABELS = { easy: 'Easy', medium: 'Medium', hard: 'Hard', elite: 'Elite' };

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isCount = (value) => Number.isFinite(value) && value >= 0;

// The section of that name, { value, at, source }, or null when the account has none.
function sectionOf(account, name) {
  const sections = account?.sections;
  if (!isObject(sections) || !Object.hasOwn(sections, name)) return null;
  const section = sections[name];
  return isObject(section) && section.value !== null && section.value !== undefined ? section : null;
}

export function modeBadge(mode) {
  const [label, className] = Object.hasOwn(MODES, mode) ? MODES[mode] : MODES.unknown;
  return html`<span class="badge ${className}">${label}</span>`;
}

// Hiscores activities the account is ranked in, highest score first. An
// activity without a number is unknown and is left out, never shown as 0.
export function rankedActivities(activities) {
  if (!isObject(activities)) return [];
  return Object.entries(activities)
    .filter(([, score]) => Number.isFinite(score))
    .sort(([nameA, scoreA], [nameB, scoreB]) => scoreB - scoreA || (nameA < nameB ? -1 : nameA > nameB ? 1 : 0));
}

export function questSummary(quests) {
  const states = isObject(quests) ? Object.values(quests) : [];
  return {
    total: states.length,
    finished: states.filter((state) => state === 'FINISHED').length,
    inProgress: states.filter((state) => state === 'IN_PROGRESS').length,
  };
}

// Diary tiers done, in total and per tier. Each area has the four tiers.
export function diarySummary(diaries) {
  const areas = isObject(diaries) ? Object.values(diaries).filter(isObject) : [];
  const tiers = DIARY_TIERS.map((tier) => ({
    tier,
    done: areas.filter((area) => area[tier] === true).length,
    total: areas.length,
  }));
  return {
    done: tiers.reduce((sum, tier) => sum + tier.done, 0),
    total: areas.length * DIARY_TIERS.length,
    tiers,
  };
}

export function caSummary(ca) {
  const tiers = (Array.isArray(ca?.tiers) ? ca.tiers : [])
    .filter((tier) => isObject(tier) && isCount(tier.completed) && isCount(tier.total))
    .map((tier) => ({ name: String(tier.name ?? ''), completed: tier.completed, total: tier.total }));
  return {
    completed: tiers.reduce((sum, tier) => sum + tier.completed, 0),
    total: tiers.reduce((sum, tier) => sum + tier.total, 0),
    tiers,
  };
}

function chipFor(section, now, label) {
  return section ? freshnessChip({ label, source: section.source, at: section.at }, now) : '';
}

function statBox(label, value, sub) {
  return html`<div class="stat-box">
    <div class="stat-label">${label}</div>
    <div class="stat-val">${value}</div>
    ${sub ? html`<div class="stat-sub">${sub}</div>` : ''}
  </div>`;
}

function header(account, derived, now) {
  const name = typeof account.rsn === 'string' && account.rsn !== '' ? account.rsn : 'Unnamed account';
  const combat = Number.isInteger(derived?.combatLevel) ? derived.combatLevel : null;
  const chips = SECTION_LABELS.map(([key, label]) => chipFor(sectionOf(account, key), now, label)).filter((chip) => chip !== '');
  return html`<div class="profile-header-card">
    <div class="profile-avatar-big">${[...name][0].toUpperCase()}</div>
    <div class="profile-main">
      <div class="profile-name-big">${name} ${modeBadge(account.mode)}</div>
      <div class="profile-combat">Combat level: ${
        combat === null ? html`<span class="unknown">unknown</span>` : html`<span>${combat}</span>`
      }</div>
      <div class="chip-row">${chips.length > 0 ? chips : html`<span class="text-muted">Nothing synced for this account yet.</span>`}</div>
    </div>
    <div class="profile-total">
      <div class="stat-val gold">${formatNumber(derived?.totalLevel)}</div>
      <div class="stat-label">Total level</div>
    </div>
  </div>`;
}

// What sync knows about the hiscores lookup of `account` (SyncState.providers.hiscores, which
// describes the account sync shows):
//   fetched   the hiscores answered and what they sent was stored
//   unlisted  the hiscores answered that they list no player of that name
//   failed    the last attempt ran into `error`
//   pending   nothing was asked yet, or the status is that of another account
function hiscoresLookup(account, sync) {
  const status = sync?.activeId === account.id ? sync.providers?.hiscores : null;
  const error = typeof status?.error === 'string' && status.error !== '' ? status.error : null;
  if (error === NOT_LISTED) return { kind: 'unlisted' };
  if (error !== null) return { kind: 'failed', error };
  return Number.isFinite(status?.at) ? { kind: 'fetched' } : { kind: 'pending' };
}

// What a card shows in place of a section the hiscores did not deliver, in the cases where
// "the account is not ranked" would be a guess. `what` names what the card would list. Gives
// null when the hiscores answered for the account: only then does a missing section mean
// "not ranked", and the card says that in its own words.
function hiscoresGap(lookup, what) {
  if (lookup.kind === 'failed') return emptyState('The hiscores could not be reached', lookup.error);
  if (lookup.kind === 'unlisted') return emptyState('Not found on the hiscores', 'The hiscores list no player with this name.');
  if (lookup.kind === 'pending') return emptyState('Hiscores not loaded yet', `${what} show up here once the hiscores have answered.`);
  return null;
}

function skillsCard(account, lookup, now) {
  const section = sectionOf(account, 'skills');
  const allKnown = section !== null && SKILL_KEYS.every((key) => Number.isInteger(section.value[key]?.level));
  return html`<section class="card">
    <div class="card-header"><div class="card-title">Skills</div>${chipFor(section, now)}</div>
    ${
      section === null
        ? (hiscoresGap(lookup, 'Levels') ??
          emptyState('Skills unknown', 'The account is not ranked on the hiscores, and RuneLite has not reported its levels.'))
        : html`${skillGrid(section.value)}${
            allKnown ? '' : html`<div class="card-note">A skill shown as ? is not ranked on the hiscores, so its level is not known.</div>`
          }`
    }
  </section>`;
}

// The line under the kill counts, or nothing while the hiscores do not rank the account in it.
function collectionLogNote(activities) {
  const total = isObject(activities) && Object.hasOwn(activities, COLLECTION_LOG) ? activities[COLLECTION_LOG] : null;
  if (!Number.isFinite(total)) return '';
  return html`<div class="card-note"><div>Collections logged: ${formatNumber(total)}</div><div>${COLLECTION_LOG_TEXT}</div></div>`;
}

// The name of an entry of the kill counts with RuneLite's icon of the boss in front of it, at the
// icon's own size, as RuneLite's Hiscore panel shows its bosses. An entry that is no boss (a clue
// scroll, a minigame) has an empty tile of the same size, so every name starts in one place.
function activityName(name) {
  const icon = bossIconOfHiscores(name);
  return html`<td><span class="kc-icon" aria-hidden="true">${icon === null ? '' : bossIconImg(icon, 1)}</span>${name}</td>`;
}

function killCountsCard(account, lookup, now) {
  const section = sectionOf(account, 'activities');
  // The collection log total has its own line below, so it is not listed among the bosses as well.
  const ranked = rankedActivities(section?.value).filter(([name]) => name !== COLLECTION_LOG);
  // A section that is there came from the hiscores, so an empty one is their answer.
  const gap = section === null ? hiscoresGap(lookup, 'Kill counts') : null;
  return html`<section class="card">
    <div class="card-header">
      <div>
        <div class="card-title">Boss kill counts</div>
        <div class="card-sub">Everything the hiscores rank this account in, clue scrolls and minigames included.</div>
      </div>
      ${chipFor(section, now)}
    </div>
    ${
      ranked.length === 0
        ? (gap ?? emptyState('Not ranked on the hiscores yet', 'A kill count shows up here once the hiscores rank the account for that boss.'))
        : html`<div class="table-scroll"><table class="data-table">
            <thead><tr><th>Boss or activity</th><th class="num">Count</th></tr></thead>
            <tbody>${ranked.map(([name, score]) => html`<tr>${activityName(name)}<td class="num">${formatNumber(score)}</td></tr>`)}</tbody>
          </table></div>`
    }
    ${collectionLogNote(section?.value)}
  </section>`;
}

// Only shown when the account has a slayer section at all. The task is read as the Slayer view
// reads it (currentTask, 3a plan D31): a boss name counts only beside the task "Boss" or "Bosses"
// or beside no task name, and a name beside an amount of 0 is no task.
function slayerCard(account, now) {
  const section = sectionOf(account, 'slayer');
  if (section === null) return '';
  const { points, streak } = section.value ?? {};
  const current = currentTask(section.value ?? {});
  const hasTask = current.state === 'task';
  const { amount, initialAmount, location } = hasTask ? current : {};
  const left = isCount(amount) ? formatNumber(amount) : formatNumber(null);
  // A boss task is the game's "Bosses" with the boss the player chose: the boss is the task,
  // and what the game calls it stands under it with the place.
  const task = hasTask ? current.task : null;
  const boss = hasTask ? current.bossName : null;
  const under = [boss !== null && task !== null && boss.toLowerCase() !== task.toLowerCase() ? task : null, hasTask && typeof location === 'string' && location !== '' ? location : null]
    .filter((text) => text !== null).join(' \u00b7 ');
  return html`<section class="card">
    <div class="card-header"><div class="card-title">Slayer</div>${chipFor(section, now)}</div>
    <div class="stats-grid">
      ${statBox('Task', hasTask ? current.name : 'No task', under)}
      ${statBox('Left', hasTask ? left : formatNumber(null), hasTask && isCount(initialAmount) ? `of ${formatNumber(initialAmount)}` : '')}
      ${statBox('Points', formatNumber(points))}
      ${statBox('Task streak', formatNumber(streak))}
    </div>
  </section>`;
}

function questsBox(section) {
  if (section === null) return statBox('Quests', 'unknown');
  const { total, finished, inProgress } = questSummary(section.value);
  return statBox('Quests', `${formatNumber(finished)} of ${formatNumber(total)}`, `finished, ${formatNumber(inProgress)} in progress`);
}

function diariesBox(section) {
  if (section === null) return statBox('Achievement diaries', 'unknown');
  const { done, total, tiers } = diarySummary(section.value);
  const perTier = tiers.map(({ tier, done: tierDone, total: tierTotal }) => `${TIER_LABELS[tier]} ${tierDone}/${tierTotal}`).join(' \u00b7 ');
  return statBox('Achievement diaries', `${formatNumber(done)} of ${formatNumber(total)}`, `tiers done. ${perTier}`);
}

function caBox(section) {
  if (section === null) return statBox('Combat achievements', 'unknown');
  const { completed, total, tiers } = caSummary(section.value);
  const perTier = tiers.map((tier) => `${tier.name} ${tier.completed}/${tier.total}`).join(' \u00b7 ');
  return statBox('Combat achievements', `${formatNumber(completed)} of ${formatNumber(total)}`, `tasks done. ${perTier}`);
}

function progressCard(account, now) {
  const quests = sectionOf(account, 'quests');
  const diaries = sectionOf(account, 'diaries');
  const ca = sectionOf(account, 'ca');
  const newest = [quests, diaries, ca].filter((section) => section !== null).sort((a, b) => b.at - a.at)[0] ?? null;
  return html`<section class="card">
    <div class="card-header"><div class="card-title">Quests, diaries and combat achievements</div>${chipFor(newest, now)}</div>
    ${
      newest === null
        ? emptyState(
            'Quests, diaries and combat achievements unknown',
            html`RuneLite does not keep these where the app can read them.
              Install the <strong>Account Data Exporter</strong> plugin from the Plugin Hub in RuneLite
              and log in once; the app then picks them up by itself.`,
            html`<button type="button" class="btn" data-action="open-external" data-url="${PLUGIN_HUB_URL}">Open the RuneLite Plugin Hub</button>`,
          )
        : html`<div class="stats-grid">${questsBox(quests)}${diariesBox(diaries)}${caBox(ca)}</div>`
    }
  </section>`;
}

function knownAccounts(known) {
  if (known.length === 0) return '';
  return html`<section class="card">
    <div class="card-header">
      <div>
        <div class="card-title">Known accounts</div>
        <div class="card-sub">Pick the account to show while nobody is logged in to RuneLite.</div>
      </div>
    </div>
    <div class="account-list">${known.map(
      (account) => html`<div class="account-row">
        <span class="account-name">${account.rsn || account.id}</span>
        ${modeBadge(account.mode)}
        <button type="button" class="btn btn-sm" data-action="use-account" data-id="${account.id}">Show this account</button>
      </div>`,
    )}</div>
  </section>`;
}

function noAccount(known, state) {
  return html`<div class="stack">
    <section class="card">
      ${emptyState('No account yet', NO_ACCOUNT_TEXT, addForm(state))}
    </section>
    ${knownAccounts(known)}
  </div>`;
}

export default {
  id: 'account',
  title: 'Account',
  // The sync cycle creates accounts while none is shown, and announces a cycle with this event.
  // Without it the "Known accounts" list of a view that loaded before the first cycle stays empty.
  reloadOn: ['sync-status'],

  // Resolves to { active: { account, derived } | null, known: AccountSummary[], sync: SyncState }.
  async load(api) {
    // The sync state says whether the hiscores were reached for the account, which decides how
    // a missing skills or kill count section is worded.
    const [active, sync] = await Promise.all([api.account.get(), api.accounts.state()]);
    // The list is only needed to offer a choice while no account is shown.
    const known = active === null ? await api.accounts.list() : [];
    return { active, known, sync };
  },

  // state: { now, rsn?, adding?, addError? }
  render(data, state) {
    if (!data.active) return noAccount(data.known ?? [], state);
    const { account, derived } = data.active;
    const lookup = hiscoresLookup(account, data.sync);
    return html`<div class="stack">
      ${header(account, derived, state.now)}
      ${skillsCard(account, lookup, state.now)}
      ${killCountsCard(account, lookup, state.now)}
      ${slayerCard(account, state.now)}
      ${progressCard(account, state.now)}
    </div>`;
  },

  actions: {
    // Looks the typed name up on the hiscores and adds the account. This form is here only while
    // no account is shown, and the main process makes an account added then the default one and
    // shows it, so the view that is loaded again shows it too.
    'add-account': addAccount,

    // Makes a known account the one to show while nothing is detected. The
    // main process then runs a sync cycle and announces the new active account.
    'use-account'(ctx, dataset) {
      return ctx.api.settings.set({ defaultAccountId: dataset.id });
    },
  },

  inputs: {
    rsn: rsnInput,
  },
};
