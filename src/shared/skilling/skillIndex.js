// What a setup context knows of the skills (ctx.skilling): the tools and the ladders of skilling.json
// read against the item index, and which skill a setup is for. Built once per state of the datasets.

import { reason } from '../setup/reasons.js';
import { ladderOf } from './ladder.js';
import { buildTools, wholeCopy } from './tools.js';

const PREFIX = 'skilling:';

// table: skilling.json, or null. index: the wiki item index, or null.
// → SkillIndex | null {
//     table, tools (buildTools()),
//     placeOf(activity) → { skills: [key], place: activityId|null, tool: kind|null } | null: the
//       skills a setup is for and its place, null for the general setup of a skill; null for an
//       activity that is fought or that the table does not know. tool: what the first of the skills
//       works with ('pickaxe').
//     bringsOf(where) → { pack, adds, warm }: what skilling.json packs for placeOf()'s answer, what it adds to
//       the inventories of the page, and how many warm items a boss is fought in, or null
//     swaps: [[itemId, itemId]], the main-hand and the off-hand form of each tool that has both (swaps.js)
//     ladder(where, slot) → [Rung with itemIds: { [name]: [id] }] of placeOf()'s answer
//     wearsOf(id) → a Condition on wearing an item of the outfits and the single items, or null for none
//     idsOf(name) → [id], every item a wiki name of the table stands for, in every version
//     outfitFound(key, ownership) → { found, total, missing }: the slots of an outfit a piece of which
//       is held whole
//     whyOf(why, ownership, { unknown }) → Reason of a rung's `why`; unknown: what the item needs that is
//       not known of the account, in words, which only the sentence of a tool says
//   }
export function buildSkillIndex(table, index) {
  if (!Array.isArray(table?.skills) || index === null || index === undefined) return null;
  const tools = buildTools(table, index);
  const bySkill = new Map(table.skills.map((row) => [row.skill, row]));
  const places = new Map(table.places.map((place) => [place.id, place.skills]));
  const rowOfPlace = new Map(table.places.map((place) => [place.id, place]));
  for (const row of table.skills) {
    for (const boss of row.bosses) {
      places.set(`boss:${boss.key}`, [...(places.get(`boss:${boss.key}`) ?? []), row.skill]);
      rowOfPlace.set(`boss:${boss.key}`, boss);
    }
  }
  function bringsOf(where) {
    const { pack = [], adds = [], warm = null } = (where.place === null ? bySkill.get(where.skills[0]) : rowOfPlace.get(where.place)) ?? {};
    return { pack, adds, warm };
  }
  const answers = new Map();
  function placeOf(activity) {
    const id = activity?.id;
    if (activity?.skilling !== true || typeof id !== 'string') return null;
    if (!answers.has(id)) {
      const general = id.startsWith(PREFIX) && bySkill.has(id.slice(PREFIX.length)) ? [id.slice(PREFIX.length)] : null;
      const skills = general ?? places.get(id) ?? null;
      answers.set(id, skills === null ? null : Object.freeze({ skills: Object.freeze([...skills]), place: general === null ? id : null, tool: bySkill.get(skills[0])?.tool ?? null }));
    }
    return answers.get(id);
  }

  const idsOfNames = new Map();
  function idsOf(name) {
    if (!idsOfNames.has(name)) {
      const named = [...new Set([...index.equipmentIdsOfName(name), ...index.idsOfName(name)])];
      idsOfNames.set(name, Object.freeze([...new Set(named.flatMap((id) => [id, ...index.family(id)]))]));
    }
    return idsOfNames.get(name);
  }

  let asked = null;
  function wearsOf(id) {
    if (asked === null) {
      const pieces = Object.values(table.outfits).flatMap((outfit) => Object.values(outfit.pieces).flat().map((name) => [name, outfit.requiresOf?.[name] ?? outfit.requires]));
      const items = table.skills.flatMap((row) => row.items.flatMap((item) => item.names.map((name) => [name, item.requires])));
      asked = new Map([...items, ...pieces].filter(([, requires]) => requires !== null).flatMap(([name, requires]) => idsOf(name).map((each) => [each, requires])));
    }
    return asked.get(id) ?? null;
  }

  const ladders = new Map();
  function ladder(where, slot) {
    const key = `${where.skills.join()} ${where.place} ${slot}`;
    if (!ladders.has(key)) {
      const rungs = where.skills.flatMap((skill) => ladderOf(table, skill, slot, { place: where.place }));
      ladders.set(key, Object.freeze(rungs.map((rung) => Object.freeze({ ...rung, itemIds: Object.freeze(Object.fromEntries(rung.names.map((name) => [name, idsOf(name)]))) }))));
    }
    return ladders.get(key);
  }

  function outfitFound(key, ownership) {
    const slots = Object.entries(table.outfits[key].pieces);
    const missing = slots.filter(([, names]) => wholeCopy(ownership, names.flatMap(idsOf)) === null).map(([slot]) => slot);
    return { found: slots.length - missing.length, total: slots.length, missing };
  }

  function whyOf(why, ownership, { unknown = null } = {}) {
    const params = { ...why.params };
    if (why.outfit !== undefined) {
      const { found, total } = outfitFound(why.outfit, ownership);
      Object.assign(params, { found, total });
    }
    if (unknown !== null && why.code === 'SKILL_TOOL') params.unknown = unknown;
    return reason(why.code, params, why.sourceUrl);
  }

  const formOf = (name, slot) => index.equipmentIdsOfName(name).find((id) => index.equipmentFor(id)?.slot === slot);
  const swaps = Object.freeze(table.swaps.map((row) => [formOf(row.name, 'weapon'), formOf(row.offHand, 'shield')]).filter((pair) => !pair.includes(undefined)));

  return Object.freeze({ table, tools, swaps, placeOf, bringsOf, ladder, wearsOf, idsOf, outfitFound, whyOf });
}
