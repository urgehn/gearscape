// The user of the update check: the profile the old version finds, what is changed in it through
// the old version, and what the new version must still hold of it.
import { cpSync, mkdirSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { createSettings } from '../../src/main/settings.js';
import { createAccountStore } from '../../src/main/sync/accountStore.js';
import { createTrades } from '../../src/main/trades.js';
import { addFill, startTrade } from '../../src/shared/trading/ledger.js';
import { buildSmokeProfile, testAccount } from '../smoke-profile.mjs';
import { GEAR_FOLDERS } from './gear.mjs';

// A player name has at most twelve characters, so no player can have one of these: the app asks
// the hiscores about them as about anybody, and no real player's data can end up in the profile.
const NAMES = Object.freeze({ main: 'Test Main (fixture)', alt: 'Test Alt (fixture)' });

// Two items with everything an entry of the watchlist can hold, and one with nothing but the item.
const WATCHED = Object.freeze([
  [4151, { note: 'Buy below the target', targetBuy: 1200000, targetSell: 1350000 }],
  [11802, { targetSell: 15000000 }],
  [385, {}],
]);

// One finished trade, sold in two goes, and one that still holds what was bought.
const TRADED = Object.freeze([
  { item: { itemId: 4151, name: 'Abyssal whip' }, plan: { buy: 1200000, sell: 1350000, quantity: 3 }, fills: [['buy', 3, 1199000], ['sell', 1, 1350000], ['sell', 2, 1349000]] },
  { item: { itemId: 385, name: 'Shark' }, plan: null, fills: [['buy', 5000, 640]] },
]);

const isPlainObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

// Writes the profile into `profile`: two accounts, the first selected, with a watchlist and trades,
// the settings, and the wiki data of the smoke profile as the app keeps it on the disk. It has no purchases and no days
// of use, as the versions before 2.4.2-beta.13 left it (gear.mjs). smokeProfile:
// where the smoke profile itself is written, whole, for the packaged smoke run; the answers it
// holds for a network stub have no place in the profile of an app that is online.
// → { accountIds, watchlist, trades }
export async function seedProfile({ profile, smokeProfile, updateChannel }) {
  await buildSmokeProfile(smokeProfile);
  mkdirSync(profile, { recursive: true });
  cpSync(path.join(smokeProfile, 'wiki-cache'), path.join(profile, 'wiki-cache'), { recursive: true });

  const now = Date.now();
  const store = createAccountStore(path.join(profile, 'accounts'));
  const add = async (rsn, bank, options) => (await store.apply({ ...testAccount(bank, now, options), rsn })).account.id;
  const accountIds = [await add(NAMES.main, 'skiller', { progress: 'full' }), await add(NAMES.alt, 'mid')];
  for (const [itemId, details] of WATCHED) await store.setTradeWatch(accountIds[0], itemId, details);

  const trades = createTrades({ dir: path.join(profile, 'trades') });
  const recorded = (fn) => trades.change(store.get(accountIds[0]), (ledger, { now: at, newId }) => fn(ledger, { now: at, id: newId() }));
  for (const { item, plan, fills } of TRADED) {
    const { trade } = await recorded((ledger, stamp) => startTrade(ledger, { ...item, icon: null, exempt: false, plan }, stamp));
    for (const [side, quantity, price] of fills) await recorded((ledger, stamp) => addFill(ledger, trade.id, side, { quantity, price }, stamp));
  }

  await createSettings(path.join(profile, 'settings.json')).set({ selectedAccountId: accountIds[0], updateChannel });
  return { accountIds, watchlist: store.get(accountIds[0]).manual.trading.watchlist, trades: (await trades.get(store.get(accountIds[0]))).trades };
}

const SETTINGS = Object.freeze({
  setupMode: 'recommended', bossSort: 'tier', completionSound: false, liveGear: false, slayerAutoOpen: false, assumePotions: false,
  wildernessKept: 1, wildernessLimit: 50000, wildernessRiskOff: ['boss:vetion'], favoriteBosses: ['vorkath', 'zulrah'],
});
const TRADING = Object.freeze({ budget: 25000000, minProfit: 1000, minRoi: 2, minVolume: 100, maxPerItem: 5000000, style: 'high-volume', riskTolerance: 'low' });
const BOUGHT = Object.freeze({ side: 'buy', itemId: 4151, quantity: 2, price: 1650000, day: '2026-11-02' });
const ADVICE = Object.freeze({ style: 'ranged', social: 'solo', length: 'short', avoidWilderness: true, rewards: ['gp', 'pet'] });

// What the old version is asked to store, through the calls its own page makes (src/preload.js).
// calls: [the call under window.gearscape, its arguments]; a call for an account gets its id
// behind them, one for its purchases among what it hands over (askedArguments). expected: what must then be on the
// disk, in settings.json, in the manual part of the file of the account or in its file in portfolio/. needs: the part of
// window.gearscape that came with what is changed; a version without it is not asked. What only the new version
// knows, that one is asked for after the update.
export const CHANGES = Object.freeze([
  { id: 'settings', in: 'settings', calls: [['settings.set', [SETTINGS]]], expected: SETTINGS },
  { id: 'the preferences of GE Trading', needs: 'geTrading', in: 'settings', calls: [['settings.set', [{ tradingPrefs: TRADING }]]], expected: { tradingPrefs: TRADING } },
  {
    id: 'what the player has',
    in: 'account',
    calls: [
      ['account.setManual', [{ owned: [4151, 11802], unusable: [4587] }]],
      ['account.setUnlock', ['travel:fairy rings', true]],
      ['account.setQuest', ["Cook's Assistant", 'FINISHED']],
    ],
    expected: { owned: [4151, 11802], unusable: [4587], unlocks: { 'travel:fairy rings': true }, quests: { "Cook's Assistant": 'FINISHED' } },
  },
  { id: 'the focus', in: 'account', calls: [['account.setFocus', [{ kind: 'boss', key: 'vorkath' }]]], expected: { focus: { v: 1, target: { kind: 'boss', key: 'vorkath' } } } },
  {
    id: 'the advisor',
    in: 'account',
    calls: [
      ['playstyle.setPreferences', [ADVICE]],
      ['playstyle.decide', ['zulrah', 'reject', 'grind']],
      ['playstyle.decide', ['cerberus', 'postpone', null]],
      ['playstyle.setDoing', ['vorkath', true]],
      ['playstyle.setFavourites', [['vorkath', 'cerberus']]],
    ],
    expected: {
      playstyle: {
        preferences: ADVICE,
        decisions: [{ target: 'zulrah', action: 'reject', reason: 'grind' }, { target: 'cerberus', action: 'postpone' }],
        doing: ['vorkath'],
        favourites: ['vorkath', 'cerberus'],
      },
    },
  },
  {
    id: 'a purchase and a mark',
    needs: 'portfolio',
    in: 'portfolio',
    calls: [['portfolio.record', [BOUGHT]], ['portfolio.mark', [{ itemId: 11802, keep: true }]]],
    expected: { entries: [BOUGHT], marks: { 11802: { keep: true } } },
  },
]);

// The arguments of a call as the page gives them, for the account `accountId`. place: the `in` of the change.
export function askedArguments(place, args, accountId) {
  if (place === 'account') return [...args, accountId];
  return place === 'portfolio' ? args.map((asked) => ({ accountId, ...asked })) : args;
}

// bridge: the names under window.gearscape in the old version. → the changes it can be asked for.
export const changesFor = (bridge) => CHANGES.filter(({ needs }) => needs === undefined || bridge.includes(needs));

// The profile as it stands on the disk: { 'settings.json': …, 'accounts/<file>': …, and the same of trades/, portfolio/,
// gear-use/ and wiki-cache/ }, null for a file that cannot be read. What else lies in the folder is
// Chromium's own.
export function readProfile(profile) {
  const json = (name) => {
    try {
      return JSON.parse(readFileSync(path.join(profile, name), 'utf8'));
    } catch {
      return null;
    }
  };
  const inside = (folder) => {
    try {
      return readdirSync(path.join(profile, folder)).filter((name) => name.endsWith('.json')).map((name) => `${folder}/${name}`);
    } catch {
      return []; // no folder: its files are then gone, which the comparison says
    }
  };
  return Object.fromEntries(['settings.json', ...['accounts', 'trades', ...GEAR_FOLDERS, 'wiki-cache'].flatMap(inside)].map((name) => [name, json(name)]));
}

const short = (value) => {
  const text = JSON.stringify(value);
  return text.length > 200 ? `${text.slice(0, 200)}…` : text;
};
// Lists of records of the same length are compared record by record, any other list as one value.
const areRecords = (a, b) => Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.length > 0 && [...a, ...b].every(isPlainObject);

// Walks `wanted`, an object, and tells what `held` does not hold of it. What `held` holds beside it
// is no difference: a newer version may add to what an older one wrote.
export function differences(wanted, held, at = '') {
  const holder = held ?? {};
  return Object.entries(wanted).flatMap(([key, value]) => {
    const name = Array.isArray(wanted) ? `${at}[${key}]` : at === '' ? key : `${at}.${key}`;
    if (!Object.hasOwn(holder, key)) return [`${name} was ${short(value)} and is not there`];
    const other = holder[key];
    if ((isPlainObject(value) && isPlainObject(other)) || areRecords(value, other)) return differences(value, other, name);
    return JSON.stringify(value) === JSON.stringify(other) ? [] : [`${name} was ${short(value)} and is ${short(other)}`];
  });
}

// The paths `held` has and `wanted` has not.
function additions(wanted, held, at = '') {
  if (!isPlainObject(wanted) || !isPlainObject(held)) return [];
  return Object.entries(held).flatMap(([key, value]) => {
    const name = at === '' ? key : `${at}.${key}`;
    return Object.hasOwn(wanted, key) ? additions(wanted[key], value, name) : [name];
  });
}

// A file of the wiki data may have been downloaded again meanwhile, as on any other day. It must
// then be the newer one, and hold data.
function cacheProblem(name, before, after) {
  if (after.value === undefined || after.value === null) return [`${name} holds no data`];
  if (!(after.fetchedAt >= before.fetchedAt)) return [`${name} is older than before`];
  if (after.fetchedAt === before.fetchedAt && JSON.stringify(after.value) !== JSON.stringify(before.value)) return [`${name} changed without a new download`];
  return [];
}

// The file of purchases with its offers by their id: while the account is played, each offer that is seen is added to them.
const byOffer = (book) => (Array.isArray(book.offers) ? { ...book, offers: Object.fromEntries(book.offers.map((offer) => [offer.id, offer])) } : book);

// before, after: readProfile() around the update. → { lost, added }: every value and file that did
// not come through, and what is new. Apart from the wiki data three things may change: the note
// of which build runs (updateNoted() looks at it), and the count and the time of an account's
// last change, which only ever go up.
export function compareProfiles(before, after) {
  const lost = [];
  const added = Object.keys(after).filter((name) => !Object.hasOwn(before, name)).map((name) => `${name} is new`);
  for (const name of Object.keys(before)) {
    if (!Object.hasOwn(after, name)) {
      lost.push(`${name} is gone`);
      continue;
    }
    if (after[name] === null || before[name] === null) {
      lost.push(`${name} ${after[name] === null ? 'cannot be read' : 'could not be read before the update'}`);
      continue;
    }
    const [was, is] = [before[name], after[name]].map(name.startsWith('portfolio/') ? byOffer : (file) => file);
    if (name.startsWith('wiki-cache/')) {
      lost.push(...cacheProblem(name, was, is));
      continue;
    }
    const wanted = { ...was };
    delete wanted.installed;
    for (const key of ['revision', 'updatedAt']) if (is[key] > was[key]) delete wanted[key];
    lost.push(...differences(wanted, is).map((what) => `${name}: ${what}`));
    added.push(...additions(was, is).map((what) => `${name}: ${what}`));
  }
  return { lost, added };
}

// installed: the note the app keeps in its settings of which build runs (src/main/installed.js).
// → what in it does not fit an update from `from` to `expect` begun at `clickedAt`; [] when all does.
export function updateNoted(installed, { from, expect, clickedAt }) {
  if (!isPlainObject(installed)) return ['the settings do not say which build runs'];
  const problems = [];
  if (installed.version !== expect) problems.push(`the settings say that ${installed.version} runs, not ${expect}`);
  if (installed.previous !== from) problems.push(`the settings say that ${installed.previous ?? 'no version'} ran before, not ${from}`);
  if (!(installed.since >= clickedAt)) problems.push('the settings say that the build ran before the update was begun');
  return problems;
}
