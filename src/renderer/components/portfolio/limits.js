// From what value gear counts, after how many days it may be called not seen in use, whether its days of use are noted, and
// with premium what to be told of. What is ticked or picked works at once; what is typed is kept until Apply.
import { formatNumber } from '../../../shared/format.js';
import { IDLE_DAYS } from '../../../shared/portfolio/settings.js';
import { parseAmount } from '../../../shared/trading/amount.js';
import { html } from '../../html.js';
import { fold, foldOpen } from '../fold.js';
import { button } from '../trading/parts.js';

// A percentage as it is typed ("15", "7,5 %") → the share, or null.
function parseShare(text) {
  const typed = String(text).trim().replace('%', '').replace(',', '.').trim();
  const share = typed === '' ? Number.NaN : Number(typed) / 100;
  return share >= 0 && share <= 10 ? share : null;
}

const AMOUNT_PROBLEM = 'Type an amount in gp, such as 1m or 850k.';
const FIELDS = Object.freeze([
  Object.freeze({ id: 'gear-min-value', key: 'minValue', label: 'Count gear worth at least (gp)', read: parseAmount, show: formatNumber, problem: AMOUNT_PROBLEM }),
  Object.freeze({ id: 'gear-move-share', key: 'moveShare', label: 'Price moved by at least (%)', read: parseShare, show: (share) => Number((share * 100).toFixed(2)), problem: 'Type a percentage, such as 15.', isAlert: true }),
  Object.freeze({ id: 'gear-move-gp', key: 'moveGp', label: 'and by at least (gp)', read: parseAmount, show: formatNumber, problem: AMOUNT_PROBLEM, isAlert: true }),
]);

// The fields that are typed into, by the name of their input.
export const LIMIT_INPUTS = Object.freeze(Object.fromEntries(FIELDS.map(({ id, key }) => [id, key])));
// Those that work at once.
export const LIMIT_CHECKS = Object.freeze({
  'gear-watch': 'watch', 'gear-alerts': 'alerts', 'gear-alert-drop': 'alertDrop', 'gear-alert-rise': 'alertRise', 'gear-alert-unused': 'alertUnused',
});

// draft: { [key]: text }. → { values: { [key]: what can be read }, problems: [key of what cannot] }
export function readLimits(draft = {}) {
  const read = FIELDS.filter(({ key }) => draft[key] !== undefined).map((field) => [field.key, field.read(draft[field.key])]);
  return { values: Object.fromEntries(read.filter(([, value]) => value !== null)), problems: read.filter(([, value]) => value === null).map(([key]) => key) };
}

const check = (id, label, isOn) => html`<label class="gear-check"><input type="checkbox" id="${id}" data-input="${id}"${isOn ? html` checked` : ''}> ${label}</label>`;

function typedField({ id, key, label, show, problem }, settings, { limitDraft = {}, limitProblems = [] }) {
  const wrong = limitProblems.includes(key);
  return html`<label class="gear-field">${label}<input type="text" inputmode="decimal" class="input-full" id="${id}" data-input="${id}" data-enter="gear-limits-apply"${wrong ? html` aria-invalid="true" aria-describedby="${id}-error"` : ''} autocomplete="off" spellcheck="false" value="${limitDraft[key] ?? show(settings[key])}">${wrong ? html`<span class="form-error" id="${id}-error" role="alert">${problem}</span>` : ''}</label>`;
}

// An account without premium has no alerts.
export const limitsLabel = ({ premium }) => (premium ? 'Limits and alerts' : 'Limits');

export function limits(view, state) {
  const { settings, premium } = view;
  const [minValue, ...moves] = FIELDS.map((field) => (premium || !field.isAlert ? typedField(field, settings, state) : ''));
  const days = html`<label class="gear-field">Not seen in use after<select class="input-full" id="gear-idle-days" data-input="gear-idle-days">${IDLE_DAYS.map((count) => html`<option value="${count}"${count === settings.idleDays ? html` selected` : ''}>${count} days</option>`)}</select></label>`;
  const alerts = premium
    ? html`<div class="gear-limit-group"><h3 class="gear-sub">Alerts</h3><p class="gear-hint">A Windows notification while GearScape runs, at most once a day. Prices are compared with those of 30 days ago.</p><div class="gear-checks">${check('gear-alerts', 'Tell me about my gear', settings.alerts)}</div><div class="gear-checks">${[
      check('gear-alert-drop', 'When a price fell', settings.alertDrop),
      check('gear-alert-rise', 'When a price rose', settings.alertRise),
      check('gear-alert-unused', "When valuable gear isn't seen in use any more", settings.alertUnused),
    ]}</div><div class="gear-form">${moves}</div></div>`
    : '';
  const body = html`<div class="gear-limit-group"><div class="gear-checks">${check('gear-watch', 'Note which days I use my gear', settings.watch)}</div><p class="gear-hint">GearScape looks at what you wear, and at what you carry in a fight. Of your gear it notes the days only, on this computer.</p><div class="gear-form">${minValue}${days}</div></div>${alerts}<div>${button('gear-limits-apply', 'Apply', { small: true, primary: true })}</div>`;
  return fold('gearLimits', limitsLabel(view), foldOpen(state, 'gearLimits'), html`<div class="card gear-limits">${body}</div>`, 'gear-fold');
}
