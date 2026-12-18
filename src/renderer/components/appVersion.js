// Which GearScape this is and when it was last updated: the two quiet lines at the foot of the sidebar, the
// lines of About in Settings, and what is new, which the Dashboard says once after an update.

import { BUILD } from '../../shared/build.js';
import { dayWords, momentWords } from '../../shared/format.js';
import releases from '../../shared/releases.json';
import { html } from '../html.js';

const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const partsOf = (version) => String(version).split('-')[0].split('.').map(Number);
const preOf = (version) => String(version).split('-').slice(1).join('-');

// The suffixes of two prereleases ("beta.2" against "beta.10"), dot by dot: numbers as numbers, the rest as text.
function comparePre(a, b) {
  const [left, right] = [a.split('.'), b.split('.')];
  for (let i = 0; i < Math.max(left.length, right.length); i += 1) {
    if (left[i] === undefined) return -1;
    if (right[i] === undefined) return 1;
    const numbers = /^\d+$/.test(left[i]) && /^\d+$/.test(right[i]);
    const order = numbers ? Number(left[i]) - Number(right[i]) : left[i].localeCompare(right[i]);
    if (order !== 0) return order;
  }
  return 0;
}

// → below 0, 0 or above 0, as two versions "a.b.c" or "a.b.c-beta.1" stand to each other. A prerelease
// stands below the release it leads to.
export function compareVersions(a, b) {
  const [left, right] = [partsOf(a), partsOf(b)];
  const core = left[0] - right[0] || left[1] - right[1] || left[2] - right[2];
  if (core) return core;
  const [preLeft, preRight] = [preOf(a), preOf(b)];
  if (preLeft === preRight) return 0;
  if (preLeft === '') return 1;
  if (preRight === '') return -1;
  return comparePre(preLeft, preRight);
}

// installed: settings.installed (main/installed.js), or null while it is not known. It is believed of the
// version that runs alone. → "Updated 12 Dec 2026, 14:05" | null
const updatedWords = (installed, version) => (isRecord(installed) && installed.version === version ? `Updated ${momentWords(installed.since)}` : null);

// The foot of the sidebar: the version and since when it runs here, which lead to About in Settings.
export function versionLine(installed, build = BUILD) {
  const updated = updatedWords(installed, build.version);
  return html`<button type="button" class="app-version" id="app-version" data-action="about" title="What is new in this version"><span class="sv-dot" aria-hidden="true"></span><span class="app-version-name" data-short="${build.version}">Version ${build.version}</span>${
    updated === null ? '' : html`<span class="app-version-date">${updated}</span>`
  }</button>`;
}

// The lines of About: the version, when it was updated here, and when the build was made.
export function versionLines(installed, build = BUILD) {
  const updated = updatedWords(installed, build.version);
  const built = build.builtAt === null ? null : `Built ${momentWords(build.builtAt)}${build.commit === null ? '' : ` (${build.commit})`}`;
  const said = [updated, built].filter((line) => line !== null);
  return html`<div class="setting-line"><strong>GearScape ${build.version}</strong>${said.length === 0 ? '' : html`<br>${said.join('. ')}.`}</div>`;
}

// The versions and what each brought, newest first.
export function releaseList(list = releases) {
  return html`${list.map(
    (release) => html`<div class="release"><div class="release-head"><strong>${release.version}</strong> <span class="release-date">${dayWords(release.date)}</span></div><ul class="release-changes">${release.changes.map(
      (change) => html`<li>${change}</li>`,
    )}</ul></div>`,
  )}`;
}

// What came after the version that ran before, up to the one that runs: all that is new to the user. Where the
// one before is not known, the news of the one that runs.
export function newsOf(settings, build = BUILD, list = releases) {
  const { installed = null, newsSeen = null } = isRecord(settings) ? settings : {};
  if (!isRecord(installed) || installed.version !== build.version || newsSeen === build.version) return [];
  return list.filter(({ version }) => (installed.previous === null ? version === build.version : compareVersions(version, installed.previous) > 0 && compareVersions(version, build.version) <= 0));
}

// The card of the Dashboard after an update, until the user puts it away; '' when there is nothing new to say.
export function newsCard(settings, build = BUILD, list = releases) {
  const news = newsOf(settings, build, list);
  if (news.length === 0) return '';
  return html`<section class="card news-card" id="app-news">
    <div class="card-header"><div class="card-title">GearScape is updated to ${build.version}</div><button type="button" class="btn btn-sm" data-action="news-seen">Got it</button></div>
    <ul class="release-changes">${news.flatMap((release) => release.changes).map((change) => html`<li>${change}</li>`)}</ul>
  </section>`;
}
