import { describe, expect, it } from 'vitest';
import { emptyState } from '../../src/renderer/components/emptyState.js';
import { FOLDS, KEYED_FOLDS, foldOpen, openFolds, setFold } from '../../src/renderer/components/fold.js';
import { ageText, freshnessChip, sourceLabel } from '../../src/renderer/components/freshnessChip.js';
import { initialsOf, itemIcon, wikiImageUrl } from '../../src/renderer/components/itemIcon.js';
import { skillGrid } from '../../src/renderer/components/skillGrid.js';
import { html, toString } from '../../src/renderer/html.js';
import { SKILLS } from '../../src/shared/skills.js';

const NOW = Date.UTC(2026, 9, 12, 18, 0, 0);
const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const HOSTILE = '"><img src=x onerror=alert(1)>';

const count = (text, part) => text.split(part).length - 1;

describe('sourceLabel', () => {
  it.each([
    ['questhelper', 'Quest Helper (last logout)'],
    ['exporter', 'Account Data Exporter'],
    ['hiscores', 'Hiscores'],
    ['runelite', 'RuneLite'],
  ])('names %s as %s', (source, label) => {
    expect(sourceLabel(source)).toBe(label);
  });

  it('passes a source it does not know through as it is', () => {
    expect(sourceLabel('wikisync')).toBe('wikisync');
    expect(sourceLabel('constructor')).toBe('constructor');
  });

  it('says so when there is no source', () => {
    expect(sourceLabel(undefined)).toBe('Unknown source');
    expect(sourceLabel(null)).toBe('Unknown source');
    expect(sourceLabel('')).toBe('Unknown source');
  });
});

describe('ageText', () => {
  it.each([
    ['hiscores', '3 h ago'],
    ['exporter', '3 h ago'],
    // The profile file gives no capture time, only when the app first saw the value.
    ['runelite', 'changed 3 h ago'],
    ['questhelper', 'changed 3 h ago'],
    ['wikisync', '3 h ago'],
    [undefined, '3 h ago'],
  ])('words the age of %s data as "%s"', (source, text) => {
    expect(ageText(source, NOW - 3 * HOUR, NOW)).toBe(text);
  });

  it('says "never" for a missing time, whatever the source', () => {
    expect(ageText('runelite', null, NOW)).toBe('never');
    expect(ageText('questhelper', 0, NOW)).toBe('never');
    expect(ageText('hiscores', undefined, NOW)).toBe('never');
  });
});

describe('freshnessChip', () => {
  it('shows where the data came from and how old it is', () => {
    const chip = toString(freshnessChip({ source: 'hiscores', at: NOW - 5 * MINUTE }, NOW));

    expect(chip).toBe(
      '<span class="chip"><span class="chip-source">Hiscores</span><span class="chip-age">5 min ago</span></span>',
    );
  });

  it('says that a Quest Helper bank is the bank as of the last logout, and when it last changed', () => {
    const chip = toString(freshnessChip({ source: 'questhelper', at: NOW - 2 * 24 * HOUR }, NOW));

    expect(chip).toBe(
      '<span class="chip chip-old"><span class="chip-source">Quest Helper (last logout)</span><span class="chip-age">changed 2 d ago</span></span>',
    );
  });

  it('says when data from the RuneLite settings last changed, not when it was captured', () => {
    const chip = toString(freshnessChip({ label: 'Slayer', source: 'runelite', at: NOW - 3 * HOUR }, NOW));

    expect(chip).toBe(
      '<span class="chip"><span class="chip-label">Slayer</span><span class="chip-source">RuneLite</span><span class="chip-age">changed 3 h ago</span></span>',
    );
  });

  it('puts a label in front when one is given', () => {
    const chip = toString(freshnessChip({ label: 'Bank', source: 'exporter', at: NOW }, NOW));

    expect(chip).toContain('<span class="chip-label">Bank</span><span class="chip-source">Account Data Exporter</span>');
    expect(chip).toContain('&lt;1 min ago');
  });

  it('marks data older than a day', () => {
    const fresh = toString(freshnessChip({ source: 'questhelper', at: NOW - 24 * HOUR }, NOW));
    const old = toString(freshnessChip({ source: 'questhelper', at: NOW - 24 * HOUR - 1 }, NOW));

    expect(fresh).toContain('<span class="chip">');
    expect(old).toContain('<span class="chip chip-old">');
    expect(old).toContain('changed 1 d ago');
  });

  it('shows "never" for a missing capture time and does not call it old', () => {
    const chip = toString(freshnessChip({ source: 'hiscores', at: null }, NOW));

    expect(chip).toContain('<span class="chip">');
    expect(chip).toContain('<span class="chip-age">never</span>');
  });

  it('escapes a label and a source that come from data', () => {
    const chip = toString(freshnessChip({ label: HOSTILE, source: HOSTILE, at: NOW }, NOW));

    expect(chip).not.toContain('<img');
    expect(count(chip, '&quot;&gt;&lt;img src=x onerror=alert(1)&gt;')).toBe(2);
  });
});

describe('wikiImageUrl', () => {
  it('points at the wiki image of that file name, with underscores for spaces', () => {
    expect(wikiImageUrl('Abyssal whip.png')).toBe('https://oldschool.runescape.wiki/images/Abyssal_whip.png');
    expect(wikiImageUrl('Scythe of Vitur (uncharged).png')).toBe(
      'https://oldschool.runescape.wiki/images/Scythe_of_Vitur_(uncharged).png',
    );
  });

  it('encodes everything that could leave the images folder or the URL', () => {
    expect(wikiImageUrl('../../w/Special:Random?x=1#y')).toBe(
      'https://oldschool.runescape.wiki/images/..%2F..%2Fw%2FSpecial%3ARandom%3Fx%3D1%23y',
    );
    expect(wikiImageUrl('3rd age amulet & co.png')).toBe(
      'https://oldschool.runescape.wiki/images/3rd_age_amulet_%26_co.png',
    );
  });
});

describe('itemIcon', () => {
  it('is a lazily loaded wiki image of a fixed size, described by the item name, with its initials behind it', () => {
    const icon = toString(itemIcon({ name: 'Abyssal whip', image: 'Abyssal whip.png' }));

    expect(icon).toBe(
      '<img class="item-icon" src="https://oldschool.runescape.wiki/images/Abyssal_whip.png" ' +
        'alt="Abyssal whip" width="36" height="32" loading="lazy">' +
        // Hidden while the picture is there; it takes the place of one the wiki cannot deliver.
        '<span class="item-initials" aria-hidden="true">AW</span>',
    );
  });

  it('keeps an apostrophe in a name from ending the attribute', () => {
    const icon = toString(itemIcon({ name: "Dharok's greataxe", image: "Dharok's greataxe.png" }));

    expect(icon).toContain('src="https://oldschool.runescape.wiki/images/Dharok&#39;s_greataxe.png"');
    expect(icon).toContain('alt="Dharok&#39;s greataxe"');
  });

  it('escapes a hostile name in alt and a hostile file name in src', () => {
    const icon = toString(itemIcon({ name: HOSTILE, image: HOSTILE }));

    expect(icon).toContain('alt="&quot;&gt;&lt;img src=x onerror=alert(1)&gt;"');
    expect(icon).toContain('src="https://oldschool.runescape.wiki/images/%22%3E%3Cimg_src%3Dx_onerror%3Dalert(1)%3E"');
    // Exactly the two tags this component writes: the picture and its stand-in.
    expect(count(icon, '<img')).toBe(1);
    expect(count(icon, '<span class="item-initials" aria-hidden="true">')).toBe(1);
    expect(count(icon, '<')).toBe(3);
    expect(count(icon, '>')).toBe(3);
  });

  it.each([[null], [undefined], [''], [42]])(
    'asks the wiki for nothing when the image is %j, and still names the item',
    (image) => {
      const icon = toString(itemIcon({ name: 'Mystery <item>', image }));

      // The initials stand in the box; the label names the item.
      expect(icon).toBe('<span class="item-icon item-icon-none" role="img" aria-label="Mystery &lt;item&gt;">MI</span>');
    },
  );

  it('does not throw for a missing family', () => {
    expect(toString(itemIcon(null))).toContain('item-icon-none');
  });
});

describe('initialsOf', () => {
  it('takes the first letter of the first two words, in capitals', () => {
    expect(initialsOf('Rune crossbow')).toBe('RC');
    expect(initialsOf('Abyssal whip')).toBe('AW');
    expect(initialsOf("Dharok's greataxe")).toBe('DG');
    expect(initialsOf('Amulet of torture (or)')).toBe('AO');
    expect(initialsOf('3rd age amulet')).toBe('3A');
    expect(initialsOf('Bow')).toBe('B');
  });

  it('leaves out what stands in brackets and what is no letter or digit', () => {
    expect(initialsOf('Salve amulet(ei)')).toBe('SA');
    expect(initialsOf('Ruby dragon bolts (e)')).toBe('RD');
    expect(initialsOf('"Fancy" boots')).toBe('FB');
    expect(initialsOf('Toxic blowpipe/Dragon darts')).toBe('TB');
  });

  it.each([[''], [null], [undefined], ['(e)'], ['--']])('is a question mark for %j', (name) => {
    expect(initialsOf(name)).toBe('?');
  });
});

describe('skillGrid', () => {
  const tiles = (markup) => markup.split('<div class="skill-item-full"').slice(1);

  it('has one tile per skill, in hiscores order, with the wiki icon', () => {
    const grid = toString(skillGrid({}));

    expect(tiles(grid)).toHaveLength(24);
    tiles(grid).forEach((tile, i) => {
      expect(tile).toContain(`<div class="skill-name-sm">${SKILLS[i].name}</div>`);
      expect(tile).toContain(`src="https://oldschool.runescape.wiki/images/${SKILLS[i].name}_icon.png"`);
    });
    expect(tiles(grid)[23]).toContain('Sailing');
  });

  it('shows the level of a known skill', () => {
    const grid = toString(skillGrid({ attack: { level: 82, xp: 2514336, rank: 310000 } }));

    expect(tiles(grid)[0]).toContain('<div class="skill-level-sm level-known">82</div>');
    expect(tiles(grid)[0]).toContain('title="Attack: 2,514,336 xp"');
  });

  it('shows ? for a skill that is not known, never level 1', () => {
    const grid = toString(skillGrid({ attack: { level: 82, xp: 2514336, rank: 1 } }));
    const defence = tiles(grid)[1];

    expect(defence).toContain('<div class="skill-level-sm level-unknown">?</div>');
    expect(defence).toContain('title="Defence: not known"');
    expect(defence).not.toMatch(/>1</);
  });

  it.each([[null], [undefined], ['skills']])('shows ? in every tile when the skills are %j', (skills) => {
    const grid = toString(skillGrid(skills));

    expect(count(grid, '<div class="skill-level-sm level-unknown">?</div>')).toBe(24);
    expect(grid).not.toMatch(/skill-level-sm[^>]*>\d/);
  });

  it('shows a level 1 that is known as 1', () => {
    const grid = toString(skillGrid({ sailing: { level: 1, xp: 0, rank: null } }));

    expect(tiles(grid)[23]).toContain('<div class="skill-level-sm level-known">1</div>');
    expect(tiles(grid)[23]).toContain('title="Sailing: 0 xp"');
  });

  it.each([['99'], [null], [Number.NaN], [72.5], [undefined]])(
    'treats a level of %j as not known',
    (level) => {
      const grid = toString(skillGrid({ attack: { level, xp: 100, rank: 1 } }));

      expect(tiles(grid)[0]).toContain('<div class="skill-level-sm level-unknown">?</div>');
    },
  );

  it('leaves the xp out of the tooltip when only the level is known', () => {
    const grid = toString(skillGrid({ slayer: { level: 77, xp: null, rank: null } }));

    expect(tiles(grid)[18]).toContain('title="Slayer: level 77"');
  });

  // One neutral colour for every level, and gold for 99: green on everything said nothing.
  it.each([
    [99, 'level-max'],
    [98, 'level-known'],
    [90, 'level-known'],
    [70, 'level-known'],
    [1, 'level-known'],
  ])('colours level %i as %s', (level, className) => {
    const grid = toString(skillGrid({ attack: { level, xp: null, rank: null } }));

    expect(tiles(grid)[0]).toContain(`<div class="skill-level-sm ${className}">${level}</div>`);
  });

  it("lays the skills out as the game's skill tab does, three a row, on request", () => {
    const grid = toString(skillGrid({}, 'tab'));
    const names = tiles(grid).map((tile) => tile.match(/<div class="skill-name-sm">([^<]*)<\/div>/)[1]);

    expect(grid).toMatch(/^<div class="skill-grid-full skill-grid-tab">/);
    expect(names.slice(0, 6)).toEqual(['Attack', 'Hitpoints', 'Mining', 'Strength', 'Agility', 'Smithing']);
    expect(names.slice(-3)).toEqual(['Construction', 'Hunter', 'Sailing']);
    expect(names.toSorted()).toEqual(SKILLS.map((skill) => skill.name).toSorted());
  });

  it('has no tile for the overall row', () => {
    const grid = toString(skillGrid({ overall: { level: 1591, xp: 29432116, rank: 1 } }));

    expect(grid).not.toContain('1591');
    expect(tiles(grid)).toHaveLength(24);
  });
});

describe('emptyState', () => {
  it('shows a title and a text', () => {
    expect(toString(emptyState('Bank unknown', 'Open your bank once in RuneLite.'))).toBe(
      '<div class="empty-state"><div class="empty-title">Bank unknown</div>' +
        '<div class="empty-desc">Open your bank once in RuneLite.</div></div>',
    );
  });

  it('escapes a title and a text that come from data', () => {
    const state = toString(emptyState(HOSTILE, HOSTILE));

    expect(state).not.toContain('<img');
    expect(count(state, '&lt;img')).toBe(2);
  });

  it('puts an action under the text when one is given', () => {
    const action = html`<button type="button" class="btn" data-action="nav" data-view="account">Go to Account</button>`;
    const state = toString(emptyState('No account', 'Add one first.', action));

    expect(state).toContain(
      '<div class="empty-action"><button type="button" class="btn" data-action="nav" data-view="account">Go to Account</button></div>',
    );
  });

  it('shows an action given as a plain string as text', () => {
    const state = toString(emptyState('No account', 'Add one first.', '<button>x</button>'));

    expect(state).toContain('<div class="empty-action">&lt;button&gt;x&lt;/button&gt;</div>');
  });

  it.each([[undefined], [null], [false], ['']])('has no action block for %j', (action) => {
    expect(toString(emptyState('No account', 'Add one first.', action))).not.toContain('empty-action');
  });

  it('keeps markup in a text that was built with html', () => {
    const state = toString(emptyState('Offline', html`Try <b>Refresh</b>.`));

    expect(state).toContain('<div class="empty-desc">Try <b>Refresh</b>.</div>');
  });
});

describe('fold', () => {
  it('fold: risk is a fold', () => {
    // The wiki's rules of a death in the Wilderness, under a Wilderness setup (the Wilderness plan, task 8).
    expect(FOLDS).toContain('risk');
    const state = {};
    expect(foldOpen(state, 'risk')).toBe(false);
    expect(setFold(state, 'risk')).toBe(true);
    expect(foldOpen(state, 'risk')).toBe(true);
    expect(setFold(state, 'risk', false)).toBe(true);
    expect(foldOpen(state, 'risk')).toBe(false);
  });

  it('fold: an area of the diaries and a boss of the Combat Achievements open each by its own key', () => {
    // Quests & Diaries (stage 3b part 1, task 11): twelve areas and some ninety bosses, each a fold
    // of its own, so opening one does not open the others.
    expect(KEYED_FOLDS).toEqual(['diaryArea', 'caGroup']);
    for (const name of KEYED_FOLDS) expect(FOLDS).toContain(name);
    const state = {};
    expect(setFold(state, 'diaryArea', null, 'morytania')).toBe(true);
    expect(foldOpen(state, 'diaryArea', 'morytania')).toBe(true);
    expect(foldOpen(state, 'diaryArea', 'western-provinces')).toBe(false);
    expect(foldOpen(state, 'diaryArea')).toBe(false);
    expect(setFold(state, 'caGroup', true, 'vorkath')).toBe(true);
    expect(openFolds(state)).toEqual({ diaryArea: { morytania: true }, caGroup: { vorkath: true } });
    // Turned over again it closes, and leaves the others as they are.
    expect(setFold(state, 'diaryArea', null, 'western-provinces')).toBe(true);
    expect(setFold(state, 'diaryArea', null, 'morytania')).toBe(true);
    expect(openFolds(state).diaryArea).toEqual({ 'western-provinces': true });
    // Without a key, or with a key of another form, nothing is turned over.
    for (const key of [null, '', 'Morytania', '../x', 'a'.repeat(81), 3]) expect(setFold(state, 'diaryArea', null, key)).toBe(false);
    expect(openFolds(state).diaryArea).toEqual({ 'western-provinces': true });
    // A key that is a name of Object's own reads as closed until it is opened.
    expect(foldOpen(state, 'caGroup', 'constructor')).toBe(false);
    expect(setFold(state, 'caGroup', null, 'constructor')).toBe(true);
    expect(foldOpen(state, 'caGroup', 'constructor')).toBe(true);
    // A fold of one key for all ignores the key: every control of notFound turns the one fold over.
    expect(setFold(state, 'notFound', null, 'inv')).toBe(true);
    expect(foldOpen(state, 'notFound')).toBe(true);
    expect(openFolds(state).notFound).toBe(true);
  });
});
