import { EventEmitter } from 'node:events';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  READY_CHANNEL,
  SMOKE_SETTLE_MS,
  SMOKE_TIMEOUT_MS,
  createSmokeCheck,
  isSmokeRun,
  smokeReport,
} from '../../src/main/smoke.js';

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
    expect(SMOKE_TIMEOUT_MS).toBe(15000);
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
    expect(onDone).toHaveBeenCalledWith({ ok: true, problems: [] });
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

    expect(onDone).toHaveBeenCalledWith({ ok: true, problems: [] });
  });

  it('fails when the renderer never reports ready', () => {
    createSmokeCheck({ onDone }).watch(webContents);

    vi.advanceTimersByTime(SMOKE_TIMEOUT_MS - 1);
    expect(onDone).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    expect(onDone).toHaveBeenCalledWith({
      ok: false,
      problems: ['renderer did not send gs:ready within 15000 ms'],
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
    });
  });

  it('records problems reported by the main process', () => {
    const check = createSmokeCheck({ onDone });
    check.problem('main: Error: boom');
    check.ready();
    vi.advanceTimersByTime(SMOKE_SETTLE_MS);

    expect(onDone).toHaveBeenCalledWith({ ok: false, problems: ['main: Error: boom'] });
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
    expect(onDone).toHaveBeenCalledWith({ ok: true, problems: [] });
  });

  it('accepts shorter timings', () => {
    const check = createSmokeCheck({ onDone, timeoutMs: 200, settleMs: 10 });
    check.ready();
    vi.advanceTimersByTime(10);

    expect(onDone).toHaveBeenCalledWith({ ok: true, problems: [] });
  });
});

describe('smokeReport', () => {
  it('prints SMOKE OK for a healthy run', () => {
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
