// Cuts the four wiki fixtures under test/fixtures/ from full downloads of the
// public datasets. The fixtures are committed; run this only to re-cut them
// after a game update:
//
//   node scripts/fixtures/cut-equipment-fixtures.mjs <equipment.json> <equipment_aliases.json> <mapping.json> <latest.json> [outDir]
//
// outDir defaults to test/fixtures. Rows are copied unchanged, one per line.

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

// Equipment rows to keep. Each group covers a case the item tests pin.
const EQUIPMENT_IDS = [
  4151, // Abyssal whip: one row, tradeable
  22325, 22486, // Scythe of Vitur, charged and uncharged: only the uncharged id has a price
  12926, 12924, // Toxic blowpipe, charged and empty
  20997, // Twisted bow: two-handed
  12006, 26484, // Abyssal tentacle and its (or) recolour: a cosmetic alias, neither tradeable
  4718, 4886, 4890, // Dharok's greataxe undamaged, 100 and 0: equal stats twice, then a broken alias
  11920, 23677, 25376, // Dragon pickaxe, (or), (or) (Trailblazer): an alias of an alias
  4587, // Dragon scimitar
  13576, // Dragon warhammer: target of an alias that has no row of its own
  23971, 23973, 27707, // Crystal helm active and inactive, and an inactive recolour aliased to the inactive one
  12931, 12929, // Serpentine helm, charged and uncharged
  11865, 25177, // Slayer helmet (i) and its Soul Wars variant
  12954, 24143, 20463, // Dragon defender normal, locked and broken: three ids, equal stats
  11832, // Bandos chestplate
  1127, 2615, // Rune platebody and its (g) trim: an alias with its own price
  11834, // Bandos tassets
  19553, // Amulet of torture
  12002, // Occult necklace: magic damage
  21295, 24224, // Infernal cape normal and locked
  7462, // Barrows gloves: not tradeable
  13239, // Primordial boots
  6737, // Berserker ring
  11212, 11227, // Dragon arrow unpoisoned and poisoned
];

// Alias sources that have no equipment row: 26710 points at the Dragon
// warhammer, 26722 points at an id that has no row either.
const ROWLESS_ALIAS_IDS = [26710, 26722];

// Items that are in the price data but are not equipment (385 is a Shark).
const OTHER_ITEM_IDS = [385];

const [equipmentFile, aliasesFile, mappingFile, latestFile, outDir = 'test/fixtures'] = process.argv.slice(2);
if (!latestFile) {
  console.error('usage: node scripts/fixtures/cut-equipment-fixtures.mjs <equipment.json> <equipment_aliases.json> <mapping.json> <latest.json> [outDir]');
  process.exit(1);
}

const readJson = async (file) => JSON.parse(await readFile(file, 'utf8'));
const oneRowPerLine = (rows) => `[\n${rows.map((row) => `  ${JSON.stringify(row)}`).join(',\n')}\n]\n`;
const oneEntryPerLine = (entries) => entries.map(([key, value]) => `    ${JSON.stringify(String(key))}: ${JSON.stringify(value)}`).join(',\n');

const [equipment, aliases, mapping, latest] = await Promise.all(
  [equipmentFile, aliasesFile, mappingFile, latestFile].map(readJson),
);

const equipmentById = new Map(equipment.map((row) => [row.id, row]));
const missing = EQUIPMENT_IDS.filter((id) => !equipmentById.has(id));
if (missing.length > 0) {
  throw new Error(`equipment.json no longer has ids ${missing.join(', ')}; update EQUIPMENT_IDS`);
}
const equipmentSlice = EQUIPMENT_IDS.map((id) => equipmentById.get(id));

// Every alias whose source is one of the chosen ids. Its target must be in the
// slice too, unless the full file has no row for it at all.
const aliasSlice = {};
for (const id of [...EQUIPMENT_IDS, ...ROWLESS_ALIAS_IDS].sort((a, b) => a - b)) {
  const target = aliases[id];
  if (target === undefined) continue;
  if (equipmentById.has(target) && !EQUIPMENT_IDS.includes(target)) {
    throw new Error(`alias ${id} points at ${target}, which is not in EQUIPMENT_IDS`);
  }
  aliasSlice[id] = target;
}

const priceIds = new Set([...EQUIPMENT_IDS, ...OTHER_ITEM_IDS]);
const mappingSlice = mapping.filter((row) => priceIds.has(row.id)).sort((a, b) => a.id - b.id);
const latestEntries = mappingSlice.filter((row) => latest.data[row.id]).map((row) => [row.id, latest.data[row.id]]);

await mkdir(outDir, { recursive: true });
await writeFile(path.join(outDir, 'equipment-slice.json'), oneRowPerLine(equipmentSlice));
await writeFile(path.join(outDir, 'equipment-aliases-slice.json'), `${JSON.stringify(aliasSlice, null, 2)}\n`);
await writeFile(path.join(outDir, 'mapping-slice.json'), oneRowPerLine(mappingSlice));
await writeFile(path.join(outDir, 'latest-slice.json'), `{\n  "data": {\n${oneEntryPerLine(latestEntries)}\n  }\n}\n`);

console.log(`equipment ${equipmentSlice.length}, aliases ${Object.keys(aliasSlice).length}, mapping ${mappingSlice.length}, latest ${latestEntries.length} → ${outDir}`);
