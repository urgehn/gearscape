// The shared Ready comparator, extracted unchanged from the Dashboard (views/dashboard.js) so the
// shared layer can reuse it and two screens never disagree on the order of the ready bosses.
import { LADDER_TIERS } from './ladder.js';
import { sortName } from '../progress/rank.js';

const isText = (value) => typeof value === 'string' && value !== '';
// Names as the boss list sorts them: in English, without regard to case or accents, without a
// leading "The".
const collator = new Intl.Collator('en', { sensitivity: 'base', numeric: true });
const nameKey = (row) => sortName(isText(row.name) ? row.name : String(row.key ?? ''));
// The place of a boss's ladder tier from the top: Grandmaster first, a boss the ladder does not
// list last.
const tierFromTop = (row) => (LADDER_TIERS.includes(row.tier) ? LADDER_TIERS.length - 1 - LADDER_TIERS.indexOf(row.tier) : LADDER_TIERS.length);
const gpOf = (row) => (Number.isFinite(row.guide?.gpPerHour) ? row.guide.gpPerHour : null);
// The higher rate first; a rate that is not known after every one that is.
function byRate(a, b) {
  const [x, y] = [gpOf(a), gpOf(b)];
  if (x === y) return 0;
  if (x === null || y === null) return x === null ? 1 : -1;
  return y - x;
}

// The comparator the Dashboard's "Ready bosses" card uses: on-task first, then the highest ladder
// tier, then the wiki guide's gp per hour (highest first, unknown last), then the name.
export function readyRank(a, b) {
  return Number(b.onTask === true) - Number(a.onTask === true)
    || tierFromTop(a) - tierFromTop(b)
    || byRate(a, b)
    || collator.compare(nameKey(a), nameKey(b));
}

// rows: ready rows of the boss list. → a new list of them, the most useful first.
export function readyOrder(rows) {
  return [...rows].sort(readyRank);
}
