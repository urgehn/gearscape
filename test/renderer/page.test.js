// Pins what holds the page together but only shows when the app runs: that
// index.html has the elements renderer/index.js looks up, and the rules every
// renderer module follows (one place writes markup into the page, no inline
// handlers, no access to anything but renderer code, shared code and the
// bundled images, no dead styles).
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { EVENTS } from '../../src/main/ipc.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (file) => readFileSync(path.join(root, file), 'utf8');

// Repo-relative paths, with forward slashes, of the files under `dir` that end in `extension`.
function filesUnder(dir, extension) {
  return readdirSync(path.join(root, dir), { recursive: true })
    .map((name) => `${dir}/${String(name).replaceAll('\\', '/')}`)
    .filter((file) => file.endsWith(extension))
    .sort();
}

// A file's code without comments, so that a comment naming a forbidden API is not a finding.
function codeOf(file) {
  return read(file)
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '');
}

// The event names an inline handler attribute or an on... property could carry.
const HANDLERS = 'click|dblclick|input|change|submit|error|load|focus|blur|key[a-z]+|mouse[a-z]+|pointer[a-z]+';

const indexHtml = read('src/index.html');
const rendererFiles = filesUnder('src/renderer', '.js');
const styleFiles = filesUnder('src/renderer/styles', '.css');

describe('index.html', () => {
  it('has every element renderer/index.js looks up by id', () => {
    const ids = [...read('src/renderer/index.js').matchAll(/getElementById\('([^']+)'\)/g)].map((match) => match[1]);

    expect(ids).toEqual(expect.arrayContaining(['logo', 'nav', 'nav-foot', 'account-chip', 'page-title', 'sync-status', 'refresh', 'banner', 'content']));
    for (const id of ids) {
      expect(indexHtml.split(`id="${id}"`).length - 1, `id="${id}"`).toBe(1);
    }
  });

  // The banner of a Slayer task change stands outside the content area, so that it stays in
  // sight in every view and a view written anew does not take it away (amendment 16.8).
  it('page: index.html has the banner element renderer/index.js looks up, between the top bar and the content', () => {
    expect(indexHtml).toMatch(/<\/header>\s*<div id="update-banner"><\/div>\s*<div id="banner"><\/div>\s*<main id="content"><\/main>/);
  });

  it('has a button "Sync now" that names its action instead of carrying code', () => {
    expect(indexHtml).toMatch(/<button type="button"[^>]*\bid="refresh"[^>]*\bdata-action="refresh"[^>]*>Sync now<\/button>/);
  });

  // The credit of the wiki stands in About, in Settings, with the license; a footer on every view
  // said it again under every page.
  it('credits the wiki under About, and has no footer', () => {
    expect(indexHtml).not.toMatch(/<footer/);
    expect(read('src/renderer/views/settings.js')).toContain('Data from the OSRS Wiki, CC BY-NC-SA 3.0.');
  });

  it('opens with the app name', () => {
    expect(indexHtml).toContain('<title>GearScape</title>');
  });

  // webpack adds its script tag to this file and leaves the rest as it is. It
  // does not follow an image named in it, so a logo written here with a src would
  // point at a file the built app does not have. The sidebar logo is left to the
  // renderer; the splash's two <img>s are written here but carry no src — splash.js
  // fills them at runtime from a bundled address — so the hazard does not apply.
  it('leaves the logo to the renderer, which gets the images from the bundler', () => {
    expect(indexHtml).toContain('<div class="sidebar-logo" id="logo"></div>');
    expect(indexHtml).not.toMatch(/<img\b[^>]*\ssrc=/i);
  });
});

describe('renderer modules', () => {
  it('write markup into the page in one place only', () => {
    const writers = /\.innerHTML\s*[+]?=(?!=)|\.outerHTML\s*[+]?=(?!=)|insertAdjacentHTML|document\.write|createContextualFragment|DOMParser/g;
    const found = rendererFiles.flatMap((file) => (codeOf(file).match(writers) ?? []).map((hit) => `${file}: ${hit}`));

    expect(found).toEqual(['src/renderer/index.js: .innerHTML =']);
  });

  it('listen for events in one place only', () => {
    const listens = new RegExp(String.raw`addEventListener|\.on(?:${HANDLERS})\s*=(?!=)`);
    const listeners = rendererFiles.filter((file) => listens.test(codeOf(file)));

    // index.js owns all page-wide user-event delegation. splash.js is the one
    // exception: the opening overlay listens for its own animationend to remove
    // itself — a self-contained lifecycle, not user-input handling, and it runs
    // before the app's delegation is in place.
    expect(listeners).toEqual(['src/renderer/index.js', 'src/renderer/splash.js']);
  });

  it('have one click listener and one input listener for the whole page', () => {
    const code = codeOf('src/renderer/index.js');

    expect(code.match(/addEventListener\(\s*'click'/g)).toHaveLength(1);
    expect(code.match(/addEventListener\(\s*'input'/g)).toHaveLength(1);
    expect(code).not.toMatch(/(?<!document)\.addEventListener/);
  });

  // The rule is that of frame.js (afterAccountEvent). What it says is done in one place, and it is asked with the account the page
  // was told of before this event: asked with the new one, no change would ever show.
  it('takes the figures of the account before away when another one becomes active', () => {
    const code = codeOf('src/renderer/index.js');
    const follow = /function followAccount\(event, payload\) \{[\s\S]*?\n\}/.exec(code)?.[0] ?? '';
    expect(follow).toMatch(/const shown = \{ accountId: toldOf, viewId: store\.get\(\)\.view, isChanging: loader\.shown\(\)\.state\?\.changing === true \};\s*const does = afterAccountEvent\(shown, event, payload\);[\s\S]*toldOf = payload\?\.activeId \?\? null/);
    expect(follow).toMatch(/if \(does === 'open'\) navigate\(store\.get\(\)\.view\)/);
    expect(follow).toMatch(/if \(does === 'reload'\) loader\.reloadSoon\(\)/);
    expect(code).toMatch(/api\.on\('account-changed', \(payload\) => \{[\s\S]{0,400}?followAccount\('account-changed', payload\);\s*\}\);/);
    // The account that is there at the start is not a change.
    expect(code).toMatch(/api\.accounts\.state\(\)\.then\(\(sync\) => \{[\s\S]{0,120}?toldOf \?\?= sync\?\.activeId \?\? null;/);
  });

  // A page that is left standing would show the prices of the main game for a character that turns out to play elsewhere.
  it('follow the market of the account on screen', () => {
    const code = codeOf('src/renderer/index.js');
    expect(code).toMatch(/api\.on\('market-changed', \(payload\) => followAccount\('market-changed', payload\)\);/);
  });

  // Every event the main process sends to the page has somebody who listens, or it is sent for nothing.
  it('listen to every event there is', () => {
    const code = codeOf('src/renderer/index.js');
    const heard = [...code.matchAll(/api\.on\('([\w-]+)'/g)].map(([, name]) => name);
    const sent = Object.values(EVENTS).map((channel) => channel.replace(/^gs:event:/, ''));
    expect(sent.filter((name) => !heard.includes(name))).toEqual([]);
  });

  it('carry no inline event handler in their markup', () => {
    const inlineHandler = new RegExp(String.raw`\son(?:${HANDLERS})\s*=`, 'i');
    const offenders = ['src/index.html', ...rendererFiles].filter((file) => inlineHandler.test(codeOf(file)));

    expect(offenders).toEqual([]);
  });

  // The images in assets/ are the one thing outside src/ the page is built
  // from. What an image import gives is up to the bundler, and it needs the
  // file to be there, so only index.js has one: no test loads that module.
  it('import only renderer code, shared code, styles and package.json, and images in index.js alone', () => {
    const offenders = [];
    for (const file of rendererFiles) {
      const imports = [...codeOf(file).matchAll(/(?:^|\n)\s*import\s+(?:[^'"]*?\sfrom\s+)?['"]([^'"]+)['"]/g)];
      for (const [, specifier] of imports) {
        const target = specifier.startsWith('.')
          ? path.posix.normalize(path.posix.join(path.posix.dirname(file), specifier))
          : specifier;
        const image = file === 'src/renderer/index.js' && /^assets\/[\w-]+\.png$/.test(target);
        const allowed =
          target.startsWith('src/renderer/') || target.startsWith('src/shared/') || target === 'package.json' || image;
        if (!allowed) offenders.push(`${file} imports ${specifier}`);
      }
      expect(codeOf(file), file).not.toMatch(/\brequire\s*\(|\bimport\s*\(/);
    }

    expect(offenders).toEqual([]);
    // The one other way a picture enters the page: index.js takes the folder of the boss icons
    // as a context of the bundler (test/assets.test.js), and no other module takes one.
    const contexts = rendererFiles.flatMap((file) => [...codeOf(file).matchAll(/import\.meta\.webpackContext\('([^']+)'/g)].map((match) => [file, match[1]]));
    expect(contexts).toEqual([['src/renderer/index.js', '../../assets/boss-icons']]);
    expect(rendererFiles.filter((file) => /webpackContext|require\.context/.test(codeOf(file)))).toEqual(['src/renderer/index.js']);
  });

  it('reach the main process through window.gearscape only, and only in index.js', () => {
    const users = rendererFiles.filter((file) => /window\.gearscape/.test(codeOf(file)));

    expect(users).toEqual(['src/renderer/index.js']);
    for (const file of rendererFiles) {
      expect(codeOf(file), file).not.toMatch(/\bfetch\s*\(|XMLHttpRequest|WebSocket|localStorage|sessionStorage/);
    }
  });
});

describe('stylesheets', () => {
  // The selectors of a stylesheet: everything that stands in front of a "{",
  // except at-rules and the steps of a @keyframes block.
  function selectorsOf(css) {
    const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
    const selectors = [];
    let prelude = '';
    for (const character of text) {
      if (character === '{') {
        if (!prelude.trim().startsWith('@')) selectors.push(prelude.trim());
        prelude = '';
      } else if (character === '}' || character === ';') {
        prelude = '';
      } else {
        prelude += character;
      }
    }
    return selectors;
  }

  const haystack = [indexHtml, ...rendererFiles.map(read)].join('\n');
  const isUsed = (name) => new RegExp(`(?<![\\w-])${name}(?![\\w-])`).test(haystack);

  it('are found', () => {
    expect(styleFiles).toContain('src/renderer/styles/app.css');
  });

  it('style no class or id that neither the page nor the renderer uses', () => {
    const dead = [];
    for (const file of styleFiles) {
      for (const selector of selectorsOf(read(file))) {
        // Attribute selectors can hold dots and hashes that are not class or id marks.
        const plain = selector.replace(/\[[^\]]*\]/g, '');
        for (const [, name] of plain.matchAll(/[.#](-?[_a-zA-Z][\w-]*)/g)) {
          if (!isUsed(name)) dead.push(`${file}: ${name}`);
        }
      }
    }

    expect([...new Set(dead)]).toEqual([]);
  });

  // The tokens live in two places: the base palette and the sizes of the frame in app.css,
  // and what the look and the motion are built from in theme.css.
  it('use no colour or size token that neither app.css nor theme.css defines', () => {
    const tokenFiles = ['src/renderer/styles/app.css', 'src/renderer/styles/theme.css'];
    const defined = new Set(tokenFiles.flatMap((file) => [...read(file).matchAll(/(--[\w-]+)\s*:/g)].map((match) => match[1])));
    const missing = [];
    for (const file of styleFiles) {
      for (const [, token] of read(file).matchAll(/var\((--[\w-]+)/g)) {
        if (!defined.has(token)) missing.push(`${file}: ${token}`);
      }
    }

    expect(missing).toEqual([]);
  });

  it('load nothing from outside the app', () => {
    for (const file of styleFiles) {
      expect(read(file), file).not.toMatch(/@import\s+url|url\(\s*['"]?(?:https?:)?\/\//i);
    }
  });
});
