// Pins the parts of the app shell that otherwise only fail at build or run
// time when they drift apart: package metadata, the bundler entry points, the
// Content Security Policy, which source folder may import what, and the
// security settings of the window.
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import webpack from 'webpack';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const fromRoot = (file) => path.join(root, file);

const POLICY =
  "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; " +
  "img-src 'self' data: https://oldschool.runescape.wiki https://tools.runescape.wiki; connect-src 'self'";

const [mainConfig, preloadConfig, rendererConfig] = require(fromRoot('webpack.config.js'));
const indexHtml = readFileSync(fromRoot('src/index.html'), 'utf8');

// Every .js file under a source folder, as repo-relative paths with forward slashes.
function sourceFiles(dir) {
  if (!existsSync(fromRoot(dir))) return [];
  return readdirSync(fromRoot(dir), { recursive: true })
    .map((name) => `${dir}/${String(name).replaceAll('\\', '/')}`)
    .filter((file) => file.endsWith('.js'));
}

// A file's code without comments, so that a comment naming a forbidden API is not a finding.
function codeOf(file) {
  return readFileSync(fromRoot(file), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/.*$/gm, '');
}

describe('package metadata', () => {
  it('keeps the name the data of the app is stored under, with the version its list of releases begins with', () => {
    const pkg = require(fromRoot('package.json'));

    // These two decide where the installed app keeps its data: app.getName() reads
    // the bundled package.json, so a change here orphans %AppData%\GearScape.
    // The name people see, PvMCore, is the productName of electron-builder.yml.
    expect(pkg.name).toBe('gearscape');
    expect(pkg.productName).toBe('GearScape');
    expect(pkg.version).toBe(require(fromRoot('src/shared/releases.json'))[0].version);
    expect(pkg.main).toBe('dist/main/index.js');
  });
});

describe('bundler entry points (webpack.config.js)', () => {
  it('are the main, preload and renderer configs, and point at files that exist', () => {
    expect([mainConfig.name, preloadConfig.name, rendererConfig.name]).toEqual(['main', 'preload', 'renderer']);
    expect(mainConfig.entry).toBe('./src/main/index.js');
    expect(preloadConfig.entry).toBe('./src/preload.js');
    expect(rendererConfig.entry).toBe('./src/renderer/index.js');
    const htmlPlugin = rendererConfig.plugins.find((plugin) => plugin.constructor.name === 'HtmlWebpackPlugin');
    expect(htmlPlugin.userOptions.template).toBe('./src/index.html');
    for (const file of [mainConfig.entry, preloadConfig.entry, rendererConfig.entry, htmlPlugin.userOptions.template]) {
      expect(existsSync(fromRoot(file)), file).toBe(true);
    }
  });
});

describe('Content Security Policy', () => {
  it('is set once in index.html, exactly as the production policy', () => {
    const metas = [...indexHtml.matchAll(/<meta\s+http-equiv="Content-Security-Policy"\s+content="([^"]*)"\s*\/?>/g)];

    expect(metas).toHaveLength(1);
    expect(metas[0][1]).toBe(POLICY);
  });

  // There is no dev server to carry a second policy: the CSP comes only from the
  // meta tag in index.html, pinned above and in the emitted page below.
  it('is not undermined by a renderer build that needs eval', () => {
    expect(rendererConfig.devtool).toBe('source-map');
  });

  it('is not undermined by index.html itself', () => {
    // webpack injects the one script tag; anything written here would be
    // inline (blocked) or remote (never allowed).
    expect(indexHtml).not.toMatch(/<script/i);
    expect(indexHtml).not.toMatch(/\son[a-z]+\s*=/i);
    expect(indexHtml).not.toMatch(/(?:src|href)\s*=\s*["']?(?:https?:)?\/\//i);
  });
});

// The page webpack emits, not the template: built here so a fresh checkout without
// dist/ is covered. The output goes to a temp folder, never over a real dist/.
describe('emitted renderer page', () => {
  const tmp = mkdtempSync(path.join(os.tmpdir(), 'gs-shell-'));
  let html = '';
  afterAll(() => rmSync(tmp, { recursive: true, force: true }));

  beforeAll(async () => {
    await new Promise((resolve, reject) => {
      webpack(
        { ...rendererConfig, mode: 'production', context: root, output: { ...rendererConfig.output, path: tmp } },
        (err, stats) => {
          if (err) return reject(err);
          if (stats.hasErrors()) return reject(new Error(stats.toString({ all: false, errors: true })));
          resolve();
        },
      );
    });
    html = readFileSync(path.join(tmp, 'index.html'), 'utf8');
  }, 300_000);

  it('has exactly one script, a local file, and no inline or remote script', () => {
    const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];

    expect(scripts).toHaveLength(1);
    expect(scripts[0][1]).toMatch(/\bsrc="(?!(?:https?:)?\/\/)[^"]+\.js"/);
    expect(scripts[0][2].trim()).toBe('');
    expect(html).not.toMatch(/\son[a-z]+\s*=/i);
  });

  it('carries the production policy unaltered', () => {
    const metas = [...html.matchAll(/<meta\s+http-equiv="Content-Security-Policy"\s+content="([^"]*)"\s*\/?>/g)];

    expect(metas).toHaveLength(1);
    expect(metas[0][1]).toBe(POLICY);
  });

  it('keeps both splash images without a src', () => {
    expect(html).toMatch(/<img class="splash-mark" data-splash-mark alt="" width="128" height="128">/);
    expect(html).toMatch(/<img class="splash-wordmark" data-splash-wordmark alt="" width="300" height="74">/);
  });
});

// What a file imports: the specifier of every import, re-export, dynamic import and require.
function importsOf(file) {
  const pattern =
    /\bfrom\s*['"]([^'"]+)['"]|\bimport\s*['"]([^'"]+)['"]|\bimport\(\s*['"]([^'"]+)['"]|\brequire\(\s*['"]([^'"]+)['"]/g;
  return [...codeOf(file).matchAll(pattern)].map((match) => match[1] ?? match[2] ?? match[3] ?? match[4]);
}

describe('source layers', () => {
  // Every other module gets what it needs from electron as an argument, so it
  // runs under plain Node in the tests.
  const ELECTRON_FILES = ['src/main/index.js', 'src/preload.js'];

  it('import electron only in src/main/index.js and src/preload.js', () => {
    const importsElectron = (file) => importsOf(file).some((name) => name === 'electron' || name.startsWith('electron/'));
    const offenders = sourceFiles('src').filter((file) => !ELECTRON_FILES.includes(file) && importsElectron(file));

    for (const file of ELECTRON_FILES) {
      expect(existsSync(fromRoot(file)), file).toBe(true);
      // Also shows that the check above can find an electron import at all.
      expect(importsElectron(file), file).toBe(true);
    }
    expect(offenders).toEqual([]);
  });

  // src/shared is the pure layer main and renderer both build on. A file there
  // that imported a main module would pull it into the page bundle.
  it('keep src/shared free of imports from outside src/shared', () => {
    const offenders = sourceFiles('src/shared').flatMap((file) =>
      importsOf(file)
        .filter((name) => !name.startsWith('.') || !path.posix.join(path.posix.dirname(file), name).startsWith('src/shared/'))
        .map((name) => `${file} imports ${name}`),
    );

    expect(offenders).toEqual([]);
  });

  // The notes only write down what stood in the slots. What Bank makes of the same offers, right or wrong, never reaches them.
  it('keep the notes of the offers apart from Bank and GE Trading', () => {
    const files = ['src/shared/exchange', 'src/main/exchange'].flatMap(sourceFiles);
    expect(files.length).toBeGreaterThan(2);
    expect(files.filter((file) => importsOf(file).some((name) => /portfolio|trading|trades/.test(name)))).toEqual([]);
  });

  // The message of a file error names the file, and with it the folder of the user and the account (main/inLog.js).
  it('never write the message of an error to the log as it is', () => {
    const isPlain = (line) => /(?:console|logger)\.\w+\(.*(?:messageOf\(|\.message\b|, (?:error|mistake|err|message)\))/.test(line);
    const OF_DEVELOPMENT = ['src/main/loadGuard.js', 'src/main/smoke.js'];
    const offenders = sourceFiles('src/main').filter((file) => !OF_DEVELOPMENT.includes(file))
      .flatMap((file) => codeOf(file).split('\n').filter(isPlain).map((line) => `${file}: ${line.trim()}`));

    for (const line of ["console.error('x:', error.message);", "console.error('x:', error);", "logger.error('x:', error);", "(error) => console.error('x:', messageOf(error))"]) expect(isPlain(line), line).toBe(true);
    // A development run that was given a folder it cannot take says which.
    expect(offenders).toEqual(['src/main/index.js: console.error(error.message);']);
  });

  it('never rewrite request or response headers', () => {
    const rewritesHeaders = /onBeforeSendHeaders|onHeadersReceived/;
    const offenders = sourceFiles('src/main').filter((file) => rewritesHeaders.test(codeOf(file)));

    expect(offenders).toEqual([]);
  });
});

// Spec section 10. None of these fails a build or a unit test when it is lost,
// so the source of the main entry is read for them.
describe('window security in src/main/index.js', () => {
  // Read by each test, so that a missing file fails these tests and not the loading of this file.
  const main = () => codeOf('src/main/index.js');

  it.each([
    ['runs the page in a sandbox', /\bsandbox:\s*true\b/],
    ['isolates the page from the preload', /\bcontextIsolation:\s*true\b/],
    ['gives the page no Node integration', /\bnodeIntegration:\s*false\b/],
    ['loads the bundled preload', /\bpreload:\s*PRELOAD_PATH\b/],
    ['refuses every new window', /\.setWindowOpenHandler\(\s*\(\)\s*=>\s*\(\{\s*action:\s*'deny'\s*\}\)\s*\)/],
    ['stops navigation away from the app page', /\.on\(\s*'will-navigate',[\s\S]{0,120}?if\s*\(!isAppEntry\(event\.url\)\)\s*event\.preventDefault\(\)/],
    ['refuses every permission request', /\.setPermissionRequestHandler\(\s*\(_webContents,\s*_permission,\s*callback\)\s*=>\s*callback\(false\)\s*\)/],
    ['allows a single running copy', /!app\.requestSingleInstanceLock\(\)/],
    ['sets the User-Agent before any request', /\bapp\.userAgentFallback\s*=/],
  ])('%s', (_label, pattern) => {
    expect(main()).toMatch(pattern);
  });

  // Whoever runs the hiscores can see what asks them, and where to say so. No other host is told.
  it('names the public repository to the hiscores alone', () => {
    const code = main();
    const clients = code.match(/createHttp\(\{[^}]*\}/g);
    // codeOf() cuts a line at its first two slashes, and those of the address are the first here.
    expect(readFileSync(fromRoot('src/main/index.js'), 'utf8').replaceAll('\r', '')).toContain('\n  const hiscoresAgent = userAgent(app.getVersion(), { contact: `https://github.com/${UPDATE_REPO}` });\n');
    expect(clients.filter((client) => client.includes('userAgent: hiscoresAgent'))).toEqual([expect.stringContaining('HISCORES_TIMEOUT_MS')]);
    expect(clients.length).toBeGreaterThan(3);
    for (const client of clients.filter((each) => !each.includes('HISCORES_TIMEOUT_MS'))) expect(client).toMatch(/\buserAgent: agent\b/);
    expect(code.match(/\bcontact\b/g)).toHaveLength(1);
  });

  it('switches none of the protections off', () => {
    const code = main();

    expect(code).not.toMatch(/\b(?:sandbox|contextIsolation|webSecurity):\s*false\b/);
    expect(code).not.toMatch(/\b(?:nodeIntegration|nodeIntegrationInWorker|allowRunningInsecureContent|webviewTag):\s*true\b/);
    expect(code).not.toMatch(/\benableRemoteModule\b/);
  });
});

// A smoke run answers the page's requests itself and starts Chromium with a switch of its own.
// Either of the two in a normal run would change what the app does for its user, so the source
// of the main entry is read for where they stand.
describe('what only a smoke run does in src/main/index.js', () => {
  const main = () => codeOf('src/main/index.js');
  // The text of a block that starts with `opening` and ends with a closing brace at the start of a line.
  const blockOf = (code, opening) => {
    const from = code.indexOf(opening);
    expect(from, opening).toBeGreaterThan(-1);
    return code.slice(from, code.indexOf('\n}\n', from));
  };
  const count = (text, pattern) => (text.match(pattern) ?? []).length;

  it('stands in for the network in one function, which is called for a smoke run only', () => {
    const code = main();
    const standIn = blockOf(code, 'function answerRequestsInside() {');

    // Nothing outside that function handles a scheme or looks at a request.
    expect(count(standIn, /\bprotocol\.handle\(/g)).toBe(1);
    expect(count(standIn, /\.onBeforeRequest\(/g)).toBe(1);
    expect(count(code, /\bprotocol\b[\s\S]{0,3}\.handle\(|\.(?:handle|interceptBufferProtocol|registerSchemesAsPrivileged)\(/g)).toBe(1);
    expect(count(code, /\bwebRequest\.\w+\(/g)).toBe(1);
    // Defined once and called once, under the smoke check.
    expect(count(code, /\banswerRequestsInside\(/g)).toBe(2);
    expect(code).toMatch(/if \(smokeCheck\) \{\s*answerRequestsInside\(\);/);
    // What it does with a request is decided by the smoke check, for every request it sees.
    expect(count(standIn, /smokeCheck\.request\(/g)).toBe(2);
    // The one request it lets through to the network stack is one the rule calls local.
    expect(count(standIn, /\bnet\.fetch\(/g)).toBe(1);
    expect(standIn).toMatch(/if \(kind === 'local'\) return net\.fetch\(/);
  });

  it('adds a Chromium switch in the smoke block only', () => {
    const code = main();
    const smokeBlock = blockOf(code, 'if (isSmokeRun(process.argv, process.env)) {');

    expect(count(smokeBlock, /\bappendSwitch\(/g)).toBe(1);
    expect(count(code, /\bappendSwitch\(|\bappendArgument\(/g)).toBe(1);
    // The seed folder is copied into the throwaway profile of the run, never into a real one.
    expect(count(smokeBlock, /\bcpSync\(seed, smokeProfile\b/g)).toBe(1);
    expect(count(code, /\bcpSync\(/g)).toBe(1);
  });

  // The steps store a Slayer task and a setting (plan D37). In any other run nothing may answer.
  it('answers the smoke steps in a seeded smoke run only, and for the app\'s own window', () => {
    const code = main();

    // Registered in one place, inside the part of onReady that runs for a seeded smoke run.
    expect(count(code, /\bregisterSmokeSteps\(/g)).toBe(1);
    expect(code).toMatch(/if \(smokeCheck\) \{\s*answerRequestsInside\(\);[^}]*if \(smokeSeedDir\(process\.env\) !== null\) \{[^}]*\bregisterSmokeSteps\(\{ ipcMain, isTrustedSender,/);
    // The channel itself is named by smoke.js alone.
    expect(code).not.toMatch(/\bSMOKE_STEP_CHANNEL\b|gs:smoke:step/);
  });
});

// The timers of the alerts and what follows the snapshots: none of it fails a unit test when it is wired wrongly.
describe('the portfolio in src/main/index.js', () => {
  const main = () => codeOf('src/main/index.js');
  // The parts that follow an account are put together there, and test/main/assemble.test.js runs them as they are.
  const assembly = () => codeOf('src/main/assemble.js');

  it('starts the alerts outside a smoke run alone, where nothing is shown either, and stops them with the app', () => {
    const code = main();

    expect(code.match(/\b\w*[aA]lerts\.start\(/g)).toEqual(['tradeAlerts.start(', 'portfolioAlerts.start(']);
    expect(code).toMatch(/if \(!smokeCheck\) \{\s*services\.tradeAlerts\.start\(\);\s*services\.portfolioAlerts\.start\(\);\s*\}/);
    expect(code).toMatch(/function endServices\(\) \{[^}]*services\.tradeAlerts\.stop\(\);\s*services\.portfolioAlerts\.stop\(\);/);
    expect(code).toMatch(/app\.on\('will-quit', endServices\);/);
    // One place makes the notifications of both, and a smoke run makes none.
    expect(code.match(/\bcreateNotifier\(/g)).toHaveLength(1);
    expect(code).toMatch(/smokeCheck\s*\? async \(\) => false\s*: createNotifier\(/);
  });

  it('opens Bank when an alert of the gear is clicked, and GE Trading when one of a trade is', () => {
    expect(main()).toMatch(/createTradeAlerts\(\{[^}]*notify: notifierFor\('trading-open'\)/);
    // Every alert is noted for the list on the page, and shown on whichever page is open.
    expect(main()).toMatch(/createTradeAlerts\(\{[^}]*sinking: engines\.trading\.sinking,\s*drops: engines\.trading\.drops,[^}]*onAlert: \(accountId, alert\) => \{\s*engines\.trading\.noteAlert\(accountId, alert\);\s*sendToWindow\('trading-alert', \{ accountId, alert \}\);/);
    expect(main()).toMatch(/createPortfolioAlerts\(\{[^}]*notify: notifierFor\('portfolio-open'\)/);
  });

  it('shows the watch every snapshot, and gives the engines the same watch and files', () => {
    const code = assembly();

    expect(code).toMatch(/createGearWatch\(\{\s*files,/);
    expect(code).toMatch(/createSync\(\{[\s\S]*?\n {4}onSnapshot: gearWatch\.seen,\n/);
    expect(code).toMatch(/createEngines\(\{[\s\S]*?\n {4}portfolioFiles: files,\n {4}gearWatch,/);
    expect(main()).toMatch(/assemble\(\{[\s\S]*?\n {4}pastPrices: createPastPrices\(\{ http \}\),\n {4}dayPrices: createPastPrices\(\{ http, \.\.\.DAY_AGO \}\),/);
  });

  it('keeps what follows an account in the profile, and notes the Grand Exchange offers with a watch of their own', () => {
    const code = main();

    expect(code).toMatch(/assemble\(\{\s*dir: userData,\s*app: app\.getVersion\(\),/);
    expect(assembly()).toMatch(/createExchangeWatch\(\{\s*dir: \(\) => settings\.get\(\)\.runeliteDir \|\| defaultRuneliteDir\(homedir\),[\s\S]*?\n {4}notes,\s*\}\)/);
    expect(code).toMatch(/services\.sync\.start\(\);\s*services\.exchangeWatch\.start\(\);/);
    expect(assembly()).toMatch(/\n {4}stop\(\) \{\s*sync\.stop\(\);\s*exchangeWatch\.stop\(\);\s*\},/);
    // The last word is that of the files, once nothing can come after it.
    expect(code).toMatch(/function endServices\(\) \{[^}]*services\.accounts\.stop\(\);\s*services\.accounts\.close\(\);\s*\}/);
  });

  // An account whose market file is not read yet plays nowhere anyone knows, and a page that asks that early would be told so.
  it('reads the accounts and where they play before anything can ask for them', () => {
    const code = main();
    const at = (text) => {
      expect(code.split(text), text).toHaveLength(2);
      return code.indexOf(text);
    };
    const read = at("await loadOrCarryOn('the stored accounts', () => accounts.load());");
    for (const later of ['registerIpc({\n', 'createTradeAlerts({', 'store.onChange((account)', 'services.sync.start();']) expect(at(later), later).toBeGreaterThan(read);
  });

  // Without the word of a server the clock of the computer is not believed, and nobody's market is settled by the time.
  it('tells the clock when each server answered, whichever of the clients asked it', () => {
    const code = main();

    expect(code).toMatch(/const clock = createClock\(\);\s*const onServerTime = clock\.heard;/);
    const clients = code.match(/\bcreateHttp\(\{[^}]*\}\)/g);
    expect(clients).toHaveLength(5);
    for (const client of clients) expect(client).toMatch(/\bonServerTime\b/);
    expect(code).toMatch(/assemble\(\{[^}]*\n {4}clock,\n/);
  });

  // The page asks for the file, and never says where it goes: only the player does, in the dialog of the system.
  it('writes the file for a test against the game where the player picked a place alone, and asks nobody in a smoke run', () => {
    const code = main();

    expect(code.match(/\bdialog\.\w+\(/g)).toEqual(['dialog.showSaveDialog(']);
    expect(code).toMatch(/async function pickFile\(name\) \{\s*if \(smokeCheck \|\| mainWindow === null\) return null;\s*const \{ canceled, filePath \} = await dialog\.showSaveDialog\(mainWindow, \{ defaultPath: name,[^\n]*\n\s*return canceled \|\| !filePath \? null : filePath;/);
    expect(code.match(/\bwriteFile\b/g)).toHaveLength(2);
    expect(code).toMatch(/assemble\(\{[\s\S]*?\n {4}pickFile,\n {4}writeFile,\n/);
    expect(code).toMatch(/registerIpc\(\{[^}]*\n {4}saveCheckFile: accounts\.saveCheckFile,\n/);
  });

  it('gives both kinds of alerts the market of the account', () => {
    for (const name of ['createTradeAlerts', 'createPortfolioAlerts']) {
      expect(main()).toMatch(new RegExp(`${name}\\(\\{[^}]*\\n {4}marketOf: markets\\.marketOf,\\n {4}stampOf: markets\\.stampOf,\\n`));
    }
  });

  // Windows ends the app without 'will-quit' when it shuts down or the player signs out. Before 'session-end' that can be cancelled.
  it('ends its services too when Windows shuts down with the app open', () => {
    const code = main();
    expect(code).toMatch(/mainWindow\.on\('session-end', endServices\);/);
    expect(code).not.toMatch(/on\('query-session-end'/);
  });

  it('notes days of use only as long as the player leaves that on', () => {
    expect(assembly()).toMatch(/createGearWatch\(\{[\s\S]*?\n {4}isOn: \(\) => readPortfolioSettings\(settings\.get\(\)\)\.watch,\n/);
  });

  it('writes nothing down of an account that is not in the store, such as one that was just removed', () => {
    expect(assembly()).toMatch(/const isKnown = \(accountId\) => store\.get\(accountId\) !== null;[\s\S]*createGearWatch\(\{[\s\S]*?\n {4}isKnown,\n/);
  });

  // The engines hand out what is premium by this answer alone.
  it('asks the licence whether premium is unlocked, and leaves it open in a smoke run alone, which has none', () => {
    const code = main();

    expect(code).toMatch(/assemble\(\{[\s\S]*?\n {4}isUnlocked: licensing\?\.isUnlocked \?\? \(\(\) => true\),\n/);
    expect(assembly()).toMatch(/createEngines\(\{[\s\S]*?\n {4}isUnlocked,\n/);
    expect(code).toMatch(/const licensing = smokeCheck\s*\? null\s*: createLicensing\(\{/);
    expect(code.match(/\bisUnlocked:/g)).toHaveLength(1);
  });
});

// Which profile a run uses is settled by where these lines stand: the lock of a running copy is kept
// in the profile, and a path that was read before is the path of another one.
describe('the profile of a development run in src/main/index.js', () => {
  const main = () => codeOf('src/main/index.js');
  const at = (code, text) => {
    const found = code.indexOf(text);
    expect(found, text).toBeGreaterThan(-1);
    expect(code.indexOf(text, found + 1), text).toBe(-1);
    return found;
  };

  it('is settled at the top level, before the lock, before the app is ready and before its data is read', () => {
    const code = main();
    const settled = at(code, 'useDevProfile({ app');

    expect(code).toMatch(/\nif \(smokeCheck === null\) \{\n {2}try \{\n[^}]*useDevProfile\(\{ app/);
    for (const later of ['app.requestSingleInstanceLock()', 'app.whenReady()', "app.getPath('userData')", 'app.userAgentFallback', 'session.defaultSession']) {
      expect(code.indexOf(later), later).toBeGreaterThan(settled);
    }
  });

  // The imports run ahead of every line of the file, so what breaks in one of them is met by the first.
  it('is guarded from the first import until it is settled', () => {
    const code = main();
    expect(code.match(/^import .*$/m)[0]).toBe("import { loaded } from './loadGuard.js';");
    expect(at(code, '\nloaded();')).toBeGreaterThan(at(code, 'useDevProfile({ app'));
    expect(importsOf('src/main/loadGuard.js')).toEqual([]);
  });

  it('starts nothing once the folder was refused', () => {
    expect(main()).toMatch(/\nif \(profileRefused\) \{\n\s*app\.exit\(1\);\n\} else if \(!app\.requestSingleInstanceLock\(\)\)/);
  });

  it('is told by a development run alone', () => {
    expect(main()).toMatch(/if \(!isInstalledBuild\(app\)\) console\.log\(profileReport\(/);
  });
});
