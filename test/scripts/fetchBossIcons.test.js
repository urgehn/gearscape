// scripts/data/fetch-boss-icons.mjs: RuneLite's icons of the bosses, read at one commit of its
// repository. The script reaches GitHub only when it is told to with --yes; here it is run
// against a stand-in for fetch and writes into a temp folder. Nothing in this file reaches the
// network.
import { existsSync, readFileSync } from 'node:fs';
import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ICON_DIR,
  LICENSE_FILE,
  RUNELITE,
  TABLE_FILE,
  USER_AGENT,
  copyrightOf,
  fetchArgs,
  fetchBossIcons,
  gitBlobSha,
  iconFileOf,
  iconRows,
  listingUrl,
  parseHiscoreSkills,
  pngSize,
  rawUrl,
  tableText,
} from '../../scripts/data/fetch-boss-icons.mjs';

const LICENSE = [
  'BSD 2-Clause License',
  '',
  'Copyright (c) 2016-2017, Adam <Adam@sigterm.info>',
  'All rights reserved.',
  '',
  'Redistribution and use in source and binary forms, with or without',
  'modification, are permitted provided that the following conditions are met:',
  '',
].join('\r\n');

// HiscoreSkill.java as the commit has it, cut short: entries of every kind, one written with a
// sprite after its kind as later commits write them.
const NAMES = `package net.runelite.client.hiscore;

public enum HiscoreSkill
{
\tOVERALL("Overall", HiscoreSkillType.OVERALL),
\tATTACK("Attack", SKILL),
\tCLUE_SCROLL_ALL("Clue Scrolls (all)", ACTIVITY),
\tKREEARRA("Kree'Arra", BOSS),
\tNIGHTMARE("Nightmare", BOSS),
\tPHOSANIS_NIGHTMARE("Phosani's Nightmare", BOSS),
\tVORKATH("Vorkath", BOSS, SpriteID.IconBoss25x25.VORKATH),
\tZULRAH("Zulrah", BOSS);

\tprivate final String name;
}
`;

// A PNG as far as the script reads one: the signature and the size in the IHDR chunk, then a byte
// that tells one picture from another.
function png(width, height, mark = 0) {
  const bytes = Buffer.alloc(34);
  Buffer.from('89504e470d0a1a0a', 'hex').copy(bytes, 0);
  bytes.writeUInt32BE(13, 8);
  bytes.write('IHDR', 12, 'latin1');
  bytes.writeUInt32BE(width, 16);
  bytes.writeUInt32BE(height, 20);
  bytes[33] = mark;
  return bytes;
}

const bossRow = (key, hiscores) => ({ key, name: hiscores, hiscores });
const BOSS_KEYS = { generatedAt: '2026-10-13', rows: [bossRow('kreearra', "Kree'Arra"), bossRow('phosanis-nightmare', "Phosani's Nightmare"), bossRow('vorkath', 'Vorkath'), bossRow('yama', 'Yama')] };

// RuneLite's repository at the commit: the files of the folder of the icons by name.
function repository({ icons = { 'kreearra.png': png(24, 22, 1), 'nightmare.png': png(24, 22, 2), 'phosanis_nightmare.png': png(24, 22, 3), 'vorkath.png': png(24, 22, 4), 'zulrah.png': png(24, 22, 5) }, names = NAMES, license = LICENSE } = {}) {
  return { icons, names, license };
}

// Node's fetch, played by the repository. `served` changes what an address answers.
function network(repo, served = {}) {
  const asked = [];
  const fetchImpl = vi.fn(async (url, init) => {
    asked.push({ url, init });
    if (Object.hasOwn(served, url)) return served[url]();
    if (url === listingUrl()) {
      const listing = Object.entries(repo.icons).map(([name, bytes]) => ({ name, type: 'file', sha: gitBlobSha(bytes) }));
      return new Response(JSON.stringify([...listing, { name: 'notes', type: 'dir', sha: 'x' }]), { status: 200 });
    }
    if (url === rawUrl(RUNELITE.names)) return new Response(repo.names, { status: 200 });
    if (url === rawUrl(RUNELITE.license)) return new Response(repo.license, { status: 200 });
    const icon = Object.keys(repo.icons).find((name) => url === rawUrl(`${RUNELITE.icons}/${name}`));
    if (icon) return new Response(repo.icons[icon], { status: 200 });
    return new Response('', { status: 404 });
  });
  return Object.assign(fetchImpl, { asked });
}

describe('fetch-boss-icons', () => {
  let root = null;
  const run = (fetchImpl, { yes = true } = {}) => fetchBossIcons({ root, yes, fetchImpl, log: () => {}, pauseMs: 0 });
  const read = (file) => readFileSync(path.join(root, file));
  const table = () => JSON.parse(read(TABLE_FILE).toString('utf8'));

  beforeEach(async () => {
    root = await mkdtemp(path.join(os.tmpdir(), 'gearscape-boss-icons-'));
    await mkdir(path.join(root, 'src/shared/data'), { recursive: true });
    await writeFile(path.join(root, 'src/shared/data/boss-keys.json'), JSON.stringify(BOSS_KEYS));
  });
  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it('asks nothing and writes nothing without --yes', async () => {
    const fetchImpl = network(repository());
    const result = await run(fetchImpl, { yes: false });

    expect(fetchImpl).not.toHaveBeenCalled();
    expect(result.requests).toBe(0);
    expect(existsSync(path.join(root, ICON_DIR))).toBe(false);
    expect(existsSync(path.join(root, TABLE_FILE))).toBe(false);
  });

  it('copies the icon of each boss of the table, RuneLite\'s license next to them, and writes which boss has which', async () => {
    const repo = repository();
    const fetchImpl = network(repo);
    const result = await run(fetchImpl);

    expect(result.problems).toEqual([]);
    // The listing, the names, the license, and the three icons the table needs: not Nightmare's
    // or Zulrah's, which the table does not name.
    expect(result.requests).toBe(6);
    expect(fetchImpl.asked.map((call) => call.url)).toEqual([
      listingUrl(),
      rawUrl(RUNELITE.names),
      rawUrl(RUNELITE.license),
      ...['kreearra.png', 'phosanis_nightmare.png', 'vorkath.png'].map((name) => rawUrl(`${RUNELITE.icons}/${name}`)),
    ]);
    for (const { url, init } of fetchImpl.asked) {
      expect(url).toContain(RUNELITE.commit);
      expect(init.headers['User-Agent']).toBe(USER_AGENT);
    }
    expect((await readdir(path.join(root, ICON_DIR))).toSorted()).toEqual(['LICENSE-runelite.txt', 'kreearra.png', 'phosanis_nightmare.png', 'vorkath.png']);
    expect(read(`${ICON_DIR}/vorkath.png`).equals(repo.icons['vorkath.png'])).toBe(true);
    // The license as RuneLite has it, with the line ends of the repository.
    expect(read(LICENSE_FILE).toString('utf8')).toBe(`${LICENSE.replaceAll('\r\n', '\n').trimEnd()}\n`);

    expect(table().rows).toEqual([
      { key: 'kreearra', hiscores: "Kree'Arra", runelite: 'KREEARRA', file: 'kreearra.png', width: 24, height: 22 },
      { key: 'phosanis-nightmare', hiscores: "Phosani's Nightmare", runelite: 'PHOSANIS_NIGHTMARE', file: 'phosanis_nightmare.png', width: 24, height: 22 },
      { key: 'vorkath', hiscores: 'Vorkath', runelite: 'VORKATH', file: 'vorkath.png', width: 24, height: 22 },
      { key: 'yama', hiscores: 'Yama', runelite: null, file: null, width: null, height: null },
    ]);
    expect(table().source).toEqual({ repository: 'https://github.com/runelite/runelite', commit: RUNELITE.commit, icons: RUNELITE.icons, names: RUNELITE.names });
    expect(table().license).toEqual({
      name: 'BSD 2-Clause License',
      copyright: 'Copyright (c) 2016-2017, Adam <Adam@sigterm.info>',
      file: LICENSE_FILE,
      text: read(LICENSE_FILE).toString('utf8'),
    });
    expect(read(TABLE_FILE).toString('utf8')).toBe(tableText(table()));
  });

  it('a second run on the same commit asks for no icon and changes nothing', async () => {
    const repo = repository();
    await run(network(repo));
    const before = Object.fromEntries((await readdir(path.join(root, ICON_DIR))).map((name) => [name, read(`${ICON_DIR}/${name}`)]));

    const fetchImpl = network(repo);
    const result = await run(fetchImpl);

    expect(result.requests).toBe(3);
    expect(result.kept).toEqual(['kreearra.png', 'phosanis_nightmare.png', 'vorkath.png']);
    expect([result.fetched, result.written, result.removed]).toEqual([[], [], []]);
    for (const [name, bytes] of Object.entries(before)) expect(read(`${ICON_DIR}/${name}`).equals(bytes), name).toBe(true);
  });

  it('fetches an icon whose copy here differs from the listing, and removes one that no row names', async () => {
    await run(network(repository()));
    await writeFile(path.join(root, ICON_DIR, 'vorkath.png'), png(24, 22, 99));
    await writeFile(path.join(root, ICON_DIR, 'old_boss.png'), png(24, 22, 7));

    const result = await run(network(repository()));

    expect(result.fetched).toEqual(['vorkath.png']);
    expect(result.removed).toEqual(['old_boss.png']);
    expect(result.written).toEqual([`${ICON_DIR}/vorkath.png`]);
    expect(read(`${ICON_DIR}/vorkath.png`).equals(repository().icons['vorkath.png'])).toBe(true);
  });

  it('writes nothing when an answer is not what was asked for', async () => {
    const icon = rawUrl(`${RUNELITE.icons}/vorkath.png`);
    const cases = [
      // Bytes that are not the file of the listing.
      [{ [icon]: () => new Response(png(24, 22, 42), { status: 200 }) }, repository(), 'vorkath.png: the answer is not the file of the listing'],
      // A request that failed.
      [{ [icon]: () => new Response('', { status: 503 }) }, repository(), `${icon}: HTTP 503`],
      // Another license.
      [{}, repository({ license: 'MIT License\n\nCopyright (c) someone' }), 'LICENSE is not a BSD 2-Clause License with a copyright line'],
      // An entry of a boss without its file in the folder.
      [{}, repository({ icons: { 'kreearra.png': png(24, 22, 1), 'phosanis_nightmare.png': png(24, 22, 3) } }), 'Vorkath: RuneLite names it VORKATH, and the folder has no vorkath.png'],
      // A listing that is no list, and names without a boss.
      [{ [listingUrl()]: () => new Response('{"message":"API rate limit exceeded"}', { status: 200 }) }, repository(), `the listing of ${RUNELITE.icons} is not a list of files`],
      [{}, repository({ names: 'enum HiscoreSkill { ATTACK("Attack", SKILL); }' }), `${RUNELITE.names} names no boss`],
    ];
    for (const [served, repo, problem] of cases) {
      const result = await run(network(repo, served));
      expect(result.problems, problem).toEqual([problem]);
      expect(result.written, problem).toEqual([]);
      expect(existsSync(path.join(root, TABLE_FILE)), problem).toBe(false);
      expect(existsSync(path.join(root, ICON_DIR)), problem).toBe(false);
    }
  });
});

describe('the parts of the script', () => {
  it('parseHiscoreSkills reads every entry of the enum with its name and kind', () => {
    expect(parseHiscoreSkills(NAMES)).toEqual([
      { constant: 'OVERALL', name: 'Overall', type: 'OVERALL' },
      { constant: 'ATTACK', name: 'Attack', type: 'SKILL' },
      { constant: 'CLUE_SCROLL_ALL', name: 'Clue Scrolls (all)', type: 'ACTIVITY' },
      { constant: 'KREEARRA', name: "Kree'Arra", type: 'BOSS' },
      { constant: 'NIGHTMARE', name: 'Nightmare', type: 'BOSS' },
      { constant: 'PHOSANIS_NIGHTMARE', name: "Phosani's Nightmare", type: 'BOSS' },
      { constant: 'VORKATH', name: 'Vorkath', type: 'BOSS' },
      { constant: 'ZULRAH', name: 'Zulrah', type: 'BOSS' },
    ]);
    expect(parseHiscoreSkills('\tESCAPED("A \\"quoted\\" name", BOSS),')).toEqual([{ constant: 'ESCAPED', name: 'A "quoted" name', type: 'BOSS' }]);
    expect(parseHiscoreSkills(null)).toEqual([]);
  });

  it('iconRows gives a boss the icon of the entry of the kind BOSS with its hiscores name, as HiscorePanel names it', () => {
    const skills = parseHiscoreSkills(NAMES);
    const { rows, problems } = iconRows(
      [bossRow('kreearra', "Kree'Arra"), bossRow('kree-lower', "Kree'arra"), bossRow('attack', 'Attack'), bossRow('yama', 'Yama')],
      skills,
      ['kreearra.png', 'attack.png'],
    );

    expect(problems).toEqual([]);
    // The name must be the hiscores name as RuneLite writes it; a skill is no boss.
    expect(rows).toEqual([
      { key: 'kreearra', hiscores: "Kree'Arra", runelite: 'KREEARRA', file: 'kreearra.png' },
      { key: 'kree-lower', hiscores: "Kree'arra", runelite: null, file: null },
      { key: 'attack', hiscores: 'Attack', runelite: null, file: null },
      { key: 'yama', hiscores: 'Yama', runelite: null, file: null },
    ]);
    expect(iconFileOf('TOMBS_OF_AMASCUT_EXPERT')).toBe('tombs_of_amascut_expert.png');
  });

  it('pngSize reads the size of a PNG, and nothing else', () => {
    expect(pngSize(png(24, 22))).toEqual({ width: 24, height: 22 });
    expect(pngSize(Buffer.from('GIF89a and more bytes than a header'))).toBeNull();
    expect(pngSize(Buffer.alloc(10))).toBeNull();
    expect(pngSize('not bytes')).toBeNull();
  });

  it('gitBlobSha is the hash git keeps of a file', () => {
    // git hash-object of an empty file, and of "hello\n".
    expect(gitBlobSha(Buffer.alloc(0))).toBe('e69de29bb2d1d6434b8b29ae775ad8c2e48c5391');
    expect(gitBlobSha(Buffer.from('hello\n'))).toBe('ce013625030ba8dba906f756967f9e9ca394464a');
  });

  it('copyrightOf finds the copyright line of a BSD 2-Clause License, and of nothing else', () => {
    expect(copyrightOf(LICENSE)).toBe('Copyright (c) 2016-2017, Adam <Adam@sigterm.info>');
    expect(copyrightOf('MIT License\n\nCopyright (c) 2016-2017, Adam')).toBeNull();
    expect(copyrightOf('BSD 2-Clause License\n\nAll rights reserved.')).toBeNull();
  });

  it('reads the commit from raw.githubusercontent.com and lists the folder through GitHub\'s API', () => {
    expect(RUNELITE.commit).toMatch(/^[0-9a-f]{40}$/);
    expect(rawUrl('LICENSE')).toBe(`https://raw.githubusercontent.com/runelite/runelite/${RUNELITE.commit}/LICENSE`);
    expect(listingUrl()).toBe(`https://api.github.com/repos/runelite/runelite/contents/${RUNELITE.icons}?ref=${RUNELITE.commit}`);
  });

  it('takes --yes and nothing else', () => {
    expect(fetchArgs([])).toEqual({ yes: false });
    expect(fetchArgs(['--yes'])).toEqual({ yes: true });
    expect(() => fetchArgs(['--force'])).toThrow(/unknown argument: --force/);
  });
});
