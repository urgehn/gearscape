// The whole way of an update with the real electron-updater (its updater for Windows): finder, updater
// and electron-updater against a GitHub of this test on 127.0.0.1. Only two things are stand-ins: the
// Electron app, and the start of the installer. Nothing leaves this computer.
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, request } from 'node:http';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createHttp } from '../../src/main/http.js';
import { createReleases } from '../../src/main/releases.js';
import { createUpdater } from '../../src/main/updater.js';

const require = createRequire(import.meta.url);
const { NsisUpdater, Provider } = require('electron-updater');
const { HttpExecutor, configureRequestOptions, configureRequestUrl } = require('builder-util-runtime');

const GITHUB = 'https://github.com';
const OLD = '2.4.2-beta.13';
const NEW = '2.4.2-beta.14';
const EXE = 'GearScape-Setup.exe';
// Blocks of a fixed size stand in for those electron-builder cuts by content.
const BLOCK = 16 * 1024;

const sha512 = (bytes) => createHash('sha512').update(bytes).digest('base64');

// Two installers that share all blocks but a few, as those of two versions do.
const oldInstaller = randomBytes(BLOCK * 40);
const newInstaller = Buffer.from(oldInstaller);
randomBytes(BLOCK * 3).copy(newInstaller, BLOCK * 5);

function blockMapOf(bytes) {
  const blocks = Array.from({ length: Math.ceil(bytes.length / BLOCK) }, (_, i) => bytes.subarray(i * BLOCK, (i + 1) * BLOCK));
  const checksums = blocks.map((block) => createHash('sha256').update(block).digest('base64').slice(0, 24));
  return gzipSync(JSON.stringify({ version: '2', files: [{ name: 'file', offset: 0, sizes: blocks.map(({ length }) => length), checksums }] }));
}

const updateFileOf = (version, bytes) =>
  `version: ${version}\nfiles:\n  - url: ${EXE}\n    sha512: ${sha512(bytes)}\n    size: ${bytes.length}\npath: ${EXE}\nsha512: ${sha512(bytes)}\nreleaseDate: '2026-12-26T14:09:12.345Z'\n`;
const filesOf = (version, bytes) => ({ 'beta.yml': updateFileOf(version, bytes), [EXE]: bytes, [`${EXE}.blockmap`]: blockMapOf(bytes) });
const without = (files, name) => Object.fromEntries(Object.entries(files).filter(([key]) => key !== name));

// The GitHub of a test: what is released (newest first), what was asked, and what is broken.
const hub = { releases: [], asked: [], breaks: () => null };
let server;
let origin;

beforeAll(async () => {
  server = createServer((req, res) => {
    const range = /^bytes=(\d+)-(\d+)$/.exec(req.headers.range ?? '');
    hub.asked.push(`${req.url.replace('/o/r/releases', '').replace('/download/', '')}${range ? ` ${range[1]}-${range[2]}` : ''}`);
    if (hub.breaks(req, res)) return;
    if (req.url === '/o/r/releases.atom') {
      const entries = hub.releases.map(({ version, at = Date.now() }) => `<entry><updated>${new Date(at).toISOString()}</updated><link href="${GITHUB}/o/r/releases/tag/v${version}"/></entry>`);
      res.end(`<feed>${entries.join('')}</feed>`);
      return;
    }
    const [, version, name] = /^\/o\/r\/releases\/download\/v([^/]+)\/(.+)$/.exec(req.url) ?? [];
    const body = hub.releases.find((release) => release.version === version)?.files?.[name];
    if (body === undefined) {
      res.writeHead(404).end('Not Found');
      return;
    }
    const bytes = Buffer.from(body);
    if (range === null) {
      res.writeHead(200, { 'content-length': bytes.length }).end(bytes);
      return;
    }
    const part = bytes.subarray(Number(range[1]), Number(range[2]) + 1);
    res.writeHead(206, { 'content-length': part.length, 'content-range': `bytes ${range[1]}-${range[2]}/${bytes.length}` }).end(part);
  });
  await new Promise((resolve) => { server.listen(0, '127.0.0.1', resolve); });
  origin = `http://127.0.0.1:${server.address().port}`;
});
afterAll(() => new Promise((resolve) => { server.close(resolve); server.closeAllConnections(); }));

const here = (url) => String(url).replace(GITHUB, origin);

// As electron-updater's ElectronHttpExecutor, over Node's http, and to the GitHub of this test.
class NodeExecutor extends HttpExecutor {
  createRequest(options, callback) {
    const target = new URL(here(`${options.protocol}//${options.hostname}${options.path}`));
    // A connection for each request: electron-updater puts a listener on the socket every time.
    return request({ ...options, protocol: target.protocol, hostname: target.hostname, port: target.port, agent: false }, callback);
  }

  download(url, destination, options) {
    return options.cancellationToken.createPromise((resolve, reject, onCancel) => {
      const requestOptions = { headers: options.headers || undefined, redirect: 'manual' };
      configureRequestUrl(url, requestOptions);
      configureRequestOptions(requestOptions);
      this.doDownload(requestOptions, { destination, options, onCancel, callback: (error) => (error == null ? resolve(destination) : reject(error)), responseHandler: null }, 0);
    });
  }
}

let folder;
beforeEach(() => {
  folder = mkdtempSync(path.join(os.tmpdir(), 'gs-update-flow-'));
  hub.releases = [{ version: OLD, files: filesOf(OLD, oldInstaller) }];
  hub.asked = [];
  hub.breaks = () => null;
});
afterEach(() => { rmSync(folder, { recursive: true, force: true, maxRetries: 5 }); });

// The installed app OLD, with the installer it was installed from kept beside it, as NSIS does.
function installedApp() {
  const cache = path.join(folder, 'gearscape-updater');
  mkdirSync(cache, { recursive: true });
  writeFileSync(path.join(cache, 'installer.exe'), oldInstaller);
  const config = path.join(folder, 'app-update.yml');
  writeFileSync(config, 'provider: github\nowner: o\nrepo: r\nupdaterCacheDirName: gearscape-updater\n');
  const autoUpdater = new NsisUpdater(null, {
    version: OLD, name: 'gearscape', isPackaged: true, appUpdateConfigPath: config, userDataPath: folder, baseCachePath: folder,
    whenReady: async () => {}, quit() {}, relaunch() {}, onQuit() {},
  });
  autoUpdater.httpExecutor = new NodeExecutor();
  Object.defineProperty(autoUpdater, 'netSession', { value: { closeAllConnections: async () => {} } });
  const said = [];
  const log = (...words) => said.push(words.join(' '));
  autoUpdater.logger = { info: log, warn: log, error: log, debug: log };
  const started = [];
  autoUpdater.quitAndInstall = (...flags) => started.push({ flags, bytes: readFileSync(autoUpdater.installerPath) });

  const statuses = [];
  const waiting = [];
  const kept = { updateChannel: 'beta', updateInstalling: null };
  const updater = createUpdater({
    autoUpdater,
    Provider,
    releases: createReleases({ http: createHttp({ fetchImpl: (url, init) => fetch(here(url), init), userAgent: 'GearScape/test', maxConcurrent: 1 }), repo: 'o/r', logger: { info: log } }),
    settings: { get: () => ({ ...kept }), set: async (patch) => { Object.assign(kept, patch); } },
    currentVersion: OLD,
    repo: 'o/r',
    emit: (event, payload) => {
      if (event !== 'update-status') return;
      statuses.push(payload);
      waiting.splice(0).forEach((look) => look());
    },
    logger: { info: log, error: log },
    isThere: existsSync,
  });
  // Resolves with the first status after `from` that is one of `states`.
  const reaches = async (states, from = 0) => {
    for (;;) {
      const found = statuses.slice(from).find(({ state }) => states.includes(state));
      if (found) return found;
      await new Promise((resolve) => { waiting.push(resolve); });
    }
  };
  const ENDS = ['up-to-date', 'preparing', 'downloaded', 'error'];
  return {
    autoUpdater, updater, statuses, said, started, kept, reaches,
    check: () => { const from = statuses.length; updater.checkNow(); return reaches(ENDS, from); },
    // The states in their order, each once however often it is told in a row.
    states: () => statuses.map(({ state }) => state).filter((state, i, all) => state !== all[i - 1]),
    pending: () => { const dir = path.join(cache, 'pending'); return existsSync(dir) ? readdirSync(dir) : []; },
  };
}
const publish = (files, more = {}) => { hub.releases = [{ version: NEW, files, ...more }, ...hub.releases.filter(({ version }) => version !== NEW)]; };
const downloads = () => hub.asked.filter((what) => what.startsWith(`v${NEW}/${EXE}`) && !what.includes('.blockmap') && !what.endsWith(' 0-0'));

describe('a complete release', () => {
  it('is found, downloaded by its block map, checked, and installed silently with a restart', async () => {
    const app = installedApp();
    publish(filesOf(NEW, newInstaller));
    expect(await app.check()).toEqual({ state: 'downloaded', version: NEW });
    expect(app.states()).toEqual(['checking', 'update-available', 'downloading', 'downloaded']);
    // Only the blocks that are new were asked for.
    expect(app.said.join('\n')).not.toContain('fallback to full download');
    expect(downloads()).toEqual([`v${NEW}/${EXE} ${BLOCK * 5}-${BLOCK * 8 - 1}`]);

    await app.updater.install();
    expect(app.started).toHaveLength(1);
    expect(app.started[0].flags).toEqual([true, true]);
    expect(app.started[0].bytes.equals(newInstaller)).toBe(true);
    expect(app.kept.updateInstalling).toBe(NEW);

    // electron-updater says where the files are, and with it the name of the Windows user.
    expect(app.said.join('\n')).not.toContain(folder);
    expect(app.said.join('\n')).toContain('(a path)');
    expect(app.said).toContainEqual(expect.stringMatching(/^Full: [\d.,]+ KB, To download: [\d.,]+ KB \(\d+%\)$/));
  });

  it('is downloaded once, however often it is asked for', async () => {
    const app = installedApp();
    publish(filesOf(NEW, newInstaller));
    for (let i = 0; i < 5; i += 1) app.updater.checkNow();
    await app.reaches(['update-available']);
    for (let i = 0; i < 5; i += 1) app.updater.checkNow();
    await app.reaches(['downloaded']);
    app.updater.checkNow();
    expect(app.statuses.at(-1)).toMatchObject({ state: 'downloaded', version: NEW });
    expect(downloads()).toHaveLength(1);
    expect(hub.asked.filter((what) => what === '.atom')).toHaveLength(1);
  });

  it('below a tag without a release is what is offered', async () => {
    const app = installedApp();
    publish(filesOf(NEW, newInstaller));
    hub.releases.unshift({ version: '2.4.2-beta.15' });
    expect(await app.check()).toEqual({ state: 'downloaded', version: NEW });
  });
});

// Versions up to 2.4.2-beta.13 look for updates with electron-updater's own provider for GitHub.
it('a release in this form is one that the versions before this check can take', async () => {
  const { autoUpdater, pending } = installedApp();
  publish(filesOf(NEW, newInstaller));
  autoUpdater.setFeedURL({ provider: 'github', owner: 'o', repo: 'r' });
  autoUpdater.channel = 'beta';
  autoUpdater.allowDowngrade = false;
  autoUpdater.allowPrerelease = true;
  const done = new Promise((resolve, reject) => { autoUpdater.on('update-downloaded', resolve).on('error', reject); });
  const { downloadPromise } = await autoUpdater.checkForUpdates();
  await downloadPromise;
  const { version, downloadedFile } = await done;
  expect(version).toBe(NEW);
  expect(readFileSync(downloadedFile).equals(newInstaller)).toBe(true);
  expect(pending()).toContain(EXE);
  expect(downloads()).toHaveLength(1);
});

it('nothing newer: up to date, with one request', async () => {
  const app = installedApp();
  expect(await app.check()).toEqual({ state: 'up-to-date' });
  expect(hub.asked).toEqual(['.atom']);
});

describe('a release that is not complete yet', () => {
  const files = filesOf(NEW, newInstaller);

  it.each([
    ['nothing but its tag', {}],
    ['no installer', without(files, EXE)],
    ['no update file', without(files, 'beta.yml')],
    ['no block map', without(files, `${EXE}.blockmap`)],
    ['the block map of another installer', { ...files, [`${EXE}.blockmap`]: blockMapOf(newInstaller.subarray(BLOCK)) }],
    ['an update file without a checksum', { ...files, 'beta.yml': files['beta.yml'].replace(/ {4}sha512:.*\n/, '') }],
  ])('with %s: it is being prepared, nothing is downloaded, and it is installed once it is complete', async (what, given) => {
    const app = installedApp();
    publish(given);
    expect(await app.check()).toEqual({ state: 'preparing', version: NEW });
    expect(app.states()).toEqual(['checking', 'preparing']);
    expect([downloads(), app.pending()]).toEqual([[], []]);

    publish(files);
    expect(await app.check()).toEqual({ state: 'downloaded', version: NEW });
  });
});

describe('GitHub in trouble', () => {
  it('a server error is an error of the check, and the next check goes through', async () => {
    const app = installedApp();
    publish(filesOf(NEW, newInstaller));
    hub.breaks = (req, res) => res.writeHead(503).end('no');
    expect(await app.check()).toMatchObject({ state: 'error', reason: 'check' });
    expect(app.states()).toEqual(['checking', 'error']);
    hub.breaks = () => null;
    expect(await app.check()).toEqual({ state: 'downloaded', version: NEW });
  });

  // Requests for a part are refused here, those for the whole file are not.
  it('a network that refuses to look at a part of the installer still gets the update, one check later', async () => {
    const app = installedApp();
    publish(filesOf(NEW, newInstaller));
    hub.breaks = (req, res) => (req.headers.range && req.url.endsWith('.exe') ? res.writeHead(403).end('no') : null);
    expect(await app.check()).toMatchObject({ state: 'error', reason: 'check' });
    expect(await app.check()).toEqual({ state: 'downloaded', version: NEW });
  });

  it('a connection that breaks off in the download is a failed download, and the next one starts afresh', async () => {
    const app = installedApp();
    publish(filesOf(NEW, newInstaller));
    hub.breaks = (req, res) => {
      if (!req.url.endsWith('.exe') || req.headers.range === 'bytes=0-0') return null;
      res.writeHead(200, { 'content-length': newInstaller.length });
      res.write(newInstaller.subarray(0, 1000), () => res.destroy());
      return res;
    };
    expect(await app.check()).toMatchObject({ state: 'error', reason: 'download' });
    hub.breaks = () => null;
    expect(await app.check()).toEqual({ state: 'downloaded', version: NEW });
    await app.updater.install();
    expect(app.started[0].bytes.equals(newInstaller)).toBe(true);
  });
});

// electron-updater notices no such thing itself, and starts no other download until the dead one has ended.
describe('a connection that goes silent', () => {
  const MINUTE = 60 * 1000;
  beforeEach(() => { vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'], shouldAdvanceTime: true }); });
  afterEach(() => { vi.useRealTimers(); });

  it.each([
    ['before the block map', (req) => req.url.endsWith('.blockmap'), () => {}],
    ['before the installer', (req) => req.url.endsWith('.exe'), () => {}],
    ['in the middle of the installer', (req) => req.url.endsWith('.exe'), (res) => { res.writeHead(206, { 'content-length': BLOCK * 3 }); res.write(newInstaller.subarray(BLOCK * 5, BLOCK * 6)); }],
  ])('%s: the download is given up, and the next one goes through', async (when, isIt, begin) => {
    const app = installedApp();
    publish(filesOf(NEW, newInstaller));
    // The looks of the finder are answered, what electron-updater asks for after them is not.
    let gone;
    const silent = new Promise((resolve) => {
      hub.breaks = (req, res) => {
        if (!app.states().includes('update-available') || !isIt(req)) return null;
        gone ??= new Promise((closed) => { res.on('close', closed); });
        begin(res);
        resolve();
        return res;
      };
    });
    app.updater.checkNow();
    await silent;
    // In small steps: the requests of the next check have 20 seconds, and time that is left over is taken from them.
    let minutes = 0;
    for (; app.statuses.at(-1).state !== 'error' && minutes < 30; minutes += 1 / 6) await vi.advanceTimersByTimeAsync(MINUTE / 6);
    expect(minutes).toBeGreaterThan(9);
    expect(app.statuses.at(-1)).toMatchObject({ state: 'error', reason: 'download' });
    await gone;
    // electron-updater clears its files away before it takes up another download. A user's five minutes are
    // enough for that, the ones skipped here are not.
    await vi.waitFor(() => expect(app.said).toContain('cancelled'), { timeout: 20_000 });

    hub.breaks = () => null;
    const from = app.statuses.length;
    await vi.advanceTimersByTimeAsync(5 * MINUTE);
    expect(await app.reaches(['downloaded', 'error'], from)).toEqual({ state: 'downloaded', version: NEW });
    expect(app.said.join('\n')).not.toContain('already in progress');
    await app.updater.install();
    expect(app.started[0].bytes.equals(newInstaller)).toBe(true);
  });
});

// The size is right, so only the checksum can tell. This is electron-updater's own check, which stays.
it('an installer that is not the one of the update file is never installed', async () => {
  const app = installedApp();
  const forged = Buffer.from(newInstaller);
  forged[BLOCK * 6] ^= 1;
  publish({ ...filesOf(NEW, newInstaller), [EXE]: forged });
  expect(await app.check()).toMatchObject({ state: 'error', reason: 'download' });
  expect(app.said.join('\n')).toContain('sha512 checksum mismatch');
  await app.updater.install();
  expect(app.started).toEqual([]);
  expect(app.pending().filter((name) => name.endsWith('.exe'))).toEqual([]);
});
