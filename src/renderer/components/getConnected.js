// Get connected: the first start in one card, on the Dashboard and the Account view while no
// account is shown. Three steps, ticked from what sync found: log in to the game through RuneLite
// (found or not, with the way to the setting of its folder), install the Account Data Exporter,
// which brings the bank, the gear and the Slayer task, or else add an account by name (the
// hiscores only), with the field. Where the wiki data has not arrived, one line says so. The other
// views say in one line where the card is (connectPointer).
import '../styles/connect.css';
import { html } from '../html.js';
import { addForm } from '../views/addAccount.js';

const PLUGIN_HUB_URL = 'https://runelite.net/plugin-hub';
const TITLE = 'Get connected';

const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const listOf = (value) => (Array.isArray(value) ? value : []);

// The mark of a step: a tick for one that is done, a ring for one that is not. Its words say it to
// a screen reader.
const mark = (done) => html`<span class="connect-mark${done ? ' connect-done' : ''}" role="img" aria-label="${done ? 'done' : 'not done yet'}">${done ? '✓' : ''}</span>`;

// One step: its mark, what to do, and what it brings or what was found.
const step = (done, title, body) => html`<li class="connect-step${done === true ? ' connect-step-done' : ''}">${done === null ? html`<span class="connect-mark connect-or" aria-hidden="true"></span>` : mark(done)}<div class="connect-body"><div class="connect-title">${title}</div>${body}</div></li>`;

// datasets: the DatasetStatus list, or null where it is not known. → the line that the wiki data
// has not arrived, or nothing.
function wikiLine(datasets) {
  const all = listOf(datasets).filter(isRecord);
  const missing = all.filter((dataset) => dataset.fetchedAt === null).length;
  if (missing === 0) return '';
  return html`<div class="connect-wiki">Wiki data: ${missing} of ${all.length} datasets are not downloaded yet. GearScape downloads them by itself once it can reach the wiki. <button type="button" class="link" data-action="nav" data-view="settings">Wiki data in Settings</button></div>`;
}

// hidden: how many accounts are hidden from GearScape (sync/index.js). → the line that says so,
// with the way to them in Settings, or nothing: the steps alone do not say why no account is
// shown where RuneLite was found with some.
function hiddenLine(hidden) {
  if (!Number.isInteger(hidden) || hidden <= 0) return '';
  return html`<div class="connect-hidden">${hidden === 1 ? 'One account GearScape knows is hidden' : `${hidden} accounts GearScape knows are hidden`} and not shown. <button type="button" class="link" data-action="account-manage">Manage accounts</button></div>`;
}

// data: { sync, datasets, hidden }: the SyncState (or null), the DatasetStatus list (or null) and
// how many accounts are hidden (left out by a view whose own account menu says so). state: the
// state of the view, which holds what is typed into the field (addAccount.js). → the card.
export function getConnected({ sync = null, datasets = null, hidden = 0 } = {}, state = {}) {
  const runelite = isRecord(sync?.runelite) ? sync.runelite : {};
  const found = runelite.exists === true && runelite.hasProfiles === true;
  const exporter = runelite.hasExporter === true;
  return html`<section class="card get-connected"><div class="card-header"><div class="card-title">${TITLE}</div></div>${hiddenLine(hidden)}<ol class="connect-steps">${step(
    found,
    'Log in to the game through RuneLite',
    html`<div class="connect-desc">${
      found
        ? 'RuneLite and an account profile were found.'
        : runelite.exists === true
          ? 'RuneLite was found, but no account profile yet. Log in once and GearScape finds the account by itself.'
          : 'RuneLite was not found. GearScape looks in its usual folder; another one can be set.'
    } <button type="button" class="link" data-action="nav" data-view="settings">RuneLite folder</button></div>`,
  )}${step(
    exporter,
    'Install the Account Data Exporter plugin',
    html`<div class="connect-desc">${
      exporter
        ? 'The Exporter was found: the bank, the gear and the Slayer task come with it.'
        : 'It brings the bank, the gear and the Slayer task. In RuneLite open the Plugin Hub, search for Account Data Exporter, install it and log in once.'
    } <button type="button" class="link" data-action="open-external" data-url="${PLUGIN_HUB_URL}">Plugin Hub</button></div>`,
  )}${step(
    null,
    'Or add an account by name',
    html`<div class="connect-desc">Skills and kill counts then come from the official hiscores only.</div>${addForm(state)}`,
  )}</ol>${wikiLine(datasets)}</section>`;
}

// What a view that needs an account shows while none is shown: one line, with the way to the card.
export function connectPointer(what) {
  return html`<div class="note-box connect-pointer">${what} <button type="button" class="link" data-action="nav" data-view="dashboard">Get connected</button></div>`;
}
