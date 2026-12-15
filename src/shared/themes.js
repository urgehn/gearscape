// The looks the app can wear. The default is the dark steel-and-gold identity the stylesheets are
// written in (no attribute on the root); each other theme is a palette that overrides the base
// colours, carried on the root element as data-theme. The id is the contract: the `theme` setting
// holds one, the renderer puts it on the root, and themes.css styles [data-theme="<id>"]. The name
// is what the picker in Settings shows. A couple of premium themes, chosen to read as well as the
// default (a contrast test holds every one of them to AA).

export const DEFAULT_THEME = 'default';

export const THEMES = Object.freeze([
  Object.freeze({ id: 'default', name: 'Steel & Gold' }),
  Object.freeze({ id: 'ember', name: 'Ember' }),
  Object.freeze({ id: 'frost', name: 'Frost' }),
  Object.freeze({ id: 'midnight', name: 'Midnight' }),
  Object.freeze({ id: 'verdant', name: 'Verdant' }),
  Object.freeze({ id: 'rose', name: 'Rose' }),
]);

export const THEME_IDS = Object.freeze(THEMES.map((theme) => theme.id));

// The id of a stored or chosen theme, or the default for anything that is not one of them.
export const themeOf = (value) => (THEME_IDS.includes(value) ? value : DEFAULT_THEME);
