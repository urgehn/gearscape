// The skilling setups the app offers (stage 3b part 2 plan, section 4): a general setup of each skill,
// the places whose wiki page has a gear table of its own, and the skilling bosses, which the boss
// table has. An activity is built when it is first asked for and kept, as the Slayer catalogue does.

import { buildActivity } from '../setup/activity.js';
import { packGrid, skillPage } from './skillPage.js';
import { skillName } from './tools.js';

const PREFIX = 'skilling:';
const GENERAL = 'General';
// A page about many methods of one skill: "Hunter training".
const GUIDE = / training$/;

const isTable = (variant) => variant.kind === 'table';

// What of a page belongs to the place: all of it, or of a training guide its gear tables and what stands
// under a heading of theirs. The headings of the first level are the guide's own chapters.
function partOf(page) {
  if (!GUIDE.test(page.title)) return page;
  const headings = new Set(page.variants.filter(isTable).flatMap((variant) => variant.headingPath.slice(1)));
  const near = ({ headingPath }) => headingPath.slice(1).some((heading) => headings.has(heading));
  return { ...page, variants: page.variants.filter((variant) => isTable(variant) || near(variant)), extras: page.extras.filter(near) };
}

// What a place whose gear is for a fight is dressed for, and the goods its skill is trained with.
const trainingOf = ({ wears, goods }) => (wears === undefined ? null : { wears, goods: goods === undefined ? null : { noun: goods.noun, items: [...goods.items] } });

// A page without any inventory with the one GearScape packs, on each of its gear tables.
function packed(page, place, table) {
  if (place.pack === undefined || page.extras.length > 0 || page.variants.some((variant) => variant.inventories.length > 0)) return page;
  const inventories = [packGrid(place.pack, table, { label: place.label, skill: place.skills[0] })];
  return { ...page, variants: page.variants.map((variant) => (isTable(variant) ? { ...variant, inventories } : variant)) };
}

// table: skilling.json, or null. skillIndex: buildSkillIndex(), or null. pages: (title) → ParsedPage|null
// over the gear pages the app holds, or null without them. bossName: (key) → the name of a boss of the
// boss table, or null. env: what buildActivity() reads, or null where no setup can be built.
// → { skills: [SkillEntry], activity(id) }
//   SkillEntry { key, name, tool: kind|null, choices: [{ activityId, label, kind: 'general'|'place'|'boss',
//     page: title|null, requires: Req|null }] }: the general setup first, then the places in the order of the
//     table, then the bosses. page: the wiki page of a place. requires: what a place asks; a boss has both in
//     its own row of the boss list.
//   activity(id) → { id, title, skill, activity: Activity|null } | null: null for an id that is no skill
//     and no place. activity null: the page of the place is not held or has no gear table any more.
export function buildSkilling({ table, skillIndex, pages, bossName, env }) {
  if (!Array.isArray(table?.skills) || !skillIndex) return Object.freeze({ skills: Object.freeze([]), activity: () => null });
  const rows = new Map(table.skills.map((row) => [PREFIX + row.skill, row]));
  const places = new Map(table.places.map((place) => [place.id, place]));

  const skills = table.skills.map((row) => ({
    key: row.skill,
    name: skillName(row.skill),
    tool: row.tool,
    choices: [
      { activityId: PREFIX + row.skill, label: GENERAL, kind: 'general', page: null, requires: null },
      ...table.places.filter((place) => place.skills.includes(row.skill)).map((place) => ({ activityId: place.id, label: place.label, kind: 'place', page: place.page, requires: place.requires })),
      ...row.bosses.map(({ key }) => ({ activityId: `boss:${key}`, label: bossName(key), kind: 'boss', page: null, requires: null })).filter((choice) => choice.label !== null),
    ],
  }));

  const spec = (id, title, page, role, more) => ({ id, kind: 'skilling', title, pages: [{ page, role }], monsters: [], slayer: null, ...more });
  function generalOf(id, row) {
    const title = skillName(row.skill);
    const activity = env === null ? null : buildActivity(spec(id, title, skillPage(row, skillIndex), 'composed', { skilling: true }), env);
    return { id, title, skill: row.skill, activity };
  }
  function placeOf(id, place) {
    const page = pages?.(place.page) ?? null;
    const held = env !== null && page !== null && page.variants.some(isTable);
    const activity = held
      ? buildActivity(spec(id, place.label, packed(partOf(page), place, table), 'strategy', { skilling: place.gear === 'skill', wilderness: place.wilderness, training: trainingOf(place) }), env)
      : null;
    return { id, title: place.label, skill: place.skills[0], activity };
  }

  const built = new Map();
  function activity(id) {
    if (built.has(id)) return built.get(id);
    if (!rows.has(id) && !places.has(id)) return null;
    const made = rows.has(id) ? generalOf(id, rows.get(id)) : placeOf(id, places.get(id));
    built.set(id, made);
    return made;
  }

  return Object.freeze({ skills: Object.freeze(skills), activity });
}
