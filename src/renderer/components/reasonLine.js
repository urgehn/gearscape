// Reason line: one reason of the Setup Advisor as it is shown. The sentence comes from the
// reason catalogue; next to it stands where its fact comes from (the wiki, a rule of the app,
// an estimate, the account), and its class says how serious it is.
import '../styles/setup.css';
import '../styles/provenance.css';
import { PROVENANCE_LABELS, reasonSentence } from '../../shared/setup/reasons.js';
import { html } from '../html.js';

// Written out in full: the stylesheet check looks for each class name in the source.
const SEVERITY_CLASSES = { info: 'reason-info', warn: 'reason-warn', block: 'reason-block' };

const own = (table, key) => (typeof key === 'string' && Object.hasOwn(table, key) ? table[key] : null);

// → the sentence of a reason as plain text, for a title or a label; '' for a reason that is
// none and for one the catalogue has no sentence for. `now` (epoch milliseconds) is what an
// age is measured against.
export function reasonText(reason, now) {
  try {
    return reasonSentence(reason, { now });
  } catch {
    // No sentence is made up here. The main process checks every reason it sends
    // (checkSetup); one that still arrives without a sentence is left out, and the rest of
    // the view stays on screen.
    return '';
  }
}

// → markup: the sentence, the provenance tag and a class for the severity; nothing for a
// reason without a sentence.
export function reasonLine(reason, now) {
  const sentence = reasonText(reason, now);
  if (sentence === '') return '';
  const tag = own(PROVENANCE_LABELS, reason.provenance);
  return html`<div class="reason ${own(SEVERITY_CLASSES, reason.severity) ?? SEVERITY_CLASSES.info}"><span class="reason-text">${sentence}</span>${
    tag === null ? '' : html`<span class="reason-tag">${tag}</span>`
  }</div>`;
}

// → markup: one line per reason, in the order given; nothing for a list without a sentence.
export function reasonList(reasons, now) {
  const lines = (Array.isArray(reasons) ? reasons : []).map((reason) => reasonLine(reason, now)).filter((line) => line !== '');
  return lines.length === 0 ? '' : html`<div class="reason-list">${lines}</div>`;
}

// === QUIET LINES ===
// In a list a tag behind every sentence is noise. There the provenance is a small mark behind
// the sentence, which names it under the pointer and to a screen reader; the tag in full is
// kept for the page of one boss and for the full list of a setup.

// Written out in full: the stylesheet check looks for each class name in the source. Each source
// has a shape of its own (provenance.css), which the legend of the setup doll shows.
export const PROVENANCE_CLASSES = Object.freeze({ WIKI: 'reason-src-wiki', RULE: 'reason-src-rule', ESTIMATE: 'reason-src-estimate', ACCOUNT: 'reason-src-account' });

// → markup: the sentence, the quiet mark of its provenance and the class of its severity;
// nothing for a reason without a sentence. The sentence is the one reasonLine() shows.
export function quietReasonLine(reason, now) {
  const sentence = reasonText(reason, now);
  if (sentence === '') return '';
  const tag = own(PROVENANCE_LABELS, reason.provenance);
  return html`<div class="reason reason-quiet ${own(SEVERITY_CLASSES, reason.severity) ?? SEVERITY_CLASSES.info}"><span class="reason-text">${sentence}</span>${
    tag === null ? '' : html`<span class="reason-src ${PROVENANCE_CLASSES[reason.provenance]}" role="img" aria-label="${tag}" title="${tag}"></span>`
  }</div>`;
}

// → markup: one quiet line per reason, in the order given; nothing for a list without a sentence.
export function quietReasonList(reasons, now) {
  const lines = (Array.isArray(reasons) ? reasons : []).map((reason) => quietReasonLine(reason, now)).filter((line) => line !== '');
  return lines.length === 0 ? '' : html`<div class="reason-list">${lines}</div>`;
}
