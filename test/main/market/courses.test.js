// The courses of courses.js, played through the whole app: from the files of RuneLite, or the buttons of the page, to what the
// page answers. The market of each record is read from its history, and which of them count from what the gear cost.
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { dayOf } from '../../../src/shared/portfolio/days.js';
import { FIELD, HARDCORE, ORDINARY, TOWN, openApp, saveRunelite, writeSnapshot } from '../app.js';
import { COURSES } from './courses.js';

const SEC = 1000;
const DAY = 86_400 * SEC;
const T0 = Date.UTC(2026, 11, 28, 12);
const [ID, NAME, WHIP] = ['4821190337705318402', 'Test Main', 4151];
const SKILLS = { Attack: 40_000_000, Magic: 20_000_000 };
const WORLDS = { main: ORDINARY, hardcore: HARDCORE };
// Each letter has a price of its own, and no two sums of them are alike.
const priceOf = (letter) => 1_000_000 * 2 ** (letter.charCodeAt(0) - 97);
const letterOf = (price) => String.fromCharCode(97 + Math.log2(price / 1_000_000));
const sumOf = (letters) => [...letters].reduce((sum, letter) => sum + priceOf(letter), 0);

let dir;
let app;
let time; // what it really is
let off; // by how much the clock of the computer is wrong

const open = async () => {
  app = await openApp({ dir, now: () => time + off, isWrong: () => off !== 0 });
};

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'gearscape-courses-'));
  [time, off] = [T0, 0];
  await saveRunelite(dir, T0 - 60 * SEC, [[ID, NAME]]);
  await open();
});
afterEach(async () => {
  app.quit();
  await fs.rm(dir, { recursive: true, force: true });
});

const offerOf = (letter, done, total) => ({
  slot: letter.charCodeAt(0) % 8, state: done === total ? 'BOUGHT' : 'BUYING', itemId: WHIP, listedPrice: priceOf(letter), totalQuantity: total, completedQuantity: done, spent: done * priceOf(letter),
});

// by: 'seen' or 'player', as courses.js has them.
async function play({ steps }, by) {
  let whips = 0; // bought so far, all of them in the bank
  const bought = new Map(); // letter → how many of an offer that stands
  const ask = async (name, asked) => {
    const answer = await app.ask(name, { accountId: ID, ...asked });
    expect(answer, `${name} ${JSON.stringify(asked)}`).toEqual({ ok: true });
  };
  const page = () => app.ask('portfolioItem', { accountId: ID, key: 'abyssal whip' });

  async function shows({ world, region, offers = [] }) {
    await writeSnapshot(dir, time + off, { rsn: NAME, skills: SKILLS, world, region, offers, bank: Array(whips).fill(WHIP) });
    await app.look();
  }

  // One look where the one before was of the same stay, else three, ten seconds apart, the last at the time of the step: what
  // stands in the slots right after a login is no sign that it began there.
  let last = { world: null, at: 0, region: null };
  async function sees({ walks, sits, buys, stands }) {
    const world = WORLDS[walks ?? sits];
    const isWalking = walks !== undefined && by === 'seen';
    const [at, isStaying] = [time, world === last.world && time - last.at <= 150 * SEC];
    const standing = (count) => (stands === undefined || count === 0 ? [] : [offerOf(stands[0], count, 2)]);
    const elsewhere = last.region === FIELD ? TOWN : FIELD;
    if (!isStaying) {
      for (const before of [20 * SEC, 10 * SEC]) {
        time = at - before;
        await shows({ world, region: TOWN, offers: standing(bought.get(stands?.[0]) ?? 0) });
      }
      time = at;
    }
    const region = !isWalking ? TOWN : isStaying ? elsewhere : FIELD;
    await shows({ world, region, offers: [...(buys === undefined ? [] : [offerOf(buys, 1, 1)]), ...standing(stands?.[1])] });
    last = { world, at, region };
    if (buys !== undefined) whips += 1;
    if (stands !== undefined) {
      whips += stands[1] - (bought.get(stands[0]) ?? 0);
      bought.set(...stands);
    }
  }

  async function restart(isLost) {
    app.quit();
    if (isLost) {
      const folder = path.join(dir, 'market');
      for (const name of await fs.readdir(folder)) await fs.writeFile(path.join(folder, name), '{ torn');
    }
    await open();
    await app.look();
    last = { ...last, world: null };
  }

  // Each letter with the market of its record, two where an offer was cut in two. A row that counts names none.
  async function records() {
    const found = new Map();
    for (const { price, listed, market = 'main' } of (await page()).history) {
      const letter = letterOf(listed ?? price);
      found.set(letter, [...new Set([...(found.get(letter) ?? []), market])]);
    }
    return Object.fromEntries([...found].map(([letter, markets]) => [letter, markets.toSorted().reverse().join(' and ')]));
  }

  async function holds({ now, records: wanted, paid }, where) {
    expect({ now: (await app.ask('marketGet')).market, records: await records() }, where).toEqual({ now, records: wanted });
    const [{ cost }, { noPrices }] = [await page(), await app.ask('portfolioGet')];
    if (paid === null) expect([noPrices?.market, cost], where).toEqual([now, null]);
    else expect([noPrices, cost.total], where).toEqual([null, sumOf(paid)]);
  }

  for (const [index, step] of steps(by).entries()) {
    const where = `step ${index}: ${JSON.stringify(step)}`;
    if (step.at !== undefined) time = T0 + step.at * SEC;
    if (step.walks !== undefined || step.sits !== undefined) await sees(step);
    if (step.says !== undefined) await ask('marketAnswer', step.says);
    if (step.types !== undefined) {
      const [letter, day] = step.types;
      await ask('portfolioRecord', { side: 'buy', itemId: WHIP, quantity: 1, price: priceOf(letter), day: day === null ? null : dayOf(T0 + day * DAY) });
      whips += 1;
    }
    if (step.ofRecord !== undefined) {
      const [letter, market] = step.ofRecord;
      const { id } = (await page()).history.find(({ price, listed }) => letterOf(listed ?? price) === letter);
      await ask('marketRecord', { recordId: id, market });
    }
    if (step.undoes === false) expect((await app.ask('marketGet')).canUndo, where).toBeNull();
    if (step.undoes) await ask('marketUndo', { eventId: (await app.ask('marketGet')).canUndo });
    if (step.restarts || step.loses) await restart(step.loses === true);
    if (step.wrong !== undefined) off = step.wrong * SEC;
    if (step.holds !== undefined) {
      await holds(step.holds, where);
      // What a start reads from the files is what was there before it.
      const stamp = app.markets.stampOf(ID);
      await restart(false);
      expect(app.markets.stampOf(ID), where).toBe(stamp);
      await holds(step.holds, `after a start, ${where}`);
    }
  }
}

describe.each(COURSES)('$name', (course) => {
  it.each(['seen', 'player'])('has every record in the market it is of, and counts those of the main game alone: %s', async (by) => {
    await play(course, by);
  });
});

describe('the courses', () => {
  it('each have records of both markets, but for the two that are always in one', () => {
    for (const { name, steps } of COURSES) {
      for (const by of ['seen', 'player']) {
        const markets = steps(by).flatMap(({ holds }) => Object.values(holds?.records ?? {})).flatMap((market) => market.split(' and '));
        const wanted = { 'always the main game': ['main'], 'always Hardcore Worlds': ['hardcore'] }[name] ?? ['hardcore', 'main'];
        expect([name, [...new Set(markets)].filter((market) => market !== 'unknown').toSorted()]).toEqual([name, wanted]);
      }
    }
  });
});
