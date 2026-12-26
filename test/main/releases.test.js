// Which version of GearScape can be installed (main/releases.js), against an invented GitHub: a
// table of addresses and what each of them answers.
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { createHttp } from '../../src/main/http.js';
import { blockMapFits, createReleases, readUpdateFile } from '../../src/main/releases.js';

const REPO = 'https://github.com/o/r';
const NOW = Date.UTC(2026, 11, 26, 14, 0);
const HOUR = 60 * 60 * 1000;
const EXE = 'GearScape-Setup.exe';
const SIZE = 5000;
const SHA = createHash('sha512').update('the installer').digest('base64');

const yml = (version, { file = EXE, sha512 = SHA, size = SIZE } = {}) =>
  `version: ${version}\nfiles:\n  - url: ${file}\n    sha512: ${sha512}\n    size: ${size}\npath: ${file}\nsha512: ${sha512}\nreleaseDate: '2026-12-26T14:09:12.345Z'\n`;
const blockMap = (sizes = [3000, 2000], more = {}) =>
  gzipSync(JSON.stringify({ version: '2', files: [{ name: 'file', offset: 0, sizes, checksums: sizes.map(() => 'abc'), ...more }] }));

const entry = (tag, at) => `<entry><id>tag:github.com,2008:Repository/1/${tag}</id><updated>${at}</updated><link rel="alternate" type="text/html" href="${REPO}/releases/tag/${tag}"/><title>${tag}</title></entry>`;
const iso = (at) => (typeof at === 'number' ? new Date(at).toISOString() : at);

// An invented GitHub. versions: { tag: { at, files } }, newest first as in the feed. A file is its
// content, or a function of the request that gives an answer of its own. date: what the clock of the server says.
function gitHub({ versions = {}, latest = null, date = NOW } = {}) {
  const asked = [];
  const down = new Map();
  const answer = (body, { status = 200, headers = {} } = {}) => new Response(body, { status, headers: { ...(date === null ? {} : { date: new Date(date).toUTCString() }), ...headers } });
  const fetchImpl = async (url, init) => {
    asked.push({ url: url.replace(`${REPO}/releases`, ''), range: init.headers.Range ?? null, cache: init.cache });
    const path = url.replace(`${REPO}/releases`, '');
    for (const [part, how] of down) if (path.includes(part)) return how(url, init);
    if (path === '.atom') return answer(`<?xml version="1.0"?><feed><updated>x</updated>${Object.entries(versions).map(([tag, { at = NOW }]) => entry(tag, iso(at))).join('')}</feed>`);
    if (path === '/latest') return latest === null ? answer('Not Found', { status: 404 }) : answer(JSON.stringify({ id: 1, tag_name: latest }), { headers: { 'content-type': 'application/json; charset=utf-8' } });
    const [, tag, name] = /^\/download\/([^/]+)\/(.+)$/.exec(path) ?? [];
    const body = versions[tag]?.files?.[name];
    if (body === undefined) return answer('Not Found', { status: 404 });
    if (typeof body === 'function') return body(url, init);
    if (name.endsWith('.exe') && init.headers.Range === 'bytes=0-0') return answer('M', { status: 206, headers: { 'content-range': `bytes 0-0/${body.length}` } });
    return answer(body);
  };
  const http = createHttp({ fetchImpl, userAgent: 'GearScape/test', timeoutMs: 300, maxConcurrent: 1 });
  const said = [];
  const logger = { info: (...words) => said.push(words.join(' ')), error: (...words) => said.push(words.join(' ')) };
  // Whatever holds `part` in its address is answered by `how` from now on, until up().
  return { asked, said, releases: createReleases({ http, repo: 'o/r', now: () => NOW, logger }), breaks: (part, how) => down.set(part, how), up: () => down.clear(), paths: () => asked.map(({ url }) => url) };
}

const complete = (version, over = {}) => ({
  [version.includes('-') ? 'beta.yml' : 'latest.yml']: yml(version),
  [EXE]: Buffer.alloc(SIZE),
  [`${EXE}.blockmap`]: blockMap(),
  ...over,
});
const status = (code) => async () => new Response('no', { status: code });
const without = (files, name) => Object.fromEntries(Object.entries(files).filter(([key]) => key !== name));
const beta = (hub, current = '2.4.2-beta.13') => hub.releases.newest({ current, channel: 'beta' });
const stable = (hub, current = '2.4.1') => hub.releases.newest({ current, channel: 'latest' });

describe('nothing newer', () => {
  it('is said after one question', async () => {
    const hub = gitHub({ versions: { 'v2.4.2-beta.13': { files: complete('2.4.2-beta.13') }, 'v2.4.2-beta.12': {}, 'v2.4.1': {} } });
    expect(await beta(hub)).toEqual({ state: 'none' });
    expect(hub.paths()).toEqual(['.atom']);
  });

  it('is said on the stable line too, where the latest release is older and has no update file', async () => {
    const hub = gitHub({ versions: { 'v2.4.2-beta.13': {}, 'v2.4.1': {} }, latest: 'v2.4.1' });
    expect(await stable(hub, '2.4.2-beta.13')).toEqual({ state: 'none' });
    expect(hub.paths()).toEqual(['/latest', '.atom']);
  });

  it('is said when the only newer tag is none of a release', async () => {
    const hub = gitHub({ versions: { 'v2.5.0-test': {}, 'v2.5.0-rc.1': {}, website: {}, 'v2.4.2-beta.13': {} } });
    expect(await beta(hub)).toEqual({ state: 'none' });
    expect(hub.paths()).toEqual(['.atom']);
  });

  it('never leads back to an older version', async () => {
    const hub = gitHub({ versions: { 'v2.4.2-beta.12': { files: complete('2.4.2-beta.12') } } });
    expect(await beta(hub)).toEqual({ state: 'none' });
  });
});

describe('a complete version', () => {
  it('is found, with its whole update file and its tag', async () => {
    const hub = gitHub({ versions: { 'v2.4.2-beta.14': { files: complete('2.4.2-beta.14') }, 'v2.4.2-beta.13': {} } });
    expect(await beta(hub)).toEqual({
      state: 'ready',
      info: { version: '2.4.2-beta.14', tag: 'v2.4.2-beta.14', files: [{ url: EXE, sha512: SHA, size: SIZE }], path: EXE, sha512: SHA, releaseDate: '2026-12-26T14:09:12.345Z' },
    });
    expect(hub.paths()).toEqual(['.atom', '/download/v2.4.2-beta.14/beta.yml', `/download/v2.4.2-beta.14/${EXE}`, `/download/v2.4.2-beta.14/${EXE}.blockmap`]);
  });

  it('is asked for without its installer being downloaded, and nothing is kept on the disk', async () => {
    const hub = gitHub({ versions: { 'v2.4.2-beta.14': { files: complete('2.4.2-beta.14') } } });
    await beta(hub);
    expect(hub.asked.map(({ range }) => range)).toEqual([null, null, 'bytes=0-0', null]);
    expect(hub.asked.map(({ cache }) => cache)).toEqual(['no-store', 'no-store', 'no-store', 'no-store']);
  });

  it('is the highest one, whatever the order of the feed', async () => {
    const versions = Object.fromEntries(['2.4.2-beta.9', '2.4.2-beta.10', '2.4.2-beta.8'].map((version) => [`v${version}`, { files: complete(version) }]));
    expect((await beta(gitHub({ versions }), '2.4.2-beta.1')).info.version).toBe('2.4.2-beta.10');
  });

  it('can be a stable release for somebody on a beta, and has latest.yml then', async () => {
    const hub = gitHub({ versions: { 'v2.4.2': { files: complete('2.4.2') }, 'v2.4.2-beta.13': {} } });
    expect((await beta(hub)).info).toMatchObject({ version: '2.4.2', tag: 'v2.4.2' });
  });

  it('on the stable line is the release GitHub calls the latest, and never a beta', async () => {
    const versions = { 'v2.4.3-beta.1': { files: complete('2.4.3-beta.1') }, 'v2.4.2': { files: complete('2.4.2') } };
    expect((await stable(gitHub({ versions, latest: 'v2.4.2' }))).info.version).toBe('2.4.2');
    expect(await stable(gitHub({ versions, latest: 'v2.4.2' }), '2.4.2')).toEqual({ state: 'none' });
    await expect(stable(gitHub({ versions, latest: 'v2.4.3-beta.1' }))).rejects.toThrow(/2\.4\.3-beta\.1/);
  });

  it('is found where the server does not tell the size, or sends the whole file', async () => {
    for (const how of [async () => new Response('M', { status: 206 }), async () => new Response(Buffer.alloc(SIZE), { headers: { 'content-length': String(SIZE) } })]) {
      const hub = gitHub({ versions: { 'v2.4.2-beta.14': { files: complete('2.4.2-beta.14', { [EXE]: how }) } } });
      expect((await beta(hub)).state).toBe('ready');
    }
  });

  it('can name several installers, and each of them has to be there', async () => {
    const other = 'GearScape-Setup-arm64.exe';
    const both = yml('2.4.2-beta.14').replace('path:', `  - url: ${other}\n    sha512: ${SHA}\n    size: ${SIZE}\npath:`);
    const files = complete('2.4.2-beta.14', { 'beta.yml': both, [other]: Buffer.alloc(SIZE), [`${other}.blockmap`]: blockMap() });
    expect((await beta(gitHub({ versions: { 'v2.4.2-beta.14': { files } } }))).info.files).toHaveLength(2);
    expect((await beta(gitHub({ versions: { 'v2.4.2-beta.14': { files: without(files, other) } } }))).state).toBe('preparing');
  });
});

describe('a version that is being published', () => {
  const preparing = { state: 'preparing', version: '2.4.2-beta.14' };
  const files = complete('2.4.2-beta.14');
  const hubWith = (given, at = NOW - 5 * 60 * 1000) => gitHub({ versions: { 'v2.4.2-beta.14': { at, files: given }, 'v2.4.2-beta.13': {} } });

  it('is one whose tag is there and nothing else', async () => {
    expect(await beta(hubWith({}))).toEqual(preparing);
  });

  it('is one without its installer', async () => {
    expect(await beta(hubWith(without(files, EXE)))).toEqual(preparing);
  });

  it('is one with its installer but without its update file', async () => {
    expect(await beta(hubWith(without(files, 'beta.yml')))).toEqual(preparing);
  });

  it('is one without its block map', async () => {
    expect(await beta(hubWith(without(files, `${EXE}.blockmap`)))).toEqual(preparing);
  });

  it.each([
    ['is empty', ''],
    ['is a page and no update file', '<!DOCTYPE html><html><body>Not here</body></html>'],
    ['is broken off', yml('2.4.2-beta.14').slice(0, 60)],
    ['cannot be read', 'version: [2.4.2'],
    ['is the one of another version', yml('2.4.2-beta.13')],
    ['has no checksum', yml('2.4.2-beta.14').replace(/ {4}sha512:.*\n/, '')],
    ['has a checksum that is none', yml('2.4.2-beta.14', { sha512: 'AAAA' })],
    ['has no size', yml('2.4.2-beta.14').replace(/ {4}size:.*\n/, '')],
    ['names no installer', yml('2.4.2-beta.14', { file: 'GearScape.zip' })],
    ['names a file somewhere else', yml('2.4.2-beta.14', { file: 'https://example.test/Setup.exe' })],
    ['has a file without a name', yml('2.4.2-beta.14').replace('path:', `  - sha512: ${SHA}\n    size: ${SIZE}\npath:`)],
    ['names a file outside its release', yml('2.4.2-beta.14', { file: '../v9.9.9/Setup.exe' })],
  ])('is one whose update file %s', async (what, text) => {
    expect(await beta(hubWith({ ...files, 'beta.yml': text }))).toEqual(preparing);
  });

  it('is one whose installer has another size than its update file says', async () => {
    expect(await beta(hubWith({ ...files, [EXE]: Buffer.alloc(SIZE - 1) }))).toEqual(preparing);
    expect(await beta(hubWith({ ...files, [EXE]: async () => new Response('x', { headers: { 'content-length': '1' } }) }))).toEqual(preparing);
  });

  it.each([
    ['is of another installer', blockMap([3000, 1999])],
    ['is broken off', blockMap().subarray(0, 40)],
    ['is no block map', gzipSync('{}')],
    ['is a page', Buffer.from('<html>')],
  ])('is one whose block map %s', async (what, bytes) => {
    expect(await beta(hubWith({ ...files, [`${EXE}.blockmap`]: bytes }))).toEqual(preparing);
  });

  it('does not stand in the way of a complete one below it', async () => {
    const hub = gitHub({ versions: { 'v2.4.2-beta.15': {}, 'v2.4.2-beta.14': { files } } });
    expect((await beta(hub)).info.version).toBe('2.4.2-beta.14');
    expect(hub.paths()).toHaveLength(5);
  });

  it('is the highest one where several are', async () => {
    expect(await beta(gitHub({ versions: { 'v2.4.2-beta.14': {}, 'v2.4.2-beta.15': {} } }))).toEqual({ state: 'preparing', version: '2.4.2-beta.15' });
  });

  it('is told from an old one by the clock of GitHub, not by the one of this computer', async () => {
    const at = NOW - 30 * 24 * HOUR;
    const hub = gitHub({ versions: { 'v2.4.2-beta.14': { at } }, date: at + HOUR });
    expect(await beta(hub)).toEqual(preparing);
    // Without that clock the one of this computer has to do.
    expect(await beta(gitHub({ versions: { 'v2.4.2-beta.14': { at } }, date: null }))).toEqual({ state: 'none' });
  });

  it('is one for six hours', async () => {
    expect(await beta(hubWith({}, NOW - 6 * HOUR + 60 * 1000))).toEqual(preparing);
    expect(await beta(hubWith({}, NOW - 6 * HOUR - 60 * 1000))).toEqual({ state: 'none' });
  });

  it('is one whose time cannot be read', async () => {
    expect(await beta(hubWith({}, 'soon'))).toEqual(preparing);
  });

  // A release is a draft until its files are up, and until then GitHub calls the one before it the latest.
  it('on the stable line is one that only the feed knows of, and it is not offered', async () => {
    const versions = { 'v2.4.3': { at: NOW - 5 * 60 * 1000, files: complete('2.4.3') }, 'v2.4.2': { at: NOW - 48 * HOUR, files: complete('2.4.2') } };
    const hub = gitHub({ versions, latest: 'v2.4.2' });
    expect(await stable(hub, '2.4.2')).toEqual({ state: 'preparing', version: '2.4.3' });
    expect(hub.paths()).toEqual(['/latest', '.atom']);
    // The one before it can be had meanwhile.
    expect((await stable(gitHub({ versions, latest: 'v2.4.2' }))).info.version).toBe('2.4.2');
    expect((await stable(gitHub({ versions, latest: 'v2.4.3' }), '2.4.2')).info.version).toBe('2.4.3');
  });

  it.each([
    ['a beta', 'v2.4.3-beta.1', NOW, '2.4.2'],
    ['too old', 'v2.4.3', NOW - 7 * HOUR, '2.4.2'],
    ['older than the latest release', 'v2.4.1', NOW, '2.4.0'],
    ['the version that runs', 'v2.4.3', NOW, '2.4.3'],
  ])('on the stable line is none that is %s', async (what, tag, at, current) => {
    const old = { at: NOW - 48 * HOUR };
    const latest = what.startsWith('older') ? { files: {}, ...old } : { files: complete('2.4.2'), ...old };
    expect(await stable(gitHub({ versions: { [tag]: { at }, 'v2.4.2': latest }, latest: 'v2.4.2' }), current)).toEqual({ state: 'none' });
  });

  it('on the stable line gets its age from the feed, which is asked only then', async () => {
    const fresh = gitHub({ versions: { 'v2.4.2': { at: NOW - HOUR } }, latest: 'v2.4.2' });
    expect(await stable(fresh)).toEqual({ state: 'preparing', version: '2.4.2' });
    expect(fresh.paths()).toEqual(['/latest', '/download/v2.4.2/latest.yml', '.atom']);
    expect(await stable(gitHub({ versions: { 'v2.4.2': { at: NOW - 7 * HOUR } }, latest: 'v2.4.2' }))).toEqual({ state: 'none' });
    // So old that the feed does not list it any more.
    expect(await stable(gitHub({ versions: { 'v2.4.3-beta.1': {} }, latest: 'v2.4.2' }))).toEqual({ state: 'none' });
  });
});

describe('a version that has been incomplete for more than six hours', () => {
  const at = NOW - 6 * HOUR - 1000;
  const files = complete('2.4.2-beta.14');
  const hubWith = (given) => gitHub({ versions: { 'v2.4.2-beta.14': { at, files: given }, 'v2.4.2-beta.13': {} } });

  it('counts for nothing when it is a tag that never got its release', async () => {
    expect(await beta(hubWith({}))).toEqual({ state: 'none' });
  });

  it('is offered when only its block map is not right, which the updater can do without', async () => {
    expect((await beta(hubWith(without(files, `${EXE}.blockmap`)))).state).toBe('ready');
    expect((await beta(hubWith({ ...files, [`${EXE}.blockmap`]: Buffer.from('<html>') }))).state).toBe('ready');
  });

  // Behind a filter that answers everything with a page of its own, "You're up to date" would be untrue.
  it.each([
    ['its update file cannot be read', { ...files, 'beta.yml': '<html>Blocked</html>' }],
    ['its installer is not there', without(files, EXE)],
    ['its installer has another size', { ...files, [EXE]: Buffer.alloc(7) }],
  ])('makes the check fail when %s', async (what, given) => {
    await expect(beta(hubWith(given))).rejects.toThrow(/2\.4\.2-beta\.14/);
    // Not to be taken for a GitHub that cannot be reached.
    await expect(beta(hubWith(given))).rejects.toMatchObject({ unfit: true });
  });

  it('does not hide one that is being published', async () => {
    const hub = gitHub({ versions: { 'v2.4.2-beta.15': { at, files: { 'beta.yml': 'x' } }, 'v2.4.2-beta.14': { at: NOW } } });
    expect(await beta(hub)).toEqual({ state: 'preparing', version: '2.4.2-beta.14' });
  });
});

describe('GitHub not answering as it should', () => {
  const versions = { 'v2.4.2-beta.14': { files: complete('2.4.2-beta.14') }, 'v2.4.2-beta.13': {} };
  const offline = async () => { throw new TypeError('fetch failed'); };
  const silent = (url, { signal }) => new Promise((resolve, reject) => { signal.addEventListener('abort', () => reject(new Error('aborted'))); });

  it.each([
    ['the feed', '.atom', status(503)],
    ['the feed', '.atom', status(404)],
    ['the feed', '.atom', status(429)],
    ['the feed', '.atom', offline],
    ['the feed', '.atom', silent],
    ['the feed', '.atom', async () => new Response('<html>Sign in to the network</html>')],
    ['the update file', 'beta.yml', status(500)],
    ['the update file', 'beta.yml', offline],
    ['the update file', 'beta.yml', silent],
  ])('when asked for %s (%s) is no answer about updates, and is right again once it does', async (what, part, how) => {
    const hub = gitHub({ versions });
    hub.breaks(part, how);
    await expect(beta(hub)).rejects.toThrow();
    // However often it is asked: nothing is ever offered on it.
    await expect(beta(hub)).rejects.toThrow();
    hub.up();
    expect((await beta(hub)).state).toBe('ready');
  });

  it.each([['503', status(503)], ['404', status(404)], ['a page', async () => new Response('<html>', { headers: { 'content-type': 'text/html' } })], ['another name', async () => new Response('{"tag_name":"website"}', { headers: { 'content-type': 'application/json' } })]])(
    'when asked for the latest release (%s) is no answer either',
    async (what, how) => {
      const hub = gitHub({ versions, latest: 'v2.4.1' });
      hub.breaks('/latest', how);
      await expect(stable(hub)).rejects.toThrow();
    },
  );

  it('when asked for the feed is no answer on the stable line either: only the feed knows of a release under way', async () => {
    const hub = gitHub({ versions, latest: 'v2.4.1' });
    hub.breaks('.atom', status(503));
    await expect(stable(hub)).rejects.toThrow();
    hub.up();
    expect(await stable(hub)).toEqual({ state: 'none' });
  });

  // A network may refuse a request for one byte of a program, or look through the whole of it first.
  // Its users get their updates today, and must go on getting them.
  it.each([
    ['403 for the installer', EXE, status(403)],
    ['405 for the installer', EXE, status(405)],
    ['416 for the installer', EXE, status(416)],
    ['503 for the installer', EXE, status(503)],
    ['nothing for the installer within the time', EXE, silent],
    ['503 for the block map', '.blockmap', status(503)],
    ['no connection for the block map', '.blockmap', offline],
  ])('%s holds a version back for one check and no longer', async (what, part, how) => {
    const hub = gitHub({ versions });
    hub.breaks(part, how);
    await expect(beta(hub)).rejects.toThrow();
    expect(await beta(hub)).toMatchObject({ state: 'ready', info: { version: '2.4.2-beta.14' } });
  });

  it('doubt about one version is no doubt about the next', async () => {
    const more = { 'v2.4.2-beta.15': { files: complete('2.4.2-beta.15') }, ...versions };
    const hub = gitHub({ versions: more });
    hub.breaks(EXE, status(403));
    await expect(beta(hub)).rejects.toThrow();
    delete more['v2.4.2-beta.15'];
    await expect(beta(hub)).rejects.toThrow();
    expect((await beta(hub)).info.version).toBe('2.4.2-beta.14');
  });

  it('a file that turns out to be missing after doubt about it still holds the version back', async () => {
    const hub = gitHub({ versions });
    hub.breaks(EXE, status(503));
    await expect(beta(hub)).rejects.toThrow();
    hub.breaks(EXE, status(404));
    expect((await beta(hub)).state).toBe('preparing');
  });
});

describe('the parts, as the release workflow uses them too', () => {
  it('an update file tells its installers', () => {
    expect(readUpdateFile(yml('2.4.2'), '2.4.2')).toMatchObject({ info: { version: '2.4.2' }, installers: [{ name: EXE, size: SIZE }] });
    expect(readUpdateFile(yml('2.4.2'), '2.4.3')).toBeNull();
    expect(readUpdateFile('', '2.4.2')).toBeNull();
    for (const file of ['https://example.test/Setup.exe', '../v9.9.9/Setup.exe']) expect(readUpdateFile(yml('2.4.2', { file }), '2.4.2')).toBeNull();
  });

  it('a block map fits an installer when its blocks end where the installer does', () => {
    expect(blockMapFits(blockMap([3000, 2000]), 5000)).toBe(true);
    expect(blockMapFits(blockMap([3000, 1900], { offset: 100 }), 5000)).toBe(true);
    expect(blockMapFits(blockMap([3000, 2000]), 5001)).toBe(false);
    expect(blockMapFits(blockMap([3000, 2000], { checksums: ['a'] }), 5000)).toBe(false);
    expect(blockMapFits(Buffer.alloc(0), 0)).toBe(false);
  });
});
