// How old the prices of the portfolio are, which the page says wherever a figure comes from them: with the real engines, over a
// copy of the wiki data that an earlier run left on disk.
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createCache } from '../../../src/main/cache.js';
import { createEngines } from '../../../src/main/engines.js';
import { DEFAULT_SETTINGS } from '../../../src/main/settings.js';
import { DATASETS, createDatasets } from '../../../src/main/wiki/index.js';
import { emptyBook } from '../../../src/shared/portfolio/book.js';
import { emptyUse } from '../../../src/shared/portfolio/use.js';
import * as fx from '../../shared/setup/data.js';
import { openGate } from '../market/open.js';

const DAY = 24 * 60 * 60 * 1000;
const NOW = fx.FIXTURE_NOW;
const EARLIER = NOW - 9 * DAY;
const CLAWS = 13652;

let dir;
beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'gearscape-price-age-'));
});
afterEach(async () => {
  await fs.rm(dir, { recursive: true, force: true });
});

// The app started again: what it holds comes from the folder, and nothing can be fetched while `net.offline`.
async function started({ mode = 'main', unlocked = true, without = [] } = {}) {
  const values = { equipment: fx.equipment(), aliases: fx.aliases(), mapping: fx.mapping(), prices: fx.prices() };
  const cache = createCache(dir);
  for (const [name, value] of Object.entries(values)) if (!without.includes(name)) await cache.set(name, value, name === 'prices' ? EARLIER : NOW);
  const net = { offline: true };
  const load = (name) => async () => {
    if (net.offline || values[name] === undefined) throw new Error('offline');
    return values[name];
  };
  const defs = Object.fromEntries(Object.keys(DATASETS).map((name) => [name, { ...DATASETS[name], load: load(name) }]));
  const datasets = createDatasets({ http: {}, cache, now: () => NOW, defs });
  const account = { ...fx.accountWith({ bank: [{ id: CLAWS, qty: 1 }], inventory: [], equipment: [] }), mode };
  const { portfolio } = createEngines({
    gate: openGate({ datasets, pastPrices: { ask: async () => false, held: () => null, state: () => 'failed' } }), store: { get: () => account }, settings: { get: () => DEFAULT_SETTINGS }, tables: fx.tables(), isUnlocked: () => unlocked, emit: () => {}, now: () => NOW,
    portfolioFiles: { book: { get: async () => emptyBook() }, use: { get: async () => emptyUse() } },
  });
  return { net, datasets, view: () => portfolio.view(account.id) };
}

const LEVELS = [['an ironman', { mode: 'ironman' }], ['an account without premium', { unlocked: false }], ['an account with premium', {}]];

describe('when the prices were fetched', () => {
  it.each(LEVELS)('is the day of the copy an earlier run left, for %s', async (_who, over) => {
    const { net, datasets, view } = await started(over);
    const { bank, totals } = await view();
    expect(bank.pricesAt).toBe(EARLIER);
    // They are what the worth is made of.
    expect(totals.value).toBeGreaterThan(0);

    net.offline = false;
    await datasets.refresh('prices');
    expect((await view()).bank.pricesAt).toBe(NOW);
  });

  it.each(LEVELS)('is not known where there never were any, for %s', async (_who, over) => {
    const { view } = await started({ ...over, without: ['prices'] });
    expect((await view()).bank).toMatchObject({ pricesAt: null });
  });
});
