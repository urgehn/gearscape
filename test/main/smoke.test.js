import { EventEmitter } from 'node:events';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CHANNELS, EVENTS, eventChannel } from '../../src/main/ipc.js';
import {
  READY_CHANNEL,
  SMOKE_BOSS_COUNT,
  SMOKE_CA_POINTS,
  SMOKE_DIARY_AREAS,
  SMOKE_GEAR,
  SMOKE_OPEN_QUESTS,
  SMOKE_PIXEL_PNG,
  SMOKE_SAVED_SETUP,
  SMOKE_SETTLE_MS,
  SMOKE_SKILL_COUNT,
  SMOKE_STEPS,
  SMOKE_STEP_CHANNEL,
  SMOKE_TIMEOUT_MS,
  createSmokeCheck,
  isSmokeRun,
  registerSmokeSteps,
  runSmokeStep,
  seededRunProblems,
  smokeAnswerFile,
  smokeMarket,
  smokeReport,
  smokeRequestRule,
  smokeSeedDir,
  smokeTaskSection,
} from '../../src/main/smoke.js';

// What a run that asked for nothing reports next to its verdict.
const NO_REQUESTS = { images: 0, outbound: 0 };

describe('isSmokeRun', () => {
  it('is on with the --smoke argument', () => {
    expect(isSmokeRun(['electron.exe', '.', '--smoke'], {})).toBe(true);
  });

  it('is on with GEARSCAPE_SMOKE=1', () => {
    expect(isSmokeRun(['electron.exe', '.'], { GEARSCAPE_SMOKE: '1' })).toBe(true);
  });

  it('is off otherwise', () => {
    expect(isSmokeRun(['electron.exe', '.'], {})).toBe(false);
    expect(isSmokeRun(['electron.exe', '.'], { GEARSCAPE_SMOKE: '0' })).toBe(false);
    expect(isSmokeRun(['electron.exe', '--smoke-test'], {})).toBe(false);
  });
});

describe('createSmokeCheck', () => {
  let onDone;
  let webContents;

  beforeEach(() => {
    vi.useFakeTimers();
    onDone = vi.fn();
    webContents = new EventEmitter();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('uses the channel and timings the app shell relies on', () => {
    expect(READY_CHANNEL).toBe('gs:ready');
    expect(SMOKE_TIMEOUT_MS).toBe(30000);
    expect(SMOKE_SETTLE_MS).toBe(1000);
  });

  it('passes one settle period after the renderer is ready', () => {
    const check = createSmokeCheck({ onDone });
    check.watch(webContents);
    check.ready();

    vi.advanceTimersByTime(SMOKE_SETTLE_MS - 1);
    expect(onDone).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(onDone).toHaveBeenCalledWith({ ok: true, problems: [], counts: NO_REQUESTS });
  });

  it('fails on a console error that arrives during the settle period', () => {
    const check = createSmokeCheck({ onDone });
    check.watch(webContents);
    check.ready();
    vi.advanceTimersByTime(500);
    webContents.emit('console-message', {
      level: 'error',
      message: 'Uncaught Error: x',
      sourceId: 'http://localhost:3000/main_window/index.js',
      lineNumber: 12,
    });
    vi.advanceTimersByTime(500);

    expect(onDone).toHaveBeenCalledWith({
      ok: false,
      problems: ['console error: Uncaught Error: x (http://localhost:3000/main_window/index.js:12)'],
      counts: NO_REQUESTS,
    });
  });

  it('ignores console messages below error level', () => {
    const check = createSmokeCheck({ onDone });
    check.watch(webContents);
    for (const level of ['debug', 'info', 'warning']) {
      webContents.emit('console-message', { level, message: 'noise', sourceId: 'a.js', lineNumber: 1 });
    }
    check.ready();
    vi.advanceTimersByTime(SMOKE_SETTLE_MS);

    expect(onDone).toHaveBeenCalledWith({ ok: true, problems: [], counts: NO_REQUESTS });
  });

  it('fails when the renderer never reports ready', () => {
    createSmokeCheck({ onDone }).watch(webContents);

    vi.advanceTimersByTime(SMOKE_TIMEOUT_MS - 1);
    expect(onDone).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    expect(onDone).toHaveBeenCalledWith({
      ok: false,
      problems: ['renderer did not send gs:ready within 30000 ms'],
      counts: NO_REQUESTS,
    });
  });

  it('records a dead renderer, a failed load and a preload error', () => {
    const check = createSmokeCheck({ onDone });
    check.watch(webContents);
    webContents.emit('render-process-gone', {}, { reason: 'crashed', exitCode: 1 });
    webContents.emit('did-fail-load', {}, -6, 'ERR_FILE_NOT_FOUND', 'file:///missing/index.html', true);
    webContents.emit('preload-error', {}, 'C:\\app\\preload.js', new Error('bad preload'));
    check.ready();
    vi.advanceTimersByTime(SMOKE_SETTLE_MS);

    expect(onDone).toHaveBeenCalledWith({
      ok: false,
      problems: [
        'render process gone: crashed',
        'did-fail-load: -6 ERR_FILE_NOT_FOUND file:///missing/index.html',
        'preload error: bad preload (C:\\app\\preload.js)',
      ],
      counts: NO_REQUESTS,
    });
  });

  it('records problems reported by the main process', () => {
    const check = createSmokeCheck({ onDone });
    check.problem('main: Error: boom');
    check.ready();
    vi.advanceTimersByTime(SMOKE_SETTLE_MS);

    expect(onDone).toHaveBeenCalledWith({ ok: false, problems: ['main: Error: boom'], counts: NO_REQUESTS });
  });

  it('gives its verdict exactly once', () => {
    const check = createSmokeCheck({ onDone });
    check.watch(webContents);
    check.ready();
    vi.advanceTimersByTime(600);
    check.ready(); // a second ready must not restart the settle period
    vi.advanceTimersByTime(400);
    expect(onDone).toHaveBeenCalledTimes(1);

    // Nothing that happens after the verdict changes or repeats it.
    check.problem('late');
    webContents.emit('console-message', { level: 'error', message: 'late', sourceId: 'a.js', lineNumber: 1 });
    check.ready();
    vi.advanceTimersByTime(SMOKE_TIMEOUT_MS * 2);

    expect(onDone).toHaveBeenCalledTimes(1);
    expect(onDone).toHaveBeenCalledWith({ ok: true, problems: [], counts: NO_REQUESTS });
  });

  it('accepts shorter timings', () => {
    const check = createSmokeCheck({ onDone, timeoutMs: 200, settleMs: 10 });
    check.ready();
    vi.advanceTimersByTime(10);

    expect(onDone).toHaveBeenCalledWith({ ok: true, problems: [], counts: NO_REQUESTS });
  });
});

// What the run waits for besides the renderer, and what it makes of the page's own requests.
describe('smoke', () => {
  let onDone;
  const verdict = () => onDone.mock.calls[0][0];

  beforeEach(() => {
    vi.useFakeTimers();
    onDone = vi.fn();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('SMOKE_TIMEOUT_MS is 30000', () => {
    expect(SMOKE_TIMEOUT_MS).toBe(30000);
  });

  it('hold delays the verdict until the promise settles', async () => {
    const check = createSmokeCheck({ onDone });
    let release;
    check.hold(new Promise((resolve) => {
      release = resolve;
    }));
    check.ready();

    await vi.advanceTimersByTimeAsync(SMOKE_SETTLE_MS + 5000);
    expect(onDone).not.toHaveBeenCalled();

    release();
    await vi.advanceTimersByTimeAsync(0);
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(verdict()).toEqual({ ok: true, problems: [], counts: NO_REQUESTS });
  });

  it('a hold that settles before the renderer is ready does not end the run early', async () => {
    const check = createSmokeCheck({ onDone });
    check.hold(Promise.resolve());
    await vi.advanceTimersByTimeAsync(5000);
    expect(onDone).not.toHaveBeenCalled();

    check.ready();
    await vi.advanceTimersByTimeAsync(SMOKE_SETTLE_MS - 1);
    expect(onDone).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(verdict().ok).toBe(true);
  });

  it('waits for every hold, and takes a value that is no promise as settled', async () => {
    const check = createSmokeCheck({ onDone });
    let releaseFirst;
    let releaseSecond;
    check.hold(new Promise((resolve) => {
      releaseFirst = resolve;
    }));
    check.hold(new Promise((resolve) => {
      releaseSecond = resolve;
    }));
    check.hold(undefined);
    check.ready();
    await vi.advanceTimersByTimeAsync(SMOKE_SETTLE_MS);

    releaseFirst();
    await vi.advanceTimersByTimeAsync(0);
    expect(onDone).not.toHaveBeenCalled();

    releaseSecond();
    await vi.advanceTimersByTimeAsync(0);
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('a rejected hold is a problem', async () => {
    const check = createSmokeCheck({ onDone });
    check.hold(Promise.reject(new Error('the seeded run has no active account')));
    check.hold(Promise.reject('plain text'));
    check.ready();
    await vi.advanceTimersByTimeAsync(SMOKE_SETTLE_MS);

    expect(verdict()).toEqual({
      ok: false,
      problems: ['the seeded run has no active account', 'plain text'],
      counts: NO_REQUESTS,
    });
  });

  it('the timeout still ends a run whose hold never settles', async () => {
    const check = createSmokeCheck({ onDone });
    check.hold(new Promise(() => {}));
    check.ready();

    await vi.advanceTimersByTimeAsync(SMOKE_TIMEOUT_MS - 1);
    expect(onDone).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1);
    expect(verdict()).toEqual({
      ok: false,
      problems: ['the checks of the main process did not finish within 30000 ms'],
      counts: NO_REQUESTS,
    });
  });

  it('a wiki image request is answered inside the app and any other outbound request is a problem', async () => {
    const check = createSmokeCheck({ onDone });

    expect(check.request('https://oldschool.runescape.wiki/images/Abyssal_whip.png')).toBe('image');
    expect(check.request('https://oldschool.runescape.wiki/images/Shark.png?7d4f1')).toBe('image');
    expect(check.request('https://oldschool.runescape.wiki/images/Attack_icon.png')).toBe('image');
    expect(check.request('http://localhost:3000/main_window/index.js')).toBe('local');
    check.ready();
    await vi.advanceTimersByTimeAsync(SMOKE_SETTLE_MS);

    expect(verdict()).toEqual({ ok: true, problems: [], counts: { images: 3, outbound: 0 } });

    onDone.mockClear();
    const other = createSmokeCheck({ onDone });
    expect(other.request('https://example.org/account/Test%20Main?token=abc')).toBe('outbound');
    other.ready();
    await vi.advanceTimersByTimeAsync(SMOKE_SETTLE_MS);

    // The host and nothing else: a path can hold a player's name.
    expect(verdict()).toEqual({ ok: false, problems: ['outbound request to example.org'], counts: { images: 0, outbound: 1 } });
  });

  it('counts every outbound request and names each host once', async () => {
    const check = createSmokeCheck({ onDone });
    check.request('https://prices.runescape.wiki/api/v1/osrs/latest');
    check.request('https://prices.runescape.wiki/api/v1/osrs/mapping');
    check.request('https://oldschool.runescape.wiki/api.php?action=query');
    check.request('not a url');
    check.ready();
    await vi.advanceTimersByTimeAsync(SMOKE_SETTLE_MS);

    expect(verdict()).toEqual({
      ok: false,
      problems: [
        'outbound request to prices.runescape.wiki',
        'outbound request to oldschool.runescape.wiki',
        'outbound request to an address that cannot be read',
      ],
      counts: { images: 0, outbound: 4 },
    });
  });

  it('counts nothing that is asked for after the verdict', async () => {
    const check = createSmokeCheck({ onDone });
    check.ready();
    await vi.advanceTimersByTimeAsync(SMOKE_SETTLE_MS);

    // Still classified, so a late request is answered or cancelled as before.
    expect(check.request('https://oldschool.runescape.wiki/images/Shark.png')).toBe('image');
    expect(check.request('https://example.org/')).toBe('outbound');
    expect(verdict().counts).toEqual(NO_REQUESTS);
  });

  describe('expectImages', () => {
    const IMAGE = 'https://oldschool.runescape.wiki/images/Abyssal_whip.png';
    const run = async (kind, images) => {
      const check = createSmokeCheck({ onDone });
      check.expectImages(kind);
      for (let i = 0; i < images; i += 1) check.request(IMAGE);
      check.ready();
      await vi.advanceTimersByTimeAsync(SMOKE_SETTLE_MS);
      return verdict();
    };

    it("'none' with one image request is a problem", async () => {
      expect(await run('none', 1)).toEqual({
        ok: false,
        problems: ['1 wiki image was asked for where none is shown'],
        counts: { images: 1, outbound: 0 },
      });
    });

    it("'some' with none is the problem \"no item icon was asked for\"", async () => {
      expect(await run('some', 0)).toEqual({ ok: false, problems: ['no item icon was asked for'], counts: NO_REQUESTS });
    });

    it("'some' with one and 'none' with none are no problem", async () => {
      expect(await run('some', 1)).toEqual({ ok: true, problems: [], counts: { images: 1, outbound: 0 } });
      onDone.mockClear();
      expect(await run('none', 0)).toEqual({ ok: true, problems: [], counts: NO_REQUESTS });
    });

    it('is checked when the run times out as well', async () => {
      const check = createSmokeCheck({ onDone });
      check.expectImages('some');
      await vi.advanceTimersByTimeAsync(SMOKE_TIMEOUT_MS);

      expect(verdict().problems).toEqual(['renderer did not send gs:ready within 30000 ms', 'no item icon was asked for']);
    });

    it('refuses a kind it does not know', () => {
      expect(() => createSmokeCheck({ onDone }).expectImages('many')).toThrow(RangeError);
    });
  });

  it('SMOKE_PIXEL_PNG is a PNG of one pixel', () => {
    const png = Buffer.from(SMOKE_PIXEL_PNG, 'base64');

    // Written out in the source: nothing but base64 text.
    expect(SMOKE_PIXEL_PNG).toMatch(/^[A-Za-z0-9+/]+=*$/);
    expect([...png.subarray(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    // The first chunk is the header: 13 bytes long, named IHDR, width and height first.
    expect(png.readUInt32BE(8)).toBe(13);
    expect(png.toString('latin1', 12, 16)).toBe('IHDR');
    expect(png.readUInt32BE(16)).toBe(1);
    expect(png.readUInt32BE(20)).toBe(1);
    // And the file ends with the end chunk, so it is a whole picture.
    expect(png.toString('latin1', png.length - 8, png.length - 4)).toBe('IEND');
  });

  it('the report prints the counts', () => {
    expect(smokeReport({ ok: true, problems: [], counts: { images: 12, outbound: 0 } })).toBe('SMOKE OK (images 12, outbound 0)');
    expect(smokeReport({ ok: true, problems: [], counts: NO_REQUESTS })).toBe('SMOKE OK (images 0, outbound 0)');
  });
});

describe('smokeSeedDir', () => {
  it('reads the variable, null when unset or empty', () => {
    expect(smokeSeedDir({ GEARSCAPE_SMOKE_SEED: 'C:\\Temp\\gearscape-smoke-seed' })).toBe('C:\\Temp\\gearscape-smoke-seed');
    expect(smokeSeedDir({})).toBeNull();
    expect(smokeSeedDir({ GEARSCAPE_SMOKE_SEED: '' })).toBeNull();
    expect(smokeSeedDir({ GEARSCAPE_SMOKE_SEED: undefined })).toBeNull();
  });
});

// The averaged prices are held in memory only, so no profile brings them: a seeded run is given the
// wiki's answers for them as files.
// Which market the account of a seeded profile plays in is told to the run, so that a character of the main game who lost its
// prices is not taken for one who has none on purpose.
describe('smokeMarket', () => {
  it('is the main game unless the run is told otherwise', () => {
    expect(smokeMarket({ GEARSCAPE_SMOKE_MARKET: 'hardcore' })).toBe('hardcore');
    for (const env of [{}, { GEARSCAPE_SMOKE_MARKET: '' }, { GEARSCAPE_SMOKE_MARKET: 'main' }, { GEARSCAPE_SMOKE_MARKET: 'unknown' }]) expect(smokeMarket(env)).toBe('main');
  });
});

describe('smokeAnswerFile', () => {
  // One file per item, whatever the period: a history of one item says nothing of another.
  it('names a file for the price history of an item', () => {
    const base = 'https://prices.runescape.wiki/api/v2/osrs/timeseries';
    expect(smokeAnswerFile(`${base}?id=4151&lookback=24h`)).toBe('answers/timeseries-4151.json');
    expect(smokeAnswerFile(`${base}?id=4151&lookback=1y`)).toBe('answers/timeseries-4151.json');
    for (const query of ['', '?id=&lookback=24h', '?id=../../x&lookback=24h', '?lookback=24h']) expect(smokeAnswerFile(`${base}${query}`), query).toBeNull();
  });

  it('names a file for the averaged prices and for nothing else', () => {
    const base = 'https://prices.runescape.wiki/api/v2/osrs';
    expect(smokeAnswerFile(`${base}/5m`)).toBe('answers/5m.json');
    expect(smokeAnswerFile(`${base}/1h`)).toBe('answers/1h.json');
    for (const url of [`${base}/latest`, `${base}/mapping`, `${base}/timeseries?id=5m`, `${base}/5m?timestamp=1`, 'https://example.com/5m', 'no address']) expect(smokeAnswerFile(url), url).toBeNull();
  });

  // Not the file of the hour now: today's prices would then be those of a month ago too, and nothing would have moved.
  it('names one file of its own for every past hour', () => {
    const base = 'https://prices.runescape.wiki/api/v2/osrs/1h';
    for (const seconds of [1795629600, 1795658400]) expect(smokeAnswerFile(`${base}?timestamp=${seconds}`)).toBe('answers/1h-past.json');
    // The last whole hour is the one of now, asked for by its time.
    const at = 1795660000 * 1000;
    expect(smokeAnswerFile(`${base}?timestamp=${1795654800}`, at)).toBe('answers/1h.json');
    expect(smokeAnswerFile(`${base}?timestamp=${1795654800 - 24 * 3600}`, at)).toBe('answers/1h-past.json');
    for (const query of ['?timestamp=', '?timestamp=../x', '?timestamp=1&id=2', '?id=1']) expect(smokeAnswerFile(`${base}${query}`), query).toBeNull();
  });
});

describe('smokeRequestRule', () => {
  it.each([
    ['https://oldschool.runescape.wiki/images/Abyssal_whip.png', 'image'],
    ['https://oldschool.runescape.wiki/images/thumb/Vorkath.png/120px-Vorkath.png?a1b2c', 'image'],
    // The wiki's API is not an image, and neither is anything else of the wiki.
    ['https://oldschool.runescape.wiki/api.php?action=query', 'outbound'],
    ['https://oldschool.runescape.wiki/w/Vorkath', 'outbound'],
    ['https://oldschool.runescape.wiki/images/../api.php', 'outbound'],
    ['http://oldschool.runescape.wiki/images/Abyssal_whip.png', 'outbound'],
    ['https://oldschool.runescape.wiki:8443/images/Abyssal_whip.png', 'outbound'],
    ['https://prices.runescape.wiki/api/v1/osrs/latest', 'outbound'],
    ['https://tools.runescape.wiki/x.png', 'outbound'],
    ['https://example.org/', 'outbound'],
    ['ws://example.org/', 'outbound'],
    ['wss://example.org/socket', 'outbound'],
    ['ftp://example.org/file', 'outbound'],
    // A host that merely contains the wiki's name.
    ['https://oldschool.runescape.wiki.example.org/images/x.png', 'outbound'],
    ['https://example.org/oldschool.runescape.wiki/images/x.png', 'outbound'],
    ['http://localhost:3000/main_window', 'local'],
    ['ws://localhost:3000/ws', 'local'],
    ['http://127.0.0.1:9000/', 'local'],
    ['http://[::1]:3000/', 'local'],
    ['https://localhost/', 'local'],
    ['file:///C:/app/index.html', 'local'],
    ['data:image/png;base64,AAAA', 'local'],
    ['blob:http://localhost:3000/5f0c2a', 'local'],
    ['about:blank', 'local'],
    ['devtools://devtools/x', 'local'],
    ['chrome-extension://abcdef/background.js', 'local'],
    // A local name is not a local host.
    ['http://localhost.example.org/', 'outbound'],
    ['not a url', 'outbound'],
    ['', 'outbound'],
  ])('%s is %s', (url, kind) => {
    expect(smokeRequestRule(url)).toBe(kind);
  });

  it('takes anything that is no text as outbound', () => {
    expect(smokeRequestRule(undefined)).toBe('outbound');
    expect(smokeRequestRule(null)).toBe('outbound');
    expect(smokeRequestRule(42)).toBe('outbound');
  });
});

// What the main process asks of a seeded run: an account, a boss list with a setup and
// without a hole, the Slayer task the account is on with its setup, setups that keep their
// rules, and Getting there of the boss the Bosses view opens and of the task with a monster picked.
describe('seededRunProblems', () => {
  const ID = 'rsn:test main';
  const BLUE_DRAGONS = 'slayer:blue dragons';
  // The rows of the list: the first `withSetup` with a setup, and the one at `zoned` a boss of the
  // Wilderness with a setup (none for a `zoned` of -1).
  const ZONE = { zone: 'in', minLevel: 35, maxLevel: 40 };
  const rows = (count, withSetup = 1, zoned = 1) => Array.from({ length: count }, (_, i) => ({
    key: `boss-${i}`, name: `Boss ${i}`, hasSetup: i < withSetup || i === zoned, wilderness: i === zoned ? { ...ZONE } : null,
  }));
  const WILDERNESS_BOSS = 'boss:boss-1';
  // The SlayerView of the seeded account, cut down to what the check reads: a T2 task that
  // offers Vorkath besides its own setup, with the monster pages of its row "Killing".
  const slayerView = (task = {}) => ({
    accountId: ID,
    state: 'task',
    task: {
      name: 'Blue Dragons',
      tier: 'T2',
      activityId: BLUE_DRAGONS,
      shown: BLUE_DRAGONS,
      choices: [
        { id: 'generic', activityId: BLUE_DRAGONS, label: 'Blue Dragons: general setup', kind: 'task' },
        { id: 'boss:vorkath', activityId: 'boss:vorkath', label: 'Vorkath (boss): wiki setup', kind: 'boss' },
      ],
      monsters: [{ page: 'Blue dragon', name: 'Blue dragon' }, { page: 'Baby blue dragon', name: 'Baby blue dragon' }],
      ...task,
    },
  });

  // TravelViews (plan 5.6), cut down to what the check reads. A method, a way of one step of
  // methods, a route of the page of a place, a place, a view.
  const method = (status, { connector = false, name = 'Games necklace' } = {}) => ({
    id: connector ? 'other:wilderness obelisk' : 'item:games necklace', name, kind: connector ? 'other' : 'item', code: null, status, connector, lines: [], missing: [], unlocks: [],
  });
  const way = (status, ...steps) => ({
    index: 0, heading: null, status, text: { code: 'ROUTE_WIKI', params: { text: 'Games necklace to the Barbarian Outpost.' } }, condition: null, reasons: [], steps: steps.map((methods) => ({ methods })),
  });
  const route = (page, { suggested = null, others = [], locked = [], empty = null } = {}) => ({
    source: { page, section: 'Transportation', checkedAt: 1 }, intro: null, notes: [], suggested, suggestReason: null, others, locked, lockedReason: null, empty,
  });
  const place = (label, routed) => ({
    key: label.toLowerCase().replace(/[^a-z0-9]+/g, '-'), page: label, label, wikiUrl: null, facts: { amount: null, multicombat: null, cannon: null, safespot: null }, access: [], notes: [], route: routed,
  });
  const travelView = (subject, groups) => ({ accountId: ID, subject, notes: [], groups, elsewhere: null, lockedPlaces: [], lockedReason: null, missing: [] });
  // The boss the Bosses view opens: one place with a suggestion of an item and a connector, and a
  // way not known. The task with its first monster picked: two places, each with a way of its page.
  const bossTravel = () => travelView({ kind: 'boss', id: 'boss:boss-0', name: 'Boss 0', monster: null }, [{
    monster: null,
    label: null,
    places: [place('Ungael', route('Ungael', { suggested: way('met', [method('met')], [method('notChecked', { connector: true })]), others: [way('unknown', [method('unknown')])] }))],
  }]);
  const taskTravel = () => travelView({ kind: 'task', id: BLUE_DRAGONS, name: 'Blue Dragons', monster: 'Blue dragon' }, [{
    monster: 'Blue dragon',
    label: 'Blue dragon',
    places: [
      place('Taverley Dungeon', route('Taverley Dungeon', { others: [way('notChecked', [method('notChecked')])] })),
      place('Ogre Enclave', route('Ogre Enclave', { locked: [way('unmet', [method('unmet')])] })),
    ],
  }]);
  // The SetupView of that task in one mode, cut down the same way: the general tables first,
  // the default among them, a locked shield and a required line in bank mode, and a checklist.
  const setupView = (mode) => ({
    accountId: ID,
    activity: { id: BLUE_DRAGONS, kind: 'slayerTask', title: 'Blue Dragons', pages: [] },
    mode,
    variants: [
      { id: 'Slayer training#g0', source: 'wikiGeneric', isDefault: true },
      { id: 'Slayer training#g1', source: 'wikiGeneric', isDefault: false },
    ],
    chosen: { variantId: 'Slayer training#g0', by: 'default' },
    result: {
      mode,
      slots: mode === 'bank' ? { shield: { pick: { name: 'Anti-dragon shield' }, reason: { code: 'REQUIRED' } } } : { shield: { rows: [] } },
      required: mode === 'bank' ? [{ entry: 'Extended antifire', reasons: [{ code: 'REQUIRED_NOTE' }] }] : [],
      // From the bank GearScape packs the trip where the general table has no inventory (trip.js).
      checklist: mode === 'bank' ? null : { heading: { code: 'INV_GENERIC' }, lines: [] },
      inventories: mode === 'bank' ? [{ label: 'Packed by GearScape', trip: { lines: [{ code: 'TRIP_NO_WIKI' }], added: [] } }] : [],
    },
    prayer: { parts: [{ name: null, pray: [{ id: 'melee', level: 43, lacks: null }], text: 'Protect from Melee blocks the melee attacks', from: 'rule', source: 'Blue dragon' }], attacks: [], note: null, missing: null },
  });

  // The SetupView of the Wilderness boss in one mode, cut down to what the check reads: what it
  // risks, picked for risk with a figure in bank mode; in Recommended the loss of every alternative
  // of kind item or group, and none on one of kind text.
  const wildernessView = (mode) => ({
    accountId: ID,
    activity: { id: WILDERNESS_BOSS, kind: 'boss', title: 'Boss 1', pages: [] },
    mode,
    variants: [{ id: 'Boss 1/Strategies#g0', source: 'wiki', isDefault: true }],
    chosen: { variantId: 'Boss 1/Strategies#g0', by: 'default' },
    result: {
      mode,
      slots: mode === 'bank'
        ? { weapon: { pick: { name: 'Abyssal whip', risk: { loss: 786126.5, basis: 'price', designated: true } } } }
        : {
          weapon: {
            rows: [{
              parts: [{
                tiers: [{
                  alts: [
                    { ref: { kind: 'item', wikiName: 'Abyssal whip' }, risk: { loss: 786126.5, basis: 'price', reason: { code: 'RISK_LOSS_PRICE' } } },
                    { ref: { kind: 'group', wikiName: 'God blessing' }, risk: { loss: 3207.5, basis: 'price', reason: { code: 'RISK_LOSS_PRICE' } } },
                    { ref: { kind: 'text', wikiName: 'Warm clothing' }, risk: null },
                  ],
                }],
              }],
            }],
          },
        },
      risk: { zone: 'in', kept: 3, limit: 25000, on: true, active: mode === 'bank', why: mode === 'bank' ? null : 'recommended', total: mode === 'bank' ? 26025.5 : null },
    },
  });

  // The progress views of the seeded account (plan 5.7), cut down to what the check reads: Next steps
  // with a pinned task and steps in two groups; a page of each step of the kind of its type; the
  // Quests tab with the two quests left open and two finished; the four areas of four tiers; the
  // Combat Achievements with the points of the profile and the task list.
  const step = (id, type) => ({ id, type, title: id });
  const progressViews = () => ({
    next: {
      accountId: ID,
      pinned: step('slayer:current', 'slayer'),
      groups: [
        { id: 'now', goals: [step('learn:boss-0', 'bossLearn'), step("quest:cook-s-assistant", 'quest')] },
        { id: 'almost', goals: [step('diary:ardougne:hard', 'diary')] },
        { id: 'later', goals: [] },
        { id: 'unknown', goals: [] },
      ],
      top: ['learn:boss-0', "quest:cook-s-assistant", 'diary:ardougne:hard'],
    },
    quests: {
      accountId: ID,
      rows: [
        { name: 'Desert Treasure II - The Fallen Empire', state: 'NOT_STARTED' }, { name: "Cook's Assistant", state: 'NOT_STARTED' },
        { name: 'Dragon Slayer II', state: 'FINISHED' }, { name: 'Recipe for Disaster - Evil Dave', state: 'FINISHED' },
      ],
    },
    diaries: { accountId: ID, areas: ['Western Provinces', 'Morytania', 'Lumbridge & Draynor', 'Kourend & Kebos'].map((area) => ({ area, tiers: ['easy', 'medium', 'hard', 'elite'].map((tier) => ({ tier })) })) },
    combat: { accountId: ID, points: SMOKE_CA_POINTS, tasksKnown: true },
  });
  const pageOf = (views) => (goalId) => {
    const goal = [views.next.pinned, ...views.next.groups.flatMap((group) => group.goals)].find((each) => each?.id === goalId);
    return goal ? { accountId: ID, goal, panel: { kind: goal.type } } : null;
  };

  // The grid of the seeded account, and the general setup of the skill the check opens, cut down to what
  // it reads: the pickaxe of the bank beside the skill and in the setup.
  const skillsList = () => ({ accountId: ID, skills: Array.from({ length: SMOKE_SKILL_COUNT }, (_, i) => ({ key: i === 0 ? 'mining' : `skill-${i}`, name: `Skill ${i}`, tool: i === 0 ? { name: 'Dragon pickaxe' } : null })) });
  const MINING = 'skilling:mining';
  const miningView = (mode) => ({
    accountId: ID,
    activity: { id: MINING, kind: 'skill', title: 'Mining', pages: [] },
    mode,
    result: { mode, slots: { weapon: mode === 'bank' ? { pick: { name: 'Dragon pickaxe' } } : { rows: [{ parts: [] }] }, head: mode === 'bank' ? { pick: null } : { rows: [] } } },
  });

  // The Upgrades page of the seeded account, cut down to what the check reads: an entry better for Slayer
  // and at a boss, on a setup of that boss that is not the one it opens with.
  const UPGRADE_AT = Object.freeze({ activityId: 'boss:zulrah', name: 'Zulrah', variantId: 'Zulrah/Strategies#g1', setup: 'Ranged' });
  const upgradesView = () => ({
    accountId: ID,
    state: 'ok',
    groups: [{ key: 'save', entries: [{ id: 25975, name: 'Lightbearer', at: [{ activityId: 'slayer:hellhounds', name: 'Slayer', variantId: 'Hellhounds/Strategies#g0', setup: 'Melee' }, { ...UPGRADE_AT }] }] }],
  });

  // The portfolio of the seeded account, cut down to what the check reads: the view with the gear whose price is
  // known from each of the three records, what was worn and what was not used, and the pages of the worn item and
  // of the one that was just bought.
  const portfolioAnswers = () => {
    const paid = (source) => ({ cost: { sources: [source] }, use: { state: 'recent' }, month: { gp: 1 } });
    return {
      view: {
        premium: true, unread: [], month: 'ready', needs: 'ready', watch: { state: 'ready' }, look: [{ key: SMOKE_GEAR.idle }],
        items: {
          [SMOKE_GEAR.typed]: paid('typed'), [SMOKE_GEAR.trade]: paid('trade'), [SMOKE_GEAR.offer]: paid('offer'),
          [SMOKE_GEAR.worn]: { ...paid('typed'), use: { state: 'worn' } }, [SMOKE_GEAR.idle]: { ...paid('typed'), use: { state: 'idle' } },
        },
      },
      items: {
        [SMOKE_GEAR.worn]: { needs: [{ name: 'Boss 0' }], saved: [SMOKE_SAVED_SETUP], history: [] },
        [SMOKE_GEAR.arriving]: { needs: [], saved: [], history: [{ kind: 'offer' }] },
      },
    };
  };

  // Stand-ins for the sync service, the engines and the settings of the app. The engines build
  // a setup in the mode the settings hold at the moment it is asked for, as the real ones do.
  // doctor(view, mode) changes the setup of the Slayer task in one mode before it is answered,
  // wild(view, mode) that of the Wilderness boss, skilling(view, mode) that of the skill.
  // travel(asked): the TravelView answered for { activityId, monster }; by default the boss's view
  // for a boss and the task's for the task.
  // progress(views): changes the progress views before they are answered; page(goalId): the page.
  // upgrades: what the Upgrades page answers; upgradeSetup(view): changes the setup of its boss.
  // gear(answers): changes the answers of the portfolio before each of them is given.
  function services({
    activeId = ID,
    list = { rows: rows(SMOKE_BOSS_COUNT), errors: 0 },
    lines = [],
    slayer = slayerView(),
    doctor = (view) => view,
    wild = (view) => view,
    skills = skillsList(),
    skilling = (view) => view,
    setupMode = 'recommended',
    travel = ({ activityId }) => (activityId.startsWith('boss:') ? bossTravel() : taskTravel()),
    progress = (views) => views,
    page = null,
    upgrades = upgradesView(),
    upgradeSetup = (view) => view,
    gear = (answers) => answers,
  } = {}) {
    const views = progress(progressViews());
    const goalPage = page ?? pageOf(views);
    const held = { setupMode, slayerAutoOpen: true };
    // The bosses of the list that are fought in the Wilderness answer a setup with what it risks.
    const zoned = new Set((list?.rows ?? []).filter((row) => row.wilderness !== null && row.wilderness !== undefined).map((row) => 'boss:' + row.key));
    const settings = {
      get: vi.fn(() => ({ ...held })),
      set: vi.fn(async (patch) => Object.assign(held, patch)),
    };
    return {
      sync: { refresh: vi.fn(async () => ({ activeId })) },
      engines: {
        bosses: vi.fn(async () => list),
        selfCheck: vi.fn(async () => lines),
        slayer: vi.fn(async () => slayer),
        setup: vi.fn(async (_accountId, asked) => {
          if (asked?.activityId === MINING) return skilling(miningView(held.setupMode), held.setupMode);
          if (asked?.activityId === UPGRADE_AT.activityId) return upgradeSetup({ accountId: ID, activity: { id: asked.activityId }, chosen: { variantId: asked.variantId ?? 'Zulrah/Strategies#g0', by: asked.variantId ? 'asked' : 'default' } });
          return zoned.has(asked?.activityId) ? wild(wildernessView(held.setupMode), held.setupMode) : doctor(setupView(held.setupMode), held.setupMode);
        }),
        skills: vi.fn(async () => skills),
        upgrades: vi.fn(async () => upgrades),
        travel: vi.fn(async (_accountId, asked) => travel(asked)),
        progress: vi.fn(async () => views.next),
        goal: vi.fn(async (_accountId, goalId) => goalPage(goalId)),
        quests: vi.fn(async () => views.quests),
        diaries: vi.fn(async () => views.diaries),
        combat: vi.fn(async () => views.combat),
        portfolio: {
          view: vi.fn(async () => gear(portfolioAnswers()).view),
          item: vi.fn(async (_accountId, key) => gear(portfolioAnswers()).items[key] ?? null),
        },
      },
      settings,
      held,
    };
  }
  // A run whose progress views differ from the sound ones.
  const progressDoctored = (change, options = {}) => services({ progress: (views) => { change(views); return views; }, ...options });
  // A run whose Getting there differs from the sound one for the boss or for the task.
  const travelDoctored = (kind, change) => services({
    travel: ({ activityId }) => (activityId.startsWith('boss:') ? (kind === 'boss' ? change(bossTravel()) : bossTravel()) : (kind === 'task' ? change(taskTravel()) : taskTravel())),
  });
  // A run whose setup of the Slayer task, or of the Wilderness boss, differs from the sound one in one mode.
  const doctored = (onlyMode, change) => services({ doctor: (view, mode) => (mode === onlyMode ? change(structuredClone(view)) : view) });
  const wildDoctored = (onlyMode, change) => services({ wild: (view, mode) => (mode === onlyMode ? change(structuredClone(view)) : view) });

  it('knows how many bosses the hiscores have', () => {
    expect(SMOKE_BOSS_COUNT).toBe(71);
  });

  it('seededRunProblems: finds nothing in a run that shows the task and its setup', async () => {
    const run = services();

    expect(await seededRunProblems(run)).toEqual([]);
    expect(run.sync.refresh).toHaveBeenCalledTimes(1);
    expect(run.engines.bosses).toHaveBeenCalledWith(ID);
    expect(run.engines.selfCheck).toHaveBeenCalledWith(ID);
    expect(run.engines.slayer).toHaveBeenCalledWith(ID);
    // The activity the view shows, in both modes, as the Slayer view asks for it; then the first
    // boss of the list with a setup and a zone, in both modes, as the Bosses view opens it; then the
    // general setup of a skill, as the Skilling view opens it; then the boss of the first entry of
    // Upgrades that is better at one, on the setup the entry names, as the Upgrades view opens it.
    expect(run.engines.setup.mock.calls).toEqual([
      [ID, { activityId: BLUE_DRAGONS, variantId: null, onTask: false, monster: null }],
      [ID, { activityId: BLUE_DRAGONS, variantId: null, onTask: false, monster: null }],
      [ID, { activityId: WILDERNESS_BOSS, variantId: null, onTask: false, monster: null }],
      [ID, { activityId: WILDERNESS_BOSS, variantId: null, onTask: false, monster: null }],
      [ID, { activityId: MINING, variantId: null, onTask: false, monster: null }],
      [ID, { activityId: MINING, variantId: null, onTask: false, monster: null }],
      [ID, { activityId: UPGRADE_AT.activityId, variantId: UPGRADE_AT.variantId, onTask: false, monster: null }],
    ]);
    expect(run.engines.upgrades).toHaveBeenCalledWith(ID);
    expect(run.settings.set.mock.calls.map(([patch]) => patch)).toEqual([
      { setupMode: 'bank' }, { setupMode: 'recommended' }, { setupMode: 'recommended' },
      { setupMode: 'bank' }, { setupMode: 'recommended' }, { setupMode: 'recommended' },
      { setupMode: 'bank' }, { setupMode: 'recommended' }, { setupMode: 'recommended' },
    ]);
  });

  it('seededRunProblems: finds nothing in a run with a sound Wilderness boss, and puts the mode back', async () => {
    const run = services({ setupMode: 'bank' });

    expect(await seededRunProblems(run)).toEqual([]);
    expect(run.engines.setup.mock.calls.filter(([, asked]) => asked.activityId === WILDERNESS_BOSS)).toHaveLength(2);
    expect(run.held.setupMode).toBe('bank');
    // Getting there is of the first boss with a setup outside the Wilderness.
    expect(run.engines.travel.mock.calls[0]).toEqual([ID, { activityId: 'boss:boss-0' }]);
    // The Wilderness boss first in the list: Getting there still opens the other one.
    const first = services({ list: { rows: rows(SMOKE_BOSS_COUNT, 2, 0), errors: 0 } });
    expect(await seededRunProblems(first)).toEqual([]);
    expect(first.engines.setup.mock.calls.slice(2, 4).map(([, asked]) => asked.activityId)).toEqual(['boss:boss-0', 'boss:boss-0']);
    expect(first.engines.travel.mock.calls[0]).toEqual([ID, { activityId: 'boss:boss-1' }]);
  });

  it("seededRunProblems: says that the Wilderness boss's setup has no risk", async () => {
    expect(await seededRunProblems(wildDoctored('bank', (view) => ({ ...view, result: { ...view.result, risk: null } })))).toEqual(['the Wilderness boss "Boss 1" has a setup without its risk in bank mode']);
    expect(await seededRunProblems(wildDoctored('recommended', (view) => ({ ...view, result: { ...view.result, risk: null } })))).toEqual(['the Wilderness boss "Boss 1" has a setup without its risk in recommended mode']);
    expect(await seededRunProblems(wildDoctored('bank', (view) => ({ ...view, result: null })))).toEqual(['the Wilderness boss "Boss 1" has no setup in bank mode']);
    expect(await seededRunProblems(wildDoctored('recommended', (view) => ({ ...view, mode: 'bank' })))).toEqual(['the Wilderness boss "Boss 1" was asked for in recommended mode and came in bank mode']);
  });

  it("seededRunProblems: says that the Wilderness boss's setup has no figure in bank mode", async () => {
    const noFigure = wildDoctored('bank', (view) => ({ ...view, result: { ...view.result, risk: { ...view.result.risk, total: null } } }));
    expect(await seededRunProblems(noFigure)).toEqual(['the Wilderness boss "Boss 1" has no figure in bank mode']);
    const notPicked = wildDoctored('bank', (view) => ({ ...view, result: { ...view.result, risk: { ...view.result.risk, active: false, why: 'off' } } }));
    expect(await seededRunProblems(notPicked)).toEqual(['the Wilderness boss "Boss 1" is not picked for risk in bank mode']);
  });

  it("seededRunProblems: says that an alternative of the Wilderness boss's Recommended lists has no risk", async () => {
    const alts = (view) => view.result.slots.weapon.rows[0].parts[0].tiers[0].alts;
    const without = wildDoctored('recommended', (view) => {
      alts(view)[1].risk = null;
      return view;
    });
    expect(await seededRunProblems(without)).toEqual(['the Wilderness boss "Boss 1" has 1 alternative without risk in recommended mode']);
    const empty = wildDoctored('recommended', (view) => ({ ...view, result: { ...view.result, slots: {} } }));
    expect(await seededRunProblems(empty)).toEqual(['the Wilderness boss "Boss 1" has no alternative in recommended mode']);
  });

  it('seededRunProblems: says that the seeded run shows no Wilderness boss with a setup, or none outside the Wilderness', async () => {
    const none = services({ list: { rows: rows(SMOKE_BOSS_COUNT, 1, -1), errors: 0 } });
    expect(await seededRunProblems(none)).toEqual(['the seeded run shows no Wilderness boss with a setup']);
    // The Slayer task's and the skill's, in both modes, and the boss of Upgrades.
    expect(none.engines.setup).toHaveBeenCalledTimes(5);
    const onlyWild = services({ list: { rows: rows(SMOKE_BOSS_COUNT, 0, 0), errors: 0 } });
    expect(await seededRunProblems(onlyWild)).toEqual(['the seeded run shows no boss with a setup outside the Wilderness']);
  });

  it('seededRunProblems: the mode the settings held is put back, also when a setup throws', async () => {
    const run = services({ setupMode: 'bank' });
    expect(await seededRunProblems(run)).toEqual([]);
    expect(run.held.setupMode).toBe('bank');

    const failing = services({ setupMode: 'bank' });
    failing.engines.setup.mockRejectedValueOnce(new Error('planted fault'));
    await expect(seededRunProblems(failing)).rejects.toThrow('planted fault');
    expect(failing.held.setupMode).toBe('bank');
    expect(failing.held.slayerAutoOpen).toBe(true);
  });

  it('seededRunProblems: says that the seeded run shows no Slayer task', async () => {
    const none = { accountId: ID, state: 'noTask', task: null };
    for (const slayer of [none, { ...none, state: 'noSection' }, null, slayerView({ shown: null, activityId: null, tier: null })]) {
      const run = services({ slayer });

      expect(await seededRunProblems(run), JSON.stringify(slayer)).toEqual(['the seeded run shows no Slayer task']);
      // The Slayer setup is not asked for; the Wilderness boss's and the skill's are.
      expect(run.engines.setup.mock.calls.map(([, asked]) => asked.activityId)).toEqual([WILDERNESS_BOSS, WILDERNESS_BOSS, MINING, MINING, UPGRADE_AT.activityId]);
    }
  });

  it('seededRunProblems: says that the task is of another tier and offers no choice', async () => {
    const own = slayerView().task.choices[0];

    expect(await seededRunProblems(services({ slayer: slayerView({ tier: 'T1' }) }))).toEqual(['the seeded Slayer task is T1, not T2']);
    expect(await seededRunProblems(services({ slayer: slayerView({ choices: [] }) }))).toEqual(['the seeded Slayer task offers no choice']);
    expect(await seededRunProblems(services({ slayer: slayerView({ choices: [own] }) }))).toEqual(['the seeded Slayer task offers no choice']);
  });

  it('seededRunProblems: says that the Slayer setup has no result', async () => {
    expect(await seededRunProblems(doctored('bank', (view) => ({ ...view, result: null })))).toEqual(['the Slayer setup has no result in bank mode']);
    expect(await seededRunProblems(doctored('recommended', () => null))).toEqual(['the Slayer setup has no result in recommended mode']);
  });

  it('seededRunProblems: says that the Slayer setup says nothing of what to pray', async () => {
    expect(await seededRunProblems(doctored('bank', (view) => ({ ...view, prayer: null })))).toEqual(['the Slayer setup says nothing of what to pray in bank mode']);
    const old = { parts: [], attacks: [], note: null, missing: 'What it attacks with comes with the next fetch of the monster data.' };
    expect(await seededRunProblems(doctored('recommended', (view) => ({ ...view, prayer: old })))).toEqual(['the Slayer setup says nothing of what to pray in recommended mode']);
  });

  it('seededRunProblems: says that the setup does not open on a general table', async () => {
    const run = doctored('bank', (view) => ({ ...view, variants: [{ ...view.variants[0], source: 'wiki' }, view.variants[1]] }));

    expect(await seededRunProblems(run)).toEqual(['the Slayer setup does not open on a general table in bank mode']);
    const noDefault = doctored('recommended', (view) => ({ ...view, variants: view.variants.map((variant) => ({ ...variant, isDefault: false })) }));
    expect(await seededRunProblems(noDefault)).toEqual(['the Slayer setup does not open on a general table in recommended mode']);
  });

  it('seededRunProblems: says that the setup has no required line, has no checklist, packs no trip, or wears no required shield', async () => {
    const withResult = (change) => (view) => ({ ...view, result: { ...view.result, ...change(view.result) } });

    expect(await seededRunProblems(doctored('bank', withResult(() => ({ required: [] }))))).toEqual(['the Slayer setup has no required line in bank mode']);
    expect(await seededRunProblems(doctored('recommended', withResult(() => ({ checklist: null }))))).toEqual(['the Slayer setup has no checklist in recommended mode']);
    expect(await seededRunProblems(doctored('bank', withResult(() => ({ inventories: [] }))))).toEqual(['the Slayer setup packs no trip in bank mode']);
    const unlocked = withResult((result) => ({ slots: { ...result.slots, shield: { ...result.slots.shield, reason: { code: 'WIKI_RANK' } } } }));
    expect(await seededRunProblems(doctored('bank', unlocked))).toEqual(['the Slayer setup wears no required shield in bank mode']);
    expect(await seededRunProblems(doctored('bank', withResult(() => ({ slots: {} }))))).toEqual(['the Slayer setup wears no required shield in bank mode']);
  });

  it('seededRunProblems: says that a setup came in another mode than it was asked for', async () => {
    const run = doctored('recommended', (view) => ({ ...view, mode: 'bank' }));

    expect(await seededRunProblems(run)).toEqual(['the Slayer setup was asked for in recommended mode and came in bank mode']);
  });

  it('seededRunProblems: finds nothing in a run that shows both routes', async () => {
    const run = services();

    expect(await seededRunProblems(run)).toEqual([]);
    // The boss the Bosses view's smoke steps open (the first row with a setup), and the task with
    // the first monster of its row "Killing" picked, as the Slayer view's steps pick it.
    expect(run.engines.travel.mock.calls).toEqual([
      [ID, { activityId: 'boss:boss-0' }],
      [ID, { activityId: BLUE_DRAGONS, monster: 'Blue dragon' }],
    ]);
    // The views of a Konar task, the other places behind their fold, and a place the account
    // cannot enter, drawn without its route, are sound as well.
    const konar = services({
      travel: ({ activityId }) => {
        if (activityId.startsWith('boss:')) return bossTravel();
        const view = taskTravel();
        const [first, second] = view.groups[0].places;
        return { ...view, groups: [{ ...view.groups[0], places: [first] }], elsewhere: { places: [second], reason: { code: 'PLACE_ELSEWHERE', params: { area: 'Taverley Dungeon' } } }, lockedPlaces: [place('Jormungand\'s Prison', null)] };
      },
    });
    expect(await seededRunProblems(konar)).toEqual([]);
  });

  it('seededRunProblems: says that the boss has no way', async () => {
    const noWay = (view) => {
      const [only] = view.groups[0].places;
      return { ...view, groups: [{ ...view.groups[0], places: [{ ...only, route: { ...only.route, suggested: null, others: [], locked: [] } }] }] };
    };

    expect(await seededRunProblems(travelDoctored('boss', noWay))).toEqual(['Getting there of the boss "Boss 0" shows no way']);
    // A boss of no place, and no view at all.
    expect(await seededRunProblems(travelDoctored('boss', (view) => ({ ...view, groups: [] })))).toEqual(['Getting there of the boss "Boss 0" shows no place']);
    expect(await seededRunProblems(travelDoctored('boss', () => null))).toEqual(['Getting there of the boss "Boss 0" was not answered']);
  });

  it('seededRunProblems: says that the task with a picked monster has no place', async () => {
    const run = travelDoctored('task', (view) => ({ ...view, groups: [] }));

    expect(await seededRunProblems(run)).toEqual(['Getting there of the Slayer task "Blue Dragons" with "Blue dragon" picked shows no place']);
    // A task whose places are all behind the fold of those that need an unlock still has places.
    const locked = travelDoctored('task', (view) => ({ ...view, groups: [], lockedPlaces: view.groups[0].places.map((each) => ({ ...each, route: null })), lockedReason: { code: 'PLACE_LOCKED', params: { count: 2 } } }));
    expect(await seededRunProblems(locked)).toEqual(['Getting there of the Slayer task "Blue Dragons" with "Blue dragon" picked shows no way']);
    // A task without a monster page to pick is not asked for.
    const lone = services({ slayer: slayerView({ monsters: [] }) });
    expect(await seededRunProblems(lone)).toEqual(['the seeded Slayer task has no monster to pick']);
    expect(lone.engines.travel.mock.calls).toEqual([[ID, { activityId: 'boss:boss-0' }]]);
  });

  it('seededRunProblems: says that a place has no route though the profile holds its page, and that a suggestion is not open', async () => {
    // The page of a place held without a route: the dataset not arrived (null), or a line that
    // says why there is none.
    const withRoute = (index, routed, missing = []) => (view) => {
      const places = view.groups[0].places.map((each, i) => (i === index ? { ...each, route: routed } : each));
      return { ...view, groups: [{ ...view.groups[0], places }], missing };
    };
    const missing = travelDoctored('task', withRoute(1, null, ['travel-pages']));
    expect(await seededRunProblems(missing)).toEqual([
      'Getting there of the Slayer task "Blue Dragons" with "Blue dragon" picked misses travel-pages',
      'Getting there of the Slayer task "Blue Dragons" with "Blue dragon" picked: the place "Ogre Enclave" has no route, though the seeded profile holds its page',
    ]);
    const notHeld = travelDoctored('task', withRoute(0, route('Taverley Dungeon', { empty: { code: 'ROUTE_PAGE_NOT_HELD', params: { page: 'Taverley Dungeon' } } })));
    expect(await seededRunProblems(notHeld)).toEqual([
      'Getting there of the Slayer task "Blue Dragons" with "Blue dragon" picked: the place "Taverley Dungeon" has no route, though the seeded profile holds its page',
    ]);

    // A suggestion that is not met, or that has a step whose methods that are no connector are none
    // of them open; a step of connectors alone asks nothing (D3).
    const suggesting = (suggested) => travelDoctored('boss', (view) => {
      const [only] = view.groups[0].places;
      return { ...view, groups: [{ ...view.groups[0], places: [{ ...only, route: { ...only.route, suggested } }] }] };
    });
    const notOpen = 'Getting there of the boss "Boss 0": the suggested way at "Ungael" is not open';
    expect(await seededRunProblems(suggesting(way('unknown', [method('met')])))).toEqual([notOpen]);
    expect(await seededRunProblems(suggesting(way('met', [method('met')], [method('unknown'), method('unmet')])))).toEqual([notOpen]);
    expect(await seededRunProblems(suggesting(way('met', [method('notChecked', { connector: true })], [method('unmet'), method('met')])))).toEqual([]);
  });

  it('seededRunProblems: finds nothing in a sound run of the progress views, and asks for a page of each type', async () => {
    const run = services();
    const checkProgress = vi.fn(() => []);

    expect(await seededRunProblems({ ...run, checkProgress })).toEqual([]);
    expect(run.engines.progress).toHaveBeenCalledWith(ID);
    expect(checkProgress).toHaveBeenCalledWith(await run.engines.progress.mock.results[0].value);
    // The first step of each type, the pinned task first.
    expect(run.engines.goal.mock.calls).toEqual([[ID, 'slayer:current'], [ID, 'learn:boss-0'], [ID, "quest:cook-s-assistant"], [ID, 'diary:ardougne:hard']]);
    for (const call of ['quests', 'diaries', 'combat']) expect(run.engines[call], call).toHaveBeenCalledWith(ID);
    // The two quests the profile leaves open, the four areas of its diary pages and the points of
    // sections.json: Easy and Medium complete and 30 Hard tasks, 41 × 1 + 64 × 2 + 30 × 3 = 259.
    expect(SMOKE_OPEN_QUESTS).toEqual(['Desert Treasure II - The Fallen Empire', "Cook's Assistant"]);
    expect(SMOKE_DIARY_AREAS).toBe(4);
    expect(SMOKE_CA_POINTS).toBe(41 * 1 + 64 * 2 + 30 * 3);
    // Without the rules handed in they are not checked.
    expect(await seededRunProblems(services())).toEqual([]);
  });

  it('seededRunProblems: says each problem of the progress views', async () => {
    const groupOf = (views, id) => views.next.groups.find((group) => group.id === id);
    expect(await seededRunProblems(services({ progress: (views) => ({ ...views, next: null }) }))).toEqual(['the seeded run has no Next steps']);
    expect(await seededRunProblems(progressDoctored((views) => { groupOf(views, 'almost').goals = []; views.next.pinned = null; }))).toEqual(['Next steps has steps in 1 group, not in two at least']);
    expect(await seededRunProblems({ ...services(), checkProgress: () => ['learn:boss-0: it stands in now with a leaf that is not met'] })).toEqual(['Next steps: learn:boss-0: it stands in now with a leaf that is not met']);
    // A page not answered, and one of another kind.
    expect(await seededRunProblems(services({ page: (goalId) => (goalId === 'learn:boss-0' ? null : pageOf(progressViews())(goalId)) }))).toEqual(['the page of the step "learn:boss-0" was not answered']);
    expect(await seededRunProblems(services({ page: (goalId) => ({ ...pageOf(progressViews())(goalId), panel: { kind: 'quest' } }) }))).toEqual([
      'the page of the step "slayer:current" is of the kind quest, not slayer',
      'the page of the step "learn:boss-0" is of the kind quest, not bossLearn',
      'the page of the step "diary:ardougne:hard" is of the kind quest, not diary',
    ]);
    // The quests: an open one finished, one missing, another not finished.
    expect(await seededRunProblems(progressDoctored((views) => { views.quests.rows[1].state = 'FINISHED'; }))).toEqual(['the Quests tab says "Cook\'s Assistant" is FINISHED, though the profile leaves it not started']);
    expect(await seededRunProblems(progressDoctored((views) => { views.quests.rows.shift(); }))).toEqual(['the Quests tab does not list "Desert Treasure II - The Fallen Empire"']);
    expect(await seededRunProblems(progressDoctored((views) => { views.quests.rows[2].state = null; }))).toEqual(['the Quests tab says 1 other quest is not finished, though the profile finishes every other quest']);
    expect(await seededRunProblems(progressDoctored((views) => { views.quests.rows = []; }))).toEqual([
      'the Quests tab lists no quest', 'the Quests tab does not list "Desert Treasure II - The Fallen Empire"', 'the Quests tab does not list "Cook\'s Assistant"',
    ]);
    // The diaries: an area missing, a tier missing.
    expect(await seededRunProblems(progressDoctored((views) => { views.diaries.areas.pop(); }))).toEqual(['the Achievement Diaries tab has 3 areas, the profile 4']);
    expect(await seededRunProblems(progressDoctored((views) => { views.diaries.areas[0].tiers.pop(); }))).toEqual(['the area "Western Provinces" has 3 tiers']);
    // The Combat Achievements: other points, no task list.
    expect(await seededRunProblems(progressDoctored((views) => { views.combat.points = 258; }))).toEqual(["the Combat Achievements tab says 258 points, the profile's are 259"]);
    expect(await seededRunProblems(progressDoctored((views) => { views.combat.points = null; views.combat.tasksKnown = false; }))).toEqual([
      "the Combat Achievements tab says no points, the profile's are 259", 'the Combat Achievements tab does not know the tasks, though the profile holds the task list',
    ]);
  });

  it('seededRunProblems: says each problem of the Skilling page, and puts the mode back', async () => {
    expect(await seededRunProblems(services({ skills: null }))).toEqual(['the seeded run has no Skilling page']);
    const short = skillsList();
    short.skills.pop();
    expect(await seededRunProblems(services({ skills: short }))).toEqual(['the Skilling page has 16 skills, not 17']);
    // The bank of the profile holds a pickaxe: the grid names it, and the setup wears or carries it.
    const bare = skillsList();
    bare.skills[0].tool = null;
    expect(await seededRunProblems(services({ skills: bare }))).toEqual(['the Skilling page names no pickaxe of the bank']);

    const skillDoctored = (onlyMode, change, options = {}) => services({ skilling: (view, mode) => (mode === onlyMode ? change(view) : view), ...options });
    expect(await seededRunProblems(skillDoctored('bank', (view) => ({ ...view, result: null })))).toEqual(['the general setup of Mining has no result in bank mode']);
    expect(await seededRunProblems(skillDoctored('recommended', (view) => ({ ...view, mode: 'bank' })))).toEqual(['the general setup of Mining was asked for in recommended mode and came in bank mode']);
    const blank = skillDoctored('bank', (view) => ({ ...view, result: { ...view.result, slots: { weapon: { pick: null } } } }), { setupMode: 'bank' });
    expect(await seededRunProblems(blank)).toEqual(['the general setup of Mining wears nothing in bank mode']);
    expect(blank.held.setupMode).toBe('bank');
    expect(await seededRunProblems(skillDoctored('recommended', (view) => ({ ...view, result: { ...view.result, slots: { weapon: { rows: [] } } } })))).toEqual(['the general setup of Mining lists nothing in recommended mode']);
  });

  it('seededRunProblems: says each problem of the Upgrades page', async () => {
    expect(await seededRunProblems(services({ upgrades: null }))).toEqual(['the seeded run has no Upgrades page']);
    expect(await seededRunProblems(services({ upgrades: { ...upgradesView(), state: 'noBank', groups: [] } }))).toEqual(['the Upgrades page of the seeded run does not know the bank of the profile']);
    // The bank of the profile is one GearScape finds something above at a boss.
    const slayerOnly = upgradesView();
    slayerOnly.groups[0].entries[0].at.pop();
    expect(await seededRunProblems(services({ upgrades: slayerOnly }))).toEqual(['the Upgrades page of the seeded run names no entry better at a boss']);
    // The boss opens on the setup the entry names.
    const other = services({ upgradeSetup: (view) => ({ ...view, chosen: { variantId: 'Zulrah/Strategies#g0', by: 'default' } }) });
    expect(await seededRunProblems(other)).toEqual(['the setup of Zulrah was asked for on "Ranged" (Zulrah/Strategies#g1) and came on Zulrah/Strategies#g0']);
  });

  it('seededRunProblems: says each problem of the portfolio', async () => {
    const problemsWith = (change) => seededRunProblems(services({ gear: (answers) => { change(answers); return answers; } }));

    const run = services();
    expect(await seededRunProblems(run)).toEqual([]);
    expect(run.engines.portfolio.view.mock.calls).toEqual([[ID]]);
    expect(run.engines.portfolio.item.mock.calls).toEqual([[ID, SMOKE_GEAR.arriving], [ID, SMOKE_GEAR.worn]]);

    expect(await problemsWith((answers) => { answers.view = null; })).toEqual(['the seeded run has no portfolio']);
    expect(await problemsWith(({ view }) => { view.premium = false; })).toEqual(['the portfolio of the seeded run is not the one with premium']);
    expect(await problemsWith(({ view }) => { view.unread = ['book', 'use']; })).toEqual(['the portfolio could not read: book, use']);
    expect(await problemsWith(({ view }) => { view.watch = { state: 'started' }; })).toEqual(['the days of use in the portfolio are started, not ready']);
    expect(await problemsWith(({ view }) => { view.watch = null; })).toEqual(['the days of use in the portfolio are not known, not ready']);
    // What was paid, from each of the three records, and how the gear is used.
    expect(await problemsWith(({ view }) => { view.items[SMOKE_GEAR.trade].cost.sources = []; delete view.items[SMOKE_GEAR.offer]; })).toEqual([
      'the portfolio does not know what "berserker ring" cost from the trade', 'the portfolio does not know what "ahrim\'s robetop" cost from the offer',
    ]);
    expect(await problemsWith(({ view }) => { view.items[SMOKE_GEAR.idle].use = { state: 'unknown' }; view.items[SMOKE_GEAR.worn].use = null; })).toEqual([
      'the portfolio says of "abyssal whip" that it is not known, not worn', 'the portfolio says of "archers ring" that it is unknown, not idle',
    ]);
    expect(await problemsWith(({ view }) => { view.items[SMOKE_GEAR.typed].month = null; })).toEqual(['the portfolio knows no change over 30 days']);
    expect(await problemsWith(({ view }) => { view.look = []; })).toEqual(['nothing in the portfolio is worth a look']);
    expect(await problemsWith(({ items }) => { items[SMOKE_GEAR.worn] = { needs: [], saved: null, history: [] }; })).toEqual([
      'the portfolio names no boss for "abyssal whip"', 'the portfolio does not name the setup "Slayer" of "abyssal whip"',
    ]);
  });

  // The run of a character that gets no prices: it holds the pages to giving no figure and the reason instead.
  describe('of a character of Hardcore Worlds', () => {
    const noPrices = { name: 'Test Main', market: 'hardcore' };
    // Every price taken out of an answer, as the app leaves it out.
    const bare = (view, mode) => {
      for (const alt of altsIn(view)) alt.risk = null;
      if (mode === 'bank') Object.assign(view.result, { slots: {}, withheld: { why: 'hardcore' }, risk: { ...view.result.risk, active: false, why: 'noPrices', total: null } });
      return { ...view, noPrices };
    };
    const altsIn = ({ result }) => Object.values(result.slots).flatMap((slot) => slot.rows ?? []).flatMap((row) => row.parts).flatMap((part) => part.tiers).flatMap((tier) => tier.alts);
    const bareGear = (answers) => {
      const items = Object.fromEntries(Object.entries(answers.view.items).map(([key, item]) => [key, { ...item, value: null, cost: null, month: null }]));
      Object.assign(answers.view, { noPrices, month: 'off', needs: 'off', look: [], items });
      return answers;
    };
    const run = ({ list = {}, wild = (view) => view, gear = () => {} } = {}) => seededRunProblems({
      ...services({
        list: { rows: rows(SMOKE_BOSS_COUNT), errors: 0, noPrices, ...list },
        wild: (view, mode) => wild(bare(structuredClone(view), mode), mode),
        gear: (answers) => { const without = bareGear(answers); gear(without); return without; },
      }),
      market: 'hardcore',
    });

    it('seededRunProblems: finds nothing where every page gives the reason', async () => {
      expect(await run()).toEqual([]);
    });

    it('seededRunProblems: says which page has the prices of the main game, or gives another reason', async () => {
      expect(await run({ list: { noPrices: null } })).toEqual(['the boss list says that the account plays "main", not "hardcore"']);
      expect(await run({ list: { noPrices: { ...noPrices, market: 'unknown' } } })).toEqual(['the boss list says that the account plays "unknown", not "hardcore"']);
      expect(await run({ gear: ({ view }) => { view.noPrices = null; } })).toEqual(['the portfolio says that the account plays "main", not "hardcore"']);
    });

    it('seededRunProblems: says where a figure is given all the same', async () => {
      const what = 'the Wilderness boss "Boss 1"';
      expect(await run({ wild: (view, mode) => { if (mode === 'bank') view.result.withheld = null; return view; } })).toEqual([`${what} is not held back without prices in bank mode`]);
      expect(await run({ wild: (view, mode) => { if (mode === 'bank') view.result.risk.total = 0; return view; } })).toEqual([`${what} has a figure without prices in bank mode`]);
      expect(await run({ wild: (view, mode) => { if (mode !== 'bank') altsIn(view)[0].risk = { loss: 1 }; return view; } })).toEqual([`${what} says without prices what 1 alternative costs to lose in recommended mode`]);
      expect(await run({ gear: ({ view }) => { view.items[SMOKE_GEAR.typed].cost = { sources: ['typed'] }; view.items[SMOKE_GEAR.worn].value = 1; view.items[SMOKE_GEAR.idle].month = { gp: 1 }; } }))
        .toEqual(['the portfolio has figures without prices of: amulet of fury, abyssal whip, archers ring']);
    });

    it('seededRunProblems: holds the days of use and the offers to what they are for anybody', async () => {
      expect(await run({ gear: ({ view }) => { view.watch = null; view.items[SMOKE_GEAR.idle].use = null; } })).toEqual([
        'the days of use in the portfolio are not known, not ready', 'the portfolio says of "archers ring" that it is not known, not idle',
      ]);
    });

    it('seededRunProblems: says of a character of the main game that its prices are gone', async () => {
      expect(await seededRunProblems(services({ list: { rows: rows(SMOKE_BOSS_COUNT), errors: 0, noPrices } }))).toEqual(['the boss list says that the account plays "hardcore", not "main"']);
      expect(await seededRunProblems(services({ gear: (answers) => { answers.view.noPrices = { ...noPrices, market: 'unknown' }; return answers; } }))).toEqual(['the portfolio says that the account plays "unknown", not "main"']);
    });
  });

  it('seededRunProblems: waits for what the portfolio learns after its first answer, and says what never came', async () => {
    vi.useFakeTimers();
    try {
      // The prices and the needs come in with the third answer, the offer of the snapshot with the fourth.
      let asked = 0;
      const slow = services();
      slow.engines.portfolio.view.mockImplementation(async () => {
        asked += 1;
        return { ...portfolioAnswers().view, ...(asked < 3 ? { month: 'waiting', needs: 'renewing' } : {}) };
      });
      slow.engines.portfolio.item.mockImplementation(async (_accountId, key) => (key === SMOKE_GEAR.arriving && asked < 4 ? null : portfolioAnswers().items[key]));
      const found = seededRunProblems(slow);
      await vi.runAllTimersAsync();
      expect(await found).toEqual([]);
      expect(slow.engines.portfolio.view).toHaveBeenCalledTimes(4);

      const never = seededRunProblems(services({ gear: (answers) => {
        Object.assign(answers.view, { month: 'waiting', needs: 'waiting', look: [] });
        answers.items[SMOKE_GEAR.arriving].history = [];
        return answers;
      } }));
      await vi.runAllTimersAsync();
      // Nothing is worth a look before it is known what the bosses need, so that is not said as well.
      expect(await never).toEqual([
        'the prices of 30 days ago are waiting, not ready', 'which bosses need the gear is waiting, not ready', 'the offer for "guthan\'s helm" in the snapshot was not seen',
      ]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('says that the seeded run has no active account', async () => {
    const run = services({ activeId: null });

    expect(await seededRunProblems(run)).toEqual(['the seeded run has no active account']);
    expect(run.engines.bosses).not.toHaveBeenCalled();
    expect(run.engines.slayer).not.toHaveBeenCalled();
    expect(run.engines.travel).not.toHaveBeenCalled();
  });

  it('says that the account is not in the store', async () => {
    expect(await seededRunProblems(services({ list: null }))).toEqual(['the seeded run has no boss list for its account']);
  });

  it('says that the seeded run shows no boss with a setup', async () => {
    const list = { rows: rows(SMOKE_BOSS_COUNT, 0, -1), errors: 0 };
    const run = services({ list });

    expect(await seededRunProblems(run)).toEqual(['the seeded run shows no boss with a setup', 'the seeded run shows no Wilderness boss with a setup']);
    // Getting there is asked for the task alone: no boss is opened.
    expect(run.engines.travel.mock.calls).toEqual([[ID, { activityId: BLUE_DRAGONS, monster: 'Blue dragon' }]]);
  });

  it('says how many bosses could not be built, and passes on what selfCheck found', async () => {
    const list = { rows: rows(SMOKE_BOSS_COUNT - 2), errors: 2 };
    const lines = ['vorkath: the row could not be built: planted fault', 'boss:zulrah Zulrah/Strategies#g1 bank: ring: two primary reasons'];

    expect(await seededRunProblems(services({ list, lines }))).toEqual(['2 bosses could not be built', ...lines]);
    expect(await seededRunProblems(services({ list: { rows: rows(SMOKE_BOSS_COUNT - 1), errors: 1 } }))).toEqual(['1 boss could not be built']);
  });

  it('says that the list does not account for every boss', async () => {
    const list = { rows: rows(SMOKE_BOSS_COUNT - 3), errors: 0 };

    expect(await seededRunProblems(services({ list }))).toEqual(['the boss list accounts for 68 of 71 bosses']);
  });

  it('rejects when a service does, so the run records it', async () => {
    const run = services();
    run.engines.bosses.mockRejectedValue(new Error('boom'));

    await expect(seededRunProblems(run)).rejects.toThrow('boom');
  });
});

// The two task changes a seeded smoke run drives through the real wiring (plan D37): the
// renderer asks for a step, and the main process stores a task as the exporter would hand it over.
describe('smoke steps', () => {
  const AT = 1_800_000_000_000;
  // The Slayer section as parseExporterSnapshot() makes one of a file whose task is still on.
  const exporterSection = (task, amount, initialAmount) => ({
    value: { task, amount, initialAmount, location: null, points: 0, streak: 0, bossName: null, master: null, unlocks: {}, autoKill: {} },
    at: AT,
    source: 'exporter',
  });

  it('smoke: smokeTaskSection gives a Banshees task and a Trolls task from the exporter, and refuses any other step', () => {
    expect(SMOKE_STEPS).toEqual(['new-task', 'new-task-quiet']);
    expect(Object.isFrozen(SMOKE_STEPS)).toBe(true);

    expect(smokeTaskSection('new-task', AT)).toEqual(exporterSection('Banshees', 140, 140));
    expect(smokeTaskSection('new-task-quiet', AT)).toEqual(exporterSection('Trolls', 87, 130));
    // A new object every time: the store keeps what it is handed.
    expect(smokeTaskSection('new-task', AT)).not.toBe(smokeTaskSection('new-task', AT));
    expect(smokeTaskSection('new-task', AT).value.unlocks).not.toBe(smokeTaskSection('new-task', AT).value.unlocks);

    for (const step of ['new-task-loud', 'New-task', '', null, undefined, 'constructor', '__proto__', 'toString']) {
      expect(() => smokeTaskSection(step, AT), String(step)).toThrow(RangeError);
    }
  });

  it('smoke: the step channel is no channel of the app', () => {
    expect(SMOKE_STEP_CHANNEL).toBe('gs:smoke:step');
    expect(Object.values(CHANNELS)).not.toContain(SMOKE_STEP_CHANNEL);
    expect(Object.values(EVENTS)).not.toContain(SMOKE_STEP_CHANNEL);
    expect(SMOKE_STEP_CHANNEL).not.toBe(READY_CHANNEL);
    // The preload's on() takes the name of an event, and no name leads to the step channel.
    for (const name of ['smoke:step', 'step', SMOKE_STEP_CHANNEL, ...SMOKE_STEPS]) expect(eventChannel(name), name).toBeNull();
  });

  describe('runSmokeStep', () => {
    // Stand-ins for the sync, the account store and the settings of the app. `log` records the
    // order in which the step reached them.
    function world({ activeId = 'rsn:test main', account = { id: activeId, rsn: 'Test Main' } } = {}) {
      const log = [];
      return {
        log,
        sync: { refresh: vi.fn(async () => (log.push('cycle'), { activeId, cycles: 2 })) },
        store: {
          get: vi.fn((id) => (id === activeId ? account : undefined)),
          apply: vi.fn(async (partial) => (log.push('apply'), { account, changed: true, partial })),
        },
        settings: { set: vi.fn(async (patch) => (log.push('settings'), patch)) },
      };
    }

    it('smoke: a step waits for a finished cycle, then hands the task to the store as the exporter would', async () => {
      const services = world();

      expect(await runSmokeStep(services, 'new-task', () => AT)).toBe(true);

      expect(services.log).toEqual(['cycle', 'apply']);
      expect(services.store.apply.mock.calls).toEqual([[{ rsn: 'Test Main', sections: { slayer: exporterSection('Banshees', 140, 140) } }]]);
      // A new task from the exporter brings the view up by itself: the setting is left alone.
      expect(services.settings.set).not.toHaveBeenCalled();
    });

    it('smoke: the quiet step stores that a new task leaves the view alone before it stores the task', async () => {
      const services = world();

      expect(await runSmokeStep(services, 'new-task-quiet', () => AT)).toBe(true);

      expect(services.log).toEqual(['cycle', 'settings', 'apply']);
      expect(services.settings.set.mock.calls).toEqual([[{ slayerAutoOpen: false }]]);
      expect(services.store.apply.mock.calls).toEqual([[{ rsn: 'Test Main', sections: { slayer: exporterSection('Trolls', 87, 130) } }]]);
    });

    it('smoke: an account known by its hash is named by its hash, as the sync names it', async () => {
      const services = world({ activeId: '4081562397412265031' });

      await runSmokeStep(services, 'new-task', () => AT);

      expect(services.store.apply.mock.calls[0][0]).toMatchObject({ accountHash: '4081562397412265031', rsn: 'Test Main' });
    });

    it('smoke: a step that is none of the two does nothing, and neither does a run without an account', async () => {
      const services = world();
      await expect(runSmokeStep(services, 'new-task-loud', () => AT)).rejects.toThrow(RangeError);
      expect(services.log).toEqual([]);

      const empty = world({ activeId: null });
      await expect(runSmokeStep(empty, 'new-task-quiet', () => AT)).rejects.toThrow('smoke step new-task-quiet: the run has no active account');
      expect(empty.log).toEqual(['cycle']);
    });
  });

  describe('registerSmokeSteps', () => {
    // A stand-in for Electron's ipcMain that keeps the handlers it is given.
    function fakeIpcMain() {
      const handlers = new Map();
      return { handlers, handle: vi.fn((channel, handler) => handlers.set(channel, handler)) };
    }
    const TRUSTED = { sender: 'the app window' };
    const services = () => ({
      sync: { refresh: vi.fn(async () => ({ activeId: 'rsn:test main' })) },
      store: { get: vi.fn(() => ({ id: 'rsn:test main', rsn: 'Test Main' })), apply: vi.fn(async () => ({ changed: true })) },
      settings: { set: vi.fn(async (patch) => patch) },
    });

    it('smoke: the step channel is handled once, for the app\'s own window only', async () => {
      const ipcMain = fakeIpcMain();
      const given = services();
      registerSmokeSteps({ ipcMain, isTrustedSender: (event) => event === TRUSTED, ...given });

      expect([...ipcMain.handlers.keys()]).toEqual([SMOKE_STEP_CHANNEL]);
      const handler = ipcMain.handlers.get(SMOKE_STEP_CHANNEL);

      // Another sender is refused before anything is done.
      await expect(handler({ sender: 'a page that is not the app' }, 'new-task')).rejects.toThrow('untrusted sender');
      expect(given.sync.refresh).not.toHaveBeenCalled();
      expect(given.store.apply).not.toHaveBeenCalled();

      expect(await handler(TRUSTED, 'new-task')).toBe(true);
      expect(given.store.apply).toHaveBeenCalledTimes(1);
      expect(given.store.apply.mock.calls[0][0].sections.slayer.value.task).toBe('Banshees');
      await expect(handler(TRUSTED, { step: 'new-task' })).rejects.toThrow(RangeError);
      expect(given.store.apply).toHaveBeenCalledTimes(1);
    });
  });
});

describe('smokeReport', () => {
  it('prints SMOKE OK for a healthy run', () => {
    expect(smokeReport({ ok: true, problems: [], counts: NO_REQUESTS })).toBe('SMOKE OK (images 0, outbound 0)');
    // A result without counts is still a verdict.
    expect(smokeReport({ ok: true, problems: [] })).toBe('SMOKE OK');
  });

  it('lists every problem after SMOKE FAIL', () => {
    expect(smokeReport({ ok: false, problems: ['first', 'second'] })).toBe('SMOKE FAIL: first; second');
  });

  it('stays on one line when a problem carries a stack trace', () => {
    const report = smokeReport({ ok: false, problems: ['main: Error: boom\n    at start (index.js:3:9)\r\n    at run'] });

    expect(report).toBe('SMOKE FAIL: main: Error: boom | at start (index.js:3:9) | at run');
    expect(report).not.toMatch(/[\r\n]/);
  });
});
