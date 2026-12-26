// The gear in the update check: the folders portfolio/ (purchases, sales and marks) and gear-use/ (the days gear was used).
// 2.4.2-beta.11 and older know neither, so the old version is started without them. What is put there before the update has
// to come through it byte for byte, and what the new version makes there it makes when it has something to write down.
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { exporterDir } from '../../src/main/sync/exporter.js';
import { defaultRuneliteDir } from '../../src/main/sync/runeliteDir.js';
import { writeRecords } from '../smoke-gear.mjs';

export const GEAR_FOLDERS = Object.freeze(['portfolio', 'gear-use']);

// → { '<folder>/<file>': its bytes }, every file of the two folders, the copies beside them too.
export function gearFiles(profile) {
  const inside = (folder) => {
    try {
      return readdirSync(path.join(profile, folder)).map((name) => `${folder}/${name}`);
    } catch {
      return []; // no folder
    }
  };
  return Object.fromEntries(GEAR_FOLDERS.flatMap(inside).map((name) => [name, readFileSync(path.join(profile, name))]));
}

// was, is: of gearFiles(). → what became of the files of `was`; [] where each is the same byte for byte.
export function changedFiles(was, is) {
  return Object.entries(was).flatMap(([name, bytes]) => {
    if (!Object.hasOwn(is, name)) return [`${name} is gone`];
    return bytes.equals(is[name]) ? [] : [`${name} is not what it was`];
  });
}

// Puts both files of `account`, as its own file has it, into the profile, written by the code of the app.
// smokeProfile: a written smoke profile, for its item data. → gearFiles() of what was put there
export async function plantGear(profile, { account, smokeProfile }) {
  const before = gearFiles(profile);
  const dataset = (name) => JSON.parse(readFileSync(path.join(smokeProfile, 'wiki-cache', `${name}.json`), 'utf8')).value;
  await writeRecords(profile, { account, equipment: dataset('equipment'), aliases: dataset('aliases'), now: Date.now() });
  return Object.fromEntries(Object.entries(gearFiles(profile)).filter(([name]) => !Object.hasOwn(before, name)));
}

const WHIP = 4151;
const SHARK = 385;

// Stands for the RuneLite plugin "Account Data Exporter" while the account is played: write() writes a snapshot of right now
// to where the app looks for one, as the plugin does every few seconds. The snapshot says what is worn and carried, of which
// the account knew nothing, and leaves the rest out, so it changes nothing the account has. A home folder with a RuneLite
// folder is somebody's, so this throws there. → { worn: [id], write }
export function playedOn(home, { rsn, sections }) {
  const runelite = defaultRuneliteDir(home);
  mkdirSync(runelite);
  mkdirSync(exporterDir(runelite));
  const totalXp = Object.values(sections.skills.value).reduce((sum, { xp }) => sum + xp, 0);
  const write = () => {
    const now = Date.now();
    const holding = (slot, id) => ({ loaded: true, fromCache: false, lastSeenTimestamp: now, items: [{ slot, id, quantity: 1 }] });
    writeFileSync(path.join(exporterDir(runelite), `${rsn}.json`), JSON.stringify({
      schemaVersion: '1.3.0', rsn, timestamp: now, gameState: 'LOGGED_IN', accountTypeName: 'normal', world: 302, totalXp,
      inventory: holding(0, SHARK),
      equipment: holding(3, WHIP),
      combat: { inCombat: false, target: null },
    }));
  };
  return { worn: [WHIP], write };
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
