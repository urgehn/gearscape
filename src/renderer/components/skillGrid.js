// Skill grid: one tile per skill with the wiki icon and the level. By default in hiscores order;
// 'tab' lays the skills out as the game's skill tab does, three columns (Attack, Hitpoints, Mining
// on the first row), as a player reads them at a glance. A level is in one neutral colour and a
// level of 99 in gold. A skill the app has no level for shows "?", never 1: an unranked skill and
// a level 1 skill are different things.

import { formatNumber } from '../../shared/format.js';
import { SKILLS, skillIconUrl } from '../../shared/skills.js';
import { html } from '../html.js';

const ICON_SIZE = 20;
const MAX_LEVEL = 99;

// The skills in the order of the game's skill tab, row by row of three.
export const SKILL_TAB_ORDER = Object.freeze([
  'attack', 'hitpoints', 'mining',
  'strength', 'agility', 'smithing',
  'defence', 'herblore', 'fishing',
  'ranged', 'thieving', 'cooking',
  'prayer', 'crafting', 'firemaking',
  'magic', 'fletching', 'woodcutting',
  'runecraft', 'slayer', 'farming',
  'construction', 'hunter', 'sailing',
]);

function levelClass(level) {
  if (level === null) return 'level-unknown';
  return level >= MAX_LEVEL ? 'level-max' : 'level-known';
}

function tooltip(name, level, xp) {
  if (level === null) return `${name}: not known`;
  return Number.isFinite(xp) ? `${name}: ${formatNumber(xp)} xp` : `${name}: level ${level}`;
}

function tile({ key, name }, skills) {
  const entry = skills !== null && typeof skills === 'object' ? skills[key] : undefined;
  const level = Number.isInteger(entry?.level) ? entry.level : null;
  // The name stands next to the icon, so the icon itself needs no description.
  return html`<div class="skill-item-full" title="${tooltip(name, level, entry?.xp)}">
    <img class="skill-icon-img" src="${skillIconUrl(name)}" alt="" width="${ICON_SIZE}" height="${ICON_SIZE}" loading="lazy">
    <div class="skill-name-sm">${name}</div>
    <div class="skill-level-sm ${levelClass(level)}">${level ?? '?'}</div>
  </div>`;
}

// skills: the value of an account's skills section, { [skillKey]: { level, xp, rank } }, or null
// when the section is missing. order: 'hiscores' (the default) or 'tab', the game's skill tab.
export function skillGrid(skills, order = 'hiscores') {
  const byKey = new Map(SKILLS.map((skill) => [skill.key, skill]));
  const list = order === 'tab' ? SKILL_TAB_ORDER.filter((key) => byKey.has(key)).map((key) => byKey.get(key)) : SKILLS;
  return html`<div class="skill-grid-full${order === 'tab' ? ' skill-grid-tab' : ''}">${list.map((skill) => tile(skill, skills))}</div>`;
}
