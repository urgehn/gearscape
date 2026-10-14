// Pins how the app icon and the logo are wired, which otherwise only shows on
// a packaged build or on screen: the icon the packager and the installer are
// given, the bundler rules that copy the images into the build, which source
// file imports which image, and what the image files hold.
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeEach, describe, expect, it } from 'vitest';
import { sidebarLogo } from '../src/renderer/frame.js';
import { toString } from '../src/renderer/html.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const fromRoot = (file) => path.join(root, file);

// The files the app is built with. assets/ holds more (a variant on a dark
// tile, the originals), which nothing refers to.
const ICON_ICO = 'assets/icon.ico';
const ICON_PNG = 'assets/icon.png';
const LOGO_MARK = 'assets/logo-mark.png';
const LOGO_WORDMARK = 'assets/logo-wordmark.png';
// RuneLite's icons of the bosses (scripts/data/fetch-boss-icons.mjs); test/shared/data/bossIcons.test.js
// holds the files against the table that names them.
const BOSS_ICONS = 'assets/boss-icons';

const forgeConfig = require(fromRoot('forge.config.js'));
const webpackPlugin = forgeConfig.plugins.find((plugin) => plugin.name === '@electron-forge/plugin-webpack');

describe('the icon of the packaged app (forge.config.js)', () => {
  it('is given to the packager without an extension, which the packager adds for the platform', () => {
    expect(forgeConfig.packagerConfig.icon).toBe('./assets/icon');
    expect(`${path.posix.normalize(forgeConfig.packagerConfig.icon)}.ico`).toBe(ICON_ICO);
  });

  it('is the icon of the Windows installer too', () => {
    const squirrel = forgeConfig.makers.find((maker) => maker.name === '@electron-forge/maker-squirrel');

    expect(squirrel.config.setupIcon).toBe('./assets/icon.ico');
    expect(path.posix.normalize(squirrel.config.setupIcon)).toBe(ICON_ICO);
  });
});

describe('the bundler', () => {
  // The rule of a webpack config that a file of that name falls under.
  const ruleFor = (configFile, name) => require(fromRoot(configFile)).module.rules.find((rule) => rule.test.test(name));

  it.each([['icon.ico'], ['icon.png']])('copies %s next to the main bundle, under its own name', (name) => {
    const rule = ruleFor(webpackPlugin.config.mainConfig, name);

    // The main process joins the name the import gives to the folder of its bundle.
    expect(rule.type).toBe('asset/resource');
    expect(rule.generator.filename).toBe('[name][ext]');
  });

  it('copies the logo images into the page build as files, never as data: URIs', () => {
    const rule = ruleFor(webpackPlugin.config.renderer.config, 'logo-mark.png');

    // Plain 'asset' inlines a small file and 'asset/inline' every file; only
    // 'asset/resource' always writes one the page then asks for.
    expect(rule.type).toBe('asset/resource');
    expect(rule.generator.filename).toBe('assets/[name][ext]');
  });

  it('copies the boss icons into a folder of their own in the page build, as files under their own names', () => {
    const { rules } = require(fromRoot(webpackPlugin.config.renderer.config)).module;
    // A rule applies to a file when its test holds and its exclude does not.
    const applies = (rule, file) => rule.test.test(file) && !(rule.exclude?.test(file) ?? false);

    // As webpack names an icon on Windows and elsewhere.
    for (const file of [fromRoot(`${BOSS_ICONS}/vorkath.png`), 'E:/repo/assets/boss-icons/vorkath.png', '/repo/assets/boss-icons/vorkath.png']) {
      const matching = rules.filter((rule) => applies(rule, file));
      expect(matching, file).toHaveLength(1);
      expect(matching[0].type).toBe('asset/resource');
      expect(matching[0].generator.filename).toBe('assets/boss-icons/[name][ext]');
    }
    // The logo is not one of them.
    for (const file of [fromRoot(LOGO_MARK), '/repo/assets/logo-mark.png']) {
      expect(rules.filter((rule) => applies(rule, file)).map((rule) => rule.generator?.filename), file).toEqual(['assets/[name][ext]']);
    }
  });
});

describe('the source', () => {
  const read = (file) => readFileSync(fromRoot(file), 'utf8');

  // The files under assets/ a source file imports, as repo-relative paths.
  function assetImports(file) {
    return [...read(file).matchAll(/^import \w+ from '([^']+)';$/gm)]
      .map((match) => path.posix.normalize(path.posix.join(path.posix.dirname(file), match[1])))
      .filter((target) => target.startsWith('assets/'));
  }

  it('gives the window its icon in the main process: the .ico on Windows, the .png elsewhere', () => {
    const main = read('src/main/index.js');

    expect(assetImports('src/main/index.js')).toEqual([ICON_ICO, ICON_PNG]);
    expect(main).toMatch(/path\.join\(__dirname, process\.platform === 'win32' \? iconIco : iconPng\)/);
    expect(main).toMatch(/const icon = nativeImage\.createFromPath\(WINDOW_ICON\);/);
    expect(main).toMatch(/new BrowserWindow\(\{[^}]*?\n\s+icon,\n/);
  });

  it('shows the emblem and the wordmark in the sidebar', () => {
    const renderer = read('src/renderer/index.js');

    expect(assetImports('src/renderer/index.js')).toEqual([LOGO_MARK, LOGO_WORDMARK]);
    expect(renderer).toMatch(/setHtml\(page\.logo, sidebarLogo\(\{ mark: logoMark, wordmark: logoWordmark \}\)\)/);
  });

  // The page gets the boss icons from the bundler as it gets the logo, through a context of
  // their folder: the address of each copy by its file name, handed to the components before
  // anything is drawn. Nothing is asked of the network for them.
  it('hands the components the addresses of the bundled boss icons, and a smoke run checks each', () => {
    const renderer = read('src/renderer/index.js');
    const contexts = [...renderer.matchAll(/import\.meta\.webpackContext\('([^']+)', \{ recursive: false, regExp: \/\\\.png\$\/ \}\)/g)].map((match) => match[1]);

    expect(contexts).toEqual(['../../assets/boss-icons']);
    expect(path.posix.normalize(path.posix.join('src/renderer', contexts[0]))).toBe(BOSS_ICONS);
    expect(renderer).toMatch(/\.filter\(\(key\) => key\.startsWith\('\.\/'\)\)\s*\.map\(\(key\) => \[key\.slice\(2\), bossIconContext\(key\)\]\)/);
    // Handed over once, at the top level of the module: before start() draws anything.
    expect(renderer.match(/^useBossIcons\(bossIcons\);$/gm)).toHaveLength(1);
    expect(renderer.indexOf('useBossIcons(bossIcons);')).toBeLessThan(renderer.indexOf('async function start()'));
    // A smoke run decodes every icon the table names, from the addresses the bundler gave.
    expect(renderer).toMatch(/for \(const file of BOSS_ICON_FILES\) \{[\s\S]*?image\.src = bossIcons\[file\];[\s\S]*?await image\.decode\(\)/);
  });
});

// The images are binary files that live in the repository. A tree without the
// folder (a copy of the source files alone) cannot check them, so these tests
// are skipped there and say so. With the folder in place a missing or broken
// file fails them. A build without the folder fails by itself: webpack cannot
// resolve the imports.
const hasAssets = existsSync(fromRoot('assets'));
const NO_ASSETS = 'no assets/ folder in this tree';
if (!hasAssets) console.warn(`test/assets.test.js: ${NO_ASSETS}; the tests that read the icon and logo files are skipped.`);

describe('the files in assets/', () => {
  beforeEach((context) => {
    context.skip(!hasAssets, NO_ASSETS);
  });

  const bytes = (file) => readFileSync(fromRoot(file));

  // Width and height of a PNG: big-endian numbers at bytes 16 and 20, in the
  // IHDR chunk that follows the 8-byte signature.
  function pngSize(file) {
    const data = bytes(file);
    expect(data.subarray(0, 8).toString('hex'), file).toBe('89504e470d0a1a0a');
    expect(data.subarray(12, 16).toString('latin1'), file).toBe('IHDR');
    return { width: data.readUInt32BE(16), height: data.readUInt32BE(20) };
  }

  // The images of an .ico file. It starts with a 6-byte header (0, the type 1,
  // the number of images) and has one 16-byte entry per image: width and
  // height in one byte each, where 0 stands for 256, and at bytes 8 and 12 the
  // length and the position of the image data.
  function icoImages(file) {
    const data = bytes(file);
    expect([data.readUInt16LE(0), data.readUInt16LE(2)], file).toEqual([0, 1]);
    return Array.from({ length: data.readUInt16LE(4) }, (_, index) => {
      const entry = data.subarray(6 + 16 * index, 22 + 16 * index);
      return {
        width: entry[0] || 256,
        height: entry[1] || 256,
        complete: entry.readUInt32LE(12) + entry.readUInt32LE(8) <= data.length,
      };
    });
  }

  it.each([[ICON_ICO], [ICON_PNG], [LOGO_MARK], [LOGO_WORDMARK]])('%s is there', (file) => {
    expect(existsSync(fromRoot(file)), file).toBe(true);
    expect(bytes(file).length, file).toBeGreaterThan(0);
  });

  it('icon.ico holds the sizes Windows asks for: 16, 32, 48 and 256 pixels', () => {
    const images = icoImages(ICON_ICO);

    expect(images.map((image) => image.width)).toEqual(expect.arrayContaining([16, 32, 48, 256]));
    for (const image of images) {
      expect(image.height, `the ${image.width} pixel image is square`).toBe(image.width);
      expect(image.complete, `the ${image.width} pixel image lies inside the file`).toBe(true);
    }
  });

  it('icon.png is a square of 512 pixels', () => {
    expect(pngSize(ICON_PNG)).toEqual({ width: 512, height: 512 });
  });

  it('the logo images have the proportions the sidebar shows them in', () => {
    const shown = [...toString(sidebarLogo({ mark: 'mark', wordmark: 'wordmark' })).matchAll(/width="(\d+)" height="(\d+)"/g)].map(
      (match) => Number(match[1]) / Number(match[2]),
    );
    const files = [LOGO_MARK, LOGO_WORDMARK].map(pngSize);

    expect(shown).toHaveLength(2);
    // A different ratio would squeeze or stretch the image.
    expect(files.map((size) => size.width / size.height)).toEqual(shown);
    // Enough pixels for a screen that draws two for every one of the layout.
    expect(files[0].height).toBeGreaterThanOrEqual(2 * 40);
    expect(files[1].height).toBeGreaterThanOrEqual(2 * 24);
  });
});
