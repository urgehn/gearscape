// Reads the wiki page "Guide:Bossing Ladder" (amendment 13.1): one row per table row under a
// tier heading, with the bosses the row names, the levels the guide recommends, and the
// quests it names as gates.
//
// The levels are blocks of alternatives: every block is recommended, and within a block one
// alternative is enough ("Attack 60 and Strength 60, or Magic 60").

import { SKILL_KEYS } from '../skills.js';
import { plainText, stripInert, topLevel } from '../setup/wikitext.js';
import { scpOf } from './bossPage.js';
import { wikiTables } from './wikiTable.js';

// The tiers of the ladder, easiest first.
export const LADDER_TIERS = Object.freeze(['Easy', 'Medium', 'Hard', 'Elite', 'Master', 'Grandmaster']);

const MAX_SKILL_LEVEL = 99;
// A heading of the second level, and no deeper one.
const HEADING = /^==([^=\n](?:[^\n]*[^=\n])?)==[ \t]*$/gm;
// What separates the levels of a cell: a blank line starts a block, the word "or" an alternative.
const SEPARATOR = /\n[ \t\r]*\n|\bor\b/gi;

const isPlink = (piece) => piece.kind === 'template' && piece.name.toLowerCase() === 'plink';
const isBlank = (piece) => piece.kind === 'text' && piece.source.trim() === '';

// The tier a heading names: it says "tier" and the name of one. "Grandmaster Tier" is not the
// Master tier.
function tierOf(heading) {
  const title = plainText(heading);
  if (!/\btier\b/i.test(title)) return null;
  return LADDER_TIERS.find((tier) => new RegExp(`\\b${tier}\\b`, 'i').test(title)) ?? null;
}

// The first cell: the bosses of the row and what the row is called.
function whoIn(cell) {
  const pieces = topLevel(cell);
  const names = pieces
    .map((piece) => (isPlink(piece) ? plainText(piece.positional[0] ?? '') : piece.kind === 'link' ? plainText(piece.target) : ''))
    .filter((name) => name !== '');
  // What the first Plink shows instead of its page, else the names; and the words behind the
  // last template or link, such as "(Solo)".
  const shown = plainText(pieces.find(isPlink)?.named.txt ?? '') || names.join(' & ');
  const behind = pieces.slice(pieces.findLastIndex((piece) => piece.kind !== 'text') + 1);
  const remark = plainText(behind.map((piece) => piece.source).join(''));
  return { names, label: [shown, remark].filter((part) => part !== '').join(' ') };
}

function levelOf(piece) {
  const icon = scpOf(piece);
  if (!icon || !SKILL_KEYS.includes(icon.what) || icon.level === null || icon.level < 1 || icon.level > MAX_SKILL_LEVEL) return null;
  return { skill: icon.what, level: icon.level };
}

// The second cell: blocks → alternatives → levels, without the alternatives and blocks that
// hold no level; and the quests, each the link right behind a quest icon.
function recommendedIn(cell) {
  const pieces = topLevel(cell);
  const blocks = [[[]]];
  const quests = [];

  pieces.forEach((piece, i) => {
    if (piece.kind === 'text') {
      for (const [separator] of piece.source.matchAll(SEPARATOR)) {
        if (/^or$/i.test(separator)) blocks.at(-1).push([]);
        else blocks.push([[]]);
      }
      return;
    }
    const level = levelOf(piece);
    if (level) blocks.at(-1).at(-1).push(level);

    const behind = pieces.slice(i + 1).find((next) => !isBlank(next));
    if (scpOf(piece)?.what === 'quest' && behind?.kind === 'link') {
      const quest = plainText(behind.target);
      if (quest !== '' && !quests.includes(quest)) quests.push(quest);
    }
  });

  const levelGroups = blocks
    .map((alternatives) => alternatives.filter((levels) => levels.length > 0))
    .filter((alternatives) => alternatives.length > 0);
  return { levelGroups, quests };
}

// → [{ tier, names: [string], label: string, levelGroups: [[[{ skill, level }]]], quests: [string] }],
// one per row of every table that stands under a tier heading, in page order. names: what the
// Plinks and the plain links of the first cell name. quests: link targets in full, each once.
export function parseLadder(wikitext) {
  const text = stripInert(wikitext);
  const headings = [...text.matchAll(HEADING)].map((heading) => ({ at: heading.index, tier: tierOf(heading[1]) }));

  return wikiTables(text).flatMap((table) => {
    const tier = headings.findLast((heading) => heading.at < table.start)?.tier ?? null;
    if (tier === null) return [];
    return table.rows.map((cells) => ({ tier, ...whoIn(cells[0] ?? ''), ...recommendedIn(cells[1] ?? '') }));
  });
}
