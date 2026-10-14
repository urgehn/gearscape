// RuneLite's icon of a boss (bossIcon.js): which boss has which, the addresses the bundler gave
// the copies (handed over by renderer/index.js), the whole number an icon is scaled by, and its
// markup. Where the icon stands is held by bossPortrait.test.js and the views' tests.
import { afterEach, describe, expect, it } from 'vitest';
import {
  BOSS_ICON_FILES,
  bossIconImg,
  bossIconOf,
  bossIconOfHiscores,
  iconScale,
  useBossIcons,
} from '../../../src/renderer/components/bossIcon.js';
import { toString } from '../../../src/renderer/html.js';
import bossIcons from '../../../src/shared/data/boss-icons.json';

const ICONS = 'bundle/assets/boss-icons/';
const all = () => Object.fromEntries(BOSS_ICON_FILES.map((file) => [file, `${ICONS}${file}`]));

afterEach(() => {
  useBossIcons({});
});

describe('the icons of the bosses', () => {
  it('are the files the table names, each once', () => {
    expect(BOSS_ICON_FILES).toHaveLength(64);
    expect(BOSS_ICON_FILES).toEqual(bossIcons.rows.map((row) => row.file).filter((file) => file !== null));
  });

  it('are known by boss key and by the hiscores name, once their addresses are handed over', () => {
    expect(bossIconOf('vorkath')).toBeNull();

    useBossIcons(all());
    expect(bossIconOf('vorkath')).toEqual({ src: `${ICONS}vorkath.png`, width: 24, height: 22 });
    expect(bossIconOf('kreearra')).toEqual({ src: `${ICONS}kreearra.png`, width: 24, height: 22 });
    expect(bossIconOfHiscores("Kree'Arra")).toEqual(bossIconOf('kreearra'));
    expect(bossIconOfHiscores('Tombs of Amascut: Expert Mode')).toEqual({ src: `${ICONS}tombs_of_amascut_expert.png`, width: 24, height: 22 });
    // A boss RuneLite has no icon of, an entry of the hiscores that is no boss, and what is no name.
    for (const key of ['yama', 'brutus', 'no-such-boss', '', null, undefined, 7, '__proto__', 'constructor']) expect(bossIconOf(key), String(key)).toBeNull();
    for (const name of ['Yama', 'Clue Scrolls (all)', 'LMS - Rank', 'Kree\'arra', '', null]) expect(bossIconOfHiscores(name), String(name)).toBeNull();
  });

  it('a file whose address was not handed over, or is no text, has none', () => {
    useBossIcons({ 'vorkath.png': `${ICONS}vorkath.png`, 'zulrah.png': 7, 'nex.png': '' });
    expect(bossIconOf('vorkath')).not.toBeNull();
    expect([bossIconOf('zulrah'), bossIconOf('nex'), bossIconOf('obor')]).toEqual([null, null, null]);
    // What is handed over replaces what was there.
    useBossIcons(null);
    expect(bossIconOf('vorkath')).toBeNull();
  });
});

describe('iconScale', () => {
  it('is the largest whole number of times the icon fits, and at least 1', () => {
    const icon = { width: 24, height: 22 };
    expect([30, 47, 48, 62, 66, 72, 10].map((room) => iconScale(icon, room))).toEqual([1, 1, 2, 2, 2, 3, 1]);
    // The taller side counts as well as the wider.
    expect(iconScale({ width: 10, height: 30 }, 62)).toBe(2);
    expect(iconScale({ width: 0, height: 0 }, 62)).toBe(1);
  });
});

describe('bossIconImg', () => {
  it('is the icon at a whole multiple of its size, decoration, loaded lazily', () => {
    const icon = { src: `${ICONS}vorkath.png`, width: 24, height: 22 };
    expect(toString(bossIconImg(icon))).toBe(`<img class="boss-icon" src="${ICONS}vorkath.png" alt="" width="24" height="22" loading="lazy" decoding="async">`);
    expect(toString(bossIconImg(icon, 2))).toContain('width="48" height="44"');
    // A scale that is no whole number above 1 draws the icon at its own size.
    for (const scale of [0, -2, 1.5, '2', null]) expect(toString(bossIconImg(icon, scale)), String(scale)).toContain('width="24" height="22"');
  });
});
