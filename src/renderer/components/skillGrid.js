// Skill grid: one tile per skill in hiscores order, with the wiki icon and the
// level. A skill the app has no level for shows "?", never 1: an unranked
// skill and a level 1 skill are different things.

import { formatNumber } from '../../shared/format.js';
import { SKILLS, skillIconUrl } from '../../shared/skills.js';
import { html } from '../html.js';

const ICON_SIZE = 20;

function levelClass(level) {
  if (level >= 90) return 'level-high';
  return level >= 70 ? 'level-mid' : 'level-low';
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
    <div class="skill-level-sm ${level === null ? 'level-unknown' : levelClass(level)}">${level ?? '?'}</div>
  </div>`;
}

// skills: the value of an account's skills section,
// { [skillKey]: { level, xp, rank } }, or null when the section is missing.
export function skillGrid(skills) {
  return html`<div class="skill-grid-full">${SKILLS.map((skill) => tile(skill, skills))}</div>`;
}
