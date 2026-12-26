// Which version of GearScape can be installed. GitHub lists a version as soon as its tag is there, minutes
// before its files are, and a version whose release failed keeps its tag for ever. So a version counts only
// once its update file, its installers and their block maps are all there and fit each other.

import { gunzipSync } from 'node:zlib';
import { load } from 'js-yaml';
import { compareVersions } from '../shared/versionOrder.js';

const HOUR = 60 * 60 * 1000;
// A version younger than this without all of its files is being published. An older one is not any more.
const PUBLISHING = 6 * HOUR;
// A block map is some hundred kB. What unpacks to more than this is none.
const MAX_BLOCK_MAP = 64 * 1024 * 1024;

// The versions of docs/RELEASING.md, and nothing else that may be tagged.
const TAG = /^v(\d+\.\d+\.\d+(?:-beta\.\d+)?)$/;
const PLAIN_NAME = /^[\w-][\w .-]*$/;
const SHA512 = /^[A-Za-z0-9+/]{86}==$/; // 64 bytes in base64

const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isBeta = (version) => version.includes('-');
const isFile = (file) => isRecord(file) && typeof file.url === 'string' && PLAIN_NAME.test(file.url) && SHA512.test(file.sha512) && Number.isInteger(file.size) && file.size > 0;

// The update file of a version, by the names electron-builder gives them.
export const updateFileName = (version) => (isBeta(version) ? 'beta.yml' : 'latest.yml');

// text: a beta.yml or latest.yml. → { info, installers }: the whole file, and the name and size of each
// installer in it; null when it is not the update file of `version`, or lacks what an update needs.
export function readUpdateFile(text, version) {
  let info;
  try {
    info = load(text);
  } catch {
    return null;
  }
  if (!isRecord(info) || info.version !== version || !Array.isArray(info.files) || !info.files.every(isFile)) return null;
  const installers = info.files.filter(({ url }) => /\.exe$/i.test(url)).map(({ url, size }) => ({ name: url, size }));
  return installers.length === 0 ? null : { info, installers };
}

// bytes: a .blockmap, which lists the blocks of an installer. It is the one of an installer of `size` bytes
// when its blocks end there. electron-updater looks at it in the same way.
export function blockMapFits(bytes, size) {
  let map;
  try {
    map = JSON.parse(gunzipSync(bytes, { maxOutputLength: MAX_BLOCK_MAP }).toString('utf8'));
  } catch {
    return false;
  }
  if (!isRecord(map) || !Array.isArray(map.files) || map.files.length === 0) return false;
  const isCount = (value) => Number.isInteger(value) && value >= 0;
  const ends = map.files.map((file) => {
    if (!isRecord(file) || !isCount(file.offset) || !Array.isArray(file.sizes) || !Array.isArray(file.checksums)) return NaN;
    if (file.sizes.length !== file.checksums.length || !file.sizes.every(isCount)) return NaN;
    return file.sizes.reduce((sum, each) => sum + each, file.offset);
  });
  return Math.max(...ends) === size;
}

// Whether an answer is (a part of) a file of `size` bytes. Yes when it does not tell.
function hasSize(response, size) {
  const told = response.status === 206 ? /\/(\d+)$/.exec(response.headers.get('content-range') ?? '')?.[1] : response.headers.get('content-length');
  return !told || Number(told) === size;
}

// The feed of the releases: the time of each version of GearScape in it, by its number.
function readFeed(text) {
  const times = new Map();
  for (const [, entry] of text.matchAll(/<entry>([\s\S]*?)<\/entry>/g)) {
    const version = TAG.exec(/\/releases\/tag\/([^"<>]+)"/.exec(entry)?.[1] ?? '')?.[1];
    if (version !== undefined) times.set(version, Date.parse(/<updated>([^<]*)<\/updated>/.exec(entry)?.[1] ?? ''));
  }
  return times;
}

// http: createHttp. repo: "owner/name" on GitHub.
export function createReleases({ http, repo, now = Date.now, logger = console }) {
  const base = `https://github.com/${repo}/releases`;
  // The versions whose installer or block map got an answer that says neither "here" nor "not here".
  const doubted = new Set();

  // → { times, sentAt }: what the feed lists, and when GitHub sent it, by GitHub's own clock.
  async function askFeed() {
    const { text, date } = await http.ask(`${base}.atom`, { noStore: true }, async (response) => ({ text: await response.text(), date: Date.parse(response.headers.get('date') ?? '') }));
    const times = readFeed(text);
    if (times.size === 0) throw new Error('The list of releases on GitHub names no version of GearScape');
    return { times, sentAt: Number.isFinite(date) ? date : now() };
  }

  async function askLatest() {
    const release = await http.getJson(`${base}/latest`, { noStore: true });
    const version = TAG.exec(release?.tag_name ?? '')?.[1];
    if (version === undefined || isBeta(version)) throw new Error(`The latest release on GitHub is no stable version of GearScape: ${release?.tag_name}`);
    return version;
  }

  // → what read makes of the answer, or null when GitHub says that there is no such file.
  async function askFile(version, name, options, read) {
    try {
      return await http.ask(`${base}/download/v${version}/${encodeURIComponent(name)}`, { ...options, noStore: true }, read);
    } catch (error) {
      if (error.status === 404) return null;
      throw error;
    }
  }

  // Whether a file is there and fits. Some networks let no request for a part of a program through, or go
  // through the whole of it first, and the download itself works there all the same. So an answer that says
  // neither yes nor no holds a version back once, and from the next check on it counts as a yes.
  async function isThere(version, name, options, fits) {
    try {
      return (await askFile(version, name, options, fits)) === true;
    } catch (error) {
      if (doubted.has(version)) return true;
      doubted.add(version);
      throw error;
    }
  }

  // → { info, lacks }. lacks: null when the version is complete, 'release' when it has no update file at
  // all, 'files' when something in it is missing or does not fit, 'block map' when only that does not.
  async function look(version) {
    const name = updateFileName(version);
    const text = await askFile(version, name, {}, (response) => response.text());
    if (text === null) return { info: null, lacks: 'release', why: `it has no ${name}` };
    const file = readUpdateFile(text, version);
    if (file === null) return { info: null, lacks: 'files', why: `its ${name} is not the one of an update` };
    for (const installer of file.installers) {
      if (!(await isThere(version, installer.name, { headers: { Range: 'bytes=0-0' } }, (response) => hasSize(response, installer.size)))) {
        return { info: null, lacks: 'files', why: `its ${installer.name} is not there or has another size` };
      }
    }
    const info = { ...file.info, tag: `v${version}` };
    for (const { name: installer, size } of file.installers) {
      if (!(await isThere(version, `${installer}.blockmap`, {}, async (response) => blockMapFits(Buffer.from(await response.arrayBuffer()), size)))) {
        return { info, lacks: 'block map', why: `its ${installer}.blockmap is not there or does not fit` };
      }
    }
    return { info, lacks: null };
  }

  // current: the version that runs. channel: 'beta' (betas and stable versions) or 'latest' (stable ones).
  // → { state: 'none' } | { state: 'preparing', version } | { state: 'ready', info }: the whole update file of
  // the newest version that is complete, with its tag. Rejects when GitHub gave no usable answer, and with
  // `unfit` set when GitHub did answer, but a newer version cannot be installed and will not be.
  async function newest({ current, channel }) {
    const newerThan = (than, versions) => versions.filter((version) => compareVersions(version, than) > 0).sort((a, b) => compareVersions(b, a));
    let feed = channel === 'beta' ? await askFeed() : null;
    const latest = feed === null ? await askLatest() : null;

    // Held against GitHub's own clock, so one that is wrong on this computer does no harm. A time that
    // cannot be read counts as new. A version the feed has no more room for is old.
    async function isBeingPublished(version) {
      feed ??= await askFeed();
      return feed.times.has(version) && !(feed.sentAt - feed.times.get(version) > PUBLISHING);
    }

    let preparing = null;
    let unfit = null;
    for (const version of newerThan(current, latest === null ? [...feed.times.keys()] : [latest])) {
      const { info, lacks, why } = await look(version);
      if (lacks === null) return { state: 'ready', info };
      logger.info(`Update check: ${version} is not complete, ${why}.`);
      if (await isBeingPublished(version)) preparing ??= version;
      // electron-updater downloads the whole installer when it has no block map to go by.
      else if (lacks === 'block map') return { state: 'ready', info };
      // An old tag without a release counts for nothing. Anything else is no reason to say that this is the newest version.
      else if (lacks === 'files') unfit ??= Object.assign(new Error(`GearScape ${version} cannot be installed: ${why}`), { unfit: true });
    }
    // A release is a draft until its files are up. Until then GitHub calls the one before it the latest, and
    // only the feed knows of the new one, by its tag.
    if (preparing === null && latest !== null) {
      feed ??= await askFeed();
      for (const version of newerThan(current, newerThan(latest, [...feed.times.keys()]))) {
        if (!isBeta(version) && (await isBeingPublished(version))) preparing ??= version;
      }
    }
    if (preparing !== null) return { state: 'preparing', version: preparing };
    if (unfit !== null) throw unfit;
    return { state: 'none' };
  }

  return { newest };
}
