// What helps a skill in one worn slot where the wiki's own list leaves it open (stage 3b part 2 plan,
// 4.3): the tool of the skill, a piece of its outfit, the single items the wiki lists for it, and as
// the last rungs Graceful and the light pieces of no outfit, for a skill that is trained on the move.
// Read from skilling.json alone; what of it the account holds and may use is the walk's to ask (select.js).
//
// Rung { kind: 'tool'|'outfit'|'item'|'weight', names: [wiki name], requires, requiresOf, why }
//   names: the items of the rung, the best first. requires: a Condition on wearing them, or null;
//   requiresOf: { [name]: Condition } where one of them asks for another.
//   why: { code, params, sourceUrl?, outfit? }, the reason a pick of this rung is said with, as
//   whyOf() of skillIndex.js finishes it: an outfit's pieces found are not known here.

import { rankedRows, skillName, toolAsks, toolWhy } from './tools.js';

const WIKI = 'https://oldschool.runescape.wiki/w/';
const KINDS = ['tool', 'outfit', 'item', 'weight'];
// The outfit that weighs less than nothing, worn where nothing else helps.
export const WEIGHT_OUTFIT = 'graceful';

export const wikiUrl = (page) => `${WIKI}${encodeURI(page.replaceAll(' ', '_'))}`;

// table: skilling.json. skill: a skill key. slot: a worn slot. place: the activity id of the place the
// setup is for, null for the general setup of the skill: an item or an outfit whose scope is 'general'
// helps a part of the skill that a place is not, and notAt names the places an item does not work at.
// → [Rung], the best first; [] for a skill the table does not hold.
export function ladderOf(table, skill, slot, { place = null } = {}) {
  const entry = table?.skills?.find((each) => each.skill === skill);
  if (entry === undefined) return [];
  const label = skillName(skill);
  const inScope = (each) => place === null || (each.scope === 'everywhere' && !(each.notAt ?? []).includes(place));
  const rungs = [];

  if (slot === 'weapon' && entry.tool !== null) {
    const tool = table.tools[entry.tool];
    for (const each of rankedRows(tool)) {
      const row = { ...each, kind: entry.tool, label: tool.label, skill: tool.skill };
      rungs.push({ kind: 'tool', names: [each.item?.name ?? each.name, ...(each.looks ?? [])], requires: toolAsks(row), requiresOf: {}, why: toolWhy(row) });
    }
  }

  for (const key of entry.outfits) {
    const outfit = table.outfits[key];
    const pieces = outfit.pieces[slot];
    if (pieces === undefined || !inScope(outfit)) continue;
    rungs.push({
      kind: 'outfit',
      names: [...pieces],
      requires: outfit.requires,
      requiresOf: { ...(outfit.requiresOf ?? {}) },
      why: { code: 'SKILL_OUTFIT', params: { set: outfit.label, skill: label }, sourceUrl: wikiUrl(outfit.page), outfit: key },
    });
  }

  for (const item of entry.items) {
    if (item.slot !== slot || !inScope(item)) continue;
    rungs.push({
      kind: 'item',
      names: [...item.names],
      requires: item.requires,
      requiresOf: {},
      why: { code: 'SKILL_ITEM', params: { skill: label, says: item.says }, sourceUrl: wikiUrl(item.evidence[0].page) },
    });
  }

  const graceful = entry.outfits.includes(WEIGHT_OUTFIT) ? undefined : table.outfits[WEIGHT_OUTFIT]?.pieces[slot];
  for (const names of entry.moves ? [graceful, table.light?.pieces[slot]] : []) {
    if (names !== undefined) rungs.push({ kind: 'weight', names: [...names], requires: null, requiresOf: {}, why: { code: 'SKILL_WEIGHT', params: { skill: label, ...(place === null ? {} : { here: true }) } } });
  }
  return rungs.sort((a, b) => KINDS.indexOf(a.kind) - KINDS.indexOf(b.kind));
}
