// Which two versions an update check takes, and what a release says of its installer.
import { createHash } from 'node:crypto';
import { intrinsicChannel } from '../release-contract.mjs';

// What the installer of this commit is called. The app was GearScape up to 2.4.2-beta.17, and the installers
// of those versions keep that name.
export const INSTALLER = 'PvMCore-Setup.exe';
const INSTALLERS = [INSTALLER, 'GearScape-Setup.exe'];

// assets: name -> address. → the name of the installer among them, or undefined.
export const installerIn = (assets) => INSTALLERS.find((name) => assets[name] !== undefined);
// The name Windows shows for the version that installer is of.
export const productOf = (installer) => installer.replace('-Setup.exe', '');

// [major, minor, patch, beta]. A release counts as above every beta of it.
function parts(version) {
  intrinsicChannel(version); // throws for what is no version of GearScape
  const [numbers, beta] = version.split('-beta.');
  return [...numbers.split('.').map(Number), beta === undefined ? Infinity : Number(beta)];
}

// → below 0, 0 or above 0, as for sort(). beta.10 is newer than beta.9.
export function compareVersions(a, b) {
  const [left, right] = [parts(a), parts(b)];
  const at = left.findIndex((part, i) => part !== right[i]);
  return at === -1 ? 0 : left[at] < right[at] ? -1 : 1;
}

const isVersion = (text) => {
  try {
    intrinsicChannel(text);
    return true;
  } catch {
    return false;
  }
};
const withoutV = (tag) => String(tag ?? '').trim().replace(/^v/, '');

// The name of the file electron-updater reads for a version.
export const channelFileOf = (version) => (intrinsicChannel(version) === 'beta' ? 'beta.yml' : 'latest.yml');

// What the setting updateChannel must say for a user of `from` to be offered `expect`: the stable
// line offers nothing but stable releases, the beta line both.
export const updateChannelFor = (from, expect) => ([from, expect].some((version) => intrinsicChannel(version) === 'beta') ? 'beta' : 'stable');

// The releases an update can start from or lead to, newest first: public ones that hold the
// installer and the update file of their channel. The releases of before 2.4.2 were made for
// another installer and have no such file.
function usable(releases) {
  return releases
    .filter((release) => release.draft !== true && isVersion(withoutV(release.tag_name)))
    .map((release) => ({ version: withoutV(release.tag_name), assets: Object.fromEntries((release.assets ?? []).map(({ name, browser_download_url: url }) => [name, url])) }))
    .filter(({ version, assets }) => installerIn(assets) !== undefined && assets[channelFileOf(version)] !== undefined)
    .sort((a, b) => compareVersions(b.version, a.version));
}

// releases: the answer of GitHub's API. from, expect: a version or a tag; left out, expect is the
// newest public release and from the one before it. → { from, expect }, each { version, assets:
// name -> address }. Throws where the two make no update the app could be offered.
export function chooseVersions({ releases, from = '', expect = '' }) {
  const all = usable(releases);
  if (all.length === 0) throw new Error('there is no public release with an installer and its update file');
  const named = (text) => {
    const version = withoutV(text);
    const found = all.find((release) => release.version === version);
    if (found === undefined) throw new Error(`${version} is not a public release with an installer and its update file`);
    return found;
  };

  const to = withoutV(expect) === '' ? all[0] : named(expect);
  const older = all.filter(({ version }) => compareVersions(version, to.version) < 0);
  if (withoutV(from) === '' && older.length === 0) throw new Error(`there is no public release older than ${to.version} to update from`);
  const start = withoutV(from) === '' ? older[0] : named(from);
  if (compareVersions(start.version, to.version) >= 0) throw new Error(`${start.version} is not older than ${to.version}`);

  // The app goes to what its channel offers, not to a version somebody names.
  const channel = updateChannelFor(start.version, to.version);
  const offered = all.find(({ version }) => channel === 'beta' || intrinsicChannel(version) === 'stable');
  if (offered.version !== to.version) throw new Error(`the ${channel} channel offers ${offered.version}, so no app can be led to ${to.version} any more`);
  return { from: start, expect: to };
}

// xml: the public feed of the releases (releases.atom). → the versions of GearScape in it, in the
// order of the feed and not of the versions. GitHub lists a tag there also when it has no release.
export function feedVersions(xml) {
  return [...xml.matchAll(/<entry>[\s\S]*?<link\b[^>]*\bhref="[^"]*\/tag\/([^"/]+)"/g)].map(([, tag]) => withoutV(tag)).filter(isVersion);
}

// listed: feedVersions(). anywhere: the app passes over a tag without a release, as it does since
// 2.4.2-beta.14; one before that takes what stands first. → whether the app is led to `version`.
export const isOffered = (listed, version, { anywhere }) => (anywhere ? listed : listed.slice(0, 1)).includes(version);

// yml: beta.yml or latest.yml of a release. → { version, sha512, size } of its installer.
export function readChannelFile(yml) {
  const [version, sha512, size] = [/^version:\s*(\S+)/m, /^\s*sha512:\s*(\S+)/m, /^\s*size:\s*(\d+)/m].map((pattern) => pattern.exec(yml)?.[1]);
  if (version === undefined || sha512 === undefined || size === undefined) throw new Error('the update file holds no version, sha512 or size');
  return { version, sha512, size: Number(size) };
}

// bytes: the installer. told: readChannelFile() of its release. → what does not fit; [] when all does.
export function checkInstaller(bytes, told, version) {
  const problems = [];
  if (told.version !== version) problems.push(`the update file is of version ${told.version}, not ${version}`);
  if (told.size !== bytes.length) problems.push(`the installer has ${bytes.length} bytes, and its update file says ${told.size} bytes`);
  if (told.sha512 !== createHash('sha512').update(bytes).digest('base64')) problems.push('the sha512 of the installer is not the one in its update file');
  return problems;
}
