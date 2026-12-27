// A list of worlds for tests. The one the app ships with is of real worlds, of a few days, and grows old, so a test that leans
// on it would say something else next month. Here every world is an ordinary one at any time, but for the ones that are named.
import { worldsOf } from '../../../src/shared/market/worlds.js';

const ORDINARY = Array.from({ length: 300 }, (_, index) => 301 + index);
const DAY = 24 * 60 * 60_000;

// hardcore, other: the worlds of those kinds. unlisted: the ones the list does not have. → { worldAt, signOf } as worlds.js
// gives them. As there, nothing but a world of another mode is known while the time is not (now: null).
export function madeUpWorlds({ hardcore = [634], other = [345], unlisted = [999] } = {}) {
  const named = [...hardcore, ...other, ...unlisted];
  const rows = [
    ...ORDINARY.filter((world) => !named.includes(world)).map((world) => [world, 'ordinary', 0, null]),
    ...hardcore.map((world) => [world, 'hardcore', 0, null]),
    ...other.map((world) => [world, 'other', 0, null]),
  ];
  // Read anew at whatever time it is asked for, so that it never grows too old.
  const freshAt = (now) => worldsOf({ rows, readAt: Number.isFinite(now) ? now - DAY : 0 });
  return {
    worldAt: (world, at, now) => freshAt(now).worldAt(world, at, now),
    signOf: (sight) => freshAt(sight?.now).signOf(sight),
  };
}

