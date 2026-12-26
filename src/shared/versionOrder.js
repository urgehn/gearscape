// Which of two versions of GearScape is the newer one.

const partsOf = (version) => String(version).split('-')[0].split('.').map(Number);
const preOf = (version) => String(version).split('-').slice(1).join('-');

// The suffixes of two prereleases ("beta.2" against "beta.10"), dot by dot: numbers as numbers, the rest as text.
function comparePre(a, b) {
  const [left, right] = [a.split('.'), b.split('.')];
  for (let i = 0; i < Math.max(left.length, right.length); i += 1) {
    if (left[i] === undefined) return -1;
    if (right[i] === undefined) return 1;
    const numbers = /^\d+$/.test(left[i]) && /^\d+$/.test(right[i]);
    const order = numbers ? Number(left[i]) - Number(right[i]) : left[i].localeCompare(right[i]);
    if (order !== 0) return order;
  }
  return 0;
}

// → below 0, 0 or above 0, as two versions "a.b.c" or "a.b.c-beta.1" stand to each other. A prerelease
// stands below the release it leads to.
export function compareVersions(a, b) {
  const [left, right] = [partsOf(a), partsOf(b)];
  const core = left[0] - right[0] || left[1] - right[1] || left[2] - right[2];
  if (core) return core;
  const [preLeft, preRight] = [preOf(a), preOf(b)];
  if (preLeft === preRight) return 0;
  if (preLeft === '') return 1;
  if (preRight === '') return -1;
  return comparePre(preLeft, preRight);
}
