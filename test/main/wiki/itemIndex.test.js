// The loader of the item-index dataset: pages through the infobox_item bucket, normalises the
// rows and refuses an answer that is too small or lacks three items every answer must hold.
// It runs against a fake wiki holding the fixture slice of the bucket.
import { describe, expect, it } from 'vitest';
import { bucketUrl } from '../../../src/main/wiki/api.js';
import { DEFAULT_LIMITS, loadItemIndex } from '../../../src/main/wiki/itemIndex.js';
import { buildWikiItemIndex, normaliseItemRows } from '../../../src/shared/items/wikiIndex.js';
import { rawItemRows } from '../../shared/setup/data.js';
import { fakeWiki } from './fakeWiki.js';

// The slice: 1790 raw rows; 46 of them have no numeric id, which leaves 1744 rows with 1743 ids.
const SMALL = { ...DEFAULT_LIMITS, pageSize: 700, minRows: 1744, minIds: 1743 };
const SELECT = "bucket('infobox_item').select('page_name','page_name_sub','item_name','item_id','version_anchor','default_version','tradeable')";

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

    // 1790 rows in pages of 700: 700 + 700 + 390.
    expect(wiki.urls).toEqual([
      bucketUrl(`${SELECT}.limit(700).run()`),
      bucketUrl(`${SELECT}.limit(700).offset(700).run()`),
      bucketUrl(`${SELECT}.limit(700).offset(1400).run()`),
    ]);
    expect(value).toEqual(normaliseItemRows(rawItemRows()));
    expect(value.stats).toEqual({ raw: 1790, noId: 46, nonNumeric: 46 });
    expect(value.rows).toHaveLength(1744);
    expect(value.rows.find((row) => row.ids.includes(2434))).toEqual({
      page: 'Prayer potion', sub: 'Prayer potion#(4)', name: 'Prayer potion(4)', ids: [2434], anchor: '4 dose', isDefault: true, tradeable: true,
    });

    // The value is what the item index is built from.
    const index = buildWikiItemIndex({ itemRows: value.rows, equipment: null, aliases: null, mapping: null });
    expect(index.idsOfName('Abyssal whip')).toContain(4151);
  });

  it('asks once when the whole bucket fits a page, and ignores the previous value', async () => {
    const wiki = wikiWith();

    const value = await loadItemIndex(wiki.http, { previous: { rows: [], stats: {} } }, { ...SMALL, pageSize: 5000 });

    expect(wiki.urls).toEqual([bucketUrl(`${SELECT}.limit(5000).run()`)]);
    expect(value.rows).toHaveLength(1744);
  });

  it('fails without the anchors, with too few rows, on an error field', async () => {
    // Amendment 3.3: the ids 4151, 385 and 2434 are present with their names.
    for (const [id, name] of [[4151, 'Abyssal whip'], [385, 'Shark'], [2434, 'Prayer potion(4)']]) {
      const missing = await failure(loadItemIndex(wikiWith(rawItemRows().filter((row) => !hasId(id)(row))).http, { previous: null }, { ...SMALL, minRows: 1000, minIds: 1000 }));
      expect(missing.message).toBe(`oldschool.runescape.wiki sent item rows without ${name} as item ${id}`);
    }
    // The id is there, but under another name: the ids of the answer cannot be trusted.
    const renamed = rawItemRows().map((row) => (hasId(385)(row) ? { ...row, item_name: 'Raw shark' } : row));
    expect((await failure(loadItemIndex(wikiWith(renamed).http, { previous: null }, SMALL))).message).toBe(
      'oldschool.runescape.wiki sent item rows without Shark as item 385',
    );

    const fewRows = await failure(loadItemIndex(wikiWith().http, { previous: null }, { ...SMALL, minRows: 1745 }));
    expect(fewRows.message).toBe('oldschool.runescape.wiki sent 1744 item rows, expected at least 1745');
    const fewIds = await failure(loadItemIndex(wikiWith().http, { previous: null }, { ...SMALL, minIds: 1744 }));
    expect(fewIds.message).toBe('oldschool.runescape.wiki sent 1743 item ids, expected at least 1744');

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

  it('DEFAULT_LIMITS are the ones of §3.3', () => {
    // Pages of 5,000 rows; at least 15,000 rows and 15,000 distinct numeric ids.
    expect(DEFAULT_LIMITS).toEqual({ pageSize: 5000, minRows: 15000, minIds: 15000 });
  });
});
