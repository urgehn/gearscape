// Item index: turns the rows of equipment.json into lookups by id and by family.
// A family is every row that shares a name. The charged, uncharged and degraded
// versions of an item are separate ids with the same name and different stats.

const STYLES = ['stab', 'slash', 'crush', 'magic', 'ranged'];

// A stat the row does not carry adds nothing to its score.
const num = (value) => (typeof value === 'number' && Number.isFinite(value) ? value : 0);

// Orders the variants of ONE item: charged above uncharged, repaired above
// broken. It is not a measure of how good an item is and must not be used to
// compare different items. The weights only make sure every stat counts, so a
// variant with more of anything scores higher.
export function statScore(row) {
  const offensive = row?.offensive ?? {};
  const bonuses = row?.bonuses ?? {};
  const defensive = row?.defensive ?? {};
  const attack = Math.max(...STYLES.map((style) => num(offensive[style])));
  const defence = STYLES.reduce((sum, style) => sum + num(defensive[style]), 0);
  return (
    attack
    + num(bonuses.str)
    + num(bonuses.ranged_str)
    + 10 * num(bonuses.magic_str)
    + num(bonuses.prayer)
    + defence / 10
  );
}

// The alias file has a few aliases of aliases. Following is capped so a loop
// in bad data cannot hang the app.
const MAX_ALIAS_HOPS = 8;

// equipment: rows of equipment.json. aliases: { [variantId]: baseId }, or null.
export function buildItemIndex(equipment, aliases) {
  const byId = new Map();
  const families = new Map();

  for (const row of Array.isArray(equipment) ? equipment : []) {
    if (!row || !Number.isInteger(row.id) || typeof row.name !== 'string' || row.name.trim() === '') continue;
    if (byId.has(row.id)) continue;
    byId.set(row.id, row);

    const key = row.name.toLowerCase();
    let family = families.get(key);
    if (!family) {
      family = { key, name: row.name, slot: row.slot, rows: [], best: row };
      families.set(key, family);
    }
    family.rows.push(row);
  }

  for (const family of families.values()) {
    family.rows.sort((a, b) => a.id - b.id);
    // Rows are in id order and only a strictly higher score replaces the
    // current best, so equal scores leave the lowest id as best.
    family.best = family.rows.reduce((best, row) => (statScore(row) > statScore(best) ? row : best));
    family.name = family.best.name;
    family.slot = family.best.slot;
  }

  const aliasOf = new Map();
  for (const [key, base] of Object.entries(aliases ?? {})) {
    if (/^\d+$/.test(key) && Number.isInteger(base)) aliasOf.set(Number(key), base);
  }

  function baseId(id) {
    let current = id;
    for (let hop = 0; hop < MAX_ALIAS_HOPS && aliasOf.has(current); hop += 1) {
      current = aliasOf.get(current);
    }
    return current;
  }

  // An alias that points at an id with no row falls back to the id's own row.
  function familyOf(id) {
    const row = byId.get(baseId(id)) ?? byId.get(id);
    return row ? families.get(row.name.toLowerCase()) : null;
  }

  return { byId, families, familyOf };
}
