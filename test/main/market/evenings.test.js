// Made-up evenings of a character that comes from Hardcore Worlds to the main game, or is there from the start, and of a new character on
// Hardcore Worlds under the same name beside it. They are played through the app as it is put together (test/main/app.js), from RuneLite's
// files to what Bank answers. Where the hand-written courses (courses.js) say what is right in
// each, these say one thing of all: a purchase never stands in a market it was not made in. That nobody knows its market is allowed.
//
// It is a simulation. How often each thing happens is invented, and it is no proof of what a real client shows.
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { randomFrom } from '../../../scripts/ge-check/courses.mjs';
import { FIELD, HARDCORE, ORDINARY, TOWN, openApp, saveRunelite, writeSnapshot } from '../app.js';

const SEC = 1000;
const MIN = 60 * SEC;
const HOUR = 60 * MIN;
const M = 1_000_000;
const T0 = Date.UTC(2026, 11, 28, 12);
const [ID, NAME] = ['4821190337705318402', 'Test Main'];
const WHIP = 4151;
const LOOKS = 70;
const WORLD = { main: ORDINARY, hardcore: HARDCORE };
const SKILLS = { Attack: 40 * M, Magic: 20 * M };
const NEW_SKILLS = { Attack: 100_000, Magic: 50_000 };

// → { truth: Map(price → the market it was bought in), rows: what Bank shows of them, view, again: both after a restart }
async function evening(seed) {
  const random = randomFrom(seed);
  const chance = (share) => random() < share;
  const between = (low, high) => low + Math.floor(random() * (high - low + 1));
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'gearscape-evening-'));
  let time = T0;
  const open = () => openApp({ dir, now: () => time });
  await saveRunelite(dir, T0 - MIN, [[ID, NAME]]);
  let app = await open();

  const truth = new Map();
  const slots = Array(8).fill(null);
  let [market, step, wasMoved] = [chance(0.25) ? 'main' : 'hardcore', 0, false];
  // The game has no way back to Hardcore Worlds. Whoever plays there after that is a new character.
  let [visit, wasVisited] = [null, false]; // the offer of that one while it is played
  let blankLooks = 0; // for how many looks yet the slots look empty, as after a login

  const offerFor = (price, slot) => ({ slot, state: 'BOUGHT', itemId: WHIP, listedPrice: price, totalQuantity: 1, completedQuantity: 1, spent: price });
  // No two are bought for the same, so that a row of Bank tells which one it is of.
  function buy() {
    const slot = slots.findIndex((offer) => offer === null);
    if (slot === -1) return;
    const price = M + truth.size + 1;
    truth.set(price, market);
    slots[slot] = offerFor(price, slot);
  }
  const collect = () => slots.fill(null);

  async function answer() {
    const { ask, canUndo } = await app.ask('marketGet') ?? {};
    if (canUndo && chance(0.1)) await app.ask('marketUndo', { accountId: ID, eventId: canUndo });
    if (ask !== 'now' && ask !== 'unsure') return;
    if (chance(0.3)) return;
    // They say what is true: it was not always so where they moved, or where GearScape saw their other character too.
    await app.ask('marketAnswer', { accountId: ID, market, when: wasMoved || wasVisited ? 'since' : 'always' });
  }

  for (let look = 0; look < LOOKS; look += 1) {
    time += between(4, 12) * SEC;
    const before = time;
    // Not at the very end: one look in another world does not show a move yet. And not before GearScape knows the character. One it
    // sees in the main game first is taken for a main from the start, with what stands in its slots, until the player says that it moved.
    const isKnown = app.markets.held(ID)?.periods.length > 0;
    if (market === 'hardcore' && isKnown && look < LOOKS - 10 && chance(0.04)) {
      // The character moves, and may have traded on a phone before and after that. Nothing is seen of it for a while. Whether an offer
      // can stand in its slot over a move nobody checked in the game, so some do here.
      collect();
      if (chance(0.7)) buy();
      market = 'main';
      wasMoved = true;
      if (chance(0.5)) collect();
      if (chance(0.4)) buy();
      time += between(1, 40) * HOUR;
    } else if (market === 'main' && visit === null && chance(0.03)) {
      [visit, wasVisited] = [offerFor(M + truth.size + 1, 0), true];
      truth.set(visit.spent, 'hardcore');
      time += between(1, 20) * MIN;
    } else if (visit !== null && chance(0.2)) {
      visit = null;
      time += between(1, 20) * MIN;
    } else if (chance(0.04)) {
      time += between(10, 600) * MIN;
      if (chance(0.5)) collect();
      if (chance(0.5)) buy();
    }
    if (time !== before) blankLooks = between(0, 2);
    if (chance(0.05)) {
      app.quit();
      app = await open();
    }
    if (visit === null && chance(0.25)) buy();
    if (visit === null && chance(0.2)) collect();
    step += 1;
    await writeSnapshot(dir, time, {
      rsn: NAME, region: step % 2 === 0 ? TOWN : FIELD, bank: [WHIP],
      ...(visit === null
        ? { skills: SKILLS, world: WORLD[market], offers: blankLooks > 0 ? [] : slots.filter((offer) => offer !== null) }
        : { skills: NEW_SKILLS, world: HARDCORE, offers: [visit] }),
    });
    blankLooks = Math.max(0, blankLooks - 1);
    await app.look();
    if (chance(0.2)) await answer();
  }

  const told = async () => {
    const rows = (await app.ask('portfolioItem', { accountId: ID, key: 'abyssal whip' }))?.history ?? [];
    return { rows: rows.map(({ price, market: of, counts }) => ({ price, market: of, counts })), market: (await app.ask('portfolioGet')).noPrices?.market ?? 'main' };
  };
  const first = await told();
  app.quit();
  app = await open();
  await app.look();
  const again = await told();
  app.quit();
  await fs.rm(dir, { recursive: true, force: true });
  return { truth, market, first, again };
}

// What the evenings leave out: a character that GearScape first sees in the main game, though it came from Hardcore Worlds.
it('a character that moved before GearScape knew it is put right by its player', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'gearscape-evening-'));
  let time = T0;
  await saveRunelite(dir, T0 - MIN, [[ID, NAME]]);
  const app = await openApp({ dir, now: () => time });
  const bought = { slot: 0, state: 'BOUGHT', itemId: WHIP, listedPrice: M, totalQuantity: 1, completedQuantity: 1, spent: M };
  const look = async (offers) => {
    time += 10 * SEC;
    const region = (time / (10 * SEC)) % 2 === 0 ? TOWN : FIELD;
    await writeSnapshot(dir, time, { rsn: NAME, skills: SKILLS, world: ORDINARY, region, offers, bank: [WHIP] });
    await app.look();
  };
  const said = async () => (await app.ask('portfolioItem', { accountId: ID, key: 'abyssal whip' })).history.map((row) => [row.price, row.market]);
  for (let index = 0; index < 4; index += 1) await look([bought]);
  expect(await said()).toEqual([[M, 'main']]);

  expect(await app.ask('marketAnswer', { accountId: ID, market: 'hardcore', when: 'always' })).toEqual({ ok: true });
  expect(await said()).toEqual([[M, 'hardcore']]);
  await look([]);
  await look([]);
  expect(await app.ask('marketGet')).toMatchObject({ ask: 'now', doubt: 'said-hardcore' });
  expect(await app.ask('marketAnswer', { accountId: ID, market: 'main', when: 'moved' })).toEqual({ ok: true });
  await look([]);
  expect(await app.ask('marketGet')).toMatchObject({ market: 'main', ask: null, doubt: null });
  expect(await said()).toEqual([[M, 'hardcore']]);
  app.quit();
  await fs.rm(dir, { recursive: true, force: true });
});

const SEEDS = Array.from({ length: 24 }, (_, index) => index + 1);

describe('a made-up evening between the main game and Hardcore Worlds', () => {
  const sums = { rows: 0, unknown: 0, moved: 0 };

  it.each(SEEDS)('%i: no purchase stands in a market it was not made in', async (seed) => {
    const { truth, market, first, again } = await evening(seed);
    expect(again).toEqual(first);
    expect(first.rows.filter((row) => row.market !== 'unknown' && row.market !== truth.get(row.price))).toEqual([]);
    expect([market, 'unknown']).toContain(first.market);
    // What is of no known market counts nowhere.
    expect(first.rows.filter((row) => row.market === 'unknown' && row.counts > 0)).toEqual([]);
    sums.rows += first.rows.length;
    sums.unknown += first.rows.filter((row) => row.market === 'unknown').length;
    sums.moved += Number(new Set(truth.values()).size === 2);
  }, 60_000);

  // Else the tests above could be green by knowing nothing.
  it('knows the market of most of them', () => {
    expect(sums.moved).toBeGreaterThan(SEEDS.length / 2);
    expect(sums.unknown).toBeLessThan(sums.rows / 2);
  });
});
