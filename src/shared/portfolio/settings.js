// What the player sets for the portfolio: whether the days of use are noted, from what value gear counts,
// after how many days it may be called not seen in use, and what to be told of.

// So many days without a sign of use, before the page speaks of it.
export const IDLE_DAYS = Object.freeze([14, 30, 60, 90]);

// watch: note the days of use. minValue: gp, of all copies together. moveShare (a share) and moveGp: how far
// a price has to move in 30 days, both of them, before an alert tells of it.
export const PORTFOLIO_DEFAULTS = Object.freeze({
  watch: true, minValue: 1_000_000, idleDays: 30, moveShare: 0.15, moveGp: 1_000_000,
  alerts: false, alertRise: true, alertDrop: true, alertUnused: true,
});

const isAmount = (value) => Number.isFinite(value) && value >= 0;
const isChoice = (value) => typeof value === 'boolean';
const CHECKS = Object.freeze({
  watch: isChoice,
  minValue: isAmount,
  idleDays: (value) => IDLE_DAYS.includes(value),
  moveShare: isAmount,
  moveGp: isAmount,
  alerts: isChoice,
  alertRise: isChoice,
  alertDrop: isChoice,
  alertUnused: isChoice,
});

// Whether `value` is a complete bundle: the settings store does not merge a part into what it holds.
export function isPortfolioSettings(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  return Object.entries(CHECKS).every(([field, isValid]) => isValid(value[field]));
}

// The known fields of a bundle alone.
export const keepPortfolioSettings = (value) => Object.freeze(Object.fromEntries(Object.keys(CHECKS).map((field) => [field, value[field]])));

// settings: what settings.get() answers (or nothing). → a bundle shaped as PORTFOLIO_DEFAULTS, each field
// that is not valid read as its default.
export function readPortfolioSettings(settings) {
  const stored = settings?.portfolio;
  return Object.fromEntries(Object.entries(CHECKS).map(([field, isValid]) => [field, isValid(stored?.[field]) ? stored[field] : PORTFOLIO_DEFAULTS[field]]));
}
