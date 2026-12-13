// Prayer card: what to pray against what a setup is fought for (the prayer rulings, P5). The body
// of the block headed PRAYER that stands in the Setup card between the equipment doll and the
// inventory (setupDoll.js), and at the top of the full list and of "Recommended (wiki)"
// (setupPanel.js). It reads the PrayerAnswer the main process puts on the SetupView (view.prayer,
// bosses/prayers.js) and the word and picture tables of that module; it makes up no sentence and
// no figure of its own, and draws nothing where the answer is none (a skill).
//
// Each part shows, first, the picture(s) of the protection prayer, about 40 px, with the name in
// bold: two or three to switch between stand side by side with a switch mark, the most important
// first; none shows the plain sign "No protection prayer helps". Under them the part's one
// sentence, with the quiet mark of where it comes from (the wiki, or a rule of the app) and the
// page behind it, as every other quiet line of the panel has. A prayer the synced account is too
// low for is faded, with how far it falls short ("Needs 43 Prayer, you have 38"). Under the parts
// the quiet line "Attacks with" names each style the monsters use, with the skill icon the app
// already uses (Attack/Magic/Ranged) and the wiki's max hit where it is one number. Last the
// answer's note, and the line that the monster data at hand is older than its attacks.
//
// The pictures come from the wiki's image host through the app's own helper (wikiImageUrl); the
// renderer's one error listener retries a picture the wiki could not deliver and, until it comes,
// leaves its place empty behind the name, which is always there. Colour is never the only sign:
// every picture carries its name as alternative text.
import '../styles/prayer.css';
import { CLASS_SKILLS, PRAYERS, PRAYER_WORDS } from '../../shared/bosses/prayers.js';
import { skillIconUrl } from '../../shared/skills.js';
import { PROVENANCE_LABELS } from '../../shared/setup/reasons.js';
import { html } from '../html.js';
import { wikiImageUrl } from './itemIcon.js';

// The picture of a protection prayer is about this wide; the skill icon of a style is the app's
// own size (skillGrid.js draws it at 20, the quiet line a little smaller).
const PRAYER_IMG = 40;
const SKILL_IMG = 18;

const listOf = (value) => (Array.isArray(value) ? value : []);
const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isText = (value) => typeof value === 'string' && value !== '';

// Where a part comes from: the provenance of the quiet mark (its shape and tooltip follow the
// panel's other lines, provenance.css), and the word the tooltip leads with.
const PROVENANCE = Object.freeze({ wiki: 'WIKI', rule: 'RULE' });
const PROVENANCE_CLASS = Object.freeze({ wiki: 'reason-src-wiki', rule: 'reason-src-rule' });

// The switch mark between two prayers to flick between; the names beside it carry the meaning, so
// it is for the eye alone.
const SWITCH = html`<span class="prayer-switch" aria-hidden="true">⇄</span>`;

// One protection prayer: its picture with the name in bold, faded with how far the account falls
// short where it is too low for it (pray.lacks). The name is the picture's alternative text and
// stays when the wiki does not deliver the picture.
function onePray(pray) {
  const prayer = PRAYERS[pray.id];
  if (!isRecord(prayer)) return '';
  const short = Number.isInteger(pray.lacks) && pray.lacks > 0;
  return html`<span class="prayer-one${short ? ' prayer-short' : ''}"><img class="prayer-img" src="${wikiImageUrl(prayer.image)}" alt="${prayer.name}" width="${PRAYER_IMG}" height="${PRAYER_IMG}" loading="lazy"><span class="prayer-meta"><span class="prayer-title">${prayer.name}</span>${
    short ? html`<span class="prayer-lacks">${PRAYER_WORDS.needs(pray)}</span>` : ''
  }</span></span>`;
}

// The prayers of a part, side by side with a switch mark between them; the plain sign where none
// is named.
function praysOf(pray) {
  if (pray.length === 0) return html`<div class="prayer-none">${PRAYER_WORDS.none}</div>`;
  return html`<div class="prayer-prays">${pray.flatMap((entry, i) => (i === 0 ? [onePray(entry)] : [SWITCH, onePray(entry)]))}</div>`;
}

// The part's one sentence with the quiet mark of where it comes from, exactly as the panel's other
// quiet lines (reasonLine.js): the sentence, then a small mark whose tooltip names the source and
// the page. A part the table or the rule gave without a sentence is left out.
function sentenceOf(part) {
  if (!isText(part.text)) return '';
  const srcClass = PROVENANCE_CLASS[part.from] ?? null;
  const label = PROVENANCE_LABELS[PROVENANCE[part.from]] ?? null;
  const title = label === null ? '' : isText(part.source) ? `${label} · ${part.source}` : label;
  return html`<div class="reason reason-quiet reason-info"><span class="reason-text">${part.text}</span>${
    srcClass === null ? '' : html`<span class="reason-src ${srcClass}" role="img" aria-label="${title}" title="${title}"></span>`
  }</div>`;
}

// One part: its name (a phase, form, room or the monsters), the prayers, and the sentence.
function partOf(part) {
  if (!isRecord(part)) return '';
  return html`<div class="prayer-part">${
    isText(part.name) ? html`<div class="prayer-part-name">${part.name}</div>` : ''
  }${praysOf(listOf(part.pray).filter(isRecord))}${sentenceOf(part)}</div>`;
}

// The quiet line "Attacks with": each style the monsters use once, with the skill icon of its
// class (none for dragonfire, typeless or other, which no protection prayer blocks) and the wiki's
// label with its max hit where it is one number ("Magic, up to 30").
function attacksOf(attacks) {
  if (attacks.length === 0) return '';
  return html`<div class="prayer-attacks"><span class="prayer-attacks-label">${PRAYER_WORDS.attacksWith}</span><span class="prayer-attack-list">${attacks.map((attack) => {
    // Only an attack a protection prayer blocks (attack.prayer) carries a prayer-style icon: one
    // that goes through prayer keeps its class (magic, ranged) but no overhead stops it, so the
    // icon would suggest a prayer that does nothing. None, then, for penetrating, typeless and
    // dragonfire alike.
    const skill = attack.prayer == null ? null : CLASS_SKILLS[attack.kind] ?? null;
    return html`<span class="prayer-attack">${
      skill === null ? '' : html`<img class="prayer-skill" src="${skillIconUrl(skill)}" alt="${skill}" width="${SKILL_IMG}" height="${SKILL_IMG}" loading="lazy">`
    }<span class="prayer-attack-text">${PRAYER_WORDS.attack(attack)}</span></span>`;
  })}</span></div>`;
}

// A quiet line of the whole answer: its note, or why its attacks are not known yet.
const quietLine = (text, className = '') => html`<div class="reason reason-quiet reason-info${className === '' ? '' : ` ${className}`}"><span class="reason-text">${text}</span></div>`;

// view: a SetupView. → the body of the PRAYER block (its heading is the column's or the block's, as
// EQUIPMENT and INVENTORY are headed): the parts, the "Attacks with" line, the note and the line of
// old data. '' where the answer is none (a skill), and where it holds nothing to show.
export function prayerCard(view) {
  const answer = view?.prayer;
  if (!isRecord(answer)) return '';
  const parts = listOf(answer.parts).filter(isRecord);
  const attacks = listOf(answer.attacks).filter(isRecord);
  const note = isText(answer.note) ? answer.note : '';
  const missing = isText(answer.missing) ? answer.missing : '';
  if (parts.length === 0 && attacks.length === 0 && note === '' && missing === '') return '';
  return html`<div class="prayer-card">${
    parts.length === 0 ? '' : html`<div class="prayer-parts">${parts.map(partOf)}</div>`
  }${attacksOf(attacks)}${note === '' ? '' : quietLine(note)}${missing === '' ? '' : quietLine(missing, 'prayer-missing')}</div>`;
}
