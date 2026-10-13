// The html tag: builds markup from a template literal and escapes every
// interpolated value, unless that value is itself the result of html or raw.
// Views return what it produces. Only renderer/index.js turns a result into a
// string for the DOM, with toString.

// The private field is the mark of trust: no object made outside this module
// can carry it. A look-alike that arrives in synced data, such as
// { __html: '<img src=x>' }, is therefore escaped like any other value.
class SafeHtml {
  #markup;

  constructor(markup) {
    this.#markup = markup;
  }

  static is(value) {
    return typeof value === 'object' && value !== null && #markup in value;
  }

  static markupOf(safe) {
    return safe.#markup;
  }
}

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

// Safe for element content and for attribute values written inside quotes.
export function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ESCAPES[character]);
}

function render(value) {
  if (SafeHtml.is(value)) return SafeHtml.markupOf(value);
  if (Array.isArray(value)) return value.map(render).join('');
  // So that `${condition && html`...`}` and optional values need no special care.
  if (value === null || value === undefined || value === false) return '';
  return escapeHtml(value);
}

// Template tag. The literal text of the template is trusted, because it is
// written in the source; everything interpolated is rendered by the rules above.
export function html(strings, ...values) {
  // Called as html(text) the text would count as trusted template text.
  if (!Array.isArray(strings) || !Array.isArray(strings.raw)) {
    throw new TypeError('html is a template tag: write html`...`, not html(...)');
  }
  let markup = strings[0];
  for (let i = 0; i < values.length; i += 1) {
    markup += render(values[i]) + strings[i + 1];
  }
  return new SafeHtml(markup);
}

// For a constant written in the source, never for data.
export function raw(string) {
  return new SafeHtml(String(string));
}

// The markup of a result. Anything else is escaped, so a view that returns a
// plain string by mistake shows its tags as text instead of running them.
export function toString(safe) {
  return render(safe);
}
