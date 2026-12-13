// What a monster attacks with (the prayer rulings, P1): the infobox's attack_style and max_hit read
// into attacks, each with the class whose protection prayer blocks it and the max hit the wiki
// gives it. The rows are written as the bucket answers them; the words are those the saved bucket
// of 12 Dec 2026 holds.
import { describe, expect, it } from 'vitest';
import { attacksOf } from '../../../src/shared/bosses/attacks.js';
import { normaliseMonsterRows, isCurrentMonsters } from '../../../src/shared/bosses/monsters.js';
import { rawMonsterRows } from '../setup/data.js';

const row = (attack_style, max_hit) => ({ page_name: 'Test monster', page_name_sub: 'Test monster', name: 'Test monster', attack_style, ...(max_hit === undefined ? {} : { max_hit }) });
const read = (styles, hits) => attacksOf(row(styles, hits));
const brief = (attacks) => attacks.map(({ kind, label, max, through }) => [kind, label, max, through]);

describe('attacksOf', () => {
  it('reads one style with its max hit', () => {
    expect(read(['Crush'], ['8'])).toEqual([{ kind: 'melee', label: 'Crush', max: 8, through: false }]);
    expect(brief(read(['Magic'], ['28']))).toEqual([['magic', 'Magic', 28, false]]);
    expect(brief(read(['Ranged'], ['14']))).toEqual([['ranged', 'Ranged', 14, false]]);
  });

  it('gives each style the class of the prayer that blocks it, by the wiki pages of the hybrid styles', () => {
    const kinds = read(['Stab', 'Slash', 'Melee', 'Magical melee', 'Ranged melee', 'Magical ranged', 'Ranged magic', 'Single and multi-target Ranged'], ['5']).map((attack) => attack.kind);
    expect(kinds).toEqual(['melee', 'melee', 'melee', 'melee', 'melee', 'ranged', 'magic', 'ranged']);
  });

  it('matches several max hits to their styles by label, then by class', () => {
    // Kree'arra: "(Magic)" is the ranged magic, "(Melee)" the magical melee.
    expect(brief(read(['Ranged', 'Ranged magic', 'Magical melee'], ['69 (Ranged)', '21 (Magic)', '25 (Melee)']))).toEqual([
      ['ranged', 'Ranged', 69, false], ['magic', 'Ranged magic', 21, false], ['melee', 'Magical melee', 25, false],
    ]);
    // One figure for two styles, and two figures in one value.
    expect(brief(read(['Slash', 'Magic', 'Dragonfire'], ['22 (Melee; Magic)', '50 (Dragonfire)'])).map(([, , max]) => max)).toEqual([22, 22, 50]);
    expect(brief(read(['Crush', 'Magic', 'Ranged'], ['38 (melee) <br/> 21 (magic) <br/> 34 (ranged)'])).map(([, , max]) => max)).toEqual([38, 21, 34]);
    expect(brief(read(['Magic', 'Crush'], ['13 Magic', '9 Melee'])).map(([, , max]) => max)).toEqual([13, 9]);
    // A special that names no style of the monster is no figure of its styles.
    expect(brief(read(['Slash', 'Magic'], ['30 (magic)', '46 (melee)', '49 (special attack)'])).map(([, , max]) => max)).toEqual([46, 30]);
  });

  it('gives no figure where it is not plainly one number', () => {
    // One figure for several styles is the monster's, not a style's.
    expect(read(['Stab', 'Ranged', 'Magic'], ['23']).map((attack) => attack.max)).toEqual([null, null, null]);
    // A figure that hangs on gear, on hitpoints or on a prayer; one of several phases.
    expect(read(['Magical melee'], ['2', '6 (without Earmuffs)'])[0].max).toBeNull();
    expect(read(['Slash'], ['29 (normal)', '57 (at 1 Hitpoints)'])[0].max).toBeNull();
    expect(read(['Crush'], ['4 (Melee)', '18 (without Spiny helmet)'])[0].max).toBeNull();
    expect(read(['Melee'], ['45 (Phase 1-2)', '25 (Phase 3)'])[0].max).toBeNull();
    // "50+", "8x2", "30 (x2)", a range, a guess.
    for (const hit of ['50+', '8x2', '12×2', '30 (x2)', '30-37', '~34', '?', '11 (approx)']) expect(read(['Slash'], [hit])[0].max, hit).toBeNull();
    // No field at all.
    expect(read(['Crush'])[0].max).toBeNull();
  });

  it('keeps the figure of the ordinary attack beside a special of one style', () => {
    expect(read(['Crush'], ['8', '20+ (special)'])[0].max).toBe(8);
    expect(read(['Ranged'], ['38', '47 (special attack)'])[0].max).toBe(38);
    expect(read(['All'], ['<div class="plainlist " >\n*31 (auto)\n*45 (special)\n</div>'])[0].max).toBe(31);
  });

  it('marks typeless attacks and full prayer penetration as going through', () => {
    expect(brief(read(['Magic (100% prayer penetration)'], ['28']))).toEqual([['magic', 'Magic', 28, true]]);
    expect(brief(read(['Typeless Ranged'], ['9']))).toEqual([['typeless', 'Typeless Ranged', 9, true]]);
    // The figure of a typeless attack is matched by the class it would have.
    expect(brief(read(['Slash', 'Typeless Ranged', 'Icy breath'], ['10 (Ranged)', '12 (Melee)', '55 (Icy breath)']))).toEqual([
      ['melee', 'Slash', 12, false], ['typeless', 'Typeless Ranged', 10, true], ['other', 'Icy breath', 55, false],
    ]);
    // A "|" and a line break part two styles; the same one twice is one.
    expect(brief(read(['Typeless|Typeless Stab'], ['10']))).toEqual([['typeless', 'Typeless', null, true], ['typeless', 'Typeless Stab', null, true]]);
    expect(brief(read(['Ranged <br/> Typeless'], ['14 (Ranged)', '8 (Stomp)']))).toEqual([['ranged', 'Ranged', 14, false], ['typeless', 'Typeless', null, true]]);
  });

  it('reads dragonfire, icy breath and the words no prayer is said to block', () => {
    expect(brief(read(['Stab', 'Dragonfire'], ['25 (Melee)', '65 (Dragonfire)']))).toEqual([['melee', 'Stab', 25, false], ['dragonfire', 'Dragonfire', 65, false]]);
    expect(read(['Crush', 'Bleed', 'Magic (Bleed)', 'Curse', 'Poison', 'All', 'Various', 'Area of effect'], ['3']).map((attack) => attack.kind))
      .toEqual(['melee', 'other', 'other', 'other', 'other', 'other', 'other', 'other']);
  });

  it('cleans footnotes and guesses out of a label', () => {
    expect(brief(read(['Slash \u007f\'"`UNIQ--ref-000000E4-QINU`"\'\u007f'], ['15 (melee) 33 (special attack)']))).toEqual([['melee', 'Slash', 15, false]]);
    expect(brief(read(['\'"`UNIQ--ref-00000074-QINU`"\' Magic'], ['21']))).toEqual([['magic', 'Magic', 21, false]]);
    expect(brief(read(['Melee (Crush?)'], ['28']))).toEqual([['melee', 'Melee', 28, false]]);
    expect(read(['Typeless Magic'], ['148&thinsp;\u007f\'"`UNIQ--ref-0000007B-QINU`"\'\u007f'])[0].max).toBe(148);
  });

  it('says a monster that does not attack has no attack, and one without the field nothing', () => {
    for (const none of [['None'], ['N/A'], ['n/a'], ['Does not attack']]) expect(read(none, ['0 (Does not attack)'])).toEqual([]);
    expect(attacksOf({ page_name: 'Test monster' })).toBeNull();
    expect(read(null)).toBeNull();
    expect(read([''])).toBeNull();
    expect(attacksOf(null)).toBeNull();
  });
});

describe('the attacks of the monster rows', () => {
  it('every row of the fixture reads, and rows of the attack bucket carry what they attack with', () => {
    const { rows } = normaliseMonsterRows(rawMonsterRows());
    expect(rows.every((each) => Object.hasOwn(each, 'attacks'))).toBe(true);
    const kraken = rows.find((each) => each.sub === 'Kraken#Kraken');
    expect(kraken.attacks).toEqual([{ kind: 'magic', label: 'Magic', max: 28, through: true }]);
    // Saved for the prayer rulings with the attack fields, which the cutter joined in by page_name_sub.
    expect(rows.filter((each) => each.attacks !== null).length).toBeGreaterThan(250);
  });

  it('isCurrentMonsters() tells a copy cached before the attacks were read', () => {
    const value = normaliseMonsterRows(rawMonsterRows());
    expect(isCurrentMonsters(value)).toBe(true);
    // As a build before them cached it: no row has the field.
    expect(isCurrentMonsters({ ...value, rows: value.rows.map(({ attacks: _attacks, ...rest }) => rest) })).toBe(false);
    expect(isCurrentMonsters({ rows: [] })).toBe(true);
    for (const other of [null, undefined, {}, { rows: 'rows' }, { rows: [null] }]) expect(isCurrentMonsters(other)).toBe(false);
  });
});
