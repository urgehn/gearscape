// A day as the player types it. The field is a plain one: a date field of the browser keeps to itself what stands in it until
// the day is whole, so a page that was drawn anew under it took half a day away.
import { addDays, isDay } from '../../../shared/portfolio/days.js';

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
// "2026-09-05", "5.9.2026", "5 Sep 2026" and "Sep 5, 2026", the last three without a year too. 5/9 is another day in America than
// elsewhere, so it is not guessed at.
const FORMS = [
  /^(?<year>\d{4})-(?<month>\d\d?)-(?<date>\d\d?)$/,
  /^(?<date>\d\d?)\. ?(?<month>\d\d?)(?:\. ?(?<year>\d{4})?)?$/,
  /^(?<date>\d\d?)\.? ?(?<month>[a-z]{3,})\.?(?:,? ?(?<year>\d{4}))?$/,
  /^(?<month>[a-z]{3,})\.? ?(?<date>\d\d?)(?:,? (?<year>\d{4}))?$/,
];

const monthOf = (text) => (/\d/.test(text) ? Number(text) : MONTHS.findIndex((name) => name.startsWith(text)) + 1);
const two = (number) => String(number).padStart(2, '0');

// → the day ("2026-09-05"), or null where the text is none. Without a year it is the last such day up to today.
export function readDay(text, today) {
  const typed = text.trim().toLowerCase();
  if (typed === 'today') return today;
  if (typed === 'yesterday') return addDays(today, -1);
  const found = FORMS.map((form) => typed.match(form)).find((match) => match !== null)?.groups;
  if (found === undefined) return null;
  const inYear = (year) => `${year}-${two(monthOf(found.month))}-${two(found.date)}`;
  const thisYear = Number(today.slice(0, 4));
  const day = found.year !== undefined ? inYear(found.year) : inYear(inYear(thisYear) > today ? thisYear - 1 : thisYear);
  return isDay(day) ? day : null;
}
