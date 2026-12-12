// The loader of the item-index dataset: pages through the infobox_item bucket, normalises the
// rows and refuses an answer that is too small, carries too few values or lacks three items every
// answer must hold. It runs against a fake wiki holding the fixture slice of the bucket.
import { describe, expect, it } from 'vitest';
import { WikiError, bucketUrl } from '../../../src/main/wiki/api.js';
import { DATASETS } from '../../../src/main/wiki/index.js';
import { DEFAULT_LIMITS, isCurrentItemIndex, loadItemIndex } from '../../../src/main/wiki/itemIndex.js';
import { buildWikiItemIndex, normaliseItemRows } from '../../../src/shared/items/wikiIndex.js';
import { rawItemRows } from '../../shared/setup/data.js';
import { fakeWiki } from './fakeWiki.js';

// The slice: 3607 raw rows (the 1867 of stage 2a, 97 for the gear pages and the extra names of
// stage 3a, 227 for the six Wilderness pages and the names of the death table of the Wilderness
// plan, 734 for the items the quests of the progress fixtures need, stage 3b part 1: 703 for
// those of task 2 and 31 for the 21 items of the six quests the milestones of task 6 add, 4 for
// the Abyssal Sire's page, the set alternative's task 1: Bloodbark gauntlets, Ash sanctifier and
// the charged and the inert Sailors' amulet, one id each, 1 for the names of its sets table,
// task 4: Tzhaar-ket-em, one id, 13 for the pages the classes of consumables name since the bank
// takes over the empty cells, one id each, and for stage 3b part 2 427 for the twenty-three skilling
// gear pages and the items of the skilling table and 189 for the groups of clothing and the teleport
// crystals, 12 for what the skills and the places pack and 5 crossbows, one id each); 64 of them have no numeric id, which
// leaves 3543 rows. They have 3549 ids:
// the two versions of the Keris partisan of amascut share one, the charged Pharaoh's sceptre carries
// two (26948, 26950), a wolf mask two and the Oldschool jumper six. Every one of the 3543 carries the
// wiki's value (the cutter gives a raw row the value of its first id that has one).
const SMALL = { ...DEFAULT_LIMITS, pageSize: 700, minRows: 3543, minIds: 3549, minValues: 3543 };
const SELECT = "bucket('infobox_item').select('page_name','page_name_sub','item_name','item_id','version_anchor','default_version','tradeable','value')";

const wikiWith = (rows = rawItemRows(), options = {}) => fakeWiki({ buckets: { infobox_item: rows }, ...options });
const hasId = (id) => (row) => (row.item_id ?? []).includes(String(id));

async function failure(promise) {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error('expected the load to fail');
}

describe('item-index', () => {
  it('pages until a short page and normalises', async () => {
    const wiki = wikiWith();

    const value = await loadItemIndex(wiki.http, { previous: null }, SMALL);

    // 3607 rows in pages of 700: five of 700, and 107.
    expect(wiki.urls).toEqual([
      bucketUrl(`${SELECT}.limit(700).run()`),
      bucketUrl(`${SELECT}.limit(700).offset(700).run()`),
      bucketUrl(`${SELECT}.limit(700).offset(1400).run()`),
      bucketUrl(`${SELECT}.limit(700).offset(2100).run()`),
      bucketUrl(`${SELECT}.limit(700).offset(2800).run()`),
      bucketUrl(`${SELECT}.limit(700).offset(3500).run()`),
    ]);
    expect(value).toEqual(normaliseItemRows(rawItemRows()));
    expect(value.stats).toEqual({ raw: 3607, noId: 64, nonNumeric: 64 });
    expect(value.rows).toHaveLength(3543);
    expect(value.rows.find((row) => row.ids.includes(2434))).toEqual({
      page: 'Prayer potion', sub: 'Prayer potion#(4)', name: 'Prayer potion(4)', ids: [2434], anchor: '4 dose', isDefault: true, tradeable: true, value: 190,
    });

    // The value is what the item index is built from.
    const index = buildWikiItemIndex({ itemRows: value.rows, equipment: null, aliases: null, mapping: null });
    expect(index.idsOfName('Abyssal whip')).toContain(4151);
  });

  it('asks once when the whole bucket fits a page, and ignores the previous value', async () => {
    const wiki = wikiWith();

    const value = await loadItemIndex(wiki.http, { previous: { rows: [], stats: {} } }, { ...SMALL, pageSize: 5000 });

    expect(wiki.urls).toEqual([bucketUrl(`${SELECT}.limit(5000).run()`)]);
    expect(value.rows).toHaveLength(3543);
  });

  it('fails without the anchors, with too few rows, on an error field', async () => {
    // Amendment 3.3: the ids 4151, 385 and 2434 are present with their names.
    for (const [id, name] of [[4151, 'Abyssal whip'], [385, 'Shark'], [2434, 'Prayer potion(4)']]) {
      const missing = await failure(loadItemIndex(wikiWith(rawItemRows().filter((row) => !hasId(id)(row))).http, { previous: null }, { ...SMALL, minRows: 1000, minIds: 1000, minValues: 1000 }));
      expect(missing.message).toBe(`oldschool.runescape.wiki sent item rows without ${name} as item ${id}`);
    }
    // The id is there, but under another name: the ids of the answer cannot be trusted.
    const renamed = rawItemRows().map((row) => (hasId(385)(row) ? { ...row, item_name: 'Raw shark' } : row));
    expect((await failure(loadItemIndex(wikiWith(renamed).http, { previous: null }, SMALL))).message).toBe(
      'oldschool.runescape.wiki sent item rows without Shark as item 385',
    );

    const fewRows = await failure(loadItemIndex(wikiWith().http, { previous: null }, { ...SMALL, minRows: 3544 }));
    expect(fewRows.message).toBe('oldschool.runescape.wiki sent 3543 item rows, expected at least 3544');
    const fewIds = await failure(loadItemIndex(wikiWith().http, { previous: null }, { ...SMALL, minIds: 3550 }));
    expect(fewIds.message).toBe('oldschool.runescape.wiki sent 3549 item ids, expected at least 3550');

    const refusing = fakeWiki();
    expect((await failure(loadItemIndex(refusing.http, { previous: null }, SMALL))).message).toBe('oldschool.runescape.wiki refused the bucket query');
    expect(refusing.urls).toHaveLength(1);
  });

  it('fails when a later page of the bucket fails, whatever the earlier pages held', async () => {
    const wiki = wikiWith();
    const http = {
      getJson: async (url) => {
        if (url.includes('offset(1400)')) throw new Error('oldschool.runescape.wiki did not answer within 20 s');
        return wiki.answer(url);
      },
    };

    expect((await failure(loadItemIndex(http, { previous: null }, SMALL))).message).toBe('oldschool.runescape.wiki did not answer within 20 s');
  });

  it('item index loader: asks for value', async () => {
    const wiki = wikiWith();

    const value = await loadItemIndex(wiki.http, { previous: null }, SMALL);

    // The field is the last of the select (W§7.3), and every request of the pages asks for it.
    for (const query of wiki.bucketQueries()) expect(query).toContain(".select('page_name','page_name_sub','item_name','item_id','version_anchor','default_version','tradeable','value')");
    // The rows carry the wiki's value as the bucket gave it; an untradeable item has one as well
    // (the Fire cape's 65,007, plan section 2.1).
    const byId = (id) => value.rows.find((row) => row.ids.includes(id));
    expect(byId(4151).value).toBe(120001);
    expect(byId(6570).value).toBe(65007);
    expect(value.rows.every((row) => Number.isFinite(row.value))).toBe(true);
  });

  it('item index loader: refuses an answer with fewer than 15,000 rows that carry a value', async () => {
    // One more than the slice holds.
    const short = await failure(loadItemIndex(wikiWith().http, { previous: null }, { ...SMALL, minValues: 3544 }));
    expect(short).toBeInstanceOf(WikiError);
    // An answer the wiki gave and that cannot be used: the registry keeps the last good copy and
    // waits an hour before it asks again.
    expect(short.kind).toBe('invalid');
    expect(short.message).toBe('oldschool.runescape.wiki sent 3543 item rows with a value, expected at least 3544');

    // An answer without the field, as a wiki that no longer had it would send: every row and id is
    // there, and no value. With the app's own limits it is refused at 15,000; here at the slice's.
    const bare = rawItemRows().map(({ value: _value, ...row }) => row);
    const none = await failure(loadItemIndex(wikiWith(bare).http, { previous: null }, SMALL));
    expect(none.message).toBe('oldschool.runescape.wiki sent 0 item rows with a value, expected at least 3543');
    // A value that is no number counts as none.
    const texts = rawItemRows().map((row, i) => (i < 100 && Object.hasOwn(row, 'value') ? { ...row, value: String(row.value) } : row));
    const counted = (await loadItemIndex(wikiWith(texts).http, { previous: null }, { ...SMALL, minValues: 0 })).rows.filter((row) => row.value !== null).length;
    expect((await failure(loadItemIndex(wikiWith(texts).http, { previous: null }, SMALL))).message).toBe(
      `oldschool.runescape.wiki sent ${counted} item rows with a value, expected at least 3543`,
    );
    expect(counted).toBeLessThan(3543);
  });

  it('item index: a cached copy without values is not current, one with values is', () => {
    const value = normaliseItemRows(rawItemRows());
    const bare = normaliseItemRows(rawItemRows().map(({ value: _value, ...row }) => row));

    // The definition of the dataset gives the test to the registry (D9).
    expect(DATASETS['item-index'].current).toBe(isCurrentItemIndex);
    expect(isCurrentItemIndex(value)).toBe(true);
    // A copy written by a build before this one: its rows have no field value.
    expect(isCurrentItemIndex({ rows: value.rows.map(({ value: _value, ...row }) => row), stats: value.stats })).toBe(false);
    expect(isCurrentItemIndex(bare)).toBe(false);
    expect(bare.rows.every((row) => row.value === null)).toBe(true);
    // One row with a number is enough, 0 among them: the loader holds the count.
    expect(isCurrentItemIndex({ rows: [{ ...bare.rows[0], value: 0 }, ...bare.rows.slice(1)] })).toBe(true);
    // Whatever is no copy of the dataset is not current.
    for (const other of [null, undefined, {}, { rows: [] }, { rows: 'rows' }, { rows: [null, { value: '5' }, { value: Number.NaN }] }]) {
      expect(isCurrentItemIndex(other), JSON.stringify(other) ?? 'undefined').toBe(false);
    }
  });

  it('DEFAULT_LIMITS are the ones of §3.3', () => {
    // Pages of 5,000 rows; at least 15,000 rows, 15,000 distinct numeric ids and 15,000 rows that
    // carry a value (W§7.3: 16,042 of the 16,043 ids carry one).
    expect(DEFAULT_LIMITS).toEqual({ pageSize: 5000, minRows: 15000, minIds: 15000, minValues: 15000 });
  });
});
