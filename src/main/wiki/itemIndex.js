// Loader of the item-index dataset (amendment 3.3): every row of the wiki's infobox_item
// bucket, normalised. The bucket cannot be asked for single items, so it is paged whole:
// four requests of 5,000 rows today.

import { normaliseItemRows } from '../../shared/items/wikiIndex.js';
import { WIKI_HOST, WikiError, bucketAll, bucketSelect } from './api.js';

// The live bucket has 16,900 rows with 16,043 distinct numeric ids. Far fewer means a broken
// or cut-off answer, and the last good copy is worth more than that.
export const DEFAULT_LIMITS = Object.freeze({ pageSize: 5000, minRows: 15000, minIds: 15000 });

const SELECT = bucketSelect('infobox_item', [
  'page_name', 'page_name_sub', 'item_name', 'item_id', 'version_anchor', 'default_version', 'tradeable',
]);

// Three items every answer must hold under their names. An answer in which one of these ids
// names something else has ids that cannot be trusted.
const ANCHORS = [
  [4151, 'Abyssal whip'],
  [385, 'Shark'],
  [2434, 'Prayer potion(4)'],
];

// → { rows: [ItemRow], stats: { raw, noId, nonNumeric } }. The previous value is not needed:
// the bucket has no revision to compare.
export async function loadItemIndex(http, _context, limits = DEFAULT_LIMITS) {
  const value = normaliseItemRows(await bucketAll(http, SELECT, { pageSize: limits.pageSize }));
  const { rows } = value;

  if (rows.length < limits.minRows) throw new WikiError(`${WIKI_HOST} sent ${rows.length} item rows, expected at least ${limits.minRows}`);
  const ids = new Set(rows.flatMap((row) => row.ids)).size;
  if (ids < limits.minIds) throw new WikiError(`${WIKI_HOST} sent ${ids} item ids, expected at least ${limits.minIds}`);
  for (const [id, name] of ANCHORS) {
    if (!rows.some((row) => row.name === name && row.ids.includes(id))) {
      throw new WikiError(`${WIKI_HOST} sent item rows without ${name} as item ${id}`);
    }
  }
  return value;
}
