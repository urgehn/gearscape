// Item mapping and latest prices from the OSRS Wiki real-time prices API.
// Parsing only: the dataset registry in ./index.js does the fetching.

import { priceOrNull } from '../../shared/prices.js';

export const PRICES_BASE = 'https://prices.runescape.wiki/api/v2/osrs';

// The live mapping has about 4,600 rows. Far fewer means a broken response,
// and the last good copy is worth more than that.
const MIN_MAPPING_ROWS = 3000;

// The live price answer has a price for about 4,000 items. Far fewer means a
// broken answer. Accepted, it would replace the last good prices and every item
// would read "no price".
const MIN_PRICED_ITEMS = 1000;

// Far fewer items trade in one window than have a latest price, so the floor for
// the averaged answers only has to tell a broken answer from a real one.
const MIN_AVERAGED_ITEMS = 100;

// How long ago the five minutes of a /5m answer may have begun. The wiki answers with the last whole
// block, which began five to fifteen minutes ago.
const MAX_5M_BLOCK_AGE_MS = 30 * 60 * 1000;

const numberOrNull = (value) => (typeof value === 'number' && Number.isFinite(value) ? value : null);

// → { [id]: { id, name, icon, members, limit, highalch } }
// Fields the API leaves out (limit and highalch on some items) become null.
export function parseMapping(json) {
  if (!Array.isArray(json)) throw new Error('item mapping: expected an array');

  const byId = {};
  for (const row of json) {
    if (!row || !Number.isInteger(row.id) || typeof row.name !== 'string') continue;
    byId[row.id] = {
      id: row.id,
      name: row.name,
      icon: typeof row.icon === 'string' ? row.icon : null,
      members: typeof row.members === 'boolean' ? row.members : null,
      limit: numberOrNull(row.limit),
      highalch: numberOrNull(row.highalch),
    };
  }

  const count = Object.keys(byId).length;
  if (count < MIN_MAPPING_ROWS) {
    throw new Error(`item mapping: ${count} usable rows, expected at least ${MIN_MAPPING_ROWS}`);
  }
  return byId;
}

// → { [id]: { high, low, highTime, lowTime } }, each price a positive number or
// null, each time (Unix seconds of that side's last trade) a number or null.
// Entries with neither side are left out: no price is not a price of nothing.
// Throws when fewer than 1000 items carry a price, so that the registry keeps
// the last good copy instead.
export function parseLatest(json) {
  const data = json?.data;
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error('latest prices: missing data');
  }

  const byId = {};
  for (const [key, entry] of Object.entries(data)) {
    if (!/^\d+$/.test(key) || !entry || typeof entry !== 'object') continue;
    const high = priceOrNull(entry.high);
    const low = priceOrNull(entry.low);
    if (high === null && low === null) continue;
    byId[Number(key)] = { high, low, highTime: numberOrNull(entry.highTime), lowTime: numberOrNull(entry.lowTime) };
  }

  const count = Object.keys(byId).length;
  if (count < MIN_PRICED_ITEMS) {
    throw new Error(`latest prices: ${count} priced items, expected at least ${MIN_PRICED_ITEMS}`);
  }
  return byId;
}

// The four values /5m, /1h and each /timeseries point share. An average can be a
// fraction, and a volume of 0 is a real count.
function averagedFields(entry) {
  return {
    avgHighPrice: priceOrNull(entry.avgHighPrice),
    avgLowPrice: priceOrNull(entry.avgLowPrice),
    highPriceVolume: numberOrNull(entry.highPriceVolume),
    lowPriceVolume: numberOrNull(entry.lowPriceVolume),
  };
}

function parseAveraged(json, label) {
  const data = json?.data;
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error(`${label}: missing data`);
  }

  const byId = {};
  for (const [key, entry] of Object.entries(data)) {
    if (!/^\d+$/.test(key) || !entry || typeof entry !== 'object') continue;
    const fields = averagedFields(entry);
    if (fields.avgHighPrice === null && fields.avgLowPrice === null) continue;
    byId[Number(key)] = fields;
  }

  const count = Object.keys(byId).length;
  if (count < MIN_AVERAGED_ITEMS) {
    throw new Error(`${label}: ${count} priced items, expected at least ${MIN_AVERAGED_ITEMS}`);
  }
  return byId;
}

// → { [id]: { avgHighPrice, avgLowPrice, highPriceVolume, lowPriceVolume } }
// Items with neither average are left out. Throws on a broken or thin answer, and on one whose block of
// five minutes is long past: those are no current averages, however new the answer.
// now: when the answer was sent, by the clock of the server where it says so.
export function parse5m(json, now = Date.now()) {
  const averages = parseAveraged(json, '5m prices');
  const age = Number.isFinite(json.timestamp) ? now - json.timestamp * 1000 : 0;
  if (age > MAX_5M_BLOCK_AGE_MS) {
    throw new Error(`5m prices: the newest averages began ${Math.round(age / 60000)} minutes ago`);
  }
  return averages;
}

// Same shape and rules as parse5m, but for the age of the block. It is asked for its volumes, so an
// answer without them is a broken one too.
export function parse1h(json) {
  const averages = parseAveraged(json, '1h prices');
  const counted = Object.values(averages).filter((entry) => entry.highPriceVolume !== null && entry.lowPriceVolume !== null).length;
  if (counted < MIN_AVERAGED_ITEMS) {
    throw new Error(`1h prices: ${counted} items with volumes, expected at least ${MIN_AVERAGED_ITEMS}`);
  }
  return averages;
}

// A point must carry all five fields; a price may be null, but not absent.
const POINT_FIELDS = ['timestamp', 'avgHighPrice', 'avgLowPrice', 'highPriceVolume', 'lowPriceVolume'];

const isPoint = (point) => Boolean(point)
  && typeof point === 'object'
  && POINT_FIELDS.every((field) => point[field] !== undefined)
  && Number.isFinite(point.timestamp);

// → { timestep, points: [{ timestamp, avgHighPrice, avgLowPrice, highPriceVolume, lowPriceVolume }] }
// points are oldest first. timestep is the answer's own, in seconds, or null: the
// API may change it without notice, so do not assume the points are that far apart.
// A malformed point is dropped. There is no minimum: a rarely traded item has few
// points or none.
export function parseTimeseries(json) {
  if (!Array.isArray(json?.data)) throw new Error('timeseries: missing data');

  const points = json.data
    .filter(isPoint)
    .map((point) => ({ timestamp: point.timestamp, ...averagedFields(point) }))
    .sort((a, b) => a.timestamp - b.timestamp);
  return { timestep: numberOrNull(json.timestep), points };
}
