// What a monster attacks with (the prayer rulings, P1): the fields attack_style and max_hit of one
// row of the wiki's infobox_monster bucket read into a list of attacks, in the wiki's order.
//
// Attack { kind, label, max, through }
//   kind:    'melee' | 'magic' | 'ranged': the class whose protection prayer blocks it;
//            'dragonfire' | 'typeless' | 'other'
//   label:   the wiki's word, cleaned ("Crush", "Magical ranged", "Typeless Ranged")
//   max:     the max hit the infobox gives for that attack, as a number; null where it is not
//            plainly one number ("50+", "8x2", "30-37", a figure that hangs on gear or a phase,
//            one figure for several attacks)
//   through: true where the wiki gives 100% prayer penetration, and for every typeless attack
//
// The class of a style follows the wiki's own pages: Magical melee and Ranged melee are blocked by
// Protect from Melee, Magical ranged by Protect from Missiles, Ranged magic by Protect from Magic
// (the pages of those names). Dragonfire and icy breath are a shield's work, not a prayer's: icy
// breath is 'other' with its label. Bleed, poison, a curse, "All", "Various" and any word this
// module does not know are 'other' too, and no prayer is said to block them.

import { plainText } from '../setup/wikitext.js';

const MELEE = 'melee';
const MAGIC = 'magic';
const RANGED = 'ranged';
const DRAGONFIRE = 'dragonfire';
const TYPELESS = 'typeless';
const OTHER = 'other';

// A style as the infobox writes it (lower case, without brackets) → its kind.
const STYLE_KINDS = new Map([
  ['stab', MELEE], ['slash', MELEE], ['crush', MELEE], ['melee', MELEE], ['magical melee', MELEE], ['ranged melee', MELEE],
  ['ranged', RANGED], ['range', RANGED], ['magical ranged', RANGED],
  ['magic', MAGIC], ['ranged magic', MAGIC],
  ['dragonfire', DRAGONFIRE],
]);
// What says that a monster does not attack: no attack at all, which is not the same as nothing said.
const NO_ATTACK = new Set(['none', 'n/a', 'na', 'does not attack', "doesn't attack", 'no attack']);
// A word in brackets that makes an attack one no prayer is said to block.
const NOT_BLOCKED = /\b(?:bleed|poison|curse)\b/i;
// The bracket the wiki writes for prayer penetration: "(100% prayer penetration)".
const PENETRATION = /\(\s*(\d+)\s*%\s*prayer penetration\s*\)/i;
// A guess the wiki marks as one: "Melee (Crush?)" is melee, and the guess is left out.
const GUESS = /\([^()]*\?\s*\)/g;

// The strip marker of a footnote, with or without the DEL characters around it.
const STRIP_MARKER = /\u007f?'"`UNIQ--[^`]*?-QINU`"'\u007f?/g;

const isText = (value) => typeof value === 'string' && value.trim() !== '';
const listOf = (value) => (Array.isArray(value) ? value : [value]).filter((entry) => typeof entry === 'string');

// One value of the bucket as lines of plain text: footnotes, tags and entities out, a line break,
// a list item, a "|" and a new line each start a line of their own.
function linesOf(value) {
  return listOf(value).flatMap((entry) => entry
    .replace(STRIP_MARKER, ' ')
    .replace(/&(?:thinsp|nbsp|ensp|emsp);/gi, ' ')
    .replace(/<\s*br\s*\/?\s*>/gi, '\n')
    .replace(/<\/?div\b[^<>]*>/gi, '\n')
    .split(/[\n|]/))
    .map((line) => plainText(line.replace(/^\s*\*+/, '')))
    .filter((line) => line !== '');
}

// The class of a word of the wiki ("Stab", "Magical ranged", "Typeless Ranged") without its
// brackets: a style of STYLE_KINDS, else the last word when that is one ("Single and multi-target
// Ranged"); null for any other word.
function classOf(words) {
  const key = words.toLowerCase().replace(/\s+/g, ' ').trim();
  if (STYLE_KINDS.has(key)) return STYLE_KINDS.get(key);
  const last = key.split(' ').at(-1);
  return STYLE_KINDS.has(last) && STYLE_KINDS.get(last) !== DRAGONFIRE ? STYLE_KINDS.get(last) : null;
}

// One style of the infobox → { kind, label, through, base } | null (no attack). base: the class a
// typeless attack would have without its penetration ('ranged' for "Typeless Ranged"), which the
// max hits are matched by; the kind itself for the others.
function readStyle(line) {
  const penetration = PENETRATION.exec(line);
  const through = penetration !== null && Number(penetration[1]) >= 100;
  const label = (through ? line.replace(PENETRATION, '') : line).replace(GUESS, '').replace(/\s+/g, ' ').trim();
  if (label === '' || NO_ATTACK.has(label.toLowerCase())) return null;
  const bare = label.replace(/\([^()]*\)/g, ' ').replace(/\s+/g, ' ').trim();
  if (/^typeless\b/i.test(bare)) return { kind: TYPELESS, label, through: true, base: classOf(bare.replace(/^typeless\s*/i, '')) };
  if (/^icy breath$/i.test(bare)) return { kind: OTHER, label, through, base: 'icy breath' };
  const kind = NOT_BLOCKED.test(label) ? OTHER : classOf(bare) ?? OTHER;
  return { kind, label, through, base: kind === OTHER ? bare.toLowerCase() : kind };
}

// What a word in brackets of a max hit is: a condition the figure hangs on ("without Earmuffs",
// "at 1 Hitpoints", "Protect from Melee"), a word for the ordinary attack ("normal", "auto"), a
// count or a doubt that makes the figure no plain one ("x2", "approx"), or the name of an attack.
const CONDITION = /^(?:without|with|at|if|on|using|protect from)\b/i;
const ORDINARY = new Set(['normal', 'standard', 'default', 'auto', 'regular', 'regular hit', 'standard attack', 'auto-attack', 'auto-attacks', 'auto attack', 'auto attacks']);
const UNSURE = /^(?:x\s*\d+|\d+\s*x|approx\.?|approximately|unconfirmed|estimate|\?+)$/i;
const PHASE = /^(?:phases?|delve|wave)\b/i;

// The figure of a max hit: a whole number written as one, else null ("50+", "8x2", "~34", "?").
const figureOf = (text) => (/^\d+$/.test(text) ? Number(text) : null);

// One max hit: "13 (Melee)", "31 (normal)", "30 (x2) (Melee)", "13 Magic", "16 (Ranged/Melee;
// without insulated boots)". → { value, names: [string], ordinary, condition }: names are the
// words that name an attack, ordinary that it is the ordinary attack or names none, condition that
// it hangs on gear, hitpoints, a prayer or a phase.
function readMaxHit(piece) {
  const brackets = [...piece.matchAll(/\(([^()]*)\)/g)].map((match) => match[1].trim());
  let head = piece.replace(/\([^()]*\)/g, ' ').replace(/\s+/g, ' ').trim();
  // "13 Magic": a figure and the name of the attack without brackets.
  const bare = /^(\S+)\s+([A-Za-z].*)$/.exec(head);
  if (bare) {
    head = bare[1];
    brackets.push(bare[2]);
  }
  let value = figureOf(head);
  let condition = false;
  const names = [];
  for (const words of brackets.flatMap((text) => text.split(/\s*(?:[;/&,]|\band\b)\s*/i)).map((text) => text.trim()).filter(isText)) {
    const word = words.toLowerCase().replace(/\s+attacks?$/, '');
    if (CONDITION.test(word) || PHASE.test(word)) condition = true;
    else if (UNSURE.test(word)) value = null;
    else if (!ORDINARY.has(word)) names.push(word);
  }
  return { value, names, ordinary: names.length === 0 && !condition, condition };
}

// The max hits of the field, one per figure: "38 (melee) 35 (ranged)" is two.
const maxHitsOf = (value) => linesOf(value).flatMap((line) => line.split(/(?<=\))\s+(?=[~\d?])/)).map(readMaxHit);

// Whether a word of a max hit names a style: its own label, or its class ("Melee" names "Crush").
const namesStyle = (word, style) => word === style.label.toLowerCase() || word === style.base || (classOf(word) !== null && classOf(word) === style.base);

// The one figure the max hits give an attack, or null: those that name it by its label, else
// those that name its class, else, for a monster of one attack, the ordinary ones. A figure that
// hangs on a condition and names the attack (or, with one attack, names nothing: "18 (without
// Spiny helmet)"), and two figures that differ, leave it null.
function maxOf(style, hits, single) {
  const exact = hits.filter((hit) => hit.names.includes(style.label.toLowerCase()));
  const named = exact.length > 0 ? exact : hits.filter((hit) => hit.names.some((word) => namesStyle(word, style)));
  const plain = single && named.length === 0 ? hits.filter((hit) => hit.ordinary) : [];
  const loose = single ? hits.filter((hit) => hit.condition && hit.names.length === 0) : [];
  const found = [...named, ...plain, ...loose];
  if (found.length === 0) return null;
  const values = new Set(found.map((hit) => hit.value));
  return values.size === 1 && !values.has(null) ? [...values][0] : null;
}

// entry: a raw row of the infobox_monster bucket. → [Attack] in the order of its attack_style,
// [] for a monster the wiki says does not attack, null where the row has no attack style.
export function attacksOf(entry) {
  if (entry === null || typeof entry !== 'object' || entry.attack_style === undefined || entry.attack_style === null) return null;
  const lines = linesOf(entry.attack_style);
  if (lines.length === 0) return null;
  const styles = lines.map(readStyle).filter((style) => style !== null);
  // The same style twice ("Typeless|Typeless Stab" is two) is one attack.
  const distinct = styles.filter((style, i) => styles.findIndex((other) => other.label.toLowerCase() === style.label.toLowerCase()) === i);
  const hits = maxHitsOf(entry.max_hit ?? []);
  return distinct.map((style) => ({ kind: style.kind, label: style.label, max: maxOf(style, hits, distinct.length === 1), through: style.through || style.kind === TYPELESS }));
}
