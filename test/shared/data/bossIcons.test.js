// src/shared/data/boss-icons.json: which of RuneLite's icons each boss of the boss table has, and
// the icons themselves in assets/boss-icons with RuneLite's license. The table and the folder are
// written by scripts/data/fetch-boss-icons.mjs; these tests hold what the app relies on: every
// boss has a row, every row that names a file has that file, and a boss that has no icon is one
// of the seven RuneLite never kept a file of.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { ICON_DIR, LICENSE_FILE, RUNELITE, TABLE_FILE, pngSize, tableText } from '../../../scripts/data/fetch-boss-icons.mjs';
import bossIcons from '../../../src/shared/data/boss-icons.json';
import bossKeys from '../../../src/shared/data/boss-keys.json';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const fromRoot = (file) => path.join(root, file);
const unix = (text) => text.replace(/\r\n/g, '\n');

// The bosses of the table that came to the hiscores after RuneLite's Hiscore panel stopped
// drawing its bosses from files of its own (December 2024, "hiscore: Use cache icons in hiscore
// panel"): the last commit with the files has no entry for them.
const WITHOUT_ICON = ['Brutus', 'Doom of Mokhaiotl', 'Mad Angel', 'Maggot King', 'Shellbane Gryphon', 'The Royal Titans', 'Yama'];

describe('boss-icons.json', () => {
  it('has one row for every boss of boss-keys.json, in its order, with its key and its hiscores name', () => {
    expect(bossIcons.rows.map((row) => [row.key, row.hiscores])).toEqual(bossKeys.rows.map((row) => [row.key, row.hiscores]));
    expect(bossIcons.rows).toHaveLength(71);
    for (const row of bossIcons.rows) expect(Object.keys(row), row.key).toEqual(['key', 'hiscores', 'runelite', 'file', 'width', 'height']);
  });

  it('gives every boss an icon file that is there, but the seven RuneLite has none of', () => {
    const missing = [];
    for (const row of bossIcons.rows) {
      if (row.file === null) {
        missing.push(row.hiscores);
        expect([row.runelite, row.width, row.height], row.key).toEqual([null, null, null]);
        continue;
      }
      const file = fromRoot(`${ICON_DIR}/${row.file}`);
      expect(existsSync(file), `${row.key}: ${ICON_DIR}/${row.file}`).toBe(true);
      // The size the table gives is the size of the file.
      expect(pngSize(readFileSync(file)), row.key).toEqual({ width: row.width, height: row.height });
    }
    expect(missing).toEqual(WITHOUT_ICON);
    expect(bossIcons.rows.filter((row) => row.file !== null)).toHaveLength(64);
  });

  it('names each file as RuneLite does: its name of the hiscores entry in lower case', () => {
    // HiscorePanel draws a boss with bosses/<the entry's name in lower case>.png.
    for (const row of bossIcons.rows.filter((entry) => entry.file !== null)) {
      expect(row.runelite, row.key).toMatch(/^[A-Z][A-Z0-9_]*$/);
      expect(row.file, row.key).toBe(`${row.runelite.toLowerCase()}.png`);
    }
    // Where RuneLite's name is not the hiscores name in capitals, it is RuneLite's own.
    const runelite = Object.fromEntries(bossIcons.rows.map((row) => [row.hiscores, row.runelite]));
    expect(runelite["Kree'Arra"]).toBe('KREEARRA');
    expect(runelite['Tombs of Amascut: Expert Mode']).toBe('TOMBS_OF_AMASCUT_EXPERT');
    expect(runelite["Phosani's Nightmare"]).toBe('PHOSANIS_NIGHTMARE');
    // No two bosses share an icon: Phosani's Nightmare and Nightmare each have their own.
    const files = bossIcons.rows.map((row) => row.file).filter((file) => file !== null);
    expect(new Set(files).size).toBe(files.length);
  });

  it('every icon is pixel art of 24 by 22 pixels, as RuneLite\'s Hiscore panel drew them', () => {
    for (const row of bossIcons.rows.filter((entry) => entry.file !== null)) expect([row.width, row.height], row.key).toEqual([24, 22]);
  });

  it('names its source: RuneLite\'s repository at one commit, the one the script reads', () => {
    expect(bossIcons.source).toEqual({
      repository: 'https://github.com/runelite/runelite',
      commit: RUNELITE.commit,
      icons: RUNELITE.icons,
      names: RUNELITE.names,
    });
    expect(RUNELITE.commit).toMatch(/^[0-9a-f]{40}$/);
  });

  it('is written as the script writes it', () => {
    expect(unix(readFileSync(fromRoot(TABLE_FILE), 'utf8'))).toBe(tableText(bossIcons));
  });
});

describe('assets/boss-icons', () => {
  it('holds the icons the table names and RuneLite\'s license, nothing else', () => {
    const named = bossIcons.rows.map((row) => row.file).filter((file) => file !== null);
    expect(readdirSync(fromRoot(ICON_DIR)).toSorted()).toEqual([...named, path.posix.basename(LICENSE_FILE)].toSorted());
  });

  it('LICENSE-runelite.txt is RuneLite\'s BSD 2-Clause License with its copyright line, and the table carries the same text', () => {
    const text = unix(readFileSync(fromRoot(LICENSE_FILE), 'utf8'));

    expect(text.split('\n')[0]).toBe('BSD 2-Clause License');
    expect(text).toContain('\nCopyright (c) 2016-2017, Adam <Adam@sigterm.info>\nAll rights reserved.\n');
    expect(text).toContain('Redistributions in binary form must reproduce the above copyright notice');
    expect(text).toContain('THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS"');
    expect(bossIcons.license).toEqual({
      name: 'BSD 2-Clause License',
      copyright: 'Copyright (c) 2016-2017, Adam <Adam@sigterm.info>',
      file: LICENSE_FILE,
      text,
    });
  });
});
