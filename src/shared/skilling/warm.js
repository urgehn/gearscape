// The warm items the Wintertodt is fought in (stage 3b part 2 plan, 4.3): its page says how many are worn at
// all times, beside a table that lists Graceful ahead of them, so a table read slot by slot gives none to
// an account that has both. What the walk chose gives way here, slot by slot, until enough are worn. The
// numbers and the words are skilling.json's (`warm` of a boss); which items are warm the table says itself,
// in the cells that name the group.

import { wikiUrl } from './ladder.js';

// The slots that give way, after those the rule names first: the light pieces before the heavy ones. The
// hands hold tools, and the ammunition slot has nothing warm.
const IN_TURN = ['hands', 'head', 'feet', 'cape', 'body', 'legs', 'neck', 'ring'];

// warm: the `warm` of a boss in skilling.json, or null. variant: the table that is walked. skilling: the
// SkillIndex. → null without a rule, else WarmRule {
//   count, sourceUrl, label: the outfit that is preferred,
//   isWarm(slot, itemId), idsIn(slot) → [itemId] what is warm in a slot,
//   preferredIn(slot) → [itemId] the pieces of the preferred outfit }
export function warmRuleOf(warm, variant, skilling) {
  if (warm === null) return null;
  const outfit = skilling.table.outfits[warm.prefer];
  const listed = (slot) => (variant?.gear?.slots?.[slot] ?? []).flatMap((cell) => cell.parts.flatMap((part) => part.tiers.flatMap((tier) => tier.alts)))
    .filter((alt) => alt.ref.wikiName.split('#')[0] === warm.group).flatMap((alt) => alt.ref.itemIds);
  const also = warm.also.flatMap(skilling.idsOf);
  const idsIn = (slot) => [...new Set([...listed(slot), ...(slot === 'weapon' ? also : [])])];
  return {
    count: warm.count,
    sourceUrl: wikiUrl(warm.evidence[0].page),
    label: outfit.label,
    idsIn,
    isWarm: (slot, id) => idsIn(slot).includes(id),
    preferredIn: (slot) => (outfit.pieces[slot] ?? []).flatMap(skilling.idsOf),
    order: [...new Set([...warm.first, ...IN_TURN])],
  };
}

// picks: { [slot]: itemId|null }, what the walk wears. rule: a WarmRule. held(slot, ids) → the Found of a copy
// of these ids the account may wear, or null. → [{ slot, found, preferred }]: what is worn instead, until
// the count is reached or nothing warm is left: the preferred outfit wherever it is held, then the slots in
// their turn.
export function warmSwaps(picks, rule, held) {
  const swaps = new Map();
  const warmNow = () => Object.keys(picks).filter((slot) => swaps.has(slot) || rule.isWarm(slot, picks[slot])).length;
  const isCold = (slot) => !swaps.has(slot) && !rule.isWarm(slot, picks[slot]);
  for (const preferred of [true, false]) {
    for (const slot of rule.order.filter(isCold)) {
      if (!preferred && warmNow() >= rule.count) break;
      const found = held(slot, preferred ? rule.preferredIn(slot) : rule.idsIn(slot));
      if (found !== null) swaps.set(slot, { slot, found, preferred });
    }
  }
  return [...swaps.values()];
}
