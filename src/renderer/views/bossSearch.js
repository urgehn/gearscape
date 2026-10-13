// The search and the order of the boss list: what the Bosses view asks to find the rows a
// search leaves and to put rows in the order the user chose. Everything here is a pure
// function over the rows of a BossListView, so it runs and is tested without a DOM. The short
// names players use for bosses live here too, next to the view that searches by them.
import { LADDER_TIERS } from '../../shared/bosses/ladder.js';

// The orders the list can be shown in. 'name' is the one a list opens in. The main process
// stores the choice as the setting bossSort and knows the same three names.
export const BOSS_SORTS = Object.freeze(['name', 'tier', 'state']);

// The order of the states when the list is sorted by readiness: what the account can do
// first, then what it is stopped at, then what is not known. A state that is none of the
// four counts as not known, as its badge reads.
const STATE_ORDER = ['ready', 'caution', 'locked', 'unknown'];
// The states whose rows the list shows in full. The rows of the other states are collapsed
// to what led to their state.
export const FULL_STATES = Object.freeze(['ready', 'caution']);

const NOT_YET = 'Not yet';
const NO_TIER = 'No ladder tier';

// Short names by boss key, each as a search reads it (see normaliseSearch). A boss is found by
// a short name from the start of any of its words: "kq", "god w", "raids 2". Names the boss's
// own name already answers to ("zuk", "jad", "corp", "sire", "hydra", "cerb") need no entry.
const GOD_WARS = ['gwd', 'god wars'];
const DAGANNOTH_KINGS = ['dks', 'dag kings'];
const DESERT_TREASURE_2 = ['dt2'];
const WILDERNESS = ['wildy', 'wilderness'];

export const BOSS_ALIASES = Object.freeze({
  artio: WILDERNESS,
  callisto: WILDERNESS,
  calvarion: WILDERNESS,
  'chambers-of-xeric': ['cox', 'raids 1', 'olm'],
  'chambers-of-xeric-challenge-mode': ['cox cm', 'raids 1', 'olm'],
  'chaos-elemental': WILDERNESS,
  'chaos-fanatic': WILDERNESS,
  'commander-zilyana': ['sara', 'saradomin', ...GOD_WARS],
  'crazy-archaeologist': WILDERNESS,
  'dagannoth-prime': DAGANNOTH_KINGS,
  'dagannoth-rex': DAGANNOTH_KINGS,
  'dagannoth-supreme': DAGANNOTH_KINGS,
  'duke-sucellus': DESERT_TREASURE_2,
  'general-graardor': ['bandos', ...GOD_WARS],
  'grotesque-guardians': ['ggs', 'dusk', 'dawn'],
  'kalphite-queen': ['kq'],
  'king-black-dragon': ['kbd'],
  kreearra: ['arma', 'armadyl', ...GOD_WARS],
  'kril-tsutsaroth': ['zammy', 'zamorak', ...GOD_WARS],
  'lunar-chests': ['moons of peril', 'perilous moons'],
  nex: GOD_WARS,
  nightmare: ['nm'],
  'phosanis-nightmare': ['pnm'],
  scorpia: WILDERNESS,
  'sol-heredit': ['colosseum', 'fortis colosseum'],
  spindel: WILDERNESS,
  'the-corrupted-gauntlet': ['cg', 'hunllef'],
  'the-gauntlet': ['hunllef'],
  'the-leviathan': DESERT_TREASURE_2,
  'the-whisperer': DESERT_TREASURE_2,
  'theatre-of-blood': ['tob', 'raids 2', 'verzik'],
  'theatre-of-blood-hard-mode': ['tob hm', 'hmt', 'raids 2', 'verzik'],
  'thermonuclear-smoke-devil': ['thermy'],
  'tombs-of-amascut': ['toa', 'raids 3', 'wardens'],
  'tombs-of-amascut-expert-mode': ['toa', 'raids 3', 'wardens'],
  'tzkal-zuk': ['inferno'],
  'tztok-jad': ['fight caves'],
  vardorvis: DESERT_TREASURE_2,
  venenatis: WILDERNESS,
  vetion: WILDERNESS,
  wintertodt: ['wt'],
});

const listOf = (value) => (Array.isArray(value) ? value : []);
const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

// Lower case, without accents, apostrophes dropped. What is left of the punctuation is put
// where `gap` says: a space, or nothing.
function fold(text, gap) {
  if (typeof text !== 'string') return '';
  return text
    .normalize('NFKD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase()
    .replace(/['‘’`´]/g, '')
    .replace(/[^\p{L}\p{N}\s]+/gu, gap)
    .replace(/\s+/g, ' ')
    .trim();
}

// → the text as a search compares it: lower case, without accents, apostrophes dropped
// ("K'ril" is "kril"), every other run of punctuation and of spaces one space ("TzKal-Zuk" is
// "tzkal zuk"). '' for what is no text.
export function normaliseSearch(text) {
  return fold(text, ' ');
}

// The words of a search. "the" in front of another word is no part of it: "the nightmare"
// finds Nightmare, which the boss table lists without it.
function wordsOf(query) {
  const words = normaliseSearch(query).split(' ').filter((word) => word !== '');
  return words.length > 1 && words[0] === 'the' ? words.slice(1) : words;
}

function aliasWordsOf(key) {
  const aliases = typeof key === 'string' && Object.hasOwn(BOSS_ALIASES, key) ? BOSS_ALIASES[key] : [];
  return aliases.flatMap((alias) => alias.split(' '));
}

function finds(row, words) {
  if (words.length === 0) return true;
  if (!isRecord(row)) return false;
  // The name with its punctuation read as a space and as nothing: "tzkal zuk" and "tzkalzuk".
  const names = [fold(row.name, ' '), fold(row.name, '')];
  const aliasWords = aliasWordsOf(row.key);
  return words.every((word) => names.some((name) => name.includes(word)) || aliasWords.some((alias) => alias.startsWith(word)));
}

// row: a row of a BossListView. query: what was typed.
// → whether the search finds the row: every word typed stands somewhere in the name of the
// boss, or at the start of a word of one of its short names. Case, accents and punctuation
// make no difference. A search without a letter or a digit finds every row.
export function matchesSearch(row, query) {
  return finds(row, wordsOf(query));
}

// → the rows the search leaves, in the order given, as a new list.
export function searchRows(rows, query) {
  const words = wordsOf(query);
  return listOf(rows).filter((row) => finds(row, words));
}

// Whether every word typed begins something: a word of the name, the name read without its
// punctuation ("tzkalz"), or a word of a short name. A search that only stands in the middle
// of a word ("sa" in Abyssal Sire) finds its row too, but it is not what was being typed.
function begins(row, words) {
  if (!isRecord(row)) return false;
  const starts = [...fold(row.name, ' ').split(' '), fold(row.name, ''), ...aliasWordsOf(row.key)];
  return words.every((word) => starts.some((start) => start.startsWith(word)));
}

// row: a row of a BossListView. query: what was typed.
// → 0 for a row the search stands at the beginning of a word of, and for any row while nothing
// is searched for; 1 for a row it only finds in the middle of a word. sortRows() puts the rows
// of rank 0 first, so the first letters typed lead to the names that begin with them.
export function searchRank(row, query) {
  const words = wordsOf(query);
  return words.length === 0 || begins(row, words) ? 0 : 1;
}

// → the name as the list is sorted by it: as a search reads it, without a leading "the".
export function sortName(name) {
  const text = normaliseSearch(name);
  return text.startsWith('the ') ? text.slice(4) : text;
}

// → one of BOSS_SORTS: the order itself, 'name' for anything that is none.
export function bossSortOf(value) {
  return BOSS_SORTS.includes(value) ? value : BOSS_SORTS[0];
}

// English, whatever the language of the system: the names are the game's own, and a list
// that sorted "aa" as a Danish or Norwegian letter would put a name where nobody looks for it.
const collator = new Intl.Collator('en', { sensitivity: 'base', numeric: true });

const placeIn = (order, value) => (order.includes(value) ? order.indexOf(value) : order.length);
const tierPlace = (row) => placeIn(LADDER_TIERS, row?.tier);
const statePlace = (row) => placeIn(STATE_ORDER, STATE_ORDER.includes(row?.state) ? row.state : 'unknown');
// A row without a name is sorted by its key.
const nameKey = (row) => sortName(row?.name) || normaliseSearch(typeof row?.key === 'string' ? row.key.replaceAll('-', ' ') : '');

// rows: the rows of a BossListView. sort: one of BOSS_SORTS. query: what is searched for, if
// anything.
// → a new list of the same rows:
//   'name'   A to Z, without regard to case or punctuation and without a leading "The"
//   'tier'   by ladder tier, Easy to Grandmaster, a boss without a tier last; A to Z inside a tier
//   'state'  by readiness: ready, caution, locked, not known; A to Z inside a state
// Under a search, "A to Z" is in two runs: first the rows the search begins a word of, then
// those it only finds in the middle of one (searchRank). Rows that sort alike keep the order
// they were given in.
export function sortRows(rows, sort, query = '') {
  const order = bossSortOf(sort);
  const place = order === 'tier' ? tierPlace : order === 'state' ? statePlace : () => 0;
  const words = wordsOf(query);
  const rank = words.length === 0 ? () => 0 : (row) => (begins(row, words) ? 0 : 1);
  return listOf(rows)
    .map((row) => ({ row, place: place(row), rank: rank(row), name: nameKey(row) }))
    .sort((a, b) => a.place - b.place || a.rank - b.rank || collator.compare(a.name, b.name))
    .map(({ row }) => row);
}

// rows: rows in the order `sort` gave them. → [{ heading: string|null, rows }]: the groups the
// list shows them in, without the groups that hold no row.
//   'name'   one group without a heading
//   'tier'   one group per ladder tier under its name; the bosses without one under "No ladder tier"
//   'state'  the rows shown in full (ready, caution) without a heading, the others under "Not yet"
export function groupRows(rows, sort) {
  const all = listOf(rows);
  const order = bossSortOf(sort);
  const groups =
    order === 'tier'
      ? [...LADDER_TIERS, null].map((tier) => ({
          heading: tier ?? NO_TIER,
          rows: all.filter((row) => (LADDER_TIERS.includes(row?.tier) ? row.tier : null) === tier),
        }))
      : order === 'state'
        ? [
            { heading: null, rows: all.filter((row) => FULL_STATES.includes(row?.state)) },
            { heading: NOT_YET, rows: all.filter((row) => !FULL_STATES.includes(row?.state)) },
          ]
        : [{ heading: null, rows: all }];
  return groups.filter((group) => group.rows.length > 0);
}
