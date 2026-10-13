import { EventEmitter } from 'node:events';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  READY_CHANNEL,
  SMOKE_BOSS_COUNT,
  SMOKE_PIXEL_PNG,
  SMOKE_SETTLE_MS,
  SMOKE_TIMEOUT_MS,
  createSmokeCheck,
  isSmokeRun,
  seededRunProblems,
  smokeReport,
  smokeRequestRule,
  smokeSeedDir,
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
// without a hole, and setups that keep their rules.
describe('seededRunProblems', () => {
  const rows = (count, withSetup = 1) => Array.from({ length: count }, (_, i) => ({ key: `boss-${i}`, hasSetup: i < withSetup }));
  // Stand-ins for the sync service and the engines of the app.
  function services({ activeId = 'rsn:test main', list = { rows: rows(SMOKE_BOSS_COUNT), errors: 0 }, lines = [] } = {}) {
    return {
      sync: { refresh: vi.fn(async () => ({ activeId })) },
      engines: { bosses: vi.fn(async () => list), selfCheck: vi.fn(async () => lines) },
    };
  }

  it('knows how many bosses the hiscores have', () => {
    expect(SMOKE_BOSS_COUNT).toBe(71);
  });

  it('finds nothing in a run that shows every boss and a setup', async () => {
    const run = services();

    expect(await seededRunProblems(run)).toEqual([]);
    expect(run.sync.refresh).toHaveBeenCalledTimes(1);
    expect(run.engines.bosses).toHaveBeenCalledWith('rsn:test main');
    expect(run.engines.selfCheck).toHaveBeenCalledWith('rsn:test main');
  });

  it('says that the seeded run has no active account', async () => {
    const run = services({ activeId: null });

    expect(await seededRunProblems(run)).toEqual(['the seeded run has no active account']);
    expect(run.engines.bosses).not.toHaveBeenCalled();
  });

  it('says that the account is not in the store', async () => {
    expect(await seededRunProblems(services({ list: null }))).toEqual(['the seeded run has no boss list for its account']);
  });

  it('says that the seeded run shows no boss with a setup', async () => {
    const list = { rows: rows(SMOKE_BOSS_COUNT, 0), errors: 0 };

    expect(await seededRunProblems(services({ list }))).toEqual(['the seeded run shows no boss with a setup']);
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
