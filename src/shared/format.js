// Display formatting for numbers, GP amounts, data ages, kill times and days, and the slug a
// name is kept under. A value the app does not know is shown as a dash, never as 0.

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

// A length of time in its largest whole unit: "<1 min", "12 min", "3 h", "2 d".
export function formatDuration(ms) {
  if (!isKnownNumber(ms)) return UNKNOWN;
  // Also covers a negative length: a capture time slightly ahead of this machine's clock.
  if (ms < MINUTE_MS) return '<1 min';
  if (ms < HOUR_MS) return `${Math.floor(ms / MINUTE_MS)} min`;
  if (ms < DAY_MS) return `${Math.floor(ms / HOUR_MS)} h`;
  return `${Math.floor(ms / DAY_MS)} d`;
}

// `at` and `now` are epoch milliseconds. Without a usable `now` the system clock is read, so
// that a forgotten argument can never make old data look fresh.
export function formatAge(at, now) {
  if (!isKnownNumber(at) || at === 0) return 'never';
  return `${formatDuration((isKnownNumber(now) ? now : Date.now()) - at)} ago`;
}

const twoDigits = (n) => String(n).padStart(2, '0');

// A time in seconds as minutes and seconds, the way the game shows a kill time: "1:15", and
// "2:19.2" when the value has a fraction. Minutes are not turned into hours.
export function formatSeconds(seconds) {
  if (!isKnownNumber(seconds) || seconds < 0) return UNKNOWN;
  // Whole tenths, so that 59.96 becomes 1:00 and not 0:60.
  const tenths = Math.round(seconds * 10);
  const whole = Math.floor(tenths / 10);
  const fraction = tenths % 10;
  return `${Math.floor(whole / 60)}:${twoDigits(whole % 60)}${fraction ? `.${fraction}` : ''}`;
}

const SLUG_MAX = 80;

// A name as the key it is kept under (Getting there, D12): lower case, an accented letter as its
// letter, every run of characters that are no letter a to z or digit one '-', no '-' at either
// end, at most `max` characters. "Wilderness (Level 31-35), near Vet'ion" →
// "wilderness-level-31-35-near-vet-ion". '' for a text without a letter or a digit, and for
// anything that is no text.
export function slugOf(text, max = SLUG_MAX) {
  if (typeof text !== 'string') return '';
  const slug = text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-');
  return slug.replace(/^-+/, '').slice(0, max).replace(/-+$/, '');
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// A day written YYYY-MM-DD as it is read: "12 Dec 2026". The text itself when it is no such day.
export function dayWords(day) {
  const [, year, month, date] = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day) ?? [];
  return MONTHS[Number(month) - 1] === undefined ? String(day) : `${Number(date)} ${MONTHS[Number(month) - 1]} ${year}`;
}

// The moment of an epoch-millisecond time on the clock of this computer: "12 Dec 2026, 14:05".
export function momentWords(ms) {
  const date = isKnownNumber(ms) ? new Date(ms) : null;
  if (date === null || Number.isNaN(date.getTime())) return UNKNOWN;
  return `${date.getDate()} ${MONTHS[date.getMonth()]} ${date.getFullYear()}, ${twoDigits(date.getHours())}:${twoDigits(date.getMinutes())}`;
}

// The UTC day of an epoch-millisecond time as YYYY-MM-DD.
export function formatDay(ms) {
  if (!isKnownNumber(ms)) return UNKNOWN;
  const date = new Date(ms);
  if (Number.isNaN(date.getTime())) return UNKNOWN; // beyond the range a Date can hold
  const year = String(date.getUTCFullYear()).padStart(4, '0');
  return `${year}-${twoDigits(date.getUTCMonth() + 1)}-${twoDigits(date.getUTCDate())}`;
}
