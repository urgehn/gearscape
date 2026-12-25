// An amount as a player types it: "1200", "1,200", "1 200", "12k", "1.5m". → a whole number of 0 or more,
// or null for a text that is none. A comma or a point with three digits behind it groups thousands; before
// k, m or b it is a decimal point. "1,200k" could be either and is a thousand times apart, so it is none.

const UNITS = { k: 1e3, m: 1e6, b: 1e9 };
const WHOLE = /^(\d+|\d{1,3}([., ]\d{3})+)$/;
const SHORT = /^(\d+(?:[.,](?!\d{3}[kmb])\d+)?)([kmb])$/;

export function parseAmount(typed) {
  const text = String(typed ?? '').trim().toLowerCase().replace(/\s*gp$/, '');
  let amount = Number.NaN;
  if (WHOLE.test(text)) amount = Number(text.replace(/[., ]/g, ''));
  const short = SHORT.exec(text);
  if (short !== null) amount = Math.round(Number(short[1].replace(',', '.')) * UNITS[short[2]]);
  return Number.isSafeInteger(amount) ? amount : null;
}
