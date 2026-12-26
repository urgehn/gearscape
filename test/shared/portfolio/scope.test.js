import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { blindFamily, blindTo, isSpent } from '../../../src/shared/portfolio/scope.js';

const EQUIPMENT = JSON.parse(readFileSync(new URL('../../fixtures/setup/equipment.json', import.meta.url), 'utf8'));
// The row of the equipment data by its name, and by its version where it has more than one.
const row = (name, version) => {
  const found = EQUIPMENT.find((each) => each.name === name && (version === undefined || each.version === version));
  if (found === undefined) throw new Error(`no row for ${name}`);
  return found;
};

describe('isSpent', () => {
  it.each(['Rune arrow', 'Dragon bolts', 'Dragon javelin', 'Atlatl dart', 'Bolt rack', 'Dragon dart', 'Dragon knife', 'Dragon thrownaxe', 'Black chinchompa', 'Red chinchompa'])(
    'takes %s: it goes as it is used',
    (name) => expect(isSpent(row(name))).toBe(true),
  );

  it.each(['Toxic blowpipe', 'Rosewood blowpipe', 'Tonalztics of Ralos', 'Eclipse atlatl', 'Abyssal whip', 'Bow of Faerdhinen'])(
    'does not take %s, which stays',
    (name) => expect(isSpent(row(name))).toBe(false),
  );

  it.each(['Holy blessing', 'Ancient blessing', "Rada's blessing 4"])('does not take %s: it is worn in the ammunition slot and fired by nothing', (name) => {
    expect(isSpent(row(name))).toBe(false);
  });
});

const NAMES = { skilling: new Set(['dragon pickaxe', 'crystal harpoon', '3rd age pickaxe']) };

describe('blindTo', () => {
  const blind = (name, version) => blindTo(row(name, version), NAMES);

  it.each(["Craw's bow", 'Webweaver bow', "Viggora's chainmace", 'Ursine chainmace', "Thammaron's sceptre", "Thammaron's sceptre (a)", 'Accursed sceptre', 'Accursed sceptre (a)', 'Bracelet of ethereum'])(
    'knows by itself that %s is made for the Wilderness, charged or not',
    (name) => expect(['Charged', 'Uncharged'].map((version) => blind(name, version))).toEqual(['wilderness', 'wilderness']),
  );

  it('knows them by the names the Grand Exchange gives them too', () => {
    const called = (name) => blindTo({ ...row('Webweaver bow', 'Uncharged'), name }, NAMES);
    for (const name of ["Craw's bow (u)", "Viggora's chainmace (u)", "Thammaron's sceptre (au)", 'Accursed sceptre (au)', 'Bracelet of ethereum (uncharged)', 'Amulet of avarice']) expect(called(name), name).toBe('wilderness');
  });

  it('does not take what the bosses of the Wilderness drop for it: that is good anywhere', () => {
    for (const name of ['Voidwaker', 'Tyrannical ring (i)', 'Ring of the gods (i)']) expect(blind(name), name).toBeNull();
  });

  it('knows the tools of the skills by the names it is given', () => {
    expect(blind('Crystal harpoon', 'Active')).toBe('skilling');
    expect(blind('3rd Age pickaxe')).toBe('skilling');
  });

  it('knows what is collected by its name, however it is written', () => {
    expect(blind('3rd Age bow')).toBe('collectible');
    expect(blind("Gilded d'hide vambraces")).toBe('collectible');
    expect(blindTo({ ...row('3rd Age bow'), name: '3rd age bow' }, NAMES)).toBe('collectible');
  });

  it('knows gear without a combat stat', () => {
    expect(blind('Graceful hood')).toBe('plain');
    expect(blind('Ring of wealth', '(5)')).toBe('plain');
  });

  it('has nothing to say against gear that is fought in', () => {
    for (const name of ['Abyssal whip', 'Dragon warhammer', 'Toxic blowpipe', 'Holy blessing', 'Rune arrow']) expect(blind(name), name).toBeNull();
  });
});

describe('blindFamily', () => {
  const family = (...names) => blindFamily(names.map((each) => row(...each)), NAMES);

  it('calls gear plain only when no version of it has a combat stat', () => {
    expect(family(['Ring of wealth', '(5)'], ['Ring of wealth', '(1)'])).toBe('plain');
    // Empty and broken versions have no stats. The gear they belong to is fought in.
    expect(blindTo(row("Dharok's helm", '0'), NAMES)).toBe('plain');
    expect(family(["Dharok's helm", '0'], ["Dharok's helm", '100'])).toBeNull();
    expect(family(['Bow of Faerdhinen', 'Charged'], ['Bow of Faerdhinen', 'Inactive'])).toBeNull();
  });

  it('takes any other reason from any one version', () => {
    expect(family(['Crystal harpoon', 'Inactive'], ['Crystal harpoon', 'Active'])).toBe('skilling');
    expect(blindFamily([row('Abyssal whip'), row("Craw's bow", 'Uncharged')], NAMES)).toBe('wilderness');
    expect(blindFamily([row('Graceful hood'), row('3rd Age bow')], NAMES)).toBe('collectible');
  });

  it('says nothing of gear without a row', () => {
    expect(blindFamily([], NAMES)).toBeNull();
  });
});
