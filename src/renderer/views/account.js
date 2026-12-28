// Account view: who the active account is and what the app knows about it, read the way the
// game shows it: the skills in the order of the game's skill tab, the kill counts next to their
// names, and quest, diary and combat achievement progress. The head holds the account menu, the
// one place where the account shown is chosen and another one added by name. Where each section
// came from is in the Sources panel of the top bar; a chip stands here only for data older than a
// day. At the foot stands where the account plays, with the way to change it.
// The Slayer task is the Dashboard's and the Slayer view's. While no account is active the
// view shows how to get one connected, and the accounts the app knows.
import '../styles/blocks.css';
import '../styles/account.css';
import { formatNumber } from '../../shared/format.js';
import { SKILL_KEYS } from '../../shared/skills.js';
import { accountMenu, hiddenCount, setDefaultAccount } from '../components/accountMenu.js';
import { bossIconImg, bossIconOfHiscores } from '../components/bossIcon.js';
import { emptyState } from '../components/emptyState.js';
import { fold, foldOpen } from '../components/fold.js';
import { staleChip } from '../components/freshnessChip.js';
import { getConnected } from '../components/getConnected.js';
import { MARKET_FIELDS, PLAYS_ON_ACTIONS, closedMarket } from '../components/market/handlers.js';
import { playsOn } from '../components/market/question.js';
import { otherSaveLine, otherSaveText, ownSaidLine } from '../components/otherSave.js';
import { OWN_SAVE_ACTIONS } from '../components/portfolio/handlers.js';
import { SECTION_LABELS } from '../components/sources.js';
import { skillGrid } from '../components/skillGrid.js';
import { html, raw } from '../html.js';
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

// What the sync orchestrator records as the hiscores error when the hiscores answered that
// they list no player of that name (NOT_FOUND in src/main/sync/index.js).
const NOT_LISTED = 'not found on hiscores';

// The hiscores activity that counts the filled slots of the collection log. It is the only
// thing any source says about the log, so it is shown as a total.
const COLLECTION_LOG = 'Collections Logged';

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

// The label of a mode, as the badge shows it.
export function modeLabel(mode) {
  return (Object.hasOwn(MODES, mode) ? MODES[mode] : MODES.unknown)[0];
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

// The chip of a section, only where its data is older than a day: the Sources panel of the top
// bar says where every section came from.
function chipFor(section, now, label) {
  return section ? staleChip({ label, source: section.source, at: section.at }, now) : '';
}

// The glyphs of the stat row: static markup, drawn in currentColor so the .stat-icon token colours
// them. Decoration; the label stands next to it.
const ICON_OPEN = '<svg class="stat-icon" aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">';
const STAT_ICONS = Object.freeze({
  quests: `${ICON_OPEN}<path d="M7 4h10a2 2 0 0 1 2 2v12a2 2 0 0 0 2 2H9a2 2 0 0 1-2-2z"/><path d="M7 4a2 2 0 0 0-2 2v2h2M11 9h5M11 13h5"/></svg>`,
  diaries: `${ICON_OPEN}<path d="M5 4h12a2 2 0 0 1 2 2v14H7a2 2 0 0 1-2-2z"/><path d="M5 18a2 2 0 0 1 2-2h12M9 8h6"/></svg>`,
  combat: `${ICON_OPEN}<path d="M14 4l6-1-1 6-9 9-3-3z"/><path d="M7 14l-3 3 3 3 3-3M4 20l-1 1"/></svg>`,
});

function statBox(label, value, sub, icon) {
  return html`<div class="stat-box">${icon ? raw(STAT_ICONS[icon]) : ''}<div class="stat-text">
    <div class="stat-label">${label}</div>
    <div class="stat-val">${value}</div>
    ${sub ? html`<div class="stat-sub">${sub}</div>` : ''}
  </div></div>`;
}

// What stands under the form after a name was added: whether that account is the one shown now
// (one added while no account was shown is), or how to get it shown.
function addedNote(state, sync) {
  if (!state.added) return '';
  return html`<span class="form-ok">Added ${state.added.rsn}. ${
    sync?.activeId === state.added.id ? 'It is the account shown now.' : 'To show it, choose it above.'
  }</span>`;
}

// The account menu with the account whose removal it asks about (state.removing), if any.
const menuData = (data, state) => ({ ...data, removing: state.removing ?? null });

// The account menu of the head, with the form to add an account by name.
const menuOf = (data, state) => accountMenu(menuData(data, state), html`<div class="account-add"><div class="account-menu-title">Add an account by name</div>${addForm(state, addedNote(state, data.sync))}</div>`);

// The name, the mode, the combat level and the total level, the chips of the sections that are
// older than a day, and the account menu behind "Switch account".
function header(account, derived, data, state) {
  const { now } = state;
  const name = typeof account.rsn === 'string' && account.rsn !== '' ? account.rsn : 'Unnamed account';
  const combat = Number.isInteger(derived?.combatLevel) ? derived.combatLevel : null;
  const chips = SECTION_LABELS.map(([key, label]) => chipFor(sectionOf(account, key), now, label)).filter((chip) => chip !== '');
  const synced = SECTION_LABELS.some(([key]) => sectionOf(account, key) !== null);
  return html`<div class="profile-header-card">
    <div class="profile-avatar-big">${[...name][0].toUpperCase()}</div>
    <div class="profile-main">
      <div class="profile-name-big">${name} ${modeBadge(account.mode)}</div>
      <div class="profile-combat">Combat level: ${
        combat === null ? html`<span class="unknown">unknown</span>` : html`<span>${combat}</span>`
      }</div>
      ${
        chips.length > 0
          ? html`<div class="chip-row">${chips}</div>`
          : synced
            ? ''
            : html`<div class="chip-row"><span class="text-muted">Nothing synced for this account yet.</span></div>`
      }
    </div>
    <div class="profile-total">
      <div class="stat-val gold">${formatNumber(derived?.totalLevel)}</div>
      <div class="stat-label">Total level</div>
    </div>
  </div>
  ${fold('accounts', 'Switch account', foldOpen(state, 'accounts'), menuOf(data, state), 'account-switch')}`;
}

// Whether RuneLite shows the own save of the account, where there is something to say of it: that it does not, or that the player said
// so. The second waits while another save is shown, since they said it of the one before.
function saveLine(account, sync, state) {
  const { otherSave, ownSaid } = sync?.activeId === account.id ? sync : {};
  return otherSaveText(otherSave) === '' && typeof ownSaid === 'string' ? ownSaidLine(ownSaid, state) : otherSaveLine(otherSave, state);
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
        : html`${skillGrid(section.value, 'tab')}${
            allKnown ? '' : html`<div class="card-note">A skill shown as ? is not ranked on the hiscores, so its level is not known.</div>`
          }`
    }
  </section>`;
}

// The line under the kill counts, or nothing while the hiscores do not rank the account in it.
function collectionLogNote(activities) {
  const total = isObject(activities) && Object.hasOwn(activities, COLLECTION_LOG) ? activities[COLLECTION_LOG] : null;
  if (!Number.isFinite(total)) return '';
  return html`<div class="card-note">Collections logged: ${formatNumber(total)}</div>`;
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
  return html`<section class="card account-kc">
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

function questsBox(section) {
  if (section === null) return statBox('Quests', 'unknown', null, 'quests');
  const { total, finished, inProgress } = questSummary(section.value);
  return statBox('Quests', `${formatNumber(finished)} of ${formatNumber(total)}`, `finished, ${formatNumber(inProgress)} in progress`, 'quests');
}

function diariesBox(section) {
  if (section === null) return statBox('Achievement diaries', 'unknown', null, 'diaries');
  const { done, total, tiers } = diarySummary(section.value);
  const perTier = tiers.map(({ tier, done: tierDone, total: tierTotal }) => `${TIER_LABELS[tier]} ${tierDone}/${tierTotal}`).join(' \u00b7 ');
  return statBox('Achievement diaries', `${formatNumber(done)} of ${formatNumber(total)}`, `tiers done. ${perTier}`, 'diaries');
}

function caBox(section) {
  if (section === null) return statBox('Combat achievements', 'unknown', null, 'combat');
  const { completed, total, tiers } = caSummary(section.value);
  const perTier = tiers.map((tier) => `${tier.name} ${tier.completed}/${tier.total}`).join(' \u00b7 ');
  return statBox('Combat achievements', `${formatNumber(completed)} of ${formatNumber(total)}`, `tasks done. ${perTier}`, 'combat');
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
        : html`<div class="stats-grid account-stats">${questsBox(quests)}${diariesBox(diaries)}${caBox(ca)}</div>`
    }
  </section>`;
}

// The items the account has marked "I can't use this" in a setup, and the way to take the marks
// back. Nothing while there are none, or while they cannot be read.
function marksLine(account) {
  const unusable = account?.manual?.unusable;
  if (!Array.isArray(unusable) || unusable.length === 0) return '';
  return html`<div class="account-marks">Items marked as not usable in a setup: ${formatNumber(unusable.length)} <button type="button" class="btn btn-sm" data-action="clear-unusable">Clear the marks</button></div>`;
}

// While no account is shown: how to get one connected, and the accounts the app knows, to choose
// one. Where every one it knows is hidden, the menu says so, with the way to them in Settings.
function noAccount(data, state) {
  const known = Array.isArray(data.accounts) ? data.accounts : [];
  return html`<div class="stack">
    ${getConnected({ sync: data.sync, datasets: data.datasets }, state)}
    ${known.length === 0 && hiddenCount(data.settings) === 0 ? '' : html`<section class="card">${accountMenu(menuData(data, state))}</section>`}
  </div>`;
}

export default {
  id: 'account',
  title: 'Account',
  // The sync cycle creates accounts while none is shown, and announces a cycle with this event.
  // Without it the accounts of a view that loaded before the first cycle stay unknown.
  reloadOn: ['sync-status'],
  home: () => ({ ...closedMarket(), gearProblem: undefined }),

  // Resolves to { active: { account, derived } | null, market: MarketView | null, sync: SyncState, settings: Settings,
  // accounts: AccountSummary[], datasets: DatasetStatus[] | null }. The market is where the active account plays
  // (shared/market/view.js), null where that could not be asked for. The settings and the accounts
  // are what the account menu shows; the datasets what the card of a first start says of the wiki
  // data (null where they could not be asked for).
  async load(api, state) {
    // The sync state says whether the hiscores were reached for the account, which decides how
    // a missing skills or kill count section is worded.
    const [active, market, sync, settings, accounts, datasets] = await Promise.all([
      api.account.get(),
      api.market.get().catch(() => null),
      api.accounts.state(),
      api.settings.get(),
      api.accounts.list(),
      api.data.status().catch(() => null),
    ]);
    // What is open about where an account plays is of that account.
    const accountId = active?.account?.id ?? null;
    if (state.accountId !== undefined && state.accountId !== accountId) for (const field of [...MARKET_FIELDS, 'gearProblem']) delete state[field];
    state.accountId = accountId;
    // Another account can have become the active one between the two questions.
    return { active, market: market?.accountId === accountId ? market : null, sync, settings, accounts, datasets };
  },

  // state: { now, accountId?, rsn?, adding?, addError?, added?, removing?, marketOpen?, marketPick?, marketProblem?, gearProblem?, shared? }
  render(data, state) {
    if (!data.active) return noAccount(data, state);
    const { account, derived } = data.active;
    const lookup = hiscoresLookup(account, data.sync);
    return html`<div class="stack">
      ${header(account, derived, data, state)}
      ${saveLine(account, data.sync, state)}
      ${skillsCard(account, lookup, state.now)}
      ${killCountsCard(account, lookup, state.now)}
      ${progressCard(account, state.now)}
      ${marksLine(account)}
      ${playsOn(data.market, state)}
    </div>`;
  },

  actions: {
    // Looks the typed name up on the hiscores and adds the account. One added while no account is
    // shown is made the default one by the main process and shown, so the view that is loaded
    // again shows it too.
    'add-account': addAccount,

    // Takes back every "I can't use this" of the account on screen. The call names that account:
    // the main process clears nothing when another one is active by now.
    async 'clear-unusable'(ctx) {
      const accountId = ctx.data?.active?.account?.id;
      try {
        if (typeof accountId === 'string' && accountId !== '') await ctx.api.account.setManual({ unusable: [] }, accountId);
      } finally {
        await ctx.reload();
      }
    },
    ...OWN_SAVE_ACTIONS,
    ...PLAYS_ON_ACTIONS,
  },

  inputs: {
    rsn: rsnInput,

    // The account to show while nobody is logged in, from the account menu.
    async 'default-account'(ctx, value) {
      try {
        await setDefaultAccount(ctx, value);
      } finally {
        await ctx.reload();
      }
    },
  },
};
