// What the page of an item says of wearing it (the stage 3b part 2 plan, 3.3 and 3.4): the text of a
// page as it is read and quoted, the sentences of its lead section, and what each asks of the one who
// wears the item. scripts/data/build-wear-requirements.mjs proposes the rows of
// src/shared/data/wear-requirements.json with it, and a person reads each of them against its sentence;
// scripts/data/validate-curated.mjs holds the table to the same text.
//
// A sentence names levels and quests for many ends: to wear the item, to make it, to catch it, to mine
// with it. Each group of them that stands together is given the end the words behind it name ("60 Attack
// to wield", "61 Mining to mine with the pickaxe"), else the last thing done before it ("It can be worn
// with at least level 30 in Defence and can be smithed with …"). Only what is asked for to wear, to wield
// or to equip is taken, and what is asked for to use the item where the sentence speaks of nothing else.
// What the patterns cannot read is the business of the overrides in build-wear-requirements.mjs.
//
// Pure: no file is read and nothing is asked of anyone.

import { plainText, stripInert, topLevel } from '../../src/shared/setup/wikitext.js';
import { SKILLS } from '../../src/shared/skills.js';

// --- the text of a page -----------------------------------------------------------------------

const FOOTNOTE = /<ref\b[^<>]*\/>|<ref\b[^<>]*>[\s\S]*?<\/ref\s*>/gi;
const TABLE = /^\{\|[\s\S]*?^\|\}/gm;

// What a template shows a reader, where it belongs to the sentence: the icon with a level, an item's
// name, the message of the game, how a word is said. The others (a picture, a price, the item's box) show no words of it.
function shown({ name, named, positional }) {
  const [first = '', second = ''] = positional;
  switch (name.toLowerCase()) {
    case 'scp': return `${second} ${first}`.trim();
    case 'plink':
    case 'plinkp': return named.txt || first;
    case 'mes': return `"${first}"`;
    case 'respell': return positional.join('-');
    default: return '';
  }
}

// wikitext: a page, or a part of one. → its text as a reader sees it, a paragraph to a line. Unlike
// plainText(), it keeps the level of an icon template ("it requires {{SCP|Attack|30}} to wield" is "it
// requires 30 Attack to wield") and leaves out footnotes and tables.
export function wearText(wikitext) {
  const text = stripInert(wikitext).replace(FOOTNOTE, '');
  return topLevel(text).map((piece) => (piece.kind === 'template' ? shown(piece) : piece.source)).join('')
    .replace(TABLE, '')
    .split('\n')
    .map(plainText)
    .filter((line) => line !== '')
    .join('\n');
}

const HEADING = /^==[^=\n].*$/m;
// The end of a sentence: the space behind a full stop before a capital, a figure or an opening quote
// mark. "12.1 experience" has none.
const SENTENCE_END = /(?<=[.!?]["')]?)\s+(?=["'(]?[A-Z0-9])/;

// → the sentences of the lead section of a page: what stands above its first heading.
export function leadSentences(wikitext) {
  const text = stripInert(wikitext);
  const heading = HEADING.exec(text);
  return wearText(heading ? text.slice(0, heading.index) : text).split('\n').flatMap((line) => line.split(SENTENCE_END)).filter(Boolean);
}

// --- the levels and quests a sentence names ---------------------------------------------------

// The skills by their names as a sentence writes them, and the combat level, which is no skill.
const KEY_OF = new Map(SKILLS.map(({ key, name }) => [name.toLowerCase(), key]));
const COMBAT = 'combat';
const SKILL = `(?:${[...SKILLS.map(({ name }) => name), 'Combat'].join('|')})`;
const JOINT = '(?:\\s*,\\s*(?:and\\s+)?|\\s+and\\s+)';
// "Attack and Strength", "Defence, Strength, Ranged, and Magic": skills with one figure for all. A skill
// that has a figure of its own ("Defence and 70 Magic") ends the list.
const SKILLS_OF_ONE = `${SKILL}\\b(?:${JOINT}${SKILL}\\b)*`;
// A bonus or an amount of experience is no level: "+2 Strength bonus", "125 Smithing experience".
const NO_LEVEL = '(?!\\s+(?:(?:attack|magic|ranged|strength|defen[cs]e)\\s+)?(?:bonus|experience|xp|damage|accuracy|points?|reward|cape)\\b)';
const FIGURE = '(?<![\\w.,+-])(\\d{1,3})';
// "70 Defence", "level 80 in Defence, Strength, Ranged, and Magic", "level 70 in the Agility skill".
const FIGURE_FIRST = new RegExp(`${FIGURE}\\s+(?:in\\s+(?:the\\s+)?)?(${SKILLS_OF_ONE})${NO_LEVEL}`, 'gi');
// "Ranged level of 70", "Attack and Strength levels of 75", "Defence level of at least 45".
const SKILL_FIRST = new RegExp(`\\b(${SKILLS_OF_ONE})\\s+levels?\\s+of\\s+(?:at\\s+least\\s+)?(\\d{1,3})\\b`, 'gi');

const levelLeaf = (name, level) => (name === COMBAT ? { t: 'combat', level } : { t: 'skill', skill: KEY_OF.get(name), level });
const levelsOf = (names, figure) => names.split(/\s*,\s*|\s+and\s+|\s+/).map((name) => name.toLowerCase()).filter((name) => KEY_OF.has(name) || name === COMBAT).map((name) => levelLeaf(name, Number(figure)));

const escaped = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// What the words before a quest say of it: one that was only begun, and a section of one, which is a
// part of it; else it is asked for whole.
function stateOf(before) {
  if (/\bstarted\s+(?:the\s+)?(?:quest\s+)?$/i.test(before)) return 'started';
  return /\bsections? of (?:the )?$/i.test(before) ? 'partial' : 'completed';
}

// → [{ start, end, leaves }] in the order of the sentence: each group of levels that share a figure,
// and each quest of `quests` by its name.
function mentionsOf(sentence, quests) {
  const found = [];
  const add = (start, end, leaves) => {
    if (!found.some((each) => start < each.end && each.start < end)) found.push({ start, end, leaves });
  };
  for (const match of sentence.matchAll(SKILL_FIRST)) add(match.index, match.index + match[0].length, levelsOf(match[1], match[2]));
  for (const match of sentence.matchAll(FIGURE_FIRST)) add(match.index, match.index + match[0].length, levelsOf(match[2], match[1]));
  // The longest name first: "Desert Treasure II - The Fallen Empire" holds no "Desert Treasure I".
  for (const quest of [...quests].sort((a, b) => b.length - a.length)) {
    for (const match of sentence.matchAll(new RegExp(`(?<!\\w)${escaped(quest)}(?!\\w)`, 'g'))) {
      add(match.index, match.index + match[0].length, [{ t: 'quest', quest, state: stateOf(sentence.slice(0, match.index)) }]);
    }
  }
  return found.sort((a, b) => a.start - b.start);
}

// --- what they are asked for ------------------------------------------------------------------

const WEAR = ['wear', 'wears', 'wearing', 'worn', 'wield', 'wields', 'wielding', 'wielded', 'equip', 'equips', 'equipping', 'equipped'];
// What else is done with an item or to get one. Lower case only: "Smithing" is a skill.
const OTHER = [
  'make', 'makes', 'made', 'making', 'create', 'creates', 'created', 'creating', 'craft', 'crafted', 'smith', 'smithed', 'forge', 'forged', 'fletch', 'fletched', 'cast', 'casting',
  'enchant', 'enchanted', 'enchanting', 'bless', 'blessed', 'blessing', 'combine', 'combined', 'combining', 'attach', 'attached', 'attaching', 'upgrade', 'upgraded', 'upgrading',
  'repair', 'repaired', 'repairing', 'mine', 'mining', 'catch', 'caught', 'catching', 'enter', 'kill', 'killed', 'killing', 'buy', 'bought', 'purchase', 'purchased', 'obtain', 'obtained',
  'awarded', 'reward', 'process', 'doing',
];
const isWear = (verb) => WEAR.includes(verb.toLowerCase());
const VERB = new RegExp(`\\b(?:${WEAR.map((verb) => `[${verb[0]}${verb[0].toUpperCase()}]${verb.slice(1)}`).join('|')}|${OTHER.join('|')})\\b`, 'g');

// The words that may stand between two groups that are asked for together.
const TOGETHER = new RegExp(
  '^(?:[\\s,]|\\b(?:and|also|along|with|as|well|have|has|having|who|must|after|first|at|least|a|an|the|of|in|level|levels|quest|miniquest|completion|completed|started)\\b'
  // "completion of the Firemaking (not the pyre step), Fishing, and Smithing sections of the …"
  + `|${SKILL}(?:\\s+\\([^()]*\\))?(?=[^.;]*\\bsections?\\b)|\\bsections?\\b)*$`,
  'i',
);
// The end a group is asked for where the words behind it name it: "to wield", "is required to wear",
// "quest to equip", "or higher to wield", "skill to equip", "in order to wear".
const ASKED_FOR = /^\s*(?:(?:or (?:higher|above)|quest|miniquest|skill)\s*)?,?\s*(?:(?:is|are)\s+required\s+)?(?:in order\s+)?to\s+(?:be\s+)?([a-z]+)/i;
// The words that lead from the thing done to what it asks for: "must have", "requires", "by players
// with", "worn at", "along with", "if the player has", "after completing".
const LEADS = /\brequir|\bmust\b|\bneeds?\b|\bby (?:a )?players? (?:with|who have)\b|\b(?:along|together) with\b|\bif (?:they|you|the player) ha(?:ve|s)\b|\bafter complet(?:ing|ion)\b|^\s*(?:with|at|by)\b/i;

// before, after: the sentence around a group. → the word for what the group is asked for, or null.
function endOf(before, after) {
  const behind = ASKED_FOR.exec(after);
  if (behind) return behind[1].toLowerCase();
  const last = [...before.matchAll(VERB)].at(-1);
  if (!last) return null;
  return isWear(last[0]) && !LEADS.test(before.slice(last.index + last[0].length)) ? null : last[0].toLowerCase();
}

// "has no requirements to wear", "With no requirements to equip", "no requirements to be worn".
const NONE = /\bno requirements? to (?:be )?(?:wear|worn|wield|wielded|equip|equipped)\b/i;
// What is not asked for, said of one quest or of one skill, and what another form of the item asks for.
const NOT_ASKED = /\bnot required\b|\bdo(?:es)? not require\b|\bdon't require\b/i;
const OTHER_FORM = /\bincreas(?:es|ing) the\b[^.]*\b(?:requirement|level)\b/i;

// sentence: one of leadSentences(). quests: the names of the quests. → { leaves, none }: what the
// sentence asks of the one who wears the item, as single requirements of the app's model in its order
// ([] where it asks nothing), and whether it says outright that nothing is needed.
export function readWearSentence(sentence, { quests = [] } = {}) {
  if (NONE.test(sentence)) return { leaves: [], none: true };
  if (NOT_ASKED.test(sentence) || OTHER_FORM.test(sentence)) return { leaves: [], none: false };

  const groups = [];
  for (const mention of mentionsOf(sentence, quests)) {
    const last = groups.at(-1);
    if (last !== undefined && TOGETHER.test(sentence.slice(last.end, mention.start))) {
      last.end = mention.end;
      last.leaves.push(...mention.leaves);
    } else {
      groups.push({ ...mention, leaves: [...mention.leaves] });
    }
  }
  const asked = groups.map((group) => ({ leaves: group.leaves, end: endOf(sentence.slice(0, group.start), sentence.slice(group.end)) }));
  const worn = asked.filter(({ end }) => end !== null && isWear(end));
  const used = asked.filter(({ end }) => end === 'use');
  return { leaves: (worn.length > 0 ? worn : used).flatMap((group) => group.leaves), none: false };
}

// --- what a page is proposed as ---------------------------------------------------------------

const key = (leaf) => JSON.stringify(leaf);
// → the single requirements as one: null for none, the one, or all of them.
export const requirementOf = (leaves) => (leaves.length === 0 ? null : leaves.length === 1 ? leaves[0] : { t: 'all', of: leaves });

// wikitext: the page of an item. → { requires, sentence, says, also }: what the first sentence of its
// lead that speaks of wearing asks for, `says` one of
//   'requirement'  the sentence asks for something: `requires` is it
//   'none'         it says that nothing is needed: `requires` is null
//   'nothing'      no sentence speaks of it: `requires` and `sentence` are null
// and `also`, the later sentences that ask for something the first does not.
export function proposeWear(wikitext, { quests = [] } = {}) {
  const read = leadSentences(wikitext).map((sentence) => ({ sentence, ...readWearSentence(sentence, { quests }) })).filter(({ leaves, none }) => none || leaves.length > 0);
  const [first, ...later] = read;
  if (first === undefined) return { requires: null, sentence: null, says: 'nothing', also: [] };
  const known = new Set(first.leaves.map(key));
  return {
    requires: requirementOf(first.leaves),
    sentence: first.sentence,
    says: first.none ? 'none' : 'requirement',
    also: later.filter(({ leaves }) => leaves.some((leaf) => !known.has(key(leaf)))).map(({ sentence }) => sentence),
  };
}
