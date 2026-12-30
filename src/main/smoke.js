// Smoke check: decides whether one run of the app was healthy.
// It collects everything that counts as a failure (renderer console errors,
// a dead renderer, a failed load, a preload error, main-process exceptions,
// a request that would have left the machine) and reports once: a short while
// after the renderer says it is ready and the checks of the main process are
// through, or when one of the two never happens. It also holds the rule for
// what a smoke run does with a request of the page, what a run that was
// started on a seeded profile must show, and the two task changes such a run
// drives. No Electron import, so it runs in tests; the preload bundles it too,
// so it imports nothing.

export const READY_CHANNEL = 'gs:ready';
// A seeded run opens every view with data in it and checks every setup of the
// fixtures in the main process, which takes longer than the first screen of an
// empty profile.
export const SMOKE_TIMEOUT_MS = 30000;
export const SMOKE_SETTLE_MS = 1000;

// The bosses of the hiscores, each of which has a row in the boss table. A
// seeded run must account for every one of them.
export const SMOKE_BOSS_COUNT = 71;

// A transparent picture of one pixel, as base64 of a PNG file. A smoke run
// answers every request for a wiki image with it.
export const SMOKE_PIXEL_PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVR42mNgAAIAAAUAAen63NgAAAAASUVORK5CYII=';

// Where the page takes its pictures of items and skills from.
const WIKI_HOST = 'oldschool.runescape.wiki';
const WIKI_IMAGE_PATH = '/images/';
// Addresses that name nothing outside the machine, whatever follows the scheme.
const LOCAL_SCHEMES = new Set(['file:', 'data:', 'blob:', 'about:', 'devtools:', 'chrome-extension:']);
const NETWORK_SCHEMES = new Set(['http:', 'https:', 'ws:', 'wss:']);
// The page itself and, under the development launcher, a local server.
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

const IMAGE_EXPECTATIONS = ['none', 'some'];

const messageOf = (error) => (error instanceof Error ? error.message : String(error));

export function isSmokeRun(argv, env) {
  return argv.includes('--smoke') || env.GEARSCAPE_SMOKE === '1';
}

// The folder a seeded smoke run copies into its profile before the app starts,
// or null for a run on an empty profile.
export function smokeSeedDir(env) {
  const dir = env.GEARSCAPE_SMOKE_SEED;
  return typeof dir === 'string' && dir !== '' ? dir : null;
}

// The market the account of that folder plays in. The run is told, since a character of the main game that lost its prices would
// else pass for one that has none on purpose.
export const smokeMarket = (env) => (env.GEARSCAPE_SMOKE_MARKET === 'hardcore' ? 'hardcore' : 'main');

// The file of a seed folder that answers a request of the app itself, or null for one that has no
// answer. The averaged prices and the price histories are held in memory only, so the profile cannot
// bring them, and without them GE Trading lists no flip and recommends none. The averages of any past
// hour, from which Bank reads the change over 30 days, are one file, and those of the last whole hour are the ones of now.
export function smokeAnswerFile(url, now = Date.now()) {
  const item = /^https:\/\/prices\.runescape\.wiki\/[^?#]*\/timeseries\?id=(\d+)&lookback=\w+$/.exec(url)?.[1];
  if (item !== undefined) return `answers/timeseries-${item}.json`;
  const hour = /^https:\/\/prices\.runescape\.wiki\/[^?#]*\/1h\?timestamp=(\d+)$/.exec(url)?.[1];
  if (hour !== undefined) return now / 1000 - Number(hour) < 3 * 3600 ? 'answers/1h.json' : 'answers/1h-past.json';
  const name = /^https:\/\/prices\.runescape\.wiki\/[^?#]*\/(5m|1h)$/.exec(url)?.[1];
  return name === undefined ? null : `answers/${name}.json`;
}

// What a smoke run does with a request of the page:
//   'image'     a picture of the wiki; answered inside the app with SMOKE_PIXEL_PNG
//   'local'     the page's own files and its dev server; passes
//   'outbound'  everything else, and an address that cannot be read; cancelled
export function smokeRequestRule(url) {
  let target;
  try {
    target = new URL(url);
  } catch {
    return 'outbound';
  }
  // `host` holds the port, so the wiki under another port is not the wiki.
  if (target.protocol === 'https:' && target.host === WIKI_HOST && target.pathname.startsWith(WIKI_IMAGE_PATH)) return 'image';
  if (LOCAL_SCHEMES.has(target.protocol)) return 'local';
  if (NETWORK_SCHEMES.has(target.protocol) && LOCAL_HOSTS.has(target.hostname)) return 'local';
  return 'outbound';
}

// The host of an address and nothing else of it: a path can hold a player's name.
function hostOf(url) {
  try {
    return new URL(url).host || 'an address without a host';
  } catch {
    return 'an address that cannot be read';
  }
}

export function createSmokeCheck({ onDone, timeoutMs = SMOKE_TIMEOUT_MS, settleMs = SMOKE_SETTLE_MS }) {
  const problems = [];
  const counts = { images: 0, outbound: 0 };
  const outboundHosts = new Set();
  let images = null; // 'none' | 'some' once the run says what it expects
  let done = false;
  let ready = false;
  let settled = false; // the settle period after `ready` is over
  let holds = 0; // promises the verdict still waits for
  let settleTimer = null;

  const problem = (reason) => {
    if (!done) problems.push(String(reason));
  };

  const finish = () => {
    if (done) return;
    // Counted over the whole run, so this is asked last.
    if (images === 'none' && counts.images > 0) {
      problem(`${counts.images} wiki ${counts.images === 1 ? 'image was' : 'images were'} asked for where none is shown`);
    }
    if (images === 'some' && counts.images === 0) problem('no item icon was asked for');
    done = true;
    clearTimeout(timeoutTimer);
    clearTimeout(settleTimer);
    onDone({ ok: problems.length === 0, problems: [...problems], counts: { ...counts } });
  };

  const timeoutTimer = setTimeout(() => {
    problem(
      ready
        ? `the checks of the main process did not finish within ${timeoutMs} ms`
        : `renderer did not send ${READY_CHANNEL} within ${timeoutMs} ms`,
    );
    finish();
  }, timeoutMs);

  return {
    problem,

    // webContents: anything with on(event, listener), i.e. Electron's WebContents.
    watch(webContents) {
      webContents.on('console-message', (event) => {
        if (event.level !== 'error') return;
        problem(`console error: ${event.message} (${event.sourceId}:${event.lineNumber})`);
      });
      webContents.on('render-process-gone', (_event, details) => {
        problem(`render process gone: ${details.reason}`);
      });
      webContents.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL) => {
        problem(`did-fail-load: ${errorCode} ${errorDescription} ${validatedURL}`);
      });
      webContents.on('preload-error', (_event, preloadPath, error) => {
        problem(`preload error: ${error.message} (${preloadPath})`);
      });
    },

    // The renderer is up. Errors often arrive just after first paint, so the
    // verdict waits settleMs before it is given.
    ready() {
      if (done || ready) return;
      ready = true;
      settleTimer = setTimeout(() => {
        settled = true;
        if (holds === 0) finish();
      }, settleMs);
    },

    // The verdict also waits until `promise` has settled; the timeout still
    // ends a run in which it never does. A rejection is a problem of the run.
    hold(promise) {
      if (done) return;
      holds += 1;
      Promise.resolve(promise)
        .catch((error) => problem(messageOf(error)))
        .finally(() => {
          holds -= 1;
          if (settled && holds === 0) finish();
        });
    },

    // One request of the page. → 'image' | 'local' | 'outbound', which tells
    // the caller what to do with it (see smokeRequestRule). Images are counted;
    // an outbound request is counted and is a problem, named once per host.
    request(url) {
      const kind = smokeRequestRule(url);
      if (done) return kind;
      if (kind === 'image') counts.images += 1;
      if (kind === 'outbound') {
        counts.outbound += 1;
        const host = hostOf(url);
        if (!outboundHosts.has(host)) problem(`outbound request to ${host}`);
        outboundHosts.add(host);
      }
      return kind;
    },

    // Whether the run must ask for wiki images: 'none' for a profile that shows
    // no picture, 'some' for one that shows items. Checked when the verdict is
    // given, so a stand-in that never saw the page's pictures fails the run
    // instead of letting them load from the wiki unnoticed.
    expectImages(kind) {
      if (!IMAGE_EXPECTATIONS.includes(kind)) throw new RangeError(`expectImages: 'none' or 'some', got ${String(kind)}`);
      images = kind;
    },
  };
}

// The seeded account is on a Slayer task of this tier (scripts/smoke-profile.mjs): one without
// a gear table of its own and with a boss to choose, so that its setup is a general table.
const SMOKE_TIER = 'T2';
// The two ways a setup is shown, in the order the seeded run asks for them.
const SETUP_MODES = ['bank', 'recommended'];
// The choice of a Slayer task that is its own setup, beside its bosses and special monsters.
const OWN_SETUP = 'generic';

// What one setup of the seeded task must show in `mode`: a result, opened on a general table,
// with the default list of what to bring in Recommended, and in bank mode the inventory GearScape
// packs in its place (the full trip, trip.js); in bank mode also the line of what the task requires
// beside the gear and a shield that is worn because the task asks for it (plan D13). In both modes
// it says what to pray against the task's monsters (the prayer rulings, P3): the seeded monster
// rows say what they attack with.
function slayerSetupProblems(setup, mode) {
  const result = setup?.result ?? null;
  if (result === null) return [`the Slayer setup has no result in ${mode} mode`];
  if (setup.mode !== mode) return [`the Slayer setup was asked for in ${mode} mode and came in ${setup.mode} mode`];

  const problems = [];
  const first = (setup.variants ?? []).find((variant) => variant.isDefault === true);
  if (first?.source !== 'wikiGeneric') problems.push(`the Slayer setup does not open on a general table in ${mode} mode`);
  if (mode === 'bank' && !(result.required?.length > 0)) problems.push('the Slayer setup has no required line in bank mode');
  if (mode !== 'bank' && (result.checklist === null || result.checklist === undefined)) problems.push(`the Slayer setup has no checklist in ${mode} mode`);
  const packed = (result.inventories ?? []).some((inventory) => (inventory?.trip?.lines ?? []).some((line) => line?.code === 'TRIP_NO_WIKI'));
  if (mode === 'bank' && !packed) problems.push('the Slayer setup packs no trip in bank mode');
  if (mode === 'bank' && result.slots?.shield?.reason?.code !== 'REQUIRED') problems.push('the Slayer setup wears no required shield in bank mode');
  if (!(setup.prayer?.parts?.length > 0)) problems.push(`the Slayer setup says nothing of what to pray in ${mode} mode`);
  return problems;
}

// The Slayer task of the seeded account and the setup the Slayer view shows for it, in both
// modes. The mode is a setting the engines read when a setup is asked for, so it is set for
// each, and the one the settings held is put back whatever happens. This runs first, before the
// page has opened the views whose smoke steps change the mode themselves.
// → { problems: [string], task: the task of the SlayerView, or null where it shows none }
async function slayerProblems({ engines, settings }, accountId) {
  const view = await engines.slayer(accountId);
  const task = view?.state === 'task' ? view.task : null;
  if (task === null || task === undefined || typeof task.shown !== 'string') return { problems: ['the seeded run shows no Slayer task'], task: null };

  const problems = [];
  if (task.tier !== SMOKE_TIER) problems.push(`the seeded Slayer task is ${task.tier ?? 'without a tier'}, not ${SMOKE_TIER}`);
  if (!(task.choices ?? []).some((choice) => choice.id !== OWN_SETUP)) problems.push('the seeded Slayer task offers no choice');

  const before = settings.get().setupMode;
  try {
    for (const mode of SETUP_MODES) {
      await settings.set({ setupMode: mode });
      // As the Slayer view asks: the activity it shows, no variant (the default), no monster.
      const setup = await engines.setup(accountId, { activityId: task.shown, variantId: null, onTask: false, monster: null });
      problems.push(...slayerSetupProblems(setup, mode));
    }
  } finally {
    await settings.set({ setupMode: before });
  }
  return { problems, task };
}

// --- Getting there in a seeded run (Getting there plan, task 9) ----------------------------------

const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const listOf = (value) => (Array.isArray(value) ? value : []);
const isText = (value) => typeof value === 'string' && value !== '';

// The places a TravelView draws with their routes: those of its groups, then a Konar task's other
// places (the places that need an unlock are drawn without theirs).
const routedPlaces = (view) => [...listOf(view.groups).flatMap((group) => listOf(group?.places)), ...listOf(view.elsewhere?.places)].filter(isRecord);
// The ways of a route: the suggestion, the other ways and those that need an unlock.
const waysOf = (route) => (isRecord(route) ? [route.suggested, ...listOf(route.others), ...listOf(route.locked)].filter(isRecord) : []);

// Whether a suggested way is open as the view itself says it: the way is met, and every step of it
// that holds a method that is no connector holds one that is met (plan D3, D6). The check of the
// dry run (scripts/dry-run-travel.mjs, task 8) also holds each such method against its row of the
// table; that reads files, which this module cannot, and test/scripts/smokeProfile.test.js runs it
// on the views of the seeded profile.
function suggestionOpen(way) {
  if (way.status !== 'met') return false;
  return listOf(way.steps).every((step) => {
    const methods = listOf(step?.methods).filter(isRecord);
    return methods.every((method) => method.connector === true) || methods.some((method) => method.connector !== true && method.status === 'met');
  });
}

// view: what engines.travel() answered. what: the words that name it in each line.
// → [string]: a view that is not there; a missing dataset; no place; no place drawn with a way; a
// place drawn without a route (the seeded profile holds the travel page of every place of the two
// views it is asked for: scripts/smoke-profile.mjs); a suggestion that is not open.
function travelViewProblems(view, what) {
  if (!isRecord(view)) return [`${what} was not answered`];
  const problems = [];
  const missing = listOf(view.missing).filter(isText);
  if (missing.length > 0) problems.push(`${what} misses ${missing.join(', ')}`);
  const places = routedPlaces(view);
  if (places.length + listOf(view.lockedPlaces).length === 0) return [...problems, `${what} shows no place`];
  if (!places.some((place) => waysOf(place.route).length > 0)) problems.push(`${what} shows no way`);
  for (const place of places) {
    const label = isText(place.label) ? place.label : String(place.page ?? place.key);
    if (!isRecord(place.route) || isRecord(place.route.empty)) problems.push(`${what}: the place "${label}" has no route, though the seeded profile holds its page`);
    else if (isRecord(place.route.suggested) && !suggestionOpen(place.route.suggested)) problems.push(`${what}: the suggested way at "${label}" is not open`);
  }
  return problems;
}

// Getting there as the page's smoke steps open it: for the boss the Bosses view opens (the first row
// of the list with a setup outside the Wilderness), and for the Slayer task with the first monster of its row "Killing"
// picked, as the Slayer view picks it. boss: that row, or null where the list has none. task: the
// task of the SlayerView, or null where it shows none. → [string]
async function travelProblems(engines, accountId, { boss, task }) {
  const problems = [];
  if (boss) {
    const view = await engines.travel(accountId, { activityId: `boss:${boss.key}` });
    problems.push(...travelViewProblems(view, `Getting there of the boss "${isText(boss.name) ? boss.name : boss.key}"`));
  }
  if (task) {
    const monster = listOf(task.monsters).find((each) => isRecord(each) && isText(each.page))?.page ?? null;
    if (monster === null) problems.push('the seeded Slayer task has no monster to pick');
    else {
      const view = await engines.travel(accountId, { activityId: task.activityId, monster });
      problems.push(...travelViewProblems(view, `Getting there of the Slayer task "${task.name}" with "${monster}" picked`));
    }
  }
  return problems;
}

// --- Where the account of a seeded run plays -----------------------------------------------------

// noPrices: of the answer of a page. market: the one the account plays in (smokeMarket). what: the words that name the page.
// → [string]: a page that has prices where the account gets none, gives another reason, or has none where the account gets them.
function marketProblems({ noPrices }, market, what) {
  const said = isRecord(noPrices) ? noPrices.market : 'main';
  return said === market ? [] : [`${what} says that the account plays "${said}", not "${market}"`];
}

// --- A Wilderness boss in a seeded run (the Wilderness plan, task 9) -----------------------------

// The alternatives of the Recommended lists of a result, wherever they stand.
const altsOfResult = (result) => Object.values(isRecord(result?.slots) ? result.slots : {})
  .flatMap((slot) => listOf(slot?.rows))
  .flatMap((row) => listOf(row?.parts))
  .flatMap((part) => listOf(part?.tiers))
  .flatMap((tier) => listOf(tier?.alts))
  .filter(isRecord);

// What the setup of a Wilderness boss must show in `mode`: a result with what it risks; in bank
// mode picked for risk, with a figure; in Recommended the loss of every alternative that names an
// item or a group (ruling 9, D29). For an account that gets no prices the setup is held back in bank mode, and nothing says what
// it costs. setup: what engines.setup() answered. what: the words that name the boss. market: as marketProblems takes it.
// → [string]
function wildernessSetupProblems(setup, mode, what, market) {
  const result = setup?.result ?? null;
  if (result === null) return [`${what} has no setup in ${mode} mode`];
  if (setup.mode !== mode) return [`${what} was asked for in ${mode} mode and came in ${setup.mode} mode`];
  if (!isRecord(result.risk)) return [`${what} has a setup without its risk in ${mode} mode`];
  if (market !== 'main') {
    const priced = altsOfResult(result).filter((alt) => isRecord(alt.risk)).length;
    return [
      ...(mode === 'bank' && !isRecord(result.withheld) ? [`${what} is not held back without prices in bank mode`] : []),
      ...(typeof result.risk.total === 'number' ? [`${what} has a figure without prices in ${mode} mode`] : []),
      ...(priced > 0 ? [`${what} says without prices what ${priced} ${priced === 1 ? 'alternative costs' : 'alternatives cost'} to lose in ${mode} mode`] : []),
    ];
  }
  if (mode === 'bank') {
    const problems = [];
    if (result.risk.active !== true) problems.push(`${what} is not picked for risk in bank mode`);
    if (typeof result.risk.total !== 'number') problems.push(`${what} has no figure in bank mode`);
    return problems;
  }
  const alts = altsOfResult(result).filter((alt) => alt.ref?.kind === 'item' || alt.ref?.kind === 'group');
  const without = alts.filter((alt) => !isRecord(alt.risk)).length;
  if (alts.length === 0) return [`${what} has no alternative in recommended mode`];
  return without === 0 ? [] : [`${what} has ${without} ${without === 1 ? 'alternative' : 'alternatives'} without risk in recommended mode`];
}

// The setup of the first boss of the list with a setup and a zone, as the Bosses view's smoke steps
// open it: no variant (the default), in both modes, at the settings of the profile (the switch on).
// The mode is put back whatever happens, as in slayerProblems(). boss: that row. → [string]
async function wildernessProblems({ engines, settings }, accountId, boss, market) {
  const what = `the Wilderness boss "${isText(boss.name) ? boss.name : boss.key}"`;
  const problems = [];
  const before = settings.get().setupMode;
  try {
    for (const mode of SETUP_MODES) {
      await settings.set({ setupMode: mode });
      const setup = await engines.setup(accountId, { activityId: `boss:${boss.key}`, variantId: null, onTask: false, monster: null });
      problems.push(...wildernessSetupProblems(setup, mode, what, market));
    }
  } finally {
    await settings.set({ setupMode: before });
  }
  return problems;
}

// --- Skilling in a seeded run (the stage 3b part 2 plan, task 4) ----------------------------------

// The skills of the grid: every skill that is not trained by fighting.
export const SMOKE_SKILL_COUNT = 17;
// The skill whose general setup is asked for, the first the Skilling view's smoke steps open. The bank
// of the profile holds a pickaxe.
const SMOKE_SKILL = Object.freeze({ key: 'mining', name: 'Mining' });

// What the general setup of a skill must show in `mode`: in bank mode something worn, in Recommended a
// list. setup: what engines.setup() answered. → [string]
function skillSetupProblems(setup, mode) {
  const what = `the general setup of ${SMOKE_SKILL.name}`;
  const result = setup?.result ?? null;
  if (result === null) return [`${what} has no result in ${mode} mode`];
  if (setup.mode !== mode) return [`${what} was asked for in ${mode} mode and came in ${setup.mode} mode`];
  const slots = Object.values(isRecord(result.slots) ? result.slots : {});
  if (mode === 'bank') return slots.some((slot) => isRecord(slot?.pick)) ? [] : [`${what} wears nothing in bank mode`];
  return slots.some((slot) => listOf(slot?.rows).length > 0) ? [] : [`${what} lists nothing in recommended mode`];
}

// The Skilling page as its smoke steps open it: the grid with every skill, the pickaxe of the bank beside
// Mining, and the general setup of that skill in both modes; the setups of the other skills and places
// are the self check's. The mode is put back whatever happens, as in slayerProblems(). → [string]
async function skillingProblems({ engines, settings }, accountId) {
  const view = await engines.skills(accountId);
  if (!isRecord(view)) return ['the seeded run has no Skilling page'];
  const problems = [];
  const skills = listOf(view.skills).filter(isRecord);
  if (skills.length !== SMOKE_SKILL_COUNT) problems.push(`the Skilling page has ${skills.length} skills, not ${SMOKE_SKILL_COUNT}`);
  if (!isRecord(skills.find((skill) => skill.key === SMOKE_SKILL.key)?.tool)) problems.push('the Skilling page names no pickaxe of the bank');
  const before = settings.get().setupMode;
  try {
    for (const mode of SETUP_MODES) {
      await settings.set({ setupMode: mode });
      const setup = await engines.setup(accountId, { activityId: `skilling:${SMOKE_SKILL.key}`, variantId: null, onTask: false, monster: null });
      problems.push(...skillSetupProblems(setup, mode));
    }
  } finally {
    await settings.set({ setupMode: before });
  }
  return problems;
}

// --- Upgrades in a seeded run (the stage 3b part 2 plan, task 7) -----------------------------------

// The Upgrades page as its smoke steps open it: the list of the bank of the profile, with an entry that is
// better at a boss, and that boss opened on the setup the entry names, as the page's "Setup" opens it. Which
// items are in the list, and that each is worn where it is said to be, is the dry run's (U7). → [string]
async function upgradesProblems(engines, accountId) {
  const view = await engines.upgrades(accountId);
  if (!isRecord(view)) return ['the seeded run has no Upgrades page'];
  if (view.state !== 'ok') return ['the Upgrades page of the seeded run does not know the bank of the profile'];
  const places = listOf(view.groups).flatMap((group) => listOf(group?.entries)).flatMap((entry) => listOf(entry?.at));
  const at = places.find((place) => isText(place?.activityId) && place.activityId.startsWith('boss:') && isText(place.variantId));
  if (at === undefined) return ['the Upgrades page of the seeded run names no entry better at a boss'];
  const setup = await engines.setup(accountId, { activityId: at.activityId, variantId: at.variantId, onTask: false, monster: null });
  const came = setup?.chosen?.variantId ?? 'none';
  return came === at.variantId ? [] : [`the setup of ${at.name} was asked for on "${at.setup}" (${at.variantId}) and came on ${came}`];
}

// --- Progress in a seeded run (the stage 3b part 1 plan, task 12, D27, 5.11) ----------------------

// The quests the seeded account leaves open (scripts/smoke-profile.mjs): the one that locks a boss of
// the list, and one more, so that the Quests tab has a quest to open with the items it needs.
export const SMOKE_OPEN_QUESTS = Object.freeze(['Desert Treasure II - The Fallen Empire', "Cook's Assistant"]);
// The diary pages the seeded profile holds: the four of the progress fixtures.
export const SMOKE_DIARY_AREAS = 4;
const DIARY_TIER_COUNT = 4;
// The seeded account's Combat Achievement points, by the invented progress of the mid bank
// (test/fixtures/progress/sections.json): Easy and Medium complete and 30 Hard tasks, at 1, 2 and 3
// points a task: 41 × 1 + 64 × 2 + 30 × 3 = 41 + 128 + 90 = 259.
export const SMOKE_CA_POINTS = 259;

// What the progress views of the seeded account must show, as the views' smoke steps open them: Next
// steps with steps in two groups at least, which keep the rules of the list (checkProgress, where it is
// given: this module imports nothing, src/main/index.js hands it in); the page of the first step of each
// type, of that type's kind; the Quests tab with the two quests left open not started and every other
// quest finished; the Achievement Diaries tab with the four areas of the profile, four tiers each; and
// the Combat Achievements tab with the points of the account and its task list. → [string]
async function progressProblems(engines, accountId, checkProgress) {
  const next = await engines.progress(accountId);
  if (!isRecord(next)) return ['the seeded run has no Next steps'];
  const problems = [];
  const groups = listOf(next.groups).filter((group) => listOf(group?.goals).length > 0);
  if (groups.length < 2) problems.push(`Next steps has steps in ${groups.length} ${groups.length === 1 ? 'group' : 'groups'}, not in two at least`);
  if (typeof checkProgress === 'function') problems.push(...checkProgress(next).map((line) => `Next steps: ${line}`));

  const goals = [next.pinned, ...groups.flatMap((group) => group.goals)].filter(isRecord);
  for (const type of [...new Set(goals.map((goal) => goal.type))]) {
    const goal = goals.find((each) => each.type === type);
    const detail = await engines.goal(accountId, goal.id);
    if (!isRecord(detail) || detail.goal?.id !== goal.id) problems.push(`the page of the step "${goal.id}" was not answered`);
    else if (detail.panel?.kind !== type) problems.push(`the page of the step "${goal.id}" is of the kind ${detail.panel?.kind ?? 'none'}, not ${type}`);
  }

  const quests = await engines.quests(accountId);
  const rows = listOf(quests?.rows).filter(isRecord);
  if (rows.length === 0) problems.push('the Quests tab lists no quest');
  for (const name of SMOKE_OPEN_QUESTS) {
    const row = rows.find((each) => each.name === name);
    if (row === undefined) problems.push(`the Quests tab does not list "${name}"`);
    else if (row.state !== 'NOT_STARTED') problems.push(`the Quests tab says "${name}" is ${row.state ?? 'not known'}, though the profile leaves it not started`);
  }
  const unfinished = rows.filter((row) => !SMOKE_OPEN_QUESTS.includes(row.name) && row.state !== 'FINISHED').length;
  if (unfinished > 0) problems.push(`the Quests tab says ${unfinished} other ${unfinished === 1 ? 'quest is' : 'quests are'} not finished, though the profile finishes every other quest`);

  const diaries = await engines.diaries(accountId);
  const areas = listOf(diaries?.areas).filter(isRecord);
  if (areas.length !== SMOKE_DIARY_AREAS) problems.push(`the Achievement Diaries tab has ${areas.length} areas, the profile ${SMOKE_DIARY_AREAS}`);
  for (const area of areas) if (listOf(area.tiers).length !== DIARY_TIER_COUNT) problems.push(`the area "${area.area}" has ${listOf(area.tiers).length} tiers`);

  const combat = await engines.combat(accountId);
  if (combat?.points !== SMOKE_CA_POINTS) problems.push(`the Combat Achievements tab says ${combat?.points ?? 'no'} points, the profile's are ${SMOKE_CA_POINTS}`);
  if (combat?.tasksKnown !== true) problems.push('the Combat Achievements tab does not know the tasks, though the profile holds the task list');
  return problems;
}

// --- Bank in a seeded run -------------------------------------------------------------------------

// The gear of the seeded account a run looks at, by the key of its family. Each has a part of its own in the
// profile (scripts/smoke-gear.mjs): what was paid for the first three is known from a record of another kind each,
// one is worn, one was not seen in use, and one was bought in the snapshot of the exporter alone.
export const SMOKE_GEAR = Object.freeze({
  typed: 'amulet of fury', trade: 'berserker ring', offer: "ahrim's robetop", worn: 'abyssal whip', idle: 'archers ring', arriving: "guthan's helm",
});
// The setup saved in RuneLite that has the worn one.
export const SMOKE_SAVED_SETUP = 'Slayer';

// The page is never kept waiting for the prices of 30 days ago, for what the bosses need and for what the snapshot
// says, so they are missing from the first answers.
const PORTFOLIO_MS = 15000;
const PORTFOLIO_POLL_MS = 250;
const hasOffer = (item) => listOf(item?.history).some((row) => row?.kind === 'offer');

// The Bank page as its smoke steps open it: what the gear cost from each kind of record, its use, the change over 30
// days, what is worth a look, the bosses and the saved setup that need the worn one, and the offer of the snapshot,
// which shows that the exporter's file was followed. An account that gets no prices has the use and the offer, and no figure.
// market: as marketProblems takes it. → [string]
async function portfolioProblems({ portfolio }, accountId, market) {
  const until = Date.now() + PORTFOLIO_MS;
  let view;
  let arriving;
  for (;;) {
    view = await portfolio.view(accountId);
    if (!isRecord(view)) return ['the seeded run has no portfolio'];
    arriving = await portfolio.item(accountId, SMOKE_GEAR.arriving);
    const isComplete = view.month !== 'waiting' && !['waiting', 'renewing'].includes(view.needs) && hasOffer(arriving);
    if (isComplete || Date.now() >= until) break;
    await new Promise((resolve) => {
      setTimeout(resolve, PORTFOLIO_POLL_MS);
    });
  }

  if (view.premium !== true) return ['the portfolio of the seeded run is not the one with premium'];
  const problems = [];
  const itemOf = (key) => (isRecord(view.items?.[key]) ? view.items[key] : null);
  const problemsOfUse = () => ['worn', 'idle'].flatMap((state) => {
    const found = itemOf(SMOKE_GEAR[state])?.use?.state ?? 'not known';
    return found === state ? [] : [`the portfolio says of "${SMOKE_GEAR[state]}" that it is ${found}, not ${state}`];
  });
  problems.push(...marketProblems(view, market, 'the portfolio'));
  if (listOf(view.unread).length > 0) problems.push(`the portfolio could not read: ${view.unread.join(', ')}`);
  if (view.watch?.state !== 'ready') problems.push(`the days of use in the portfolio are ${view.watch?.state ?? 'not known'}, not ready`);
  if (market !== 'main') {
    const priced = Object.keys(isRecord(view.items) ? view.items : {}).filter((key) => ['value', 'cost', 'month'].some((part) => (itemOf(key)?.[part] ?? null) !== null));
    if (priced.length > 0) problems.push(`the portfolio has figures without prices of: ${priced.join(', ')}`);
    problems.push(...problemsOfUse());
    if (!hasOffer(arriving)) problems.push(`the offer for "${SMOKE_GEAR.arriving}" in the snapshot was not seen`);
    return problems;
  }

  if (view.month !== 'ready') problems.push(`the prices of 30 days ago are ${view.month}, not ready`);
  if (view.needs !== 'ready') problems.push(`which bosses need the gear is ${view.needs}, not ready`);
  for (const source of ['typed', 'trade', 'offer']) {
    if (!listOf(itemOf(SMOKE_GEAR[source])?.cost?.sources).includes(source)) problems.push(`the portfolio does not know what "${SMOKE_GEAR[source]}" cost from the ${source === 'typed' ? 'typed purchase' : source}`);
  }
  problems.push(...problemsOfUse());
  if (view.month === 'ready' && !isRecord(itemOf(SMOKE_GEAR.typed)?.month)) problems.push('the portfolio knows no change over 30 days');
  if (view.needs === 'ready') {
    if (listOf(view.look).length === 0) problems.push('nothing in the portfolio is worth a look');
    const worn = await portfolio.item(accountId, SMOKE_GEAR.worn);
    if (listOf(worn?.needs).length === 0) problems.push(`the portfolio names no boss for "${SMOKE_GEAR.worn}"`);
    if (!listOf(worn?.saved).includes(SMOKE_SAVED_SETUP)) problems.push(`the portfolio does not name the setup "${SMOKE_SAVED_SETUP}" of "${SMOKE_GEAR.worn}"`);
  }
  if (!hasOffer(arriving)) problems.push(`the offer for "${SMOKE_GEAR.arriving}" in the snapshot was not seen`);
  return problems;
}

// What a run on the seeded profile must show once the services are built: an
// active account, the Slayer task it is on with the setup of that task, a boss
// list that accounts for every boss and holds one with a setup outside the
// Wilderness and one of the Wilderness, setups that keep their rules, the
// Wilderness boss's setup with what it risks in both modes, Getting there of
// the first boss and of the task with a monster picked, each with a way, the
// Skilling page (skillingProblems), the Upgrades page (upgradesProblems), the
// progress views (progressProblems) and the Bank page (portfolioProblems).
// sync: the sync service ({ refresh() → state }). engines: the engines
// ({ bosses(id), selfCheck(id), slayer(id), setup(id, asked), travel(id, asked), skills(id),
// upgrades(id), progress(id), goal(id, goalId), quests(id), diaries(id), combat(id),
// portfolio: { view(id), item(id, key) } }).
// settings: the app settings ({ get(), set(patch) }); the setup mode is changed
// while the Slayer setup, the Wilderness boss's and Mining's are asked for, and
// put back.
// checkProgress: the rules of Next steps (src/shared/progress/check.js), which
// src/main/index.js hands in; left out, they are not checked.
// market: where the account of the profile plays (smokeMarket). Where that is not the main game it gets no prices, and the run
// holds the boss list, the Wilderness boss and the Bank page to saying so and to giving no figure.
// → [string]: the problems, [] for a sound run. Rejects when a service does.
export async function seededRunProblems({ sync, engines, settings, checkProgress = null, market = 'main' }) {
  const { activeId } = await sync.refresh();
  if (!activeId) return ['the seeded run has no active account'];
  const { problems, task } = await slayerProblems({ engines, settings }, activeId);
  const list = await engines.bosses(activeId);
  if (!list) return [...problems, 'the seeded run has no boss list for its account'];

  problems.push(...marketProblems(list, market, 'the boss list'));
  const listed = list.rows.length + list.errors;
  // The boss the Bosses view's smoke steps open first is one outside the Wilderness, whose Getting
  // there the profile holds; then the first boss with a setup and a zone (bosses.js, smokeBoss and
  // wildernessSmoke).
  const withSetup = list.rows.filter((row) => row.hasSetup);
  const boss = withSetup.find((row) => !isRecord(row.wilderness)) ?? null;
  const wilderness = withSetup.find((row) => isRecord(row.wilderness)) ?? null;
  if (withSetup.length === 0) problems.push('the seeded run shows no boss with a setup');
  else if (boss === null) problems.push('the seeded run shows no boss with a setup outside the Wilderness');
  if (wilderness === null) problems.push('the seeded run shows no Wilderness boss with a setup');
  if (list.errors > 0) problems.push(`${list.errors} ${list.errors === 1 ? 'boss' : 'bosses'} could not be built`);
  if (listed !== SMOKE_BOSS_COUNT) problems.push(`the boss list accounts for ${listed} of ${SMOKE_BOSS_COUNT} bosses`);
  if (wilderness !== null) problems.push(...(await wildernessProblems({ engines, settings }, activeId, wilderness, market)));
  problems.push(...(await travelProblems(engines, activeId, { boss, task })));
  problems.push(...(await skillingProblems({ engines, settings }, activeId)));
  problems.push(...(await upgradesProblems(engines, activeId)));
  problems.push(...(await progressProblems(engines, activeId, checkProgress)));
  problems.push(...(await portfolioProblems(engines, activeId, market)));
  // A boss whose row threw and a setup whose build threw are lines of the self check.
  return [...problems, ...(await engines.selfCheck(activeId))];
}

// The two task changes a seeded smoke run drives through the real wiring (plan D37). The page
// asks for a step over SMOKE_STEP_CHANNEL; the main process stores the step's task as a sync of
// the exporter would; the watcher of the Slayer task must see it, and the page must answer the
// event: with the Slayer view for 'new-task', with the banner for 'new-task-quiet', which first
// stores that a new task is not to bring the view up. The channel is no channel of the app
// (CHANNELS): it is answered in a seeded smoke run alone.
export const SMOKE_STEP_CHANNEL = 'gs:smoke:step';

// The task each step stores, as the exporter names it, with invented amounts. Banshees is T3
// with a worn row of the required items; Trolls is T1.
const SMOKE_TASKS = Object.freeze({
  'new-task': Object.freeze({ task: 'Banshees', amount: 140, initialAmount: 140 }),
  'new-task-quiet': Object.freeze({ task: 'Trolls', amount: 87, initialAmount: 130 }),
});
export const SMOKE_STEPS = Object.freeze(Object.keys(SMOKE_TASKS));

// → { value, at, source: 'exporter' }: the Slayer section a step stores, in the shape the
// reader of the exporter files gives a task that is on (src/main/sync/exporter.js). A new
// object on every call. RangeError for a step that is none of SMOKE_STEPS.
export function smokeTaskSection(step, at) {
  if (!SMOKE_STEPS.includes(step)) throw new RangeError(`smokeTaskSection: one of ${SMOKE_STEPS.join(', ')}, got ${String(step)}`);
  const { task, amount, initialAmount } = SMOKE_TASKS[step];
  return {
    value: { task, amount, initialAmount, location: null, points: 0, streak: 0, bossName: null, master: null, unlocks: {}, autoKill: {} },
    at,
    source: 'exporter',
  };
}

// An account known by name only has an id of this form; any other id is RuneLite's hash.
const RSN_ID_PREFIX = 'rsn:';

// What the main process does for one step. It waits for one finished sync cycle, so that the
// watcher holds the task it compares with (plan D8); for 'new-task-quiet' it stores the setting
// slayerAutoOpen false; then it hands the step's section to the account store for the active
// account, named as the sync names an account it hands data over for. The store's listener in
// src/main/index.js takes it from there, as it does for a sync.
// services: { sync, store, settings } of the app. now: the clock the section is dated by.
// → true. A step that is none of SMOKE_STEPS is refused before anything is done; a run without
// an active account rejects and stores nothing.
export async function runSmokeStep({ sync, store, settings }, step, now = Date.now) {
  if (!SMOKE_STEPS.includes(step)) throw new RangeError(`smoke step: one of ${SMOKE_STEPS.join(', ')}, got ${String(step)}`);
  const { activeId } = await sync.refresh();
  const account = typeof activeId === 'string' ? store.get(activeId) : null;
  if (!account) throw new Error(`smoke step ${step}: the run has no active account`);

  if (step === 'new-task-quiet') await settings.set({ slayerAutoOpen: false });
  const address = activeId.startsWith(RSN_ID_PREFIX) ? { rsn: account.rsn } : { accountHash: activeId, rsn: account.rsn };
  await store.apply({ ...address, sections: { slayer: smokeTaskSection(step, now()) } });
  return true;
}

// Answers SMOKE_STEP_CHANNEL for the app's own window. src/main/index.js calls it in a seeded
// smoke run and in no other run, so that elsewhere nothing answers the channel. ipcMain is
// Electron's, handed in as registerIpc() gets it.
export function registerSmokeSteps({ ipcMain, isTrustedSender, sync, store, settings }) {
  ipcMain.handle(SMOKE_STEP_CHANNEL, async (event, step) => {
    if (!isTrustedSender(event)) throw new Error('untrusted sender');
    return runSmokeStep({ sync, store, settings }, step);
  });
}

// One line, so a wrapper script can find the verdict by scanning stdout lines.
export function smokeReport(result) {
  if (result.ok) {
    const { counts } = result;
    return counts ? `SMOKE OK (images ${counts.images}, outbound ${counts.outbound})` : 'SMOKE OK';
  }
  const reasons = result.problems.map((p) => p.replace(/\s*\r?\n\s*/g, ' | '));
  return `SMOKE FAIL: ${reasons.join('; ')}`;
}
