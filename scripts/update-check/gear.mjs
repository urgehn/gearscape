// The gear in the update check: the folders portfolio/ (purchases, sales and marks) and gear-use/ (the days gear was used), and
// beside them market/ (where the account plays) and ge-notes/ (what was seen of the Grand Exchange offers). 2.4.2-beta.11 and
// older know none of them, so the old version is started without them. What is put there before the update has to come through
// it byte for byte, and what the new version makes there it makes when it has something to write down.
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileNameOf } from '../../src/main/accountFiles.js';
import { NOTES_FOLDER, createExchangeNotes } from '../../src/main/exchange/notes.js';
import { defaultRuneliteDir, exporterDirs } from '../../src/main/sync/runeliteDir.js';
import { readNotes } from '../../src/shared/exchange/notes.js';
import { cleanMarket, marketNow } from '../../src/shared/market/file.js';
import { writeMarket, writeRecords } from '../smoke-gear.mjs';
import { compareVersions } from './versions.mjs';

// Those with one file of JSON for each account.
export const GEAR_FOLDERS = Object.freeze(['portfolio', 'gear-use', 'market']);

const WORLD = 302;
// The Grand Exchange, and the piece of the map east of it.
const PLACES = [{ x: 3164, y: 3487, plane: 0, regionId: 12598 }, { x: 3204, y: 3487, plane: 0, regionId: 12854 }];
const WHIP = 4151;
const SHARK = 385;
const FIRST_WITH_NOTES = '2.4.2-beta.15';
const FIRST_WITH_MARKET = '2.4.2-beta.16';

// Whether that version of GearScape writes down the Grand Exchange offers it sees.
export const keepsNotes = (version) => compareVersions(version, FIRST_WITH_NOTES) >= 0;
// Whether it keeps where an account plays: in the main game or on Hardcore Worlds.
export const keepsMarket = (version) => compareVersions(version, FIRST_WITH_MARKET) >= 0;

// → { '<folder>/<file>': its bytes }, every file of those folders, the copies beside them too.
export function gearFiles(profile) {
  const inside = (folder) => {
    try {
      return readdirSync(path.join(profile, folder)).map((name) => `${folder}/${name}`);
    } catch {
      return []; // no folder
    }
  };
  return Object.fromEntries([...GEAR_FOLDERS, NOTES_FOLDER].flatMap(inside).map((name) => [name, readFileSync(path.join(profile, name))]));
}

// was, is: of gearFiles(). → what became of the files of `was`; [] where each is the same byte for byte.
export function changedFiles(was, is) {
  return Object.entries(was).flatMap(([name, bytes]) => {
    if (!Object.hasOwn(is, name)) return [`${name} is gone`];
    return bytes.equals(is[name]) ? [] : [`${name} is not what it was`];
  });
}

// Two looks at an order of Sharks: placed, and bought to the last.
async function writeNotes(profile, { id, rsn, sections }) {
  const notes = createExchangeNotes({ dir: profile, app: FIRST_WITH_NOTES, isKnown: () => true });
  const now = Date.now();
  for (const [at, done, state] of [[now - 3000, 0, 'running'], [now, 100, 'finished']]) {
    const offers = [{ slot: 0, side: 'buy', itemId: SHARK, listed: 700, total: 100, done, spent: done * 690, state }];
    await notes.seen({ id, rsn }, { timestamp: at, live: { world: WORLD, outside: null, xp: totalXpOf(sections), offers } });
  }
  notes.close();
  // The app goes on without a file it cannot write. Here the check would then find nothing of the notes changed.
  if (lastNoted(profile, id) === null) throw new Error('The notes of the Grand Exchange offers could not be put into the profile');
}

const totalXpOf = (sections) => Object.values(sections.skills.value).reduce((sum, { xp }) => sum + xp, 0);

// What was noted last of the offers of an account. → { world, offers, broken: how many lines could not be read }, or null
export function lastNoted(profile, id) {
  const files = gearFiles(profile);
  const names = Object.keys(files).filter((name) => name.startsWith(`${NOTES_FOLDER}/${fileNameOf(id)}.`)).sort();
  const { sights, broken } = readNotes(names.map((name) => files[name].toString('utf8')).join('\n'));
  if (sights.length === 0) return null;
  const { world, offers } = sights.at(-1);
  return { world, offers, broken };
}

// Where the profile says that an account plays, on what that rests, and how many periods it knows of. → null where it says nothing
export function marketNoted(profile, id) {
  const bytes = gearFiles(profile)[`market/${fileNameOf(id)}.json`];
  if (bytes === undefined) return null;
  const { value: file } = cleanMarket(JSON.parse(bytes.toString('utf8')));
  return { market: marketNow(file), basis: file.periods.at(-1)?.basis ?? null, periods: file.periods.length };
}

// Puts the files of `account`, as its own file has it, into those folders of the profile, written by the code of the app.
// smokeProfile: a written smoke profile, for its item data. hasMarket: whether the version that made the profile keeps where an
// account plays. → gearFiles() of what was put there
export async function plantGear(profile, { account, smokeProfile, hasMarket = false }) {
  const before = gearFiles(profile);
  const dataset = (name) => JSON.parse(readFileSync(path.join(smokeProfile, 'wiki-cache', `${name}.json`), 'utf8')).value;
  await writeRecords(profile, { account, equipment: dataset('equipment'), aliases: dataset('aliases'), now: Date.now() });
  await writeNotes(profile, account);
  if (hasMarket) await writeMarket(profile, account, Date.now());
  return Object.fromEntries(Object.entries(gearFiles(profile)).filter(([name]) => !Object.hasOwn(before, name)));
}

// Stands for the RuneLite plugin "Account Data Exporter" while the account is played: write() writes a snapshot of right now
// to where the app looks for one, as the plugin does every few seconds. The snapshot says what is worn and carried, of which
// the account knew nothing, and an offer in the Grand Exchange that is no gear, and leaves the rest out, so it changes nothing
// the account has. The player walks to and fro between two pieces of the map, since the world of one who stands still proves
// nothing. A home folder with a RuneLite folder is somebody's, so this throws there.
// → { worn: [id], offer: as the app reads it, world, write }
export function playedOn(home, { rsn, sections }) {
  const runelite = defaultRuneliteDir(home);
  const [folder] = exporterDirs(runelite);
  mkdirSync(runelite);
  mkdirSync(folder);
  const totalXp = totalXpOf(sections);
  const offer = { slot: 2, side: 'buy', itemId: SHARK, listed: 700, total: 100, done: 40, spent: 27_600, state: 'running' };
  let steps = 0;
  const write = () => {
    const now = Date.now();
    const location = PLACES[steps % PLACES.length];
    steps += 1;
    const holding = (slot, id) => ({ loaded: true, fromCache: false, lastSeenTimestamp: now, items: [{ slot, id, quantity: 1 }] });
    writeFileSync(path.join(folder, `${rsn}.json`), JSON.stringify({
      schemaVersion: '1.3.0', rsn, timestamp: now, gameState: 'LOGGED_IN', accountTypeName: 'normal', world: WORLD, totalXp,
      location,
      grandExchange: {
        loaded: true,
        activeCount: 1,
        offers: [{ slot: offer.slot, state: 'BUYING', itemId: offer.itemId, listedPrice: offer.listed, totalQuantity: offer.total, completedQuantity: offer.done, spent: offer.spent }],
      },
      inventory: holding(0, SHARK),
      equipment: holding(3, WHIP),
      combat: { inCombat: false, target: null },
    }));
  };
  return { worn: [WHIP], offer, world: WORLD, write };
}

// What the page is told of the gear of an account that is not the one on screen: it is chosen for a moment, and `back` again
// after it. item: the key of an item of gear. → { accountId, days: how many were watched, prices: those recorded of the item }
export function gearShown(page, { accountId, back, item }) {
  return page.evaluate(`(async () => {
    const { accounts, portfolio } = window.gearscape;
    await accounts.select(${JSON.stringify(accountId)});
    try {
      const view = await portfolio.get();
      const { history } = await portfolio.item({ key: ${JSON.stringify(item)} });
      return { accountId: view.accountId, days: view.watch.days, prices: history.map(({ price }) => price) };
    } finally {
      await accounts.select(${JSON.stringify(back)});
    }
  })()`);
}
