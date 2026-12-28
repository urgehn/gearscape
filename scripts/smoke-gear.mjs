// The gear of the seeded smoke profile (scripts/smoke-profile.mjs), for the Bank page: what the account "Test Main"
// paid for it, on which days it was used, what its game shows right now, and what it was worth before. Each piece has a
// part of its own, so that the page has something to say of every kind; a seeded run holds it to that (SMOKE_GEAR and
// portfolioProblems() of src/main/smoke.js). All of it is invented, the older prices too: no real price of the past is here.
//
// The records are written by the app's own stores and the rules they follow, so every file has the shape the app itself
// would have left. The snapshot alone is written by hand, as the RuneLite plugin "Account Data Exporter" writes one.

import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createMarketStore } from '../src/main/market/store.js';
import { createPortfolioFiles } from '../src/main/portfolio/files.js';
import { SMOKE_SAVED_SETUP } from '../src/main/smoke.js';
import { defaultRuneliteDir, exporterDirs } from '../src/main/sync/runeliteDir.js';
import { createTrades } from '../src/main/trades.js';
import { buildItemIndex } from '../src/shared/items/index.js';
import { answer } from '../src/shared/market/settle.js';
import { addEntry, seeOffers, setMark } from '../src/shared/portfolio/book.js';
import { addDays, dayOf, timeOfDay } from '../src/shared/portfolio/days.js';
import { observe, setSave } from '../src/shared/portfolio/use.js';
import { addFill, closeTrade, startTrade } from '../src/shared/trading/ledger.js';

const WHIP = 4151;
const FURY = 6585;
const BERSERKER_RING = 6737;
const ARCHERS_RING = 6733;
const GREATAXE = 4718; // Dharok's: worn in the first days alone, and nobody wrote down what it cost
const ROBETOP = 4712; // Ahrim's
const ROBESKIRT = 4714;
const TRIDENT = 11905;
const GUTHANS_HELM = 4724; // bought in the snapshot, and not in the bank yet
const BANDOS_GODSWORD = 11804; // bought and sold again

// Beside the whip, the fury and the ring: Dragon boots, a Fighter torso, Barrows gloves, a Fire cape and a Dragon defender.
const WORN = [WHIP, FURY, BERSERKER_RING, 11840, 10551, 7462, 6570, 12954];
// A Toxic blowpipe, four Prayer potions and ten Sharks, each in a slot of its own.
const CARRIED = [12926, ...Array(4).fill(2434), ...Array(10).fill(385)];

// GearScape watched the account for this long, with a fight on every second day.
const WATCHED_DAYS = 40;
// As long as this ago the greataxe was worn in place of the whip.
const GREATAXE_DAYS = 35;
// Older than the last 30 days.
const RING_BOUGHT_DAYS = 33;

const DAY_SECONDS = 24 * 60 * 60;
// The items with a price history: those above, and the Toxic blowpipe by the id it is traded as.
const CHARTED = [WHIP, FURY, BERSERKER_RING, ARCHERS_RING, GREATAXE, ROBETOP, ROBESKIRT, TRIDENT, GUTHANS_HELM, BANDOS_GODSWORD, 12924];

const idsOf = (items) => items.map(({ id }) => id);
const totalOf = (skills) => Object.values(skills).reduce((sum, xp) => sum + xp, 0);
// → [{ id, qty }] of `bank` that are left there while one of each of `out` is worn or carried.
const leftIn = (bank, out) => bank.map(({ id, qty }) => ({ id, qty: qty - out.filter((other) => other === id).length })).filter(({ qty }) => qty > 0);

// today: the day of the run. → the content of the book (shared/portfolio/book.js)
function recorded(book, { now, newId, today, isGear }) {
  const daysAgo = (count) => addDays(today, -count);
  const typed = [
    { side: 'buy', itemId: FURY, price: 2_400_000, day: daysAgo(60) }, // worth more now
    { side: 'buy', itemId: ARCHERS_RING, price: 3_100_000, day: daysAgo(50) }, // worth less
    { side: 'buy', itemId: WHIP, price: 1_650_000, day: null },
    { side: 'buy', itemId: BANDOS_GODSWORD, price: 17_200_000, day: daysAgo(70) },
    { side: 'sell', itemId: BANDOS_GODSWORD, price: 18_400_000, day: daysAgo(20) },
  ];
  let next = typed.reduce((all, entry) => addEntry(all, { ...entry, quantity: 1 }, { now, id: newId() }).book, book);

  // An offer that was watched from its start to the empty slot it left.
  const at = timeOfDay(daysAgo(WATCHED_DAYS), 'noon');
  const asked = { slot: 2, side: 'buy', itemId: ROBETOP, listed: 1_300_000, total: 1, done: 0, spent: 0, state: 'running' };
  const bought = { ...asked, done: 1, spent: 1_284_500, state: 'finished' };
  const help = { loginBefore: false, isGear, newId };
  next = seeOffers(next, { at, offers: [bought] }, { ...help, before: [asked] });
  next = seeOffers(next, { at: at + 60_000, offers: [] }, { ...help, before: [] });

  next = setMark(next, ROBESKIRT, { keep: true }).book;
  return setMark(next, TRIDENT, { cost: 'drop' }).book;
}

// bank: [{ id, qty }], all the account has. skills: { [skill]: experience }. → the days of use (shared/portfolio/use.js)
function used(use, { bank, skills, today, isGear }) {
  let next = use;
  for (let ago = WATCHED_DAYS; ago >= 1; ago -= 1) {
    const day = addDays(today, -ago);
    const worn = ago > GREATAXE_DAYS ? [GREATAXE, ...WORN.filter((id) => id !== WHIP)] : WORN;
    const inBank = idsOf(leftIn(bank, [...worn, ...CARRIED]));
    next = observe(next, { day, worn, carried: CARRIED, fighting: ago % 2 === 0, held: idsOf(bank), inBank, bankDay: day }, { isGear });
  }
  // Whose save it is, as the app would have noted it on the day before.
  return setSave(next, { xp: totalOf(skills), day: addDays(today, -1), skills, other: null, otherDay: null });
}

// A trade of My Trades whose item was kept.
function traded(ledger, { newId, today }) {
  const now = timeOfDay(addDays(today, -RING_BOUGHT_DAYS), 'noon');
  const started = startTrade(ledger, { itemId: BERSERKER_RING, name: 'Berserker ring', icon: null, exempt: false, plan: null }, { now, id: newId() });
  const bought = addFill(started.ledger, started.trade.id, 'buy', { quantity: 1, price: 3_400_000 }, { now, id: newId() });
  return closeTrade(bought.ledger, started.trade.id, { now });
}

// What the plugin writes of the account at `now`: the items of `bank`, those worn and carried taken out of it, an offer
// that is through, and a saved setup. Skills, quests, tasks and achievements are left out, so those of the account stay.
function snapshotOf({ rsn, bank, xp, now }) {
  const container = (items) => ({ loaded: true, fromCache: false, lastSeenTimestamp: now, items: items.map((item, slot) => ({ slot, ...item })) });
  const single = (id) => ({ id, quantity: 1 });
  return {
    schemaVersion: '1.3.0',
    rsn,
    timestamp: now,
    gameState: 'LOGGED_IN',
    accountTypeName: 'normal',
    world: 302,
    totalXp: xp,
    bank: container(leftIn(bank, [...WORN, ...CARRIED]).map(({ id, qty }) => ({ id, quantity: qty }))),
    inventory: container(CARRIED.map(single)),
    equipment: container(WORN.map(single)),
    grandExchange: {
      loaded: true,
      activeCount: 1,
      offers: [{ slot: 0, state: 'BOUGHT', itemId: GUTHANS_HELM, listedPrice: 245_000, totalQuantity: 1, completedQuantity: 1, spent: 238_500 }],
    },
    combat: { inCombat: false, target: null },
    inventorySetups: { available: true, setups: [{ name: SMOKE_SAVED_SETUP, inventory: CARRIED.map(single), equipment: WORN.map(single), additionalItemIds: [] }] },
  };
}

// Every item moved by a part of its own, from a fifth down to a fifth up.
const moved = (id, price) => Math.max(1, Math.round((price * (80 + (id % 41))) / 100));

// prices: { [id]: { high, low } }. → an hour of 30 days ago. Every hour that is asked for gets this one, so it does not
// say which it is of: the app takes no prices of another hour than it asked for.
const pastHour = (prices) => ({
  data: Object.fromEntries(Object.entries(prices).filter(([, { high, low }]) => high > 0 && low > 0).map(([id, { high, low }]) => [
    id, { avgHighPrice: moved(Number(id), high), avgLowPrice: moved(Number(id), low), highPriceVolume: 20, lowPriceVolume: 20 },
  ])),
});

// A year of days that swings around the price of now, up to `seconds`.
function yearOf(id, { high, low }, seconds) {
  const swing = (day) => 1 + 0.12 * Math.sin((day + id) / 30) * ((364 - day) / 364);
  return {
    data: Array.from({ length: 365 }, (_, day) => ({
      timestamp: seconds - (364 - day) * DAY_SECONDS,
      avgHighPrice: Math.round(high * swing(day)), avgLowPrice: Math.round(low * swing(day)), highPriceVolume: 60, lowPriceVolume: 60,
    })),
  };
}

const skillsOf = ({ sections }) => Object.fromEntries(Object.entries(sections.skills.value).map(([name, { xp }]) => [name, xp]));

// Writes what was paid for the gear of `account` and the days it was used into the profile `dir`: a file in portfolio/ and one
// in gear-use/. account: as the account store has it. equipment, aliases: the values of those datasets.
export async function writeRecords(dir, { account, equipment, aliases, now }) {
  const index = buildItemIndex(equipment, aliases);
  const isGear = (id) => index.familyOf(id) !== null;
  const today = dayOf(now);
  const files = createPortfolioFiles({ dir });
  await files.book.change(account, (book, { newId }) => ({ book: recorded(book, { now, newId, today, isGear }) }));
  await files.use.change(account, (use) => ({ use: used(use, { bank: account.sections.bank.value.items, skills: skillsOf(account), today, isGear }) }));
}

// Writes into market/ of the profile `dir` that `account` has always played in `market`, as if its player had said so.
export async function writeMarket(dir, account, now, market = 'main') {
  const markets = createMarketStore({ dir, now: () => now });
  await markets.load([account]);
  const { isSaved } = await markets.change(account, (file, { newId }) => answer(file, { market, when: 'always' }, { now, newId }).file);
  markets.close();
  if (!isSaved) throw new Error('the market file of the profile could not be written');
}

// Writes the gear of `account` into the profile `dir`: those records, its trades in trades/, where it plays in market/, the snapshot under .runelite/, where a smoke run looks for RuneLite, and
// answers/1h-past.json with the histories answers/timeseries-<id>.json of CHARTED (smokeAnswerFile). A history that is
// there already stays.
// equipment, aliases, prices: the values of those datasets. market: where it plays.
export async function writeGear(dir, { account, equipment, aliases, prices, now, market }) {
  await writeRecords(dir, { account, equipment, aliases, now });
  await writeMarket(dir, account, now, market);
  await createTrades({ dir: path.join(dir, 'trades') }).change(account, (ledger, { newId }) => ({ ledger: traded(ledger, { newId, today: dayOf(now) }).ledger }));

  const [runelite] = exporterDirs(defaultRuneliteDir(dir));
  await mkdir(runelite, { recursive: true });
  await writeFile(path.join(runelite, `${account.rsn}.json`), JSON.stringify(snapshotOf({ rsn: account.rsn, bank: account.sections.bank.value.items, xp: totalOf(skillsOf(account)), now })));

  await mkdir(path.join(dir, 'answers'), { recursive: true });
  await writeFile(path.join(dir, 'answers', '1h-past.json'), JSON.stringify(pastHour(prices)));
  for (const id of CHARTED) {
    await writeFile(path.join(dir, 'answers', `timeseries-${id}.json`), JSON.stringify(yearOf(id, prices[id], Math.floor(now / 1000))), { flag: 'wx' }).catch((error) => {
      if (error.code !== 'EEXIST') throw error;
    });
  }
}
