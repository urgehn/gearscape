// What a character does over some days, told twice: once where the game shows the market by the worlds it walks in ('seen'), and
// once where nothing shows it and the player says it at the same moments ('player'). What has to come of it is written out by
// hand for either way. Were the two only held against each other, they would agree also where nothing is ever settled.
//
// steps(by) → the steps in their order. Each has a time, `at`, in seconds from the first one, unless it names none:
//   walks    'main' | 'hardcore': walks about in a world of that market. It is at that very time that the world becomes a proof.
//            Where the player says it all, it sits there
//   sits     stays in one place in a world of that market, which proves nothing
//   buys     with either of the two: the letter of a purchase that is seen to begin and to end there
//   stands   with either of the two: [letter, how many of 2 were bought by then], an offer that stays in its slot
//   says     { market, when }, the answer on the page
//   types    [letter, day], a purchase the player types, day in days from the first one, or null for one they do not remember
//   ofRecord [letter, market], what the player says of one record, null taking that back
//   undoes   true: the player takes back their newest answer. false: there is none that could be taken back
//   restarts true: GearScape ends and starts again
//   loses    true: the same, and the market file and its copy cannot be read any more
//   wrong    how many seconds the clock of the computer is off from here on, which a server tells GearScape. 0: it is right again
//   holds    { now, records, paid }: what is to be so by then
// now: the market of the character. records: { letter: market }, all there are. paid: the letters whose prices make up what the
// gear cost, or null where the page is to show no price at all.

const [MIN, HOUR, DAY] = [60, 3600, 86_400];

const isSeen = (by) => by === 'seen';
// The market becomes known at that time, for the first time or anew after a doubt.
const settled = (by, at, market) => (isSeen(by) ? [{ at, walks: market }] : [{ at, sits: market }, { at, says: { market, when: 'since' } }]);
// It is another one from that time on. That a character left Hardcore Worlds is seen, but only the player can say where it went.
function moved(by, at, market, more = {}) {
  if (!isSeen(by)) return [{ at, says: { market, when: 'now' } }, { at, sits: market, ...more }];
  return [{ at, walks: market, ...more }, ...(market === 'main' ? [{ at, says: { market, when: 'since' } }] : [])];
}

// Hardcore first, and the main game from two hours on. A purchase a second before the last sight of Hardcore Worlds, at it, a
// second before the first proof of the main game, at it and a second after it. What stands there at the first look of the new
// market can have been bought just before it.
const MOVE = 2 * HOUR;
const LAST = MOVE - 10 * MIN;
const hardcoreThenMain = (by) => [
  ...settled(by, 0, 'hardcore'),
  { at: LAST - 1, walks: 'hardcore', buys: 'a' },
  { at: LAST, walks: 'hardcore', buys: 'b' },
  { at: MOVE - 1, sits: 'main', buys: 'c' },
  ...moved(by, MOVE, 'main', { buys: 'd' }),
  { at: MOVE + 1, walks: 'main', buys: 'e' },
  { at: MOVE + MIN, walks: 'main' },
];
// Where the move was seen, c can be of either. Where it was said, it is from before the moment the player named.
const afterMove = (by) => ({ a: 'hardcore', b: 'hardcore', c: isSeen(by) ? 'unknown' : 'hardcore', d: 'unknown', e: 'main' });
// The last purchase is taken out of its slot, which it takes two looks to believe, and lies in the bank.
const collected = (at) => [{ at, walks: 'main' }, { at: at + 10, walks: 'main' }];
const all = (records, market) => Object.fromEntries(Object.keys(records).map((letter) => [letter, market]));

export const COURSES = [
  {
    name: 'always the main game',
    steps: (by) => [
      { at: 0, sits: 'main', buys: 'a' },
      { holds: { now: 'unknown', records: { a: 'unknown' }, paid: null } },
      ...settled(by, 10 * MIN, 'main'),
      { at: 20 * MIN, walks: 'main', buys: 'b' },
      { at: DAY, restarts: true },
      { at: DAY, sits: 'main', buys: 'c' },
      { at: DAY + HOUR, types: ['d', null] },
      { at: DAY + HOUR, types: ['e', -400] },
      { at: 2 * DAY, walks: 'main' },
      { holds: { now: 'main', records: { a: 'main', b: 'main', c: 'main', d: 'main', e: 'main' }, paid: 'abcde' } },
    ],
  },
  {
    name: 'always Hardcore Worlds',
    steps: (by) => [
      { at: 0, sits: 'hardcore', buys: 'a' },
      ...settled(by, 10 * MIN, 'hardcore'),
      { at: 20 * MIN, walks: 'hardcore', buys: 'b' },
      { at: DAY, restarts: true },
      { at: DAY, walks: 'hardcore', buys: 'c' },
      { at: DAY + HOUR, types: ['d', null] },
      { holds: { now: 'hardcore', records: { a: 'hardcore', b: 'hardcore', c: 'hardcore', d: 'hardcore' }, paid: null } },
    ],
  },
  {
    name: 'Hardcore Worlds, then the main game',
    steps: (by) => [
      ...hardcoreThenMain(by),
      { holds: { now: 'main', records: afterMove(by), paid: 'e' } },
      // What was typed can be from before the move, unless its day began after it.
      { at: MOVE + HOUR, types: ['f', null] },
      { at: MOVE + HOUR, types: ['g', 0] },
      { at: MOVE + DAY, types: ['h', 1] },
      { at: MOVE + DAY, types: ['i', -1] },
      { at: 2 * DAY, walks: 'main' },
      { holds: { now: 'main', records: { ...afterMove(by), f: 'unknown', g: 'unknown', h: 'main', i: 'hardcore' }, paid: 'eh' } },
      // And the player can say it of each.
      { ofRecord: ['c', 'main'] },
      { ofRecord: ['g', 'hardcore'] },
      { holds: { now: 'main', records: { ...afterMove(by), c: 'main', f: 'unknown', g: 'hardcore', h: 'main', i: 'hardcore' }, paid: 'ceh' } },
      { ofRecord: ['c', null] },
      { holds: { now: 'main', records: { ...afterMove(by), f: 'unknown', g: 'hardcore', h: 'main', i: 'hardcore' }, paid: 'eh' } },
    ],
  },
  {
    name: 'the main game, then a wrong "It was always so", and back',
    steps: (by) => [
      ...hardcoreThenMain(by),
      { at: DAY, says: { market: 'hardcore', when: 'always' } },
      { holds: { now: 'hardcore', records: all(afterMove(by), 'hardcore'), paid: null } },
      { restarts: true },
      { undoes: true },
      { holds: { now: 'main', records: afterMove(by), paid: 'e' } },
      { at: DAY + 1, says: { market: 'main', when: 'always' } },
      { holds: { now: 'main', records: all(afterMove(by), 'main'), paid: 'abcde' } },
      { undoes: true },
      { at: DAY + HOUR, walks: 'main' },
      { holds: { now: 'main', records: afterMove(by), paid: 'e' } },
    ],
  },
  {
    // GearScape sees a main on a Hardcore world as another character, so that it moved there can only be said.
    name: 'the main game, and Hardcore Worlds from now on, with an offer that stands',
    steps: (by) => [
      ...settled(by, 0, 'main'),
      { at: HOUR - 1, walks: 'main', buys: 'a' },
      { at: HOUR + 30, walks: 'main', stands: ['b', 1] },
      { at: 2 * HOUR, sits: 'main', stands: ['b', 1] },
      { at: 2 * HOUR + 5, says: { market: 'hardcore', when: 'now' } },
      { holds: { now: 'hardcore', records: { a: 'main', b: 'main' }, paid: null } },
      // What was there is not touched by it. What the same offer brought since can have come just before the change.
      { at: 2 * HOUR + 6, walks: 'hardcore', stands: ['b', 2] },
      { at: 3 * HOUR, walks: 'hardcore', buys: 'c' },
      { holds: { now: 'hardcore', records: { a: 'main', b: 'unknown and main', c: 'hardcore' }, paid: null } },
      { restarts: true },
      // What the game has shown since is not taken back.
      ...(isSeen(by) ? [{ undoes: false }] : [
        { undoes: true },
        { at: 4 * HOUR, sits: 'main' },
        { holds: { now: 'main', records: { a: 'main', b: 'main', c: 'main' }, paid: 'abbc' } },
      ]),
    ],
  },
  {
    name: 'Hardcore Worlds by the word of the player, and a move that speaks against it',
    steps: (by) => [
      { at: 0, sits: 'hardcore' },
      { at: 0, says: { market: 'hardcore', when: 'since' } },
      { at: LAST, sits: 'hardcore', buys: 'a' },
      ...(isSeen(by)
        ? [
          { at: MOVE, walks: 'main', buys: 'b' },
          { holds: { now: 'unknown', records: { a: 'unknown', b: 'unknown' }, paid: null } },
          { at: MOVE + MIN, says: { market: 'main', when: 'moved' } },
        ]
        : [{ at: MOVE, says: { market: 'main', when: 'now' } }, { at: MOVE, sits: 'main', buys: 'b' }]),
      { at: MOVE + HOUR, walks: 'main', buys: 'c' },
      { at: MOVE + HOUR + MIN, walks: 'main' },
      // By the word alone, nobody knows when after the answer it went: a was bought between the answer and the move.
      { holds: { now: 'main', records: { a: isSeen(by) ? 'unknown' : 'hardcore', b: 'main', c: 'main' }, paid: 'bc' } },
      { ofRecord: ['a', 'hardcore'] },
      { holds: { now: 'main', records: { a: 'hardcore', b: 'main', c: 'main' }, paid: 'bc' } },
    ],
  },
  {
    name: 'a market file that is lost',
    steps: (by) => [
      ...hardcoreThenMain(by),
      { at: DAY, loses: true },
      { holds: { now: 'unknown', records: all(afterMove(by), 'unknown'), paid: null } },
      // The notes still tell that it was on Hardcore Worlds. So that it is in the main game, seen or said, does not settle it alone.
      ...settled(by, DAY + HOUR, 'main'),
      { holds: { now: 'unknown', records: all(afterMove(by), 'unknown'), paid: null } },
      { at: DAY + HOUR + MIN, says: { market: 'main', when: 'since' } },
      { at: DAY + 2 * HOUR, walks: 'main', buys: 'f' },
      ...collected(DAY + 2 * HOUR + MIN),
      // Nothing of what is older is taken for the main game because the character plays there now.
      { holds: { now: 'main', records: { ...all(afterMove(by), 'unknown'), f: 'main' }, paid: 'f' } },
      ...[['a', 'hardcore'], ['b', 'hardcore'], ['d', 'main'], ['e', 'main']].map((ofRecord) => ({ ofRecord })),
      { holds: { now: 'main', records: { a: 'hardcore', b: 'hardcore', c: 'unknown', d: 'main', e: 'main', f: 'main' }, paid: 'def' } },
      { at: 2 * DAY, says: { market: 'main', when: 'always' } },
      { holds: { now: 'main', records: all({ ...afterMove(by), f: 'main' }, 'main'), paid: 'abcdef' } },
      // Taken back, what was said of each stands again.
      { undoes: true },
      { holds: { now: 'main', records: { a: 'hardcore', b: 'hardcore', c: 'unknown', d: 'main', e: 'main', f: 'main' }, paid: 'def' } },
    ],
  },
  {
    name: 'a player who is not sure, and says it later',
    steps: (by) => [
      { at: 0, sits: 'main', buys: 'a' },
      { at: 15 * MIN, says: { market: 'unsure', when: 'since' } },
      { at: HOUR, sits: 'main', buys: 'b' },
      { restarts: true },
      { holds: { now: 'unknown', records: { a: 'unknown', b: 'unknown' }, paid: null } },
      ...settled(by, 2 * HOUR, 'main'),
      { at: 2 * HOUR + MIN, walks: 'main' },
      { holds: { now: 'main', records: { a: 'main', b: 'main' }, paid: 'ab' } },
      { at: 3 * HOUR, says: { market: 'hardcore', when: 'now' } },
      { at: 3 * HOUR + 1, sits: 'hardcore', buys: 'c' },
      { holds: { now: 'hardcore', records: { a: 'main', b: 'main', c: 'hardcore' }, paid: null } },
    ],
  },
  {
    name: 'a clock that was set back',
    steps: (by) => [
      ...hardcoreThenMain(by),
      { at: DAY, walks: 'main' },
      { wrong: -DAY },
      // By that clock it is in the time of Hardcore Worlds. It is of neither.
      { at: DAY + HOUR, sits: 'main', buys: 'f' },
      { at: DAY + HOUR + MIN, types: ['g', null] },
      { wrong: 0 },
      { at: DAY + 2 * HOUR, walks: 'main', buys: 'h' },
      ...collected(DAY + 2 * HOUR + MIN),
      { holds: { now: 'main', records: { ...afterMove(by), f: 'unknown', g: 'unknown', h: 'main' }, paid: 'eh' } },
      { ofRecord: ['f', 'main'] },
      { restarts: true },
      { holds: { now: 'main', records: { ...afterMove(by), f: 'main', g: 'unknown', h: 'main' }, paid: 'efh' } },
    ],
  },
  {
    name: 'a clock that was set back while RuneLite was closed',
    steps: (by) => [
      ...hardcoreThenMain(by),
      { at: DAY, walks: 'main' },
      { wrong: -2 * DAY },
      // For today, as that clock has it: a day of Hardcore Worlds. No look at RuneLite's file notes that the clock was wrong.
      { at: DAY + HOUR, types: ['f', -1] },
      { restarts: true },
      { wrong: 0 },
      // The clock is right again, and that day is not the one it was wrong on.
      { at: DAY + 2 * HOUR, types: ['g', -3] },
      { holds: { now: 'main', records: { ...afterMove(by), f: 'unknown', g: 'hardcore' }, paid: 'e' } },
    ],
  },
];
