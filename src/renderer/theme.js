// Puts the chosen look on the page. The themes themselves are shared data (shared/themes.js) and
// the palettes are CSS (styles/themes.css); this is the one spot that touches the root element.
// index.js applies the stored theme at the start, and the theme picker in the Settings view applies
// a new choice at once (applyTheme does nothing when there is no document, so the view stays
// testable in node).
import { isPremiumTheme } from '../shared/licensing/freeTier.js';
import { DEFAULT_THEME, themeOf } from '../shared/themes.js';

export { DEFAULT_THEME, THEMES, themeOf } from '../shared/themes.js';

// Puts the theme on the root element: the default carries no attribute (the stylesheets are written
// for it), a premium theme carries its id as data-theme, which themes.css styles. A value that is
// no theme becomes the default. Takes the root so a test can pass its own; does nothing where there
// is none (no document).
export function applyTheme(theme, root = globalThis.document?.documentElement ?? null) {
  if (root === null || root === undefined) return;
  const id = themeOf(theme);
  if (id === DEFAULT_THEME) delete root.dataset.theme;
  else root.dataset.theme = id;
}

// The theme the app may wear: a premium theme is paid, so while locked it shows as the default even
// when one is stored from before. The main process refuses to store one while locked; this is the
// other half, for a value that was already there.
export const shownTheme = (theme, unlocked) => (isPremiumTheme(theme) && !unlocked ? DEFAULT_THEME : themeOf(theme));
