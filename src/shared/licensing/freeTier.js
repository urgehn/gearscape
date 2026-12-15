// What the free tier includes. Shared by the main process (gating) and the renderer (nudge routing,
// theme picker) so both agree. Edit TASTE_BOSSES to change which bosses are free; every key must
// exist in data/boss-keys.json (a test enforces it).
export const TASTE_BOSSES = Object.freeze([
  'giant-mole',
  'general-graardor',
  'dagannoth-rex',
  'sarachnis',
  'zulrah',
]);

export const PREMIUM_THEMES = Object.freeze(['ember', 'frost', 'midnight', 'verdant', 'rose']);

export const isTasteBoss = (key) => typeof key === 'string' && TASTE_BOSSES.includes(key);
export const isPremiumTheme = (id) => typeof id === 'string' && PREMIUM_THEMES.includes(id);
