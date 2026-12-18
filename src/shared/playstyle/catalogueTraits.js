// Catalogue-to-trait adapter over boss-mechanics.json. Pure and deterministic. Manual traits.js
// stays authoritative; the catalogue only fills where manual is silent. NOT wired into scoring:
// traitsOf()/recommend.js are unchanged and nothing in production calls this module yet.
import mechanics from '../data/boss-mechanics.json';
import { BOSS_TRAITS, traitsOf, TRAIT_OVERRIDES } from './traits.js';

const DEFAULT_INDEX = new Map(mechanics.rows.map((r) => [r.key, r]));
const indexCache = new WeakMap();

function indexOf(catalogue) {
  if (catalogue === mechanics) return DEFAULT_INDEX;
  let idx = indexCache.get(catalogue);
  if (!idx) {
    idx = new Map((catalogue.rows ?? []).map((r) => [r.key, r]));
    indexCache.set(catalogue, idx);
  }
  return idx;
}

// 'manual' | 'derived' | 'reviewed' | 'estimate' | 'unknown'
export function provenanceOf(key, field, catalogue = mechanics) {
  if (Object.hasOwn(BOSS_TRAITS[key] ?? {}, field)) return 'manual';
  const row = indexOf(catalogue).get(key);
  if (!row || !Object.hasOwn(row, field)) return 'unknown';
  if (!(catalogue.estimate ?? []).includes(field)) return 'derived';
  if (Array.isArray(row.reviewed) && row.reviewed.includes(field)) return 'reviewed';
  return 'estimate';
}

// Catalogue values permitted for exposure/ranking: social, length, rewardGp, and a reviewed rewardExtra.
export function catalogueTraitsOf(key, catalogue = mechanics) {
  const row = indexOf(catalogue).get(key);
  if (!row) return {};
  const out = {};
  for (const field of ['social', 'length', 'rewardGp']) {
    if (Object.hasOwn(row, field)) out[field] = row[field];
  }
  if (provenanceOf(key, 'rewardExtra', catalogue) === 'reviewed') out.rewardExtra = [...row.rewardExtra];
  return out;
}

// Manual wins per field; catalogue fills only where manual is absent.
export function combinedTraits(key, catalogue = mechanics) {
  return { ...catalogueTraitsOf(key, catalogue), ...traitsOf(key) };
}

export function isRankable(key, field, catalogue = mechanics) {
  return Object.hasOwn(combinedTraits(key, catalogue), field);
}

export function findTraitConflicts(manual = BOSS_TRAITS, rows = mechanics.rows, overrides = TRAIT_OVERRIDES) {
  const byKey = new Map(rows.map((r) => [r.key, r]));
  const axes = ['style', 'social', 'length'];
  const undocumented = [];
  const stale = [];
  const mismatched = [];
  const active = (key, axis) => {
    const row = byKey.get(key);
    return Boolean(manual[key] && row && Object.hasOwn(manual[key], axis) && Object.hasOwn(row, axis) && manual[key][axis] !== row[axis]);
  };
  // A manual key with no catalogue row is intentionally not audited here (nothing to disagree with);
  // orphaned OVERRIDES are caught by the override pass below.
  for (const key of Object.keys(manual)) {
    for (const axis of axes) {
      if (active(key, axis) && !overrides[key]?.[axis]) {
        undocumented.push({ key, axis, manual: manual[key][axis], catalogue: byKey.get(key)[axis] });
      }
    }
  }
  for (const key of Object.keys(overrides)) {
    for (const axis of Object.keys(overrides[key] ?? {})) {
      const entry = overrides[key][axis];
      if (!active(key, axis)) {
        stale.push({ key, axis });
      } else if (
        entry.manual !== manual[key][axis] ||
        entry.catalogue !== byKey.get(key)[axis] ||
        !(typeof entry.reason === 'string' && entry.reason.trim() !== '')
      ) {
        mismatched.push({ key, axis });
      }
    }
  }
  return { undocumented, stale, mismatched };
}
