// Two sets of prices nobody could mistake for anything else: every figure in them is an odd one, that no number of the game's
// own data and nothing the player typed is equal to (channels.test.js looks for each of them where there are no prices). So
// a figure of these in an answer says that the answer was made with prices. Between the two sets every figure is another
// one, so an answer that differs between them says the same.
//
// The second set stands on its head: what is dear in the first is cheap in the second, another guide pays best, and other items
// are worth buying and selling. So an answer differs too where it shows no figure, but an order or a choice made with prices.

import { readFileSync } from 'node:fs';
import { FIXTURE_NOW } from '../../shared/setup/data.js';

const MINUTE_MS = 60 * 1000;

// high, low, beforeHigh, beforeLow: [of the first item, more for each number of the id]. The first is item 0, and in the second
// set the item with the highest id, from which it goes down.
// worth: the items that are worth buying and selling again. margin: how much lower these sell than the others. With the narrow
// margin of the others the tax would eat every profit, and there would be no trade to list, to show or to tell of.
// rate: [of the first guide, more for each after it]. The second set begins with the last guide.
// fetchedAt: when it all came, five minutes apart. lastStep: how many seconds before that the last step of a history is, not the
// same in both, since the steps are five minutes apart too.
// volumes: of the averages of five minutes, of an hour, of a step of a history and of the hours of 30 days ago, each of the high
// side and of the low one.
const SETS = {
  first: {
    high: [1_000_003, 17], low: [999_983, 17], rate: [7_000_001, 1_009],
    worth: [385, 2434, 7946], margin: 90_002, // Shark, Prayer potion(4), Monkfish
    beforeHigh: [700_027, 11], beforeLow: [699_989, 11],
    fetchedAt: FIXTURE_NOW - 8 * MINUTE_MS - 23_457, lastStep: 13,
    volumes: { '5m': [51_061, 49_103], '1h': [610_007, 590_021], step: [52_009, 50_047], past: [430_007, 410_029] },
  },
  second: {
    high: [3_000_017, 29], low: [2_999_999, 29], rate: [11_000_003, 2_003],
    worth: [565, 6685, 13441], margin: 270_018, // Blood rune, Saradomin brew(4), Anglerfish
    beforeHigh: [2_100_043, 19], beforeLow: [2_099_989, 19],
    fetchedAt: FIXTURE_NOW - 3 * MINUTE_MS - 23_457, lastStep: 58,
    volumes: { '5m': [61_051, 59_107], '1h': [730_003, 710_021], step: [62_011, 60_041], past: [530_017, 510_031] },
  },
};

// How far back a history goes and how far its points are apart, in seconds.
const HOUR = 60 * 60;
const LOOKBACKS = {
  '6h': [6 * HOUR, 300], '24h': [24 * HOUR, 300], '7d': [7 * 24 * HOUR, HOUR], '30d': [30 * 24 * HOUR, 6 * HOUR],
  '6m': [182 * 24 * HOUR, 24 * HOUR], '1y': [365 * 24 * HOUR, 24 * HOUR],
};

const bossKeys = JSON.parse(readFileSync(new URL('../../../src/shared/data/boss-keys.json', import.meta.url), 'utf8'));
const GUIDES = [...new Set(bossKeys.rows.flatMap(({ moneyMaking }) => moneyMaking))];

// ids: of the items that have a price. → what the datasets of that name hold, each as the app keeps it, with fetchedAt, when
// all of them came; and what the wiki answers when it is asked for more: series(id, lookback), the history of one item, and
// past, any hour of 30 days ago.
export function oddPrices(which, ids) {
  const lastId = Math.max(...ids.map(Number));
  const { high, low, worth, margin, rate, beforeHigh, beforeLow, fetchedAt, lastStep, volumes } = SETS[which];
  const [placeOf, guides] = which === 'first' ? [(id) => id, GUIDES] : [(id) => lastId - id, [...GUIDES].reverse()];
  const at = ([first, more], place) => first + more * place;
  const highOf = (id) => at(high, placeOf(id));
  const lowOf = (id) => at(low, placeOf(id)) - (worth.includes(id) ? margin : 0);
  const seconds = Math.floor(fetchedAt / 1000);
  const forEach = (make) => Object.fromEntries(ids.map((id) => [id, make(Number(id))]));
  const averages = (avgHighPrice, avgLowPrice, [highPriceVolume, lowPriceVolume]) => ({ avgHighPrice, avgLowPrice, highPriceVolume, lowPriceVolume });

  return {
    fetchedAt,
    prices: forEach((id) => ({ high: highOf(id), low: lowOf(id), highTime: seconds - 31, lowTime: seconds - 47 })),
    'prices-5m': forEach((id) => averages(highOf(id), lowOf(id), volumes['5m'])),
    'prices-1h': forEach((id) => averages(highOf(id), lowOf(id), volumes['1h'])),
    'money-making': Object.fromEntries(guides.map((page, n) => [page, at(rate, n)])),
    // The price of now, all the way back.
    series(id, lookback) {
      const [length, step] = LOOKBACKS[lookback];
      const sides = averages(highOf(Number(id)), lowOf(Number(id)), volumes.step);
      const data = Array.from({ length: length / step }, (_, back) => ({ timestamp: seconds - lastStep - back * step, ...sides }));
      return { data: data.reverse() };
    },
    past: { data: forEach((id) => averages(at(beforeHigh, placeOf(id)), at(beforeLow, placeOf(id)), volumes.past)) },
  };
}

// → every number in `value`, those in its texts too, with or without their commas.
export function numbersIn(value) {
  const found = [];
  const inText = (text) => (text.match(/\d{1,3}(?:,\d{3})+(?!\d)|\d+/g) ?? []).map((digits) => Number(digits.replaceAll(',', '')));
  const walk = (part) => {
    if (typeof part === 'number') found.push(part);
    else if (typeof part === 'string') found.push(...inText(part));
    else if (part !== null && typeof part === 'object') Object.values(part).forEach(walk);
  };
  walk(value);
  return found;
}

// → Set of every number in a set of prices, the times too, both in seconds as the wiki writes them and in milliseconds, and
// what the app makes of the two sides of a price: the middle between them.
export function figuresOf(set) {
  const { series, ...tables } = set;
  const figures = new Set(numbersIn(Object.values(tables)));
  for (const { high, low } of Object.values(set.prices)) figures.add((high + low) / 2);
  for (const { avgHighPrice, avgLowPrice } of Object.values(set.past.data)) figures.add((avgHighPrice + avgLowPrice) / 2);
  const times = Object.values(set.prices).slice(0, 1).flatMap(({ highTime, lowTime }) => [highTime, lowTime]);
  for (const lookback of Object.keys(LOOKBACKS)) {
    const { data } = series(Object.keys(set.prices)[0], lookback);
    for (const figure of numbersIn(data)) figures.add(figure);
    times.push(...data.map(({ timestamp }) => timestamp));
  }
  for (const time of times) figures.add(time * 1000);
  return figures;
}
