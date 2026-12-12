// The 24 OSRS skills in hiscores order, and the experience table that links xp to levels.
// Pure data and arithmetic: no Electron, DOM or network.

const NAMES = [
  'Attack', 'Defence', 'Strength', 'Hitpoints', 'Ranged', 'Prayer', 'Magic', 'Cooking',
  'Woodcutting', 'Fletching', 'Fishing', 'Firemaking', 'Crafting', 'Smithing', 'Mining',
  'Herblore', 'Agility', 'Thieving', 'Slayer', 'Farming', 'Runecraft', 'Hunter',
  'Construction', 'Sailing',
];

const MAX_LEVEL = 99;

export const SKILLS = Object.freeze(
  NAMES.map((name) => Object.freeze({ key: name.toLowerCase(), name })),
);

export const SKILL_KEYS = Object.freeze(SKILLS.map((skill) => skill.key));

// The skills trained by fighting: their gear is that of a boss or a Slayer task. Every other skill has a
// page of its own in the Skilling view (src/shared/data/skilling.json).
const FIGHTING = ['attack', 'defence', 'strength', 'hitpoints', 'ranged', 'magic', 'slayer'];
export const SKILLING_SKILLS = Object.freeze(SKILL_KEYS.filter((key) => !FIGHTING.includes(key)));

// XP_TABLE[level] is the xp at which that level starts. Index 0 is unused.
// xp(L) = floor( 1/4 * sum for n = 1 .. L-1 of floor(n + 300 * 2^(n/7)) )
const XP_TABLE = buildXpTable();

function buildXpTable() {
  const table = [0, 0];
  let points = 0;
  for (let n = 1; n < MAX_LEVEL; n += 1) {
    points += Math.floor(n + 300 * 2 ** (n / 7));
    table.push(Math.floor(points / 4));
  }
  return table;
}

// An unknown level or xp must never turn into level 1, so anything that is not a number is a
// caller bug and is reported loudly.
function requireNumber(value, label) {
  if (typeof value !== 'number' || Number.isNaN(value)) {
    throw new TypeError(`${label} must be a number, got ${value === null ? 'null' : typeof value}`);
  }
}

export function xpForLevel(level) {
  requireNumber(level, 'level');
  const clamped = Math.min(MAX_LEVEL, Math.max(1, Math.floor(level)));
  return XP_TABLE[clamped];
}

export function levelForXp(xp) {
  requireNumber(xp, 'xp');
  let level = 1;
  while (level < MAX_LEVEL && XP_TABLE[level + 1] <= xp) level += 1;
  return level;
}

// Wiki icon files are named after the skill with a capital first letter ("Attack_icon.png"),
// so a skill key works here as well as a display name.
export function skillIconUrl(name) {
  const title = name.charAt(0).toUpperCase() + name.slice(1);
  return `https://oldschool.runescape.wiki/images/${title}_icon.png`;
}
