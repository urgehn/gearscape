// The loader of the monsters dataset: the infobox_monster bucket in one request with the
// monsters' attributes and attacks, and the way round a wiki that will not deliver those fields:
// the same request without them, and the attributes from the DPS calculator's monsters.json instead.
import { describe, expect, it } from 'vitest';
import { bucketUrl } from '../../../src/main/wiki/api.js';
import { DEFAULT_LIMITS, MONSTERS_URLS, loadMonsters } from '../../../src/main/wiki/monsters.js';
import { normaliseMonsterRows } from '../../../src/shared/bosses/monsters.js';
import { rawMonsterRows } from '../../shared/setup/data.js';
import { fakeWiki } from './fakeWiki.js';

const FIELDS = "'page_name','page_name_sub','name','slayer_category','slayer_level','slayer_experience','assigned_by','default_version','id','combat_level'";
const ATTACKS = "'attack_style','max_hit'";
// Amendment 3.5 with the attack fields of the prayer rulings (P1), then the same request without
// the attack fields, without the attribute, and without both.
const WITH_ALL = bucketUrl(`bucket('infobox_monster').select(${FIELDS},${ATTACKS},'attribute').limit(5000).run()`);
const WITH_ATTRIBUTE = bucketUrl(`bucket('infobox_monster').select(${FIELDS},'attribute').limit(5000).run()`);
const WITH_ATTACKS = bucketUrl(`bucket('infobox_monster').select(${FIELDS},${ATTACKS}).limit(5000).run()`);
const WITHOUT_BOTH = bucketUrl(`bucket('infobox_monster').select(${FIELDS}).limit(5000).run()`);
const [CDN, MIRROR] = MONSTERS_URLS;

// The fixture: 281 rows with 32 Slayer categories. 74 rows are those of 22 chosen monster pages
// and 227 carry one of the 21 Slayer categories of stage 3a, 20 of them both (74 + 227 - 20).
// The categories are the 11 of the chosen pages, the 18 of the 21 that are not among those, and
// three more that rows of the 21 carry (Black Demons, Ghosts, Vampyres).
const SMALL = { ...DEFAULT_LIMITS, minRows: 281, minCategories: 32, minCalcMonsters: 3 };

// A few monsters in the shape of the calculator's file.
const CALCULATOR = [
  { id: 8058, name: 'Vorkath', version: 'Dragon Slayer II', attributes: ['dragon', 'undead'] },
  { id: 8059, name: 'Vorkath', version: 'Post-quest', attributes: ['dragon', 'undead', 'fiery'] },
  { id: 2042, name: 'Zulrah', version: 'Serpentine', attributes: [] },
  { id: 415, name: 'Abyssal demon', version: 'Standard', attributes: ['demon'] },
];

const withoutAttribute = () => rawMonsterRows().map(({ attribute, ...row }) => row);
const wikiWith = (options = {}) => fakeWiki({ buckets: { infobox_monster: rawMonsterRows() }, ...options });
const vorkath = (value) => value.rows.filter((row) => row.page === 'Vorkath').map((row) => [row.sub, row.attributes]);
const attributesOf = (value, sub) => value.rows.find((row) => row.sub === sub).attributes;

async function failure(promise) {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error('expected the load to fail');
}

describe('monsters', () => {
  it('reads attributes from the bucket', async () => {
    const wiki = wikiWith();

    const value = await loadMonsters(wiki.http, { previous: null }, SMALL);

    expect(wiki.urls).toEqual([WITH_ALL]);
    expect(value.attributesFrom).toBe('bucket');
    expect(vorkath(value)).toEqual([
      ['Vorkath#Dragon Slayer II', ['dragon', 'undead', 'fiery']],
      ['Vorkath#Post-quest', ['dragon', 'undead', 'fiery']],
    ]);
    expect(value).toEqual({ ...normaliseMonsterRows(rawMonsterRows()), attributesFrom: 'bucket' });
    // 289 rows, 35 categories: those of stage 3a (281 and 32) and the 8 rows of the six Wilderness
    // bosses, which add Bears (Callisto), Black Dragons (the King Black Dragon) and Skeletons
    // (Vet'ion, Calvar'ion).
    expect(value.rows).toHaveLength(289);
    expect(value.categories).toHaveLength(35);
    // A row the bucket delivers without the field is a monster without attributes.
    expect(attributesOf(value, 'Kraken#Whirlpool')).toEqual([]);
    expect(value.rows.find((row) => row.sub === 'Kraken#Kraken').attacks).toEqual([{ kind: 'magic', label: 'Magic', max: 28, through: true }]);
  });

  it('reads the rest when the bucket refuses the attack fields, and says nothing of attacks', async () => {
    const wiki = wikiWith({ refuse: ['max_hit'] });

    const value = await loadMonsters(wiki.http, { previous: null }, SMALL);

    expect(wiki.urls).toEqual([WITH_ALL, WITH_ATTRIBUTE]);
    expect(value.attributesFrom).toBe('bucket');
    expect(value.rows).toHaveLength(289);
    expect(value.rows.every((row) => row.attacks === null)).toBe(true);
    expect(value.rows.map(({ attacks, ...row }) => row)).toEqual(normaliseMonsterRows(rawMonsterRows()).rows.map(({ attacks, ...row }) => row));
  });

  it('falls back to the calculator file when the bucket refuses the field', async () => {
    const wiki = wikiWith({ refuse: ['attribute'], others: { [CDN]: CALCULATOR } });

    const value = await loadMonsters(wiki.http, { previous: null }, SMALL);

    expect(wiki.urls).toEqual([WITH_ALL, WITH_ATTRIBUTE, WITH_ATTACKS, CDN]);
    expect(value.attributesFrom).toBe('dpsCalc');
    expect(vorkath(value)).toEqual([
      ['Vorkath#Dragon Slayer II', ['dragon', 'undead']],
      ['Vorkath#Post-quest', ['dragon', 'undead', 'fiery']],
    ]);
    // By name alone where the calculator has no such version; unknown where it has no such monster.
    expect(attributesOf(value, 'Abyssal demon#Catacombs of Kourend')).toEqual(['demon']);
    expect(attributesOf(value, 'Zulrah#Tanzanite')).toEqual([]);
    expect(attributesOf(value, 'Kraken#Whirlpool')).toBeNull();
    // Everything else is the bucket's.
    expect(value.rows.map(({ attributes, ...row }) => row)).toEqual(normaliseMonsterRows(withoutAttribute()).rows.map(({ attributes, ...row }) => row));
    expect(value.categories).toHaveLength(35);
  });

  it('takes the calculator file from its mirror when the CDN fails', async () => {
    const wiki = wikiWith({ refuse: ['attribute'], others: { [CDN]: new Error('tools.runescape.wiki answered HTTP 503'), [MIRROR]: CALCULATOR } });

    const value = await loadMonsters(wiki.http, { previous: null }, SMALL);

    expect(wiki.urls).toEqual([WITH_ALL, WITH_ATTRIBUTE, WITH_ATTACKS, CDN, MIRROR]);
    expect(value.attributesFrom).toBe('dpsCalc');
    expect(attributesOf(value, 'Vorkath#Post-quest')).toEqual(['dragon', 'undead', 'fiery']);
  });

  it('keeps attributes null when the calculator file fails too', async () => {
    const down = { [CDN]: new Error('Could not reach tools.runescape.wiki'), [MIRROR]: new Error('Could not reach raw.githubusercontent.com') };
    // A file with too few monsters is as good as none.
    const short = { [CDN]: CALCULATOR.slice(0, 2), [MIRROR]: { monsters: CALCULATOR } };

    for (const others of [down, short]) {
      const wiki = wikiWith({ refuse: ['attribute'], others });
      const value = await loadMonsters(wiki.http, { previous: null }, SMALL);

      expect(wiki.urls).toEqual([WITH_ALL, WITH_ATTRIBUTE, WITH_ATTACKS, CDN, MIRROR]);
      expect(value.attributesFrom).toBeNull();
      expect(value.rows).toHaveLength(289);
      expect(value.rows.every((row) => row.attributes === null)).toBe(true);
      expect(value.categories).toHaveLength(35);
    }
  });

  // The bucket leaves an empty field out of a row, so an answer in which no row carries the
  // field says nothing about attributes at all.
  it('asks the calculator file when the bucket takes the field but no row carries it', async () => {
    const wiki = fakeWiki({ buckets: { infobox_monster: withoutAttribute() }, others: { [CDN]: CALCULATOR } });

    const value = await loadMonsters(wiki.http, { previous: null }, SMALL);

    expect(wiki.urls).toEqual([WITH_ALL, CDN]);
    expect(value.attributesFrom).toBe('dpsCalc');
    expect(attributesOf(value, 'Vorkath#Post-quest')).toEqual(['dragon', 'undead', 'fiery']);
    expect(attributesOf(value, 'Kraken#Whirlpool')).toBeNull();
  });

  it('does not try again without the field after any other failure', async () => {
    const unreachable = new Error('Could not reach oldschool.runescape.wiki');
    const asked = [];
    const http = {
      getJson: async (url) => {
        asked.push(url);
        throw unreachable;
      },
    };

    expect(await failure(loadMonsters(http, { previous: null }, SMALL))).toBe(unreachable);
    expect(asked).toEqual([WITH_ALL]);

    // A bucket that refuses the request without the fields as well is a failed load.
    const broken = fakeWiki();
    expect((await failure(loadMonsters(broken.http, { previous: null }, SMALL))).message).toBe('oldschool.runescape.wiki refused the bucket query');
    expect(broken.urls).toEqual([WITH_ALL, WITH_ATTRIBUTE, WITH_ATTACKS, WITHOUT_BOTH]);
  });

  it('fails with too few rows or too few categories', async () => {
    const fewRows = await failure(loadMonsters(wikiWith().http, { previous: null }, { ...SMALL, minRows: 290 }));
    expect(fewRows.message).toBe('oldschool.runescape.wiki sent 289 monster rows, expected at least 290');

    const fewCategories = await failure(loadMonsters(wikiWith().http, { previous: null }, { ...SMALL, minCategories: 36 }));
    expect(fewCategories.message).toBe('oldschool.runescape.wiki sent 35 Slayer categories, expected at least 36');
  });

  it('DEFAULT_LIMITS are the ones of §3.5, and the calculator file is asked for at its CDN first', () => {
    // At least 3,000 rows and 100 Slayer categories; the live calculator file has about 2,900 monsters.
    expect(DEFAULT_LIMITS).toEqual({ pageSize: 5000, minRows: 3000, minCategories: 100, minCalcMonsters: 1000 });
    expect(MONSTERS_URLS).toEqual([
      'https://tools.runescape.wiki/osrs-dps/cdn/json/monsters.json',
      'https://raw.githubusercontent.com/weirdgloop/osrs-dps-calc/main/cdn/json/monsters.json',
    ]);
  });
});
