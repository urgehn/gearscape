// Smoke check: decides whether one run of the app was healthy.
// It collects everything that counts as a failure (renderer console errors,
// a dead renderer, a failed load, a preload error, main-process exceptions)
// and reports once: a short while after the renderer says it is ready, or
// when the renderer never says so. No Electron import, so it runs in tests.

export const READY_CHANNEL = 'gs:ready';
export const SMOKE_TIMEOUT_MS = 15000;
export const SMOKE_SETTLE_MS = 1000;

export function isSmokeRun(argv, env) {
  return argv.includes('--smoke') || env.GEARSCAPE_SMOKE === '1';
}

export function createSmokeCheck({ onDone, timeoutMs = SMOKE_TIMEOUT_MS, settleMs = SMOKE_SETTLE_MS }) {
  const problems = [];
  let done = false;
  let settleTimer = null;

  const finish = () => {
    if (done) return;
    done = true;
    clearTimeout(timeoutTimer);
    clearTimeout(settleTimer);
    onDone({ ok: problems.length === 0, problems: [...problems] });
  };

  const problem = (reason) => {
    if (!done) problems.push(String(reason));
  };

  const timeoutTimer = setTimeout(() => {
    problem(`renderer did not send ${READY_CHANNEL} within ${timeoutMs} ms`);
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
      if (done || settleTimer) return;
      settleTimer = setTimeout(finish, settleMs);
    },
  };
}

// One line, so a wrapper script can find the verdict by scanning stdout lines.
export function smokeReport(result) {
  if (result.ok) return 'SMOKE OK';
  const reasons = result.problems.map((p) => p.replace(/\s*\r?\n\s*/g, ' | '));
  return `SMOKE FAIL: ${reasons.join('; ')}`;
}
