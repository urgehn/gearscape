// Updates GearScape for real: on a fresh Windows machine of GitHub's it installs a public version,
// starts it on an invented user's profile, lets the app's own updater find, download and install the
// next public version, and then looks whether that version runs and the user's data is all there.
//
//   node scripts/update-check.mjs        only in the workflows update-check and update-check-build
//                                        (docs/RELEASING.md)
//
// It refuses to start anywhere else (update-check/guard.mjs). Nothing here calls the updater of the
// app from outside: the app checks by itself ten seconds after its start, and the update is
// installed by a click on its "Restart to update".
//
// Taken from the environment:
//   RELEASES_FILE                the public releases, as GitHub's API lists them. The workflow asks for
//                                them in a step of its own, so that no token is around while the app runs
//   UPDATE_FROM, UPDATE_EXPECT   the two versions; left out, the two newest public ones
//   UPDATE_CHECK_OUT             the folder for the result, the pictures and the output of the app
//   UPDATE_BUILT                 the folder with an installer built from GITHUB_SHA under the number of the
//                                old version, its block map and its update file. The old version is then that
//                                build and not the public one (update-check/built.mjs)
//
// Exit code: 0 when every check passed or was left out for a reason the result gives, 1 when one
// failed or was never come to, 2 when it refused to run.
import { spawn } from 'node:child_process';
import { appendFileSync, createWriteStream, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { NOTES_FOLDER } from '../src/main/exchange/notes.js';
import { createTrades } from '../src/main/trades.js';
import { isEntryPoint } from './release-contract.mjs';
import { readAsarFile, versionInAsar } from './update-check/asar.mjs';
import { KEPT, MAIN_BUNDLE, builtHere, checksOfBuild, commitOfBuild, downloadByBlockMap, handOver, keepBlockMap, leftOut, shortCommit } from './update-check/built.mjs';
import { GEAR_FOLDERS, changedFiles, gearFiles, gearShown, keepsMarket, keepsNotes, lastNoted, marketNoted, plantGear, playedOn } from './update-check/gear.mjs';
import { appEnv, leftovers, notThrowaway } from './update-check/guard.mjs';
import { openPage } from './update-check/page.mjs';
import { CHANGES, askedArguments, changesFor, compareProfiles, differences, readProfile, seedProfile, updateNoted } from './update-check/profile.mjs';
import { createReport, markdown, trail } from './update-check/report.mjs';
import { INSTALLER, channelFileOf, checkInstaller, chooseVersions, feedVersions, installerIn, isOffered, productOf, readChannelFile, updateChannelFor } from './update-check/versions.mjs';
import { sleep, until } from './update-check/wait.mjs';
import { closeWindow, installedApps, mainProcesses, processes, shootScreen, shortcutsOf, smokeVerdict, windowTitle, windowsName } from './update-check/windows.mjs';

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const DEBUG_PORT = 9333;
const APP_ID = 'com.gearscape.app'; // the appId of electron-builder.yml
// Fewer entries than this in the navigation is no app with all its views.
const MIN_VIEWS = 10;

export const CHECKS = Object.freeze([
  { id: 'versions', what: 'Both versions are public, and the new one is what the app is offered' },
  { id: 'installer', what: 'The installer of the old version is the one its release describes' },
  { id: 'feed', what: 'The public feed offers the new version' },
  { id: 'install', what: 'The old version installs silently' },
  { id: 'old-version', what: 'The old version starts and shows its version' },
  { id: 'old-writes', what: 'The old version stores what is changed through it' },
  { id: 'found', what: 'The built-in updater finds the new version' },
  { id: 'downloaded', what: 'The built-in updater downloads the new version' },
  { id: 'clicked', what: '"Restart to update" is on the page and is clicked' },
  { id: 'replaced', what: 'The installed app is replaced by the new version' },
  { id: 'restarted', what: 'The app starts again by itself, as the new version' },
  { id: 'listed', what: 'Windows lists the app once, as the new version and by its name' },
  { id: 'sender', what: 'The app has one shortcut in the Start menu, whose name Windows shows as the sender of its notifications' },
  { id: 'closed', what: 'The restarted app ends when its window is closed' },
  { id: 'new-version', what: 'The new version starts and shows its version' },
  { id: 'up-to-date', what: 'The built-in updater of the new version says it is up to date' },
  { id: 'views', what: 'Every view of the new version opens without an error' },
  { id: 'shown', what: 'The new version hands its page the accounts and settings of before' },
  { id: 'gear-made', what: 'The new version makes the files of purchases and of used gear once there is something for them' },
  { id: 'offers-noted', what: 'The new version notes the Grand Exchange offers it sees' },
  { id: 'market-noted', what: 'The new version learns from the game where the played account plays, and shows its prices' },
  { id: 'gear-read', what: 'The new version shows the purchases and the days of use it finds in the profile' },
  { id: 'check-button', what: '"Check for updates" in Settings answers "You\'re up to date."' },
  { id: 'accounts', what: 'The files of the accounts hold every value of before the update' },
  { id: 'settings', what: 'The settings hold every value of before the update' },
  { id: 'watchlist', what: 'The watchlist of GE Trading is what it was' },
  { id: 'trades', what: 'The recorded trades of GE Trading are what they were' },
  { id: 'gear-kept', what: 'The files of purchases, of used gear, of where an account plays and of Grand Exchange notes that were there before the update are the same byte for byte' },
  { id: 'wiki-data', what: 'The downloaded wiki data is still there' },
  { id: 'noted', what: 'The app has noted which version it was updated from' },
  { id: 'smoke', what: 'The installed new version passes its own smoke run, with the paid views open' },
]);

// Throws what a check found wrong; with nothing wrong the check goes on.
function insist(problems) {
  if (problems.length > 0) throw new Error(problems.join('; '));
}

async function get(url, { accept, tries = 4 } = {}) {
  for (let left = tries; ; left -= 1) {
    try {
      const answer = await fetch(url, { headers: accept === undefined ? {} : { accept } });
      if (!answer.ok) throw new Error(`${url} answered ${answer.status}`);
      return Buffer.from(await answer.arrayBuffer());
    } catch (error) {
      if (left <= 1) throw error;
      await sleep(5 * SECOND);
    }
  }
}

// → the versions the updater of the app is shown now, in their order. It reads the feed on the beta
// channel and the newest release on the stable one, both without a token.
async function offeredNow(repo, channel) {
  const releases = `https://github.com/${repo}/releases`;
  if (channel === 'beta') return feedVersions((await get(`${releases}.atom`, { tries: 1 })).toString('utf8'));
  return [JSON.parse((await get(`${releases}/latest`, { accept: 'application/json', tries: 1 })).toString('utf8')).tag_name.replace(/^v/, '')];
}

// Runs a program to its end. → { code, output }; code null when it was ended here after `ms`.
function runToEnd(program, args, { env, ms }) {
  return new Promise((resolve, reject) => {
    const child = spawn(program, args, { env, stdio: ['ignore', 'pipe', 'pipe'] });
    let output = '';
    for (const stream of [child.stdout, child.stderr]) stream.setEncoding('utf8').on('data', (chunk) => { output += chunk; });
    const timer = setTimeout(() => endTree(child.pid), ms);
    child.on('error', reject);
    child.on('exit', (code, signal) => {
      clearTimeout(timer);
      // The last lines may still be under way when the program has ended.
      setTimeout(() => resolve({ code: signal === null ? code : null, output }), SECOND);
    });
  });
}
const endTree = (pid) => spawn('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore' });

// Keeps what the updater tells the page in the page itself, from its first word on.
const LISTEN = `(() => {
  if (window.updateCheckHeard) return true;
  window.updateCheckHeard = [];
  window.gearscape.on('update-status', (status) => window.updateCheckHeard.push({ ...status, at: Date.now() }));
  return true;
})()`;

async function startApp({ exe, env, log }) {
  const startedAt = Date.now();
  const child = spawn(exe, [`--remote-debugging-port=${DEBUG_PORT}`], { env, stdio: ['ignore', 'pipe', 'pipe'] });
  const file = createWriteStream(log);
  child.stdout.pipe(file, { end: false });
  child.stderr.pipe(file, { end: false });
  let ended = false;
  child.on('exit', () => { ended = true; });
  child.on('error', () => { ended = true; });
  const page = await openPage(DEBUG_PORT);
  await page.wait('the bridge of the page', LISTEN);
  await page.wait('the opening animation to end', "document.querySelector('#splash') === null && document.querySelector('#app-version') !== null");
  return { pid: child.pid, page, startedAt, ended: () => ended, heard: () => page.evaluate('window.updateCheckHeard') };
}

const shownVersion = (page) => page.evaluate("document.querySelector('#app-version .app-version-name').textContent");

// Opens a view by its entry in the navigation and waits until it has its data.
async function openView(page, id) {
  await page.click(`#nav-${id}`);
  await page.wait(`the view "${id}"`, `(() => {
    const entry = document.getElementById(${JSON.stringify(`nav-${id}`)});
    const content = document.getElementById('content');
    return entry.getAttribute('aria-current') === 'page' && content.querySelector('.loading-state') === null && content.innerText.trim() !== '';
  })()`, MINUTE);
}

const FOUND = ['update-available', 'downloading', 'downloaded'];
// The state in which the updater waits for nobody any more: it has said how its check ended. While a
// newer version is being published it says 'preparing', and asks again only minutes later.
export const hasEnded = (heard) => ['error', 'up-to-date', 'preparing'].includes(heard.at(-1)?.state);

async function steps({ env, out, report, started }) {
  const file = (name) => path.join(out, name);
  const cleanEnv = appEnv(env);
  const profile = path.join(env.APPDATA, 'GearScape');
  const smokeProfile = path.join(env.RUNNER_TEMP, 'update-check-smoke-profile');
  const setup = path.join(env.RUNNER_TEMP, 'update-check-installer', INSTALLER);
  const built = builtHere(env);
  report.facts.windows = await windowsName();

  let from;
  let expect;
  let product; // the name of the new version
  let channel;
  await report.need('versions', () => {
    const chosen = chooseVersions({ releases: JSON.parse(readFileSync(env.RELEASES_FILE, 'utf8')), from: env.UPDATE_FROM, expect: env.UPDATE_EXPECT });
    from = chosen.from.version;
    expect = chosen.expect.version;
    channel = updateChannelFor(from, expect);
    Object.assign(report.facts, { from, expect, channel });
    started.assets = chosen.from.assets;
    product = productOf(installerIn(chosen.expect.assets));
    if (built !== null) return `the build of ${built.commit}, which only carries the number ${from}, to the public ${expect}, on the ${channel} channel`;
    return `${from} to ${expect}, on the ${channel} channel`;
  });

  await report.need('installer', async () => {
    const take = built === null ? (name) => get(started.assets[name]) : (name) => readFileSync(path.join(built.folder, name));
    const told = readChannelFile((await take(channelFileOf(from))).toString('utf8'));
    const bytes = await take(built === null ? installerIn(started.assets) : INSTALLER);
    insist(checkInstaller(bytes, told, from));
    mkdirSync(path.dirname(setup), { recursive: true });
    writeFileSync(setup, bytes);
    return `${bytes.length} bytes, with the sha512 of ${channelFileOf(from)}`;
  });

  // Right after a release the feed can be some minutes behind. The old version is started once it
  // is there, so that its first check has something to find. A public version takes what stands first
  // in the feed. The one built here passes over a tag without a release, so it may stand anywhere.
  await report.need('feed', async () => {
    const begun = Date.now();
    const [offer, offers] = built === null ? ['offer', 'offers'] : ['list', 'lists'];
    await until(`the public feed to ${offer} ${expect}`, 15 * MINUTE, async () => {
      const listed = await offeredNow(env.GITHUB_REPOSITORY, channel);
      if (!isOffered(listed, expect, { anywhere: built !== null })) throw new Error(`it ${offers} ${(built === null ? listed.slice(0, 1) : listed).join(', ') || 'nothing'}`);
      return true;
    }, 15 * SECOND);
    return `it ${offers} ${expect}, seen after ${Math.round((Date.now() - begun) / SECOND)} s`;
  });

  const seeded = await seedProfile({ profile, smokeProfile, updateChannel: channel });
  const [accountId, otherId] = seeded.accountIds;

  let app;
  await report.need('install', async () => {
    const { code } = await runToEnd(setup, ['/S'], { env: cleanEnv, ms: 5 * MINUTE });
    if (code !== 0) throw new Error(`the installer ended with ${code ?? 'nothing, after 5 minutes'}`);
    const found = await installedApps();
    if (found.length !== 1) throw new Error(`Windows lists ${found.length} installed copies of the app`);
    const [{ name, folder }] = found;
    app = { exe: path.join(folder, 'GearScape.exe'), archive: path.join(folder, 'resources', 'app.asar') };
    started.exe = app.exe;
    const version = versionInAsar(app.archive);
    if (version !== from) throw new Error(`the installed app is ${version}, not ${from}`);
    if (built !== null) {
      keepBlockMap({ local: env.LOCALAPPDATA, folder: built.folder, installer: readFileSync(setup) });
      return `Windows lists "${name}", in ${folder}; the block map of its installer was put beside the ${KEPT.installer} it left for its next update`;
    }
    return `Windows lists "${name}", in ${folder}`;
  });

  if (built !== null) {
    await report.need('commit', () => {
      const commit = commitOfBuild(readAsarFile(app.archive, MAIN_BUNDLE).toString('utf8'));
      if (commit === null || !built.commit.startsWith(commit)) throw new Error(`the main process of the installed app is of ${commit ?? 'no commit it names'}, not of ${built.commit}`);
      return `the main process of the installed app carries the stamp of ${commit}`;
    });
  }

  let old;
  await report.need('old-version', async () => {
    old = await startApp({ exe: app.exe, env: cleanEnv, log: file('old-version.log') });
    const shown = await shownVersion(old.page);
    await old.page.shot(file('01-old-version.png'));
    if (shown !== `Version ${from}`) throw new Error(`it shows "${shown}"`);
    return `it shows "${shown}"`;
  });

  const fileOf = (id) => Object.entries(readProfile(profile)).find(([name, value]) => name.startsWith('accounts/') && value?.id === id)[0];
  const accountFile = fileOf(accountId);
  // An account has a file of the same name in every folder.
  const bookFile = accountFile.replace('accounts/', 'portfolio/');
  const useFile = accountFile.replace('accounts/', 'gear-use/');
  const marketFile = accountFile.replace('accounts/', 'market/');
  const notesFile = accountFile.replace('accounts/', `${NOTES_FOLDER}/`).replace(/json$/, ''); // and the month behind it

  // Asks for `changes` as the page of the app does, and waits until all of them are on the disk.
  async function store(page, changes) {
    for (const { in: place, calls } of changes) {
      for (const [name, args] of calls) {
        const given = askedArguments(place, args, accountId).map((value) => JSON.stringify(value)).join(', ');
        const answer = await page.evaluate(`window.gearscape.${name}(${given})`);
        if (typeof answer?.error === 'string') throw new Error(`${name} was refused: ${answer.error}`);
      }
    }
    let missing = [];
    const stored = () => {
      const held = readProfile(profile);
      const places = { settings: held['settings.json'], account: held[accountFile]?.manual, portfolio: held[bookFile] };
      missing = changes.flatMap(({ in: place, expected }) => differences(expected, places[place]));
      return missing.length === 0;
    };
    await until('the changes to be on the disk', 20 * SECOND, stored).catch(() => insist(missing.map((what) => `not on the disk: ${what}`)));
    return `${changes.reduce((sum, { calls }) => sum + calls.length, 0)} calls of the page, read back from the disk: ${changes.map(({ id }) => id).join(', ')}`;
  }

  const bridge = await old.page.evaluate('Object.keys(window.gearscape)');
  const changes = changesFor(bridge);
  const recordsTrades = await old.page.evaluate("typeof window.gearscape.geTrading?.trades === 'function'");
  await report.check('old-writes', () => store(old.page, changes));

  await report.need('found', async () => {
    let how = 'by its own check after the start';
    await until('the updater to end its first check', 90 * SECOND, async () => {
      const heard = await old.heard();
      return heard.some(({ state }) => FOUND.includes(state)) || hasEnded(heard);
    }).catch(() => {});
    if (!(await old.heard()).some(({ state }) => FOUND.includes(state))) {
      how = 'only after "Check for updates" was pressed';
      report.note(`The old version did not find the new one by its own first check (its states: ${trail(await old.heard())}). The check pressed the app's own "Check for updates" as a fallback.`);
      await openView(old.page, 'settings');
      await old.page.click('[data-action="check-update"]');
    }
    const offer = await until('the updater to find a new version', 3 * MINUTE, async () => (await old.heard()).find(({ state, version }) => FOUND.includes(state) && version !== undefined));
    if (offer.version !== expect) throw new Error(`it found ${offer.version}, not ${expect}`);
    return `${offer.version}, ${how}, ${Math.round((offer.at - old.startedAt) / SECOND)} s after the start`;
  });

  const printed = () => readFileSync(file('old-version.log'), 'utf8');
  if (built !== null) {
    await report.check('handed', async () => {
      const said = await until(`the app to say that ${expect} is complete`, 10 * SECOND, () => handOver(printed(), expect));
      return `at its first look at GitHub: ${said}`;
    });
  }

  await report.need('downloaded', async () => {
    const done = await until('the download to end', 15 * MINUTE, async () => {
      const heard = await old.heard();
      return hasEnded(heard) ? heard.at(-1) : heard.find(({ state }) => state === 'downloaded');
    }, SECOND);
    report.facts.states = trail(await old.heard());
    if (done.state !== 'downloaded' || done.version !== expect) throw new Error(`the updater ended with ${trail([done])}`);
    return `${done.version}, ${Math.round((done.at - old.startedAt) / SECOND)} s after the start`;
  });
  if (built !== null) await report.check('block-map', () => `electron-updater said: ${downloadByBlockMap(printed())}`);

  // The second account gets purchases, days of use and notes of its offers while the old version runs. It is not on screen
  // and not played, so a version that knows such files leaves them alone, as one that does not.
  const other = readProfile(profile)[fileOf(otherId)];
  const planted = await plantGear(profile, { account: other, smokeProfile, hasMarket: keepsMarket(from) });

  // From here on the old version changes nothing any more: what is on the disk now is what the
  // new version has to keep.
  let before;
  let clickedAt;
  await report.need('clicked', async () => {
    const button = '#update-banner [data-action="restart-update"]';
    await old.page.wait('"Restart to update"', `document.querySelector(${JSON.stringify(button)}) !== null`);
    const words = await old.page.evaluate("document.querySelector('#update-banner').innerText.replace(/\\s+/g, ' ')");
    await old.page.shot(file('02-restart-to-update.png'));
    before = readProfile(profile);
    clickedAt = Date.now();
    await old.page.click(button);
    return `the page said "${words}"`;
  });

  // The installer runs without a window. What is seen of it is in the list of processes and in the
  // archive of the app.
  const after = () => `${((Date.now() - clickedAt) / SECOND).toFixed(1)} s`;
  const timeline = [];
  const once = (text) => {
    if (!timeline.some(({ what }) => what === text)) timeline.push({ what: text, at: after() });
  };
  let restarted;
  await until('the update to be installed and the app to start again', 6 * MINUTE, async () => {
    const list = await processes();
    const main = mainProcesses(list, app.exe);
    if (!main.some(({ pid }) => pid === old.pid)) once(`the old app (process ${old.pid}) had ended`);
    for (const { path: at, command } of list) if (/\s--updated\b.*\s\/S\b/.test(command ?? '')) once(`the installer ran: ${path.win32.basename(at)} ${argumentsOf(command)}`);
    if (versionInAsar(app.archive) === expect) once(`the installed app was ${expect}`);
    restarted = main.find(({ pid, started: at }) => pid !== old.pid && at >= clickedAt);
    if (restarted !== undefined) once(`the app ran again as process ${restarted.pid}, started with ${argumentsOf(restarted.command) || 'no arguments'}`);
    return restarted !== undefined && versionInAsar(app.archive) === expect;
  }).catch(() => {});
  old.page.close();
  report.facts.restart = timeline.map(({ what, at }) => `after ${at} ${what}`).join('; ') || 'nothing happened after the click';

  await report.need('replaced', () => {
    const version = versionInAsar(app.archive);
    if (version !== expect) throw new Error(`the installed app is ${version ?? 'not readable'}, not ${expect}`);
    return `the package in ${app.archive} is ${version}`;
  });

  await report.check('restarted', async () => {
    if (restarted === undefined) throw new Error('no process of the app came up within 6 minutes');
    // Which build runs the app itself writes down at its start.
    await until(`the restarted app to note that it is ${expect}`, MINUTE, () => readProfile(profile)['settings.json']?.installed?.version === expect);
    const title = await until('its window', MINUTE, () => windowTitle(restarted.pid));
    return `process ${restarted.pid}, ${restarted.path}, window "${title}"; it noted ${expect} as the build that runs`;
  });

  await report.check('listed', async () => {
    const found = await installedApps();
    insist(found.length === 1 && found[0].version === expect && found[0].name === `${product} ${expect}` ? [] : [`Windows lists ${found.map(({ name, version }) => `${name} (${version})`).join(', ') || 'none'}`]);
    return `"${found[0].name}", version ${found[0].version}`;
  });

  await report.check('sender', async () => {
    const found = await shortcutsOf(APP_ID);
    insist(found.length === 1 && found[0].name === product && found[0].target.toLowerCase() === app.exe.toLowerCase() ? [] : [`the shortcuts with the id of the app are ${found.map(({ name, target }) => `"${name}" to ${target}`).join(', ') || 'none'}`]);
    return `"${product}", to ${app.exe}`;
  });

  if (restarted === undefined) report.skip('closed', 'there was no restarted app');
  else {
    await sleep(5 * SECOND); // past the opening animation, for the picture
    await shootScreen(file('03-screen-after-restart.png')).catch((error) => report.note(`No picture of the screen after the restart: ${error.message.split('\n')[0]}`));
    await report.check('closed', () => endByWindow(restarted.pid, app.exe));
    await endAll(app.exe);
  }

  // From now on the first account is being played, as far as the app can tell. What it wears is seen for the first time.
  const game = playedOn(env.USERPROFILE, before[accountFile]);
  game.write();
  let now;
  await report.need('new-version', async () => {
    now = await startApp({ exe: app.exe, env: cleanEnv, log: file('new-version.log') });
    const shown = await shownVersion(now.page);
    await now.page.shot(file('04-new-version.png'));
    if (shown !== `Version ${expect}`) throw new Error(`it shows "${shown}"`);
    return `it shows "${shown}"`;
  });

  // The public version can be older code than the build it replaces, which no user's update is. What
  // only the build has among its settings cannot be asked of it.
  if (built !== null) {
    const settings = before['settings.json'];
    const unknown = leftOut(settings, readProfile(profile)['settings.json']);
    for (const key of unknown) delete settings[key];
    if (unknown.length > 0) report.note(`The public ${expect} does not know these settings of the build and left them out: ${unknown.join(', ')}. They are not compared.`);
  }

  await report.check('up-to-date', async () => {
    await until('the updater to end its first check', 3 * MINUTE, async () => {
      const heard = await now.heard();
      return hasEnded(heard) || heard.some(({ state }) => FOUND.includes(state));
    }).catch(() => {});
    const heard = await now.heard();
    report.facts.statesAfter = trail(heard);
    if (heard.at(-1)?.state !== 'up-to-date') throw new Error(`its states were: ${trail(heard)}`);
    return `by its own check after the start: ${trail(heard)}`;
  });

  await report.check('views', async () => {
    const views = await now.page.evaluate("[...document.querySelectorAll('#nav [data-view], #nav-foot [data-view]')].map((entry) => entry.dataset.view)");
    report.facts.views = views.join(', ');
    const problems = views.length < MIN_VIEWS ? [`the navigation has only ${views.length} entries`] : [];
    for (const [i, id] of views.entries()) {
      try {
        await openView(now.page, id);
        await sleep(SECOND); // what a view asks for after it is drawn
        if (await now.page.evaluate("document.querySelector('#content [data-action=\"reload\"]') !== null")) problems.push(`"${id}" could not be shown`);
      } catch (error) {
        problems.push(`"${id}": ${error.message}`);
      }
      await now.page.shot(file(`05-view-${String(i + 1).padStart(2, '0')}-${id}.png`));
    }
    problems.push(...now.page.errors.map((text) => `the console of the page says: ${text.split('\n')[0]}`));
    if (now.page.network.length > 0) report.note(`The page did not get ${now.page.network.length} things it asked the network for, such as ${now.page.network[0]}. This is not counted as an error of the app.`);
    insist(problems);
    return `${views.length} views, no error state, nothing in the console`;
  });

  await report.check('shown', async () => {
    const { list, state, settings, active } = await now.page.evaluate(`(async () => {
      const { accounts, account, settings } = window.gearscape;
      return { list: await accounts.list(), state: await accounts.state(), settings: await settings.get(), active: await account.get() };
    })()`);
    const wasSettings = { ...before['settings.json'] };
    for (const key of ['installed', 'unlock']) delete wasSettings[key]; // looked at below, and never handed to the page
    const was = before[accountFile];
    insist([
      ...seeded.accountIds.filter((id) => !list.some((account) => account.id === id)).map((id) => `the account ${id} is not listed`),
      ...(state.activeId === accountId ? [] : [`the account shown is ${state.activeId}`]),
      ...differences(wasSettings, settings).map((what) => `settings: ${what}`),
      ...differences({ rsn: was.rsn, mode: was.mode, sections: was.sections, manual: was.manual }, active?.account).map((what) => `account: ${what}`),
    ]);
    return `${list.length} accounts, "${active.account.rsn}" shown, with its bank, levels, quests, marks and advice, and ${Object.keys(wasSettings).length} settings`;
  });

  await report.check('gear-made', async () => {
    const isNew = changes.every(({ in: place }) => place !== 'portfolio');
    // Every view was opened by now, Bank too. Only the days of use, the notes of offers and where the played account plays are
    // written by themselves.
    const expected = [useFile, notesFile, ...(keepsMarket(expect) ? [marketFile] : []), ...(isNew ? [] : [bookFile])];
    const early = Object.keys(gearFiles(profile)).filter((name) => !Object.hasOwn(planted, name) && !expected.some((file) => name.startsWith(file)));
    insist(early.map((name) => `${name} was there before anything was written down`));
    if (isNew) await store(now.page, CHANGES.filter(({ in: place }) => place === 'portfolio'));
    // The newest snapshot of an account waits until the hiscores were asked for it. The game goes on writing meanwhile, as it
    // does for a player, so that one of now is there once they were.
    await until(`a day of use in ${useFile}`, 3 * MINUTE, () => {
      if (readProfile(profile)[useFile]?.days.length > 0) return true;
      game.write();
      return false;
    }, 5 * SECOND);
    return `${isNew ? `${bookFile} with a purchase and a mark, ` : ''}${useFile} with the gear a snapshot showed`;
  });

  if (!keepsNotes(expect)) report.skip('offers-noted', `${expect} keeps no notes of the offers`);
  else {
    await report.check('offers-noted', async () => {
      const wanted = { world: game.world, offers: [game.offer], broken: 0 };
      await until(`the offer in the notes of ${accountFile}`, MINUTE, () => {
        if (differences(wanted, lastNoted(profile, accountId)).length === 0) return true;
        game.write();
        return false;
      }, 5 * SECOND).catch(() => insist(differences(wanted, lastNoted(profile, accountId))));
      return `${game.offer.done} of ${game.offer.total} bought for ${game.offer.spent}, in world ${game.world}`;
    });
  }

  if (!keepsMarket(expect)) report.skip('market-noted', `${expect} does not ask where an account plays`);
  else {
    await report.check('market-noted', async () => {
      const wanted = { market: 'main', basis: 'seen', periods: 1 };
      await until(`${marketFile} to say that the account plays the main game`, 2 * MINUTE, () => {
        if (differences(wanted, marketNoted(profile, accountId)).length === 0) return true;
        game.write();
        return false;
      }, 5 * SECOND).catch(() => insist(differences(wanted, marketNoted(profile, accountId))));
      const { noPrices } = await now.page.evaluate('window.gearscape.portfolio.get()');
      insist(noPrices === null ? [] : [`Bank shows no prices: the market is "${noPrices?.market}"`]);
      return `seen in world ${game.world}, and Bank has its prices`;
    });
  }

  await report.check('gear-read', async () => {
    const [book, use] = ['portfolio', 'gear-use'].map((folder) => JSON.parse(planted[fileOf(otherId).replace('accounts', folder)]));
    const wanted = { accountId: otherId, days: use.days.length, prices: book.entries.filter(({ itemId }) => itemId === 6585).map(({ price }) => price) };
    insist(differences(wanted, await gearShown(now.page, { accountId: otherId, back: accountId, item: 'amulet of fury' })));
    return `${wanted.days} days of use, and an Amulet of fury bought for ${wanted.prices[0]}`;
  });

  await report.check('check-button', async () => {
    await openView(now.page, 'settings');
    await now.page.click('[data-action="check-update"]');
    const words = await now.page.wait('the answer', "document.querySelector('#banner .app-notice-text')?.textContent", 2 * MINUTE);
    await now.page.shot(file('06-check-for-updates.png'));
    if (words !== "You're up to date.") throw new Error(`it answered "${words}"`);
    return `it answered "${words}"`;
  });

  now.page.close();
  await endByWindow(now.pid, app.exe).catch((error) => report.note(`The new version was ended by force after its checks: ${error.message}`));
  await endAll(app.exe);

  const left = readProfile(profile);
  const { lost, added } = compareProfiles(before, left);
  if (added.length > 0) report.note(`New in the profile since the update: ${added.join(', ')}.`);
  const kept = (id, prefix, what) => report.check(id, () => {
    const names = Object.keys(before).filter((name) => name.startsWith(prefix));
    if (names.length === 0) throw new Error('there was nothing to compare');
    insist(lost.filter((text) => text.startsWith(prefix)));
    return what(names);
  });
  await kept('accounts', 'accounts/', (names) => `${names.length} files, compared value by value`);
  await kept('settings', 'settings.json', () => `${Object.keys(before['settings.json']).length} settings, compared value by value`);
  await kept('wiki-data', 'wiki-cache/', (names) => {
    const again = names.filter((name) => left[name].fetchedAt > before[name].fetchedAt).length;
    return `${names.length} files; ${again} of them downloaded again since, the others unchanged`;
  });

  const replaced = built === null ? from : `the build of ${shortCommit(built.commit)}`;
  if (!bridge.includes('geTrading')) report.skip('watchlist', `${replaced} has no watchlist, so there was none to keep`);
  else {
    await report.check('watchlist', () => {
      const lists = { 'before the update': before[accountFile], 'after it': left[accountFile] };
      insist(Object.entries(lists).flatMap(([when, account]) => differences({ watchlist: seeded.watchlist }, account?.manual?.trading).map((what) => `${when}: ${what}`)));
      return `${seeded.watchlist.length} items with their notes and targets`;
    });
  }

  if (!recordsTrades) report.skip('trades', `${replaced} records no trades, so there were none to keep`);
  else {
    // Read once more by the code the app itself reads them with.
    await report.check('trades', async () => {
      insist(lost.filter((text) => text.startsWith('trades/')));
      const { trades } = await createTrades({ dir: path.join(profile, 'trades') }).get(left[accountFile]);
      insist(differences({ trades: seeded.trades }, { trades }));
      return `${trades.length} trades with every buy and sale`;
    });
  }

  await report.check('gear-kept', () => {
    insist([...changedFiles(planted, gearFiles(profile)), ...lost.filter((text) => GEAR_FOLDERS.some((folder) => text.startsWith(`${folder}/`)))]);
    return Object.keys(planted).join(', ');
  });

  await report.check('noted', () => {
    const { installed } = left['settings.json'];
    insist(updateNoted(installed, { from, expect, clickedAt }));
    return `${installed.version}, before it ${installed.previous}`;
  });

  await report.check('smoke', async () => {
    const { code, output } = await runToEnd(app.exe, ['--smoke'], { env: { ...cleanEnv, GEARSCAPE_SMOKE_SEED: smokeProfile }, ms: 3 * MINUTE });
    writeFileSync(file('smoke.log'), output);
    const verdict = smokeVerdict(output);
    if (verdict === null) throw new Error(`it gave no verdict (exit code ${code})`);
    if (!verdict.ok || code !== 0) throw new Error(`${verdict.line} (exit code ${code})`);
    return verdict.line;
  });
}

// command: the command line of a process. → what stands behind the program.
const argumentsOf = (command) => (command ?? '').replace(/^("[^"]*"|\S+)\s*/, '');

// Closes the app by its window and waits until it is gone.
async function endByWindow(pid, exe) {
  const begun = Date.now();
  if (!(await closeWindow(pid))) throw new Error('it has no window to close');
  await until('the app to end', MINUTE, async () => !mainProcesses(await processes(), exe).some((each) => each.pid === pid));
  return `gone ${((Date.now() - begun) / SECOND).toFixed(1)} s after its window was closed`;
}

// Whatever still runs of the installed app is ended, so that the next start is a start.
async function endAll(exe) {
  for (const { pid } of mainProcesses(await processes(), exe)) endTree(pid);
  await until('the app to be gone', MINUTE, async () => (await processes()).every(({ path: at }) => (at ?? '').toLowerCase() !== exe.toLowerCase()));
}

async function updateCheck({ env, say }) {
  const out = env.UPDATE_CHECK_OUT || path.join(env.RUNNER_TEMP, 'update-check');
  mkdirSync(out, { recursive: true });
  const built = builtHere(env);
  const report = createReport(built === null ? CHECKS : checksOfBuild(CHECKS, built.commit), say);
  Object.assign(report.facts, { from: env.UPDATE_FROM || undefined, expect: env.UPDATE_EXPECT || undefined, commit: built?.commit });
  const started = {};
  try {
    await steps({ env, out, report, started });
  } catch (error) {
    report.note(`The run ended early: ${error.message}`);
  }
  if (started.exe !== undefined) await endAll(started.exe).catch(() => {});
  const result = report.result();
  writeFileSync(path.join(out, 'result.json'), `${JSON.stringify(result, null, 2)}\n`);
  writeFileSync(path.join(out, 'summary.md'), markdown(result));
  if (env.GITHUB_STEP_SUMMARY) appendFileSync(env.GITHUB_STEP_SUMMARY, markdown(result));
  return result.sound;
}

// Every place where an installed GearScape or its data would be: those of today's installer and
// updater, and that of the one before 2.4.2.
async function lookAround(env) {
  const folders = [
    path.join(env.APPDATA, 'GearScape'),
    path.join(env.LOCALAPPDATA, 'Programs', 'GearScape'),
    path.join(env.LOCALAPPDATA, 'GearScape'),
    path.join(env.LOCALAPPDATA, 'gearscape-updater'),
  ];
  return { installed: await installedApps(), folders: folders.filter((folder) => existsSync(folder)) };
}

// → the exit code. look and run are for the tests: they stand for looking at this computer and for
// the check itself, and neither is touched where the check may not run.
export async function main({ env = process.env, platform = process.platform, look = lookAround, run = updateCheck, say = console.log } = {}) {
  let reasons = notThrowaway(env, platform);
  if (reasons.length === 0) reasons = leftovers(await look(env));
  if (reasons.length > 0) {
    say(`The update check refuses to run: ${reasons.join('; ')}. It installs and ends GearScape, so it runs only in the workflows update-check and update-check-build.`);
    return 2;
  }
  return (await run({ env, say })) ? 0 : 1;
}

if (isEntryPoint(import.meta.url)) process.exit(await main());
