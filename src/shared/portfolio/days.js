// Calendar days, written YYYY-MM-DD, on the clock of this computer. Written so, they sort as text. On which days gear
// was seen in use is kept by the day alone, never with a time (use.js). The book (book.js) has times beside its days:
// when a record was typed, and when an offer was seen.

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;
const DAY_MS = 24 * 60 * 60 * 1000;

const twoDigits = (n) => String(n).padStart(2, '0');
const written = (year, month, date) => `${String(year).padStart(4, '0')}-${twoDigits(month)}-${twoDigits(date)}`;

// → [year, month (1 to 12), date] of a day that exists, else null.
function partsOf(day) {
  const found = typeof day === 'string' ? DAY.exec(day) : null;
  if (found === null) return null;
  const [year, month, date] = found.slice(1).map(Number);
  const time = new Date(Date.UTC(year, month - 1, date));
  return time.getUTCMonth() === month - 1 && time.getUTCDate() === date ? [year, month, date] : null;
}

export const isDay = (value) => partsOf(value) !== null;

// ms → the day it falls on here, or null for what is no time.
export function dayOf(ms) {
  if (!Number.isFinite(ms)) return null;
  const time = new Date(ms);
  return Number.isNaN(time.getTime()) ? null : written(time.getFullYear(), time.getMonth() + 1, time.getDate());
}

const TIMES = { start: [0, 0, 0, 0], noon: [12, 0, 0, 0], end: [23, 59, 59, 999] };

// part: 'start', 'noon' or 'end'. → that moment of the day here, in ms; null for what is no day.
export function timeOfDay(day, part) {
  const parts = partsOf(day);
  return parts === null ? null : new Date(parts[0], parts[1] - 1, parts[2], ...TIMES[part]).getTime();
}

// The days themselves are counted in UTC, where each has 24 hours.
const countOf = (day) => {
  const [year, month, date] = partsOf(day);
  return Date.UTC(year, month - 1, date) / DAY_MS;
};

export function addDays(day, n) {
  const time = new Date((countOf(day) + n) * DAY_MS);
  return written(time.getUTCFullYear(), time.getUTCMonth() + 1, time.getUTCDate());
}

// Whole days from one to the other, negative where `to` is the earlier one.
export const daysBetween = (from, to) => countOf(to) - countOf(from);
