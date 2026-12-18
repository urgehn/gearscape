// B7.1 PvM Experience Profile — observed boss experience.
//
// A pure, offline, deterministic read-model. No I/O, no engine/IPC/renderer imports, and no
// Date: the model has no recency data, so it takes no time parameter and is deterministic by
// construction. It measures EXPOSURE — which boss encounters the account has kill counts for —
// and never the player's skill, enjoyment or preference.
//
// KC is three-valued: known (kc > 0), zero (a confirmed kc === 0), and unknown (kc === null).
// "Absent from the source" and "never synced" both collapse to null in the data (the Hiscores
// parse drops unranked rows), so they are not distinguishable and are both `unknown`. An unknown
// KC is never treated as a zero.

import { killCount } from '../bosses/readiness.js';

// Top N bosses surfaced as the most-experienced list.
const MOST_EXPERIENCED = 5;

const isNumber = (value) => typeof value === 'number' && Number.isFinite(value);

// KC weight: log1p dampens a heavily farmed boss so it contributes meaningfully to the profile
// without dominating it (the acceptance scenario Vardorvis 58 / Yama 108 / Zulrah 274). The
// choice is parameter-free by decision — the logarithm base is irrelevant to relative shares,
// so there is no base or knee to tune. Only a known positive KC carries weight; a confirmed
// zero and an unknown carry none.
export function weightOf(kc) {
  return isNumber(kc) && kc > 0 ? Math.log1p(kc) : 0;
}

// The three-valued KC state of one boss for one account. Reuses killCount (the higher of the
// Hiscores and RuneLite counts, or null when neither source has the boss).
export function kcStateOf(entry, account) {
  const kc = killCount(entry, account);
  if (isNumber(kc) && kc > 0) return { kc, state: 'known' };
  if (kc === 0) return { kc: 0, state: 'zero' };
  // null (absent from the source or never synced), and any corrupt non-zero non-positive value,
  // stay unknown — an unknown KC is never reported as a confirmed zero.
  return { kc: null, state: 'unknown' };
}

// Sort killed bosses by kill count descending, then by name ascending for a stable order.
const byKcThenName = (a, b) => b.kc - a.kc || String(a.name ?? a.key).localeCompare(String(b.name ?? b.key));

// Observed boss experience over the catalogue for one account.
// coverage = the share of the catalogue we have a KNOWN kc state for (killed + confirmed zero);
// unknown bosses are excluded from coverage, never counted as zero.
export function buildObserved({ entries = [], account } = {}) {
  const killed = [];
  let knownZero = 0;
  let unknown = 0;
  for (const entry of entries) {
    const { kc, state } = kcStateOf(entry, account);
    if (state === 'known') {
      killed.push({ key: entry.key, name: entry.name ?? entry.key, kc, weight: weightOf(kc) });
    } else if (state === 'zero') {
      knownZero += 1;
    } else {
      unknown += 1;
    }
  }
  killed.sort(byKcThenName);
  const catalogueTotal = entries.length;
  const totalWeight = killed.reduce((sum, boss) => sum + boss.weight, 0);
  const coverage = catalogueTotal > 0 ? (killed.length + knownZero) / catalogueTotal : 0;
  return {
    killed,
    mostExperienced: killed.slice(0, MOST_EXPERIENCED).map(({ key, name, kc }) => ({ key, name, kc })),
    breadth: { killed: killed.length, knownZero, unknown, catalogueTotal, coverage },
    totalWeight,
  };
}
