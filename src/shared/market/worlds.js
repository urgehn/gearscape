// What the number of a world says of the market of a character that was seen in it. The main game and Hardcore Worlds are
// played in worlds of their own, so a character that walks about in an ordinary world trades in the main game, and one that
// walks about in a Hardcore world trades there. The list of worlds (worldList.js) was read by hand on one day and is shipped
// with the app, which fetches none. Pure: the world, the time and the place of a sight are the caller's.
//
// The list is only believed for a while. Nine Hardcore worlds changed their kind within six weeks of the opening, so an old
// list says little of today, and a world that proves nothing only costs the player a question.

import { LIST_READ_AT, WORLD_ROWS } from './worldList.js';

// For how long after it was read the list still places an ordinary or a Hardcore world.
export const LIST_LASTS_MS = 60 * 24 * 60 * 60_000;

const ROW_OF = new Map(WORLD_ROWS.map((row) => [row[0], row]));

// world: the number of a world. at: the time of the sight. → 'ordinary', 'hardcore' or 'other', the kind of the world at that
// time, or null where the list does not place it then: a world without a row, a time outside its row, or no time at all.
// The start of a row counts and its end does not. An ordinary or a Hardcore world is known until the list is too old, that
// last moment included, whether its row names an end or not. A world of another save has no dates and no end, so it needs
// no time to be known: taking it for one too long keeps something out of an account, and never lets anything in.
export function worldAt(world, at) {
  const row = ROW_OF.get(world);
  if (row === undefined) return null;
  const [, kind, from, until] = row;
  if (kind === 'other') return kind;
  if (!Number.isFinite(at) || at < from) return null;
  if (until !== null && at >= until) return null;
  if (at > LIST_READ_AT + LIST_LASTS_MS) return null;
  return kind;
}

// One sight of a character: the world and the time, and of the place
//   outside   whether it stood on the surface of the map
//   tutorial  whether it stood on Tutorial Island, where a new Hardcore character begins in an ordinary world
//   moved     whether it was seen in two different regions of the surface during this one stay in the world
// → { proves, listed }. listed: what worldAt() says. proves: 'main' or 'hardcore', the market the sight settles, or null.
//
// A sight proves nothing unless outside is true, tutorial is false and moved is true, each said outright: a missing answer
// is no answer. All three are asked in a world of either kind. Tutorial Island is named for the sake of ordinary worlds,
// but a rule that left it out in a Hardcore world would only prove more, so there is one rule for both.
//
// One region alone is never enough. A character can stand in Death's Office in a world whose market is not its own, and
// where that office lies on the map is not confirmed, so a single region may be it. Two regions of the surface in one stay
// are taken for walking about in the world. That the office does not reach across two of them is not confirmed either, and
// the test with a real client has a step for it (docs/superpowers/specs/2026-12-27-real-client-test.md).
// No sight at all proves nothing either, and is no fault.
export function signOf(sight) {
  const { world, at, outside, tutorial, moved } = sight ?? {};
  const listed = worldAt(world, at);
  if (outside !== true || tutorial !== false || moved !== true) return { proves: null, listed };
  if (listed === 'ordinary') return { proves: 'main', listed };
  if (listed === 'hardcore') return { proves: 'hardcore', listed };
  return { proves: null, listed };
}
