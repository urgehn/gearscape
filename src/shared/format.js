// Display formatting for numbers, GP amounts and data ages.
// A value the app does not know is shown as a dash, never as 0.

const UNKNOWN = '\u2014'; // em dash

// Smallest first. formatGp moves up this list when rounding reaches 1000 of a unit.
const GP_UNITS = [
  { size: 1e3, suffix: 'K' },
  { size: 1e6, suffix: 'M' },
  { size: 1e9, suffix: 'B' },
];

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

function isKnownNumber(n) {
  return typeof n === 'number' && Number.isFinite(n);
}

function minusFor(n, rounded) {
  return n < 0 && rounded !== 0 ? '-' : '';
}

function groupThousands(digits) {
  return digits.replace(/\B(?=(\d{3})+$)/g, ',');
}

export function formatNumber(n) {
  if (!isKnownNumber(n)) return UNKNOWN;
  const whole = Math.round(Math.abs(n));
  return minusFor(n, whole) + groupThousands(String(whole));
}

// Three significant digits with trailing zeros dropped: 12.4K, 1.25M, 123M, 2.1B.
export function formatGp(n) {
  if (!isKnownNumber(n)) return UNKNOWN;
  const whole = Math.round(Math.abs(n));
  const sign = minusFor(n, whole);
  if (whole < 1000) return sign + whole;

  let index = GP_UNITS.length - 1;
  while (index > 0 && whole < GP_UNITS[index].size) index -= 1;

  let scaled = scaleTo(whole, GP_UNITS[index].size);
  if (scaled >= 1000 && index < GP_UNITS.length - 1) {
    // 999,500 rounds to 1000K, which reads better as 1M.
    index += 1;
    scaled = scaleTo(whole, GP_UNITS[index].size);
  }
  return sign + scaled + GP_UNITS[index].suffix;
}

// whole / size rounded to three significant digits. The division is done on whole numbers
// (1,005,000 / 10,000 = 100.5) because 1.005 itself cannot be rounded reliably in binary.
function scaleTo(whole, size) {
  const ratio = whole / size;
  const decimals = ratio < 10 ? 2 : ratio < 100 ? 1 : 0;
  const factor = 10 ** decimals;
  return Math.round(whole / (size / factor)) / factor;
}

// `at` and `now` are epoch milliseconds. Without a usable `now` the system clock is read, so
// that a forgotten argument can never make old data look fresh.
export function formatAge(at, now) {
  if (!isKnownNumber(at) || at === 0) return 'never';
  const age = (isKnownNumber(now) ? now : Date.now()) - at;
  // Also covers a capture time slightly ahead of this machine's clock.
  if (age < MINUTE_MS) return '<1 min ago';
  if (age < HOUR_MS) return `${Math.floor(age / MINUTE_MS)} min ago`;
  if (age < DAY_MS) return `${Math.floor(age / HOUR_MS)} h ago`;
  return `${Math.floor(age / DAY_MS)} d ago`;
}
