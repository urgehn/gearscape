import { describe, expect, it } from 'vitest';
import { HARDCORE_OPENED, MARKETS, isMarket } from '../../../src/shared/market/markets.js';

describe('the markets', () => {
  it('are the main game, Hardcore Worlds, and not known', () => {
    expect(MARKETS).toEqual(['main', 'hardcore', 'unknown']);
    expect(Object.isFrozen(MARKETS)).toBe(true);
  });

  it('knows a market from anything else, and another mode is none', () => {
    for (const market of MARKETS) expect(isMarket(market)).toBe(true);
    for (const other of ['other', 'Main', '', null, undefined, 0, ['main']]) expect(isMarket(other)).toBe(false);
  });

  it('has Hardcore Worlds open on 4 November 2026 at 11:00 UTC', () => {
    expect(new Date(HARDCORE_OPENED).toISOString()).toBe('2026-11-04T11:00:00.000Z');
  });
});

describe('the line for what is surely from before the opening', () => {
  it('lies a day before it', async () => {
    const { HARDCORE_OPENED, SURELY_BEFORE } = await import('../../../src/shared/market/markets.js');
    expect(SURELY_BEFORE).toBe(Date.UTC(2026, 10, 3, 11));
    expect(HARDCORE_OPENED - SURELY_BEFORE).toBe(24 * 60 * 60_000);
  });
});
