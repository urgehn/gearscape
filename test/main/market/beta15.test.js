// A character of the main game is answered as in version 2.4.2-beta.15, on every page. See beta15.js.
import { readFileSync, writeFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import * as engines from '../../../src/main/engines.js';
import { NOW, RECOMMENDED, answersOf, hasNewField } from './beta15.js';

const FILE = new URL('./beta15.json', import.meta.url);
const isRecording = process.env.GEARSCAPE_RECORD_BETA15 === '1';
const isRenewing = process.env.GEARSCAPE_RECORD_BETA15 === 'recommended';
// Where a held item of Zamorak is put on against his followers (src/shared/setup/aggression.js), which the version before did not do.
const PROTECTED = 'an ironman without the Wilderness rule: setup boss:kril-tsutsaroth';
// Bank leaves an item to My Trades while it stands for sale in the Grand Exchange, and no more because a trade was written down by hand.
const LEFT_ALONE = ['Bank: premium view', 'Bank: premium item 4151'];

// Of the version before there is no gate, and its engines are handed the sources themselves.
async function builder() {
  if (isRecording) return (given) => engines.createEngines(given);
  const [{ openGate }, { playsIn }] = await Promise.all([import('./open.js'), import('../trading/world.js')]);
  const file = playsIn(['main']);
  return ({ datasets, timeseries, pastPrices, ...given }) =>
    engines.createEngines({ ...given, gate: openGate({ datasets, timeseries, ...(pastPrices ? { pastPrices } : {}) }), marketFile: () => file });
}

describe('a character of the main game', () => {
  let found;

  beforeAll(async () => {
    vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
    found = await answersOf(await builder());
  }, 120_000);

  afterAll(() => {
    vi.useRealTimers();
  });

  it.runIf(isRecording)('is recorded', () => {
    expect(Object.keys(found.answers).filter((name) => hasNewField(found.answers[name]))).toEqual([]);
    writeFileSync(FILE, `${JSON.stringify(found.names, null, 2)}\n`);
  });

  it.runIf(isRenewing)('has what it recommends recorded again', () => {
    const before = JSON.parse(readFileSync(FILE, 'utf8'));
    writeFileSync(FILE, `${JSON.stringify(Object.fromEntries(Object.keys(before).map((name) => [name, RECOMMENDED.test(name) ? found.names[name] : before[name]])), null, 2)}\n`);
  });

  it('is recommended trades, so that their names say something', () => {
    const { best } = found.answers['GE Trading: view'];
    // The first two were bought within the last week.
    expect(best).toMatchObject({ state: 'ready', best: { id: 3 } });
    expect(best.alternatives.length).toBeGreaterThan(5);
  });

  it.skipIf(isRecording)('has the answers of 2.4.2-beta.15 on every page', () => {
    const before = JSON.parse(readFileSync(FILE, 'utf8'));
    expect(Object.keys(found.names)).toEqual(Object.keys(before));
    expect(Object.keys(before).filter((name) => found.names[name] !== before[name])).toEqual([PROTECTED, ...LEFT_ALONE]);
    expect(found.answers[LEFT_ALONE[1]].advice.state).not.toBe('trade');
    const { result } = found.answers[PROTECTED];
    expect(result.protection).toMatchObject([{ god: 'Zamorak', swap: { slot: 'legs', name: 'Zamorak monk bottom', instead: "Monk's robe", loss: 0 } }]);
    expect(Object.keys(result.slots).filter((slot) => result.slots[slot].reason?.params?.against === 'the followers of Zamorak around the boss')).toEqual(['legs']);
  });
});
