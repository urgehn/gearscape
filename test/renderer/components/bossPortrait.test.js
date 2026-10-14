// The portrait of a boss (bossPortrait.js): the wiki's picture of the page "Boss" on a tile of a
// fixed size, the copy of the wiki it asks for, the initials that stand in for a picture that is
// not there, and what a picture does that the wiki could not deliver (pictureFailed).
import { describe, expect, it } from 'vitest';
import { PORTRAIT_SIZES, bossInitials, bossPortrait } from '../../../src/renderer/components/bossPortrait.js';
import { pictureFailed, wikiThumbUrl } from '../../../src/renderer/components/itemIcon.js';
import { toString } from '../../../src/renderer/html.js';
import { readSheet, sheetRules, valueIn } from '../styles.js';
import { HOSTILE } from '../views/samples.js';

const IMAGES = 'https://oldschool.runescape.wiki/images/';
const draw = (...args) => toString(bossPortrait(...args));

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

describe('bossPortrait', () => {
  it('in a row: the copy of the wiki at twice the width of the tile, lazily, with the initials behind it', () => {
    expect(draw('Phantom Muspah', 'Phantom Muspah (ranged).png')).toBe(
      '<span class="boss-portrait boss-portrait-row" aria-hidden="true"><img class="boss-portrait-img" ' +
        `src="${IMAGES}thumb/Phantom_Muspah_(ranged).png/64px-Phantom_Muspah_(ranged).png" data-full="${IMAGES}Phantom_Muspah_(ranged).png" ` +
        'alt="" width="32" height="32" loading="lazy" decoding="async"><span class="boss-initials">PM</span></span>',
    );
  });

  it('is decoration in every state: the name beside it is read, once, and the tile says nothing', () => {
    // With a picture, with none, and with one the wiki did not deliver (the same markup, the
    // picture marked is-missing): the tile and all in it are hidden from a screen reader.
    for (const markup of [draw('Vorkath', 'Vorkath.png'), draw('Vorkath', 'Vorkath.png', 'head'), draw("Vet'ion", null), draw('Wintertodt', 'Howling Snow Storm.gif', 'head')]) {
      expect(markup).toMatch(/^<span class="boss-portrait [^"]+" aria-hidden="true">/);
      expect(markup).not.toMatch(/role=|aria-label=|alt="[^"]/);
    }
  });

  it('in the head of a boss: the larger tile and a copy to match', () => {
    const head = draw('Vorkath', 'Vorkath.png', 'head');

    expect(head).toMatch(/^<span class="boss-portrait boss-portrait-head" aria-hidden="true"><img /);
    expect(head).toContain(`src="${IMAGES}thumb/Vorkath.png/128px-Vorkath.png"`);
    expect(head).toContain('width="64" height="64"');
    expect(PORTRAIT_SIZES).toEqual({ row: 32, head: 64 });
    // A size it does not know is the size of a row.
    expect(draw('Vorkath', 'Vorkath.png', 'huge')).toBe(draw('Vorkath', 'Vorkath.png'));
  });

  it('a boss without a picture: its initials on the same tile at once, and no request', () => {
    for (const image of [null, undefined, '', '  ', 7]) {
      expect(draw("Vet'ion", image)).toBe('<span class="boss-portrait boss-portrait-row boss-portrait-none" aria-hidden="true"><span class="boss-initials">V</span></span>');
    }
    expect(draw('Theatre of Blood', null, 'head')).toBe(
      '<span class="boss-portrait boss-portrait-head boss-portrait-none" aria-hidden="true"><span class="boss-initials">TB</span></span>',
    );
  });

  it('a GIF is no portrait: the wiki\'s copies of one loop, so the tile shows the initials and asks for nothing', () => {
    // The page "Boss" shows Wintertodt as "Howling Snow Storm.gif"; its copies at 64 and 128
    // pixels are GIFs of 24 frames that loop, which reduced motion would not stop.
    for (const image of ['Howling Snow Storm.gif', 'Wintertodt face.GIF', ' Howling Snow Storm.gif ']) {
      for (const size of ['row', 'head']) expect(draw('Wintertodt', image, size)).toBe(draw('Wintertodt', null, size));
    }
    expect(draw('Wintertodt', 'Howling Snow Storm.gif')).not.toContain('<img');
    // A name that only holds ".gif" is a picture as any other.
    expect(draw('Vorkath', 'Vorkath.gif.png')).toContain(`src="${IMAGES}thumb/Vorkath.gif.png/64px-Vorkath.gif.png"`);
  });

  it('escapes a name and a file name that come from data', () => {
    const markup = draw(HOSTILE, HOSTILE);

    // The name only gives the initials, which are letters.
    expect(bossInitials(HOSTILE)).toMatch(/^[A-Z?]{1,2}$/);
    expect(markup).toContain(`<span class="boss-initials">${bossInitials(HOSTILE)}</span>`);
    expect(markup).not.toContain(HOSTILE);
    expect(markup).toContain(`src="${IMAGES}thumb/%22%3E%3Cimg_src%3Dx_onerror%3Dalert(1)%3E/64px-%22%3E%3Cimg_src%3Dx_onerror%3Dalert(1)%3E"`);
    expect((markup.match(/<img /g) ?? []).length).toBe(1);
    expect(draw(HOSTILE, null)).not.toContain(HOSTILE);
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

  it('a portrait whose copy was not served asks for the file itself, once, then shows its initials', () => {
    const image = picture({ full: `${IMAGES}Vorkath.png` });

    pictureFailed(image);
    expect(image.src).toBe(`${IMAGES}Vorkath.png`);
    expect(image.dataset).toEqual({});
    expect(image.classes.size).toBe(0);

    pictureFailed(image);
    expect(image.src).toBe(`${IMAGES}Vorkath.png`);
    expect([...image.classes]).toEqual(['is-missing']);
  });

  it('any other picture is marked missing at once', () => {
    for (const dataset of [{}, { full: '' }, undefined]) {
      const image = picture(dataset);
      pictureFailed(image);
      expect(image.src).toBe('thumb');
      expect([...image.classes]).toEqual(['is-missing']);
    }
  });
});

describe('the tile', () => {
  const rules = (sheet) => sheetRules(sheet).filter((rule) => rule.media === null);
  const value = (sheet, selector, property) => valueIn(rules(sheet).findLast((rule) => rule.selectors.includes(selector) && valueIn(rule, property) !== undefined), property);

  it('has a fixed size, so nothing moves while the picture arrives, and shows the picture whole', () => {
    expect([value('boss-portrait.css', '.boss-portrait-row', 'width'), value('boss-portrait.css', '.boss-portrait-row', 'height')]).toEqual(['32px', '32px']);
    expect([value('boss-portrait.css', '.boss-portrait-head', 'width'), value('boss-portrait.css', '.boss-portrait-head', 'height')]).toEqual(['64px', '64px']);
    expect(value('boss-portrait.css', '.boss-portrait', 'flex-shrink')).toBe('0');
    expect(value('boss-portrait.css', '.boss-portrait-img', 'object-fit')).toBe('contain');
    // The first column of a row of the list is as wide as the tile, on a narrow window too.
    for (const rule of sheetRules('boss-rows.css').filter((entry) => entry.selectors.includes('.boss-list .boss-head') && valueIn(entry, 'grid-template-columns') !== undefined)) {
      expect(valueIn(rule, 'grid-template-columns').split(' ')[0]).toBe(`${PORTRAIT_SIZES.row}px`);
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

  it('shows the initials where the page shows no picture, and in the place of one the wiki could not deliver', () => {
    expect(value('boss-portrait.css', '.boss-initials', 'display')).toBe('none');
    expect(value('boss-portrait.css', '.boss-portrait-none > .boss-initials', 'display')).toBe('block');
    expect(value('boss-portrait.css', 'img.boss-portrait-img.is-missing + .boss-initials', 'display')).toBe('block');
    expect(value('boss-portrait.css', 'img.boss-portrait-img.is-missing', 'display')).toBe('none');
  });
});
