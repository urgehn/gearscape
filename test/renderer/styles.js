// Reads the stylesheets of the renderer for the tests that hold their rules: the rules of a
// file with their selectors and declarations, the design tokens, and the colours a rule ends
// up with. Plain text work: nothing here runs a browser.
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const STYLES = 'src/renderer/styles';

// The look and the motion, which the page loads last (renderer/index.js) and in this order,
// and before them every other stylesheet that is there: the frame's and what the views bring
// along. A stylesheet that is added later is one of those without being named here.
export const LAYER_SHEETS = ['theme.css', 'motion.css'];
export const BASE_SHEETS = readdirSync(path.join(root, STYLES))
  .filter((name) => name.endsWith('.css') && !LAYER_SHEETS.includes(name))
  .sort((a, b) => (a === 'app.css' ? -1 : b === 'app.css' ? 1 : a < b ? -1 : 1));
export const ALL_SHEETS = [...BASE_SHEETS, ...LAYER_SHEETS];

export const readSheet = (name) => readFileSync(path.join(root, STYLES, name), 'utf8');
export const readSource = (file) => readFileSync(path.join(root, file), 'utf8');

// Every module of the renderer: [repo-relative path with forward slashes, its text].
export function rendererSources() {
  const dir = 'src/renderer';
  return readdirSync(path.join(root, dir), { recursive: true })
    .map((name) => `${dir}/${String(name).replaceAll('\\', '/')}`)
    .filter((file) => file.endsWith('.js'))
    .sort()
    .map((file) => [file, readSource(file)]);
}

const clean = (text) => text.replace(/\s+/g, ' ').trim();

// 'a: b; c: d' → [['a', 'b'], ['c', 'd']]. A semicolon inside brackets or quotes is no end.
function declarationsOf(body) {
  const parts = [];
  let depth = 0;
  let quote = null;
  let current = '';
  for (const character of body) {
    if (quote !== null) {
      if (character === quote) quote = null;
    } else if (character === '"' || character === "'") {
      quote = character;
    } else if (character === '(') {
      depth += 1;
    } else if (character === ')') {
      depth -= 1;
    } else if (character === ';' && depth === 0) {
      parts.push(current);
      current = '';
      continue;
    }
    current += character;
  }
  parts.push(current);
  return parts
    .map((part) => part.trim())
    .filter((part) => part !== '')
    .map((part) => {
      const colon = part.indexOf(':');
      return [part.slice(0, colon).trim(), clean(part.slice(colon + 1))];
    });
}

// 'a, :is(b, c)' → ['a', ':is(b, c)'].
function selectorsOf(prelude) {
  const parts = [];
  let depth = 0;
  let current = '';
  for (const character of prelude) {
    if (character === '(' || character === '[') depth += 1;
    if (character === ')' || character === ']') depth -= 1;
    if (character === ',' && depth === 0) {
      parts.push(current);
      current = '';
    } else {
      current += character;
    }
  }
  parts.push(current);
  return parts.map(clean).filter((part) => part !== '');
}

// css: the text of a stylesheet. → its rules in order:
//   { selectors: [string], declarations: [[property, value]], media: string|null, keyframes: string|null }
// A step of a @keyframes block is a rule whose selectors are its steps ('from', '70%') and
// whose `keyframes` is the name of the block. `media` is the prelude of the @media block
// a rule stands in.
export function rulesOf(css) {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const rules = [];
  const stack = []; // the at-rules that are open: { media, keyframes }
  let prelude = '';
  let i = 0;
  while (i < text.length) {
    const character = text[i];
    if (character === '{') {
      const head = clean(prelude);
      prelude = '';
      if (head.startsWith('@media')) {
        stack.push({ media: head, keyframes: null });
      } else if (head.startsWith('@keyframes')) {
        stack.push({ media: null, keyframes: head.slice('@keyframes'.length).trim() });
      } else {
        // A style rule, or a step of a keyframes block: its body runs to the next "}".
        const end = text.indexOf('}', i);
        const context = stack.at(-1) ?? { media: null, keyframes: null };
        const media = stack.find((entry) => entry.media !== null)?.media ?? null;
        rules.push({ selectors: selectorsOf(head), declarations: declarationsOf(text.slice(i + 1, end)), media, keyframes: context.keyframes });
        i = end;
      }
    } else if (character === '}') {
      stack.pop();
      prelude = '';
    } else {
      prelude += character;
    }
    i += 1;
  }
  return rules;
}

export const sheetRules = (name) => rulesOf(readSheet(name));

// The value a property has in a rule: its last declaration there, undefined when it has none.
export const valueIn = (rule, property) => rule.declarations.findLast(([name]) => name === property)?.[1];

// The tokens of the app: every custom property a :root rule of app.css or theme.css sets,
// theme.css over app.css. → Map(name → value as written)
export function tokens() {
  const found = new Map();
  for (const name of ['app.css', 'theme.css']) {
    for (const rule of sheetRules(name).filter((entry) => entry.selectors.includes(':root'))) {
      for (const [property, value] of rule.declarations) if (property.startsWith('--')) found.set(property, value);
    }
  }
  return found;
}

// A value with every var() in it replaced by the value of its token, as deep as it goes.
export function resolve(value, table = tokens()) {
  let text = value;
  for (let round = 0; round < 10 && text.includes('var('); round += 1) {
    text = text.replace(/var\(\s*(--[\w-]+)\s*(?:,[^()]*)?\)/g, (all, name) => (table.has(name) ? table.get(name) : all));
  }
  return text;
}

// '#1a2030' | '#fff' | 'rgb(1, 2, 3)' | 'rgba(1, 2, 3, 0.5)' → { r, g, b, a }; null for anything else.
export function parseColor(text) {
  const value = text.trim().toLowerCase();
  const hex = value.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/);
  if (hex) {
    const digits = hex[1].length === 3 ? [...hex[1]].map((digit) => digit + digit).join('') : hex[1];
    return { r: parseInt(digits.slice(0, 2), 16), g: parseInt(digits.slice(2, 4), 16), b: parseInt(digits.slice(4, 6), 16), a: 1 };
  }
  const rgb = value.match(/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+)\s*)?\)$/);
  if (rgb) return { r: Number(rgb[1]), g: Number(rgb[2]), b: Number(rgb[3]), a: rgb[4] === undefined ? 1 : Number(rgb[4]) };
  return null;
}

// A colour that lets its ground through, as it looks on that ground.
export function over(colour, ground) {
  const mix = (top, bottom) => top * colour.a + bottom * (1 - colour.a);
  return { r: mix(colour.r, ground.r), g: mix(colour.g, ground.g), b: mix(colour.b, ground.b), a: 1 };
}

function luminance({ r, g, b }) {
  const linear = (channel) => {
    const share = channel / 255;
    return share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
}

// The contrast of two opaque colours as WCAG 2 measures it: 1 (none) to 21.
export function contrast(a, b) {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

// '240ms' | '0.15s' → milliseconds; NaN for anything else.
export function milliseconds(text) {
  const match = String(text).trim().match(/^([\d.]+)(ms|s)$/);
  return match ? Number(match[1]) * (match[2] === 's' ? 1000 : 1) : Number.NaN;
}
