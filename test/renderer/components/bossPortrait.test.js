// The portrait of a boss (bossPortrait.js): RuneLite's icon of the boss and the wiki's picture of
// the page "Boss" on a tile of a fixed size, the order the two stand in (in a row the icon, in the
// head the wiki's picture), the copy of the wiki it asks for, the initials that stand in for a
// picture that is not there, and what a picture does that the wiki could not deliver
// (pictureFailed). The icons themselves are held by bossIcon.test.js.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { BOSS_ICON_FILES, useBossIcons } from '../../../src/renderer/components/bossIcon.js';
import { PORTRAIT_SIZES, TILE_BORDER, bossInitials, bossPortrait } from '../../../src/renderer/components/bossPortrait.js';
import { RETRY_AFTER_MS, createPictureRetry, pictureFailed, wikiThumbUrl } from '../../../src/renderer/components/itemIcon.js';
import { toString } from '../../../src/renderer/html.js';
import { readSheet, sheetRules, valueIn } from '../styles.js';
import { HOSTILE } from '../views/samples.js';

const IMAGES = 'https://oldschool.runescape.wiki/images/';
// The address a bundled icon gets in these tests.
const ICONS = 'bundle/assets/boss-icons/';
const draw = (boss, size) => toString(bossPortrait(boss, size));
const boss = (key, name, image) => ({ key, name, image });

// The icon of a boss as the tile draws it, `scale` times its 24 by 22 pixels.
const icon = (file, scale = 1) => `<img class="boss-icon" src="${ICONS}${file}" alt="" width="${24 * scale}" height="${22 * scale}" loading="lazy" decoding="async">`;
const wiki = (file, side) => {
  const name = encodeURIComponent(file.replaceAll(' ', '_')).replaceAll("'", '&#39;');
  return `<img class="boss-portrait-img" src="${IMAGES}thumb/${name}/${side * 2}px-${name}" data-full="${IMAGES}${name}" alt="" width="${side}" height="${side}" loading="lazy" decoding="async">`;
};

beforeEach(() => {
  useBossIcons(Object.fromEntries(BOSS_ICON_FILES.map((file) => [file, `${ICONS}${file}`])));
});
afterEach(() => {
  useBossIcons({});
});

describe('wikiThumbUrl', () => {
  it('is the copy MediaWiki makes of a file at a width: /images/thumb/<file>/<width>px-<file>', () => {
    expect(wikiThumbUrl('Vorkath.png', 64)).toBe(`${IMAGES}thumb/Vorkath.png/64px-Vorkath.png`);
    // The form that was asked of the OSRS Wiki and answered with a PNG of 64 by 64.
    expect(wikiThumbUrl('Phantom Muspah (ranged).png', 64)).toBe(`${IMAGES}thumb/Phantom_Muspah_(ranged).png/64px-Phantom_Muspah_(ranged).png`);
    expect(wikiThumbUrl("Kree'arra.png", 128)).toBe(`${IMAGES}thumb/Kree'arra.png/128px-Kree'arra.png`);
  });

  it('encodes everything that could leave the folder of the file or the URL', () => {
    expect(wikiThumbUrl('../../w/Special:Random?x=1#y', 64)).toBe(
      `${IMAGES}thumb/..%2F..%2Fw%2FSpecial%3ARandom%3Fx%3D1%23y/64px-..%2F..%2Fw%2FSpecial%3ARandom%3Fx%3D1%23y`,
    );
  });
});

describe('bossPortrait in a row', () => {
  it('is RuneLite\'s icon at its own size, with the initials behind it, and no picture of the wiki', () => {
    expect(draw(boss('phantom-muspah', 'Phantom Muspah', 'Phantom Muspah (ranged).png'))).toBe(
      `<span class="boss-portrait boss-portrait-row" aria-hidden="true">${icon('phantom_muspah.png')}<span class="boss-initials">PM</span></span>`,
    );
    // A raid, which has no picture of the wiki, has RuneLite's icon all the same.
    expect(draw(boss('chambers-of-xeric', 'Chambers of Xeric', null))).toBe(
      `<span class="boss-portrait boss-portrait-row" aria-hidden="true">${icon('chambers_of_xeric.png')}<span class="boss-initials">CX</span></span>`,
    );
    // The icon is no larger than the tile: drawn at its own size, it is not scaled.
    expect(24 + 2 * TILE_BORDER).toBeLessThanOrEqual(PORTRAIT_SIZES.row);
  });

  it('a boss RuneLite has no icon of: the copy of the wiki at twice the width of the tile, lazily', () => {
    expect(draw(boss('yama', 'Yama', 'Yama.png'))).toBe(
      `<span class="boss-portrait boss-portrait-row" aria-hidden="true">${wiki('Yama.png', 32)}<span class="boss-initials">Y</span></span>`,
    );
  });

  it('the same before the icons were handed over: the wiki\'s picture, else the initials', () => {
    useBossIcons({});
    expect(draw(boss('phantom-muspah', 'Phantom Muspah', 'Phantom Muspah (ranged).png'))).toBe(
      `<span class="boss-portrait boss-portrait-row" aria-hidden="true">${wiki('Phantom Muspah (ranged).png', 32)}<span class="boss-initials">PM</span></span>`,
    );
    expect(draw(boss('chambers-of-xeric', 'Chambers of Xeric', null))).toBe(
      '<span class="boss-portrait boss-portrait-row boss-portrait-none" aria-hidden="true"><span class="boss-initials">CX</span></span>',
    );
  });
});

describe('bossPortrait in the head of a boss', () => {
  it('falls back from the wiki\'s picture to RuneLite\'s icon to the initials, in that order', () => {
    // Both: the wiki's picture first, the icon behind it, the initials last.
    expect(draw(boss('vorkath', 'Vorkath', 'Vorkath.png'), 'head')).toBe(
      `<span class="boss-portrait boss-portrait-head" aria-hidden="true">${wiki('Vorkath.png', 64)}${icon('vorkath.png', 2)}<span class="boss-initials">V</span></span>`,
    );
    // No picture of the wiki (a raid): the icon, scaled.
    expect(draw(boss('theatre-of-blood', 'Theatre of Blood', null), 'head')).toBe(
      `<span class="boss-portrait boss-portrait-head" aria-hidden="true">${icon('theatre_of_blood.png', 2)}<span class="boss-initials">TB</span></span>`,
    );
    // No icon of RuneLite: the wiki's picture alone.
    expect(draw(boss('yama', 'Yama', 'Yama.png'), 'head')).toBe(
      `<span class="boss-portrait boss-portrait-head" aria-hidden="true">${wiki('Yama.png', 64)}<span class="boss-initials">Y</span></span>`,
    );
    // Neither: the initials at once, and nothing is asked for.
    expect(draw(boss('the-royal-titans', 'The Royal Titans', null), 'head')).toBe(
      '<span class="boss-portrait boss-portrait-head boss-portrait-none" aria-hidden="true"><span class="boss-initials">RT</span></span>',
    );
  });

  it('scales the icon by the largest whole number that fits inside the edge of the tile', () => {
    const inside = PORTRAIT_SIZES.head - 2 * TILE_BORDER;
    // 24 by 22 pixels twice is 48 by 44; three times (72) would not fit into 62.
    expect(Math.floor(inside / 24)).toBe(2);
    expect(draw(boss('chambers-of-xeric', 'Chambers of Xeric', null), 'head')).toContain('width="48" height="44"');
    expect(PORTRAIT_SIZES).toEqual({ row: 32, head: 64 });
    // A size it does not know is the size of a row.
    expect(draw(boss('vorkath', 'Vorkath', 'Vorkath.png'), 'huge')).toBe(draw(boss('vorkath', 'Vorkath', 'Vorkath.png')));
  });

  it('Phosani\'s Nightmare has The Nightmare\'s picture of the wiki, and her own icon of RuneLite', () => {
    expect(draw(boss('phosanis-nightmare', "Phosani's Nightmare", 'The Nightmare.png'), 'head')).toBe(
      `<span class="boss-portrait boss-portrait-head" aria-hidden="true">${wiki('The Nightmare.png', 64)}${icon('phosanis_nightmare.png', 2)}<span class="boss-initials">PN</span></span>`,
    );
  });
});

describe('bossPortrait', () => {
  it('is decoration in every state: the name beside it is read, once, and the tile says nothing', () => {
    // With a picture, with an icon, with both, with none, and with one the wiki did not deliver
    // (the same markup, the picture marked is-missing): the tile and all in it are hidden from a
    // screen reader.
    const tiles = [
      draw(boss('vorkath', 'Vorkath', 'Vorkath.png')),
      draw(boss('vorkath', 'Vorkath', 'Vorkath.png'), 'head'),
      draw(boss('yama', 'Yama', 'Yama.png')),
      draw(boss('chambers-of-xeric', 'Chambers of Xeric', null), 'head'),
      draw(boss('brutus', 'Brutus', null)),
      draw(boss('wintertodt', 'Wintertodt', 'Howling Snow Storm.gif'), 'head'),
    ];
    for (const markup of tiles) {
      expect(markup).toMatch(/^<span class="boss-portrait [^"]+" aria-hidden="true">/);
      expect(markup).not.toMatch(/role=|aria-label=|alt="[^"]/);
    }
  });

  it('a boss without a picture and without an icon: its initials on the same tile at once, and no request', () => {
    for (const image of [null, undefined, '', '  ', 7]) {
      expect(draw(boss('brutus', 'Brutus', image))).toBe('<span class="boss-portrait boss-portrait-row boss-portrait-none" aria-hidden="true"><span class="boss-initials">B</span></span>');
    }
    // A key the table does not know, and no key at all, has no icon.
    for (const key of ['no-such-boss', null, undefined, 7, '__proto__']) {
      expect(draw(boss(key, "Vet'ion", null))).toBe('<span class="boss-portrait boss-portrait-row boss-portrait-none" aria-hidden="true"><span class="boss-initials">V</span></span>');
    }
    expect(draw(null)).toBe('<span class="boss-portrait boss-portrait-row boss-portrait-none" aria-hidden="true"><span class="boss-initials">?</span></span>');
  });

  it('a GIF is no portrait: the wiki\'s copies of one loop, so the tile shows the next picture and asks for none of the wiki', () => {
    // The page "Boss" shows Wintertodt as "Howling Snow Storm.gif"; its copies at 64 and 128
    // pixels are GIFs of 24 frames that loop, which reduced motion would not stop.
    for (const image of ['Howling Snow Storm.gif', 'Wintertodt face.GIF', ' Howling Snow Storm.gif ']) {
      for (const size of ['row', 'head']) {
        expect(draw(boss('wintertodt', 'Wintertodt', image), size)).toBe(draw(boss('wintertodt', 'Wintertodt', null), size));
        expect(draw(boss('brutus', 'Brutus', image), size)).toBe(draw(boss('brutus', 'Brutus', null), size));
      }
    }
    expect(draw(boss('wintertodt', 'Wintertodt', 'Howling Snow Storm.gif'), 'head')).not.toContain('oldschool.runescape.wiki');
    // A name that only holds ".gif" is a picture as any other.
    expect(draw(boss('yama', 'Yama', 'Vorkath.gif.png'))).toContain(`src="${IMAGES}thumb/Vorkath.gif.png/64px-Vorkath.gif.png"`);
  });

  it('escapes a name and a file name that come from data, and an address the bundler gave', () => {
    const markup = draw(boss(HOSTILE, HOSTILE, HOSTILE));

    // The name only gives the initials, which are letters.
    expect(bossInitials(HOSTILE)).toMatch(/^[A-Z?]{1,2}$/);
    expect(markup).toContain(`<span class="boss-initials">${bossInitials(HOSTILE)}</span>`);
    expect(markup).not.toContain(HOSTILE);
    expect(markup).toContain(`src="${IMAGES}thumb/%22%3E%3Cimg_src%3Dx_onerror%3Dalert(1)%3E/64px-%22%3E%3Cimg_src%3Dx_onerror%3Dalert(1)%3E"`);
    expect((markup.match(/<img /g) ?? []).length).toBe(1);
    expect(draw(boss('brutus', HOSTILE, null))).not.toContain(HOSTILE);

    useBossIcons({ 'vorkath.png': HOSTILE });
    const icon = draw(boss('vorkath', 'Vorkath', null));
    expect(icon).not.toContain(HOSTILE);
    expect((icon.match(/<img /g) ?? []).length).toBe(1);
  });
});

describe('bossInitials', () => {
  it('are the initials of an item, without "of" and "the"', () => {
    expect(['Vorkath', "Vet'ion", "Phosani's Nightmare", 'Callisto', 'Venenatis'].map(bossInitials)).toEqual(['V', 'V', 'PN', 'C', 'V']);
    expect(['Chambers of Xeric', 'Chambers of Xeric: Challenge Mode', 'Theatre of Blood: Hard Mode', 'Tombs of Amascut: Expert Mode'].map(bossInitials)).toEqual(['CX', 'CX', 'TB', 'TA']);
    expect(['The Leviathan', 'The Corrupted Gauntlet', 'TzKal-Zuk', "K'ril Tsutsaroth"].map(bossInitials)).toEqual(['L', 'CG', 'TZ', 'KT']);
    // A word that holds "of" or "the" keeps it; a name of small words alone keeps them.
    expect(['Mother', 'Theodore', 'The', 'Of the'].map(bossInitials)).toEqual(['M', 'T', 'T', 'OT']);
    expect([null, undefined, '', '???'].map(bossInitials)).toEqual(['?', '?', '?', '?']);
  });
});

describe('pictureFailed', () => {
  // An element of a picture, as far as pictureFailed reads and writes it.
  const picture = (dataset = {}) => {
    const classes = new Set();
    return { dataset, src: 'thumb', classList: { add: (name) => classes.add(name) }, classes };
  };

  it('a portrait whose copy was not served asks for the file itself, once, then gives its place to the next picture', () => {
    const image = picture({ full: `${IMAGES}Vorkath.png` });

    pictureFailed(image);
    expect(image.src).toBe(`${IMAGES}Vorkath.png`);
    expect(image.dataset).toEqual({});
    expect(image.classes.size).toBe(0);

    pictureFailed(image);
    expect(image.src).toBe(`${IMAGES}Vorkath.png`);
    expect([...image.classes]).toEqual(['is-missing']);
  });

  it('any other picture, an icon of RuneLite too, is marked missing at once', () => {
    for (const dataset of [{}, { full: '' }, undefined]) {
      const image = picture(dataset);
      pictureFailed(image);
      expect(image.src).toBe('thumb');
      expect([...image.classes]).toEqual(['is-missing']);
    }
  });
});

describe('a picture that failed is asked for again', () => {
  const image = (src) => {
    const classes = new Set(['is-missing']);
    return { src, isConnected: true, classes, classList: { remove: (name) => classes.delete(name) } };
  };
  // A wiki that answers from the nth time on.
  function wiki(from) {
    const [asked, waited] = [[], []];
    return {
      asked,
      waited,
      retry: createPictureRetry({
        load: async (url) => {
          asked.push(url);
          if (asked.length < from) throw new Error('away');
        },
        wait: async (ms) => waited.push(ms),
      }),
    };
  }

  it('once for all that wait for the same address, and shown when it comes', async () => {
    const { asked, waited, retry } = wiki(2);
    const pouches = [image(`${IMAGES}Rune_pouch.png`), image(`${IMAGES}Rune_pouch.png`)];
    await Promise.all(pouches.map(retry));
    expect(asked).toHaveLength(2);
    expect(waited).toEqual(RETRY_AFTER_MS.slice(0, 2));
    for (const pouch of pouches) expect([...pouch.classes]).toEqual([]);
  });

  it('a few times only; one that never comes keeps its initials', async () => {
    const { asked, retry } = wiki(99);
    const pouch = image(`${IMAGES}Rune_pouch.png`);
    await retry(pouch);
    await retry(pouch);
    expect(asked).toHaveLength(RETRY_AFTER_MS.length);
    expect([...pouch.classes]).toEqual(['is-missing']);
  });

  it('a picture that is gone, shows another item by now, or is not of the wiki is left alone', async () => {
    const { asked, retry } = wiki(1);
    const gone = Object.assign(image(`${IMAGES}A.png`), { isConnected: false });
    await retry(gone);
    expect([...gone.classes]).toEqual(['is-missing']);
    const own = image('assets/logo.png');
    await retry(own);
    expect(asked).toEqual([`${IMAGES}A.png`]);
  });
});

describe('the tile', () => {
  const rules = (sheet) => sheetRules(sheet).filter((rule) => rule.media === null);
  const value = (sheet, selector, property) => valueIn(rules(sheet).findLast((rule) => rule.selectors.includes(selector) && valueIn(rule, property) !== undefined), property);

  it('has a fixed size, so nothing moves while the picture arrives, and shows the picture whole', () => {
    expect([value('boss-portrait.css', '.boss-portrait-row', 'width'), value('boss-portrait.css', '.boss-portrait-row', 'height')]).toEqual(['32px', '32px']);
    expect([value('boss-portrait.css', '.boss-portrait-head', 'width'), value('boss-portrait.css', '.boss-portrait-head', 'height')]).toEqual(['64px', '64px']);
    expect(value('boss-portrait.css', '.boss-portrait', 'flex-shrink')).toBe('0');
    expect(value('boss-portrait.css', '.boss-portrait', 'border')).toBe(`${TILE_BORDER}px solid var(--line-faint)`);
    expect(value('boss-portrait.css', '.boss-portrait-img', 'object-fit')).toBe('contain');
    // The first column of a row of the list is as wide as the tile, on a narrow window too.
    for (const rule of sheetRules('boss-rows.css').filter((entry) => entry.selectors.includes('.boss-list .boss-head') && valueIn(entry, 'grid-template-columns') !== undefined)) {
      expect(valueIn(rule, 'grid-template-columns').split(' ')[0]).toBe(`${PORTRAIT_SIZES.row}px`);
    }
  });

  it('draws RuneLite\'s icon with hard pixels at the size of its element, which nothing stretches', () => {
    expect(value('boss-icon.css', '.boss-icon', 'image-rendering')).toBe('pixelated');
    expect(value('boss-icon.css', '.boss-icon', 'flex-shrink')).toBe('0');
    // Its width and height are the element's own: no rule gives an icon a size or fits it.
    for (const sheet of ['boss-icon.css', 'boss-portrait.css', 'boss-rows.css', 'account.css', 'theme.css', 'app.css', 'motion.css']) {
      for (const rule of sheetRules(sheet).filter((entry) => entry.selectors.some((selector) => selector.includes('boss-icon')))) {
        for (const property of ['width', 'height', 'max-width', 'max-height', 'object-fit', 'transform', 'zoom']) {
          expect(valueIn(rule, property), `${sheet}: ${rule.selectors.join(', ')} ${property}`).toBeUndefined();
        }
      }
    }
  });

  it('what stands under the first line of a row starts where the name does: past the tile and the gap of the line', () => {
    const rows = sheetRules('boss-rows.css');
    const gaps = rows.filter((rule) => rule.selectors.includes('.boss-list .boss-head') && valueIn(rule, 'column-gap') !== undefined);
    // One gap for the wide line and the narrow one: the narrow window keeps it.
    expect(gaps.map((rule) => [rule.media, valueIn(rule, 'column-gap')])).toEqual([[null, '12px']]);
    const indent = `${PORTRAIT_SIZES.row + Number.parseFloat(valueIn(gaps[0], 'column-gap'))}px`;
    for (const selector of ['.boss-list .boss-why', '.boss-list .boss-more']) {
      const set = rows.filter((rule) => rule.selectors.includes(selector) && valueIn(rule, 'margin-left') !== undefined);
      expect(set.map((rule) => [rule.media, valueIn(rule, 'margin-left')]), selector).toEqual([[null, indent]]);
    }
  });

  it('is quiet: the ground and the edge of the box of an item initials, nothing that glows or answers the pointer', () => {
    expect(value('boss-portrait.css', '.boss-portrait', 'background')).toBe('var(--surface-sunken)');
    expect(value('boss-portrait.css', '.boss-portrait', 'border')).toBe('1px solid var(--line-faint)');
    expect(value('boss-portrait.css', '.boss-initials', 'color')).toBe('var(--text-muted)');
    expect(readSheet('boss-portrait.css')).not.toMatch(/:hover|box-shadow|transition|cursor/);
  });

  it('shows the first picture, the next one where the first was not delivered, and the initials where none was', () => {
    // A second picture waits, and takes the place of a first that is missing.
    expect(value('boss-portrait.css', '.boss-portrait > img + img', 'display')).toBe('none');
    expect(value('boss-portrait.css', '.boss-portrait > img.is-missing + img:not(.is-missing)', 'display')).toBe('block');
    expect(value('boss-portrait.css', '.boss-portrait > img.is-missing', 'display')).toBe('none');
    // The initials: at once without a picture, and where the one picture or both are missing.
    expect(value('boss-portrait.css', '.boss-initials', 'display')).toBe('none');
    for (const selector of [
      '.boss-portrait-none > .boss-initials',
      '.boss-portrait > img.is-missing:first-child + .boss-initials',
      '.boss-portrait > img.is-missing:first-child + img.is-missing + .boss-initials',
    ]) {
      expect(value('boss-portrait.css', selector, 'display'), selector).toBe('block');
    }
  });
});
