// Every channel of the app, asked for a character of the main game, for one of the Hardcore Worlds and for one whose market is
// not known, each with two sets of prices that share no figure. The prices the app fetches are those of the main game. So what
// the two others are answered has to be the same with either set, and hold no figure of them; and what a main is answered has
// to differ, or the world is too empty to show a leak.

import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { CHANNELS } from '../../../src/main/ipc.js';
import { GATED } from '../../../src/main/market/gate.js';
import { ACCOUNT, ASKED_TOO, CHANGES, NOW, gameNumbers, openChannels, pricedIds } from './channels.js';
import { figuresOf, numbersIn, oddPrices } from './odd.js';

// Their answers for a main are made with prices, and follow them.
const PRICED = [
  'bankGet', 'bossesList', 'setupGet', 'skillingGet', 'upgradesGet', 'progressNext', 'progressFocus', 'progressGoal', 'playstyleGet',
  'tradingGet', 'tradingSeries', 'tradingItem', 'tradingTrades', 'portfolioGet', 'portfolioItem',
];

// They may say what they say of any account, and are not held to anything here.
const FREE = {
  dataStatus: 'when each file was fetched, which is the same for all accounts',
  dataRefresh: 'fetches the files again, which is the same for all accounts',
  openExternal: 'opens a page in the browser',
  updateInstall: 'installs a new version of the app',
  updateCheck: 'looks for a new version of the app',
};

// They hold no price of now for anybody: the game's own data, what the player chose and what he wrote down.
const PLAIN = [
  'accountsList', 'accountsState', 'accountsSelect', 'accountsAdd', 'accountsHide', 'accountsShow', 'accountsRemove',
  'accountGet', 'accountSetManual', 'accountSetUnlock', 'accountSetQuest', 'accountSetFocus', 'syncRefresh',
  'setupChoose', 'setupCopy', 'slayerGet', 'slayerChoose', 'skillingList', 'travelGet', 'progressQuests', 'progressDiaries', 'progressCombat',
  'playstyleSetPreferences', 'playstyleDecide', 'playstyleUndecide', 'playstyleSetDoing', 'playstyleSetFavourites', 'playstyleClear',
  'tradingWatch', 'tradingUnwatch', 'tradingSearch', 'tradingStart', 'tradingRecord', 'tradingTakeBack', 'tradingFinish', 'tradingReopen',
  'tradingRemove', 'tradingTestAlert', 'portfolioOwnSave', 'portfolioRecord', 'portfolioRemove', 'portfolioCount', 'portfolioMark',
  'marketGet', 'marketAnswer', 'marketRecord', 'marketUndo', 'settingsGet', 'settingsSet', 'licenseGet', 'licenseActivate', 'licenseOverride',
  'checkFileSave',
];

// Without premium these answer that they are locked, or leave their prices away, in any market.
const PAID = [
  'upgradesGet', 'progressFocus', 'tradingGet', 'tradingSeries', 'tradingItem', 'tradingTrades',
  'setupGet at a boss in the Wilderness', 'setupGet at a boss with more inventories', 'setupGet at a boss where something stays at home',
];

// These have nothing to do in the worlds of channels.js: no character of the same name waits to be claimed, and the sync and the
// licence there are stand-ins. All others do what they are asked, or two answers alike would say nothing.
const IDLE = ['portfolioOwnSave', 'accountsAdd', 'licenseActivate', 'licenseOverride'];

// What is asked in a world: [{ name, title, asked, set }], what is only read before what changes something.
const READS = [
  ...[...PRICED, ...PLAIN].filter((name) => !CHANGES.includes(name)).map((name) => ({ name, title: name })),
  ...ASKED_TOO.map(({ about, ...question }) => ({ ...question, title: `${question.name} ${about}` })),
];
const QUESTIONS = [...READS, ...CHANGES.map((name) => ({ name, title: name }))];
const PRICED_QUESTIONS = QUESTIONS.filter(({ name }) => PRICED.includes(name));

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const prices = {};
const figures = {};
const opened = {}; // the worlds that were asked, each once
let faults; // what the app logs as an error

// Every time in seconds or in milliseconds is a larger number than this, and every price and rate a smaller one.
const ANY_TIME = 1_000_000_000;

// A world takes a second or more, on a slow machine many. Nothing here waits for a clock, so nothing is cut short by one.
const NO_LIMIT = 0;

// Opens a world, asks it everything and closes it. → { answers: { [title]: what the page got }, refused: { [title]: why there is
// no answer }, told: what the alerts told in two minutes, sent: what the page was sent, requested, files, faults, market: what is
// known of the account }
async function ask({ market, which, unlocked }) {
  faults.mockClear();
  const world = await openChannels({ market, prices: which === null ? null : prices[which], unlocked });
  const [answers, refused] = [{}, {}];
  const put = async ({ name, title, asked, set }) => {
    try {
      answers[title] = await world.ask(name, asked, set);
    } catch (error) {
      refused[title] = String(error?.message ?? error);
    }
  };
  try {
    for (const question of READS) await put(question);
    await world.tick();
    await world.tick();
    const told = [...world.notified];
    for (const question of QUESTIONS.slice(READS.length)) await put(question);
    return {
      answers, refused, told, sent: [...world.sent], requested: [...world.requested], files: await world.files(),
      faults: faults.mock.calls.map((parts) => parts.join(' ')), market: world.markets.marketOf(ACCOUNT),
    };
  } finally {
    await world.close();
  }
}

const worldOf = (market, which, unlocked) => {
  opened[`${market} ${which} ${unlocked}`] ??= ask({ market, which, unlocked });
  return opened[`${market} ${which} ${unlocked}`];
};

const isRefusal = (answer) => [null, undefined, false].includes(answer) || answer.ok === false
  || Object.hasOwn(answer, 'locked') || Object.hasOwn(answer, 'error');

const pricesIn = (value, set) => [...new Set(numbersIn(value).filter((number) => set.has(number)))];

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: NOW });
  faults = vi.spyOn(console, 'error').mockImplementation(() => {});
  const ids = await pricedIds();
  for (const which of ['first', 'second']) {
    prices[which] = oddPrices(which, ids);
    figures[which] = figuresOf(prices[which]);
  }
}, NO_LIMIT);

afterAll(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('the table', () => {
  it('every channel of the app stands in the table', () => {
    expect([...PRICED, ...Object.keys(FREE), ...PLAIN].sort()).toEqual(Object.keys(CHANNELS).sort());
  });

  it('every channel but the free ones is asked, once and by its name', () => {
    const more = [
      'as the wiki lists it', 'in the Wilderness', 'in the Wilderness with the rule off', 'in the Wilderness as the wiki lists it',
      'for a task in the Wilderness with the rule off', 'with more than there is room for', 'at a boss in the Wilderness',
      'at a boss with more inventories', 'at a boss where something stays at home',
    ].map((about) => `setupGet ${about}`).concat('progressGoal with things to buy');

    expect(QUESTIONS.map(({ title }) => title).sort()).toEqual([...PRICED, ...PLAIN, ...more].sort());
  });
});

describe('the two sets of prices', () => {
  // By numbers worked out by hand: what these two overlook, no test below can find.
  it('are looked for in every part of an answer', () => {
    const answer = { gp: 385, text: 'about 1,070,570 gp for 40', rows: [{ at: 7, note: null, isNew: true }, '1006548', [12.5]] };

    expect(numbersIn(answer)).toEqual([385, 1_070_570, 40, 7, 1_006_548, 12.5]);
  });

  it('are known with their times and with what lies between two prices', () => {
    // Shark, item 385: bought at 1,006,548 and sold at 916,526, and 30 days ago at 704,262 and 704,224.
    const [middle, middleBefore] = [961_537, 704_243];
    const came = NOW - 8 * 60_000 - 23_457;
    const second = Math.floor(came / 1000);

    for (const figure of [1_006_548, 916_526, middle, 704_262, 704_224, middleBefore, 7_000_001, 51_061, 590_021, 52_009, 410_029]) {
      expect(figures.first, String(figure)).toContain(figure);
    }
    // When all of it came, when Shark was last bought, and the last step of a history.
    for (const time of [came, second - 31, (second - 31) * 1000, second - 13, (second - 13) * 1000]) {
      expect(figures.first, String(time)).toContain(time);
    }
  });

  it('share no figure', () => {
    expect([...figures.first].filter((figure) => figures.second.has(figure))).toEqual([]);
  });

  it('hold no number of the game', async () => {
    const found = (await gameNumbers()).filter((number) => figures.first.has(number) || figures.second.has(number));

    expect(found).toEqual([]);
  });

  it('hold no number of an answer that was made without prices', async () => {
    const world = await worldOf('main', null, true);

    expect(world.refused).toEqual({});
    for (const [title, answer] of Object.entries(world.answers)) {
      expect([...pricesIn(answer, figures.first), ...pricesIn(answer, figures.second)], title).toEqual([]);
    }
  }, NO_LIMIT);
});

for (const unlocked of [true, false]) {
  for (const market of ['main', 'hardcore', 'unknown']) {
    describe(`${market}, ${unlocked ? 'with' : 'without'} premium`, () => {
      const isMain = market === 'main';
      const worlds = {};
      const isLocked = ({ title }) => !unlocked && PAID.includes(title);
      const isPriced = (question) => PRICED.includes(question.name) && !isLocked(question);

      beforeAll(async () => {
        for (const which of ['first', 'second']) worlds[which] = await worldOf(market, which, unlocked);
      }, NO_LIMIT);

      it('every channel answers, and nothing goes wrong', () => {
        for (const which of ['first', 'second']) {
          expect(worlds[which].refused).toEqual({});
          expect(worlds[which].faults).toEqual([]);
          expect(Object.keys(worlds[which].answers)).toEqual(QUESTIONS.map(({ title }) => title));
          expect(worlds[which].market).toBe(market);
        }
      });

      if (unlocked) {
        it('every channel does what it is asked', () => {
          const refusing = Object.entries(worlds.first.answers).filter(([, answer]) => isRefusal(answer)).map(([title]) => title);
          // Farming a boss is a goal by what the boss earns. An account that is given no rates has no such goal to ask for. One of
          // unknown market has no period that a record could be of, and "not sure" is no answer that could be taken back.
          const more = { main: [], hardcore: ['progressGoal'], unknown: ['progressGoal', 'marketRecord', 'marketUndo'] }[market];
          expect(refusing.sort()).toEqual([...IDLE, ...more].sort());
        });
      }

      if (isMain) {
        for (const { title } of PRICED_QUESTIONS.filter(isPriced)) {
          it(`${title} follows the prices`, () => {
            expect(worlds.second.answers[title]).not.toEqual(worlds.first.answers[title]);
            // The time at which the prices came is not enough: a price or a rate of its own set is in each.
            for (const which of ['first', 'second']) {
              expect(pricesIn(worlds[which].answers[title], figures[which]).filter((figure) => figure < ANY_TIME)).not.toEqual([]);
            }
          });
        }
      }

      for (const question of QUESTIONS) {
        const { title } = question;
        if (isMain && isPriced(question)) continue;

        it(`${title} says the same whatever the prices are`, () => {
          expect(worlds.second.answers[title]).toEqual(worlds.first.answers[title]);
        });

        it(`${title} holds no figure of the price sets`, () => {
          expect(pricesIn(worlds.first.answers[title], figures.first)).toEqual([]);
        });
      }

      if (isMain && unlocked) {
        // What each of these questions is asked for: a part of a setup that follows the prices.
        const alternatives = ({ result }) => Object.values(result.slots).map(({ rows }) => rows);
        it.each([
          ['as the wiki lists it', alternatives],
          ['in the Wilderness', ({ result }) => result.risk.keptItems],
          ['in the Wilderness with the rule off', ({ result }) => result.risk.lost],
          ['in the Wilderness as the wiki lists it', alternatives],
          ['for a task in the Wilderness with the rule off', ({ result }) => result.special.map(({ risk }) => risk)],
          ['with more than there is room for', ({ result }) => result.inventories.flatMap(({ overflow }) => overflow)],
          ['at a boss in the Wilderness', ({ variants }) => variants.map(({ coverage }) => coverage)],
          ['at a boss with more inventories', ({ extras }) => extras.map(({ risk }) => risk.total)],
          ['at a boss where something stays at home', ({ result }) => result.risk.leftOut],
        ])('a setup %s shows what it is asked for', (about, partOf) => {
          const [first, second] = [worlds.first, worlds.second].map(({ answers }) => partOf(answers[`setupGet ${about}`]));

          expect(second).not.toEqual(first);
        });

        it('what the player had set for one question is not left for the next', () => {
          expect(worlds.first.answers.settingsSet).toMatchObject({ setupMode: 'bank', wildernessRiskOff: [] });
        });

        it('Bank and GE Trading wait for nothing any more', () => {
          for (const { answers } of [worlds.first, worlds.second]) {
            expect([answers.portfolioGet.needs, answers.portfolioGet.month, answers.tradingGet.best.state]).toEqual(['ready', 'ready', 'ready']);
          }
        });

        it('the player is told of a trade and of gear, and the prices are asked for', () => {
          for (const [which, item] of [['first', 'Shark'], ['second', 'Anglerfish']]) {
            const { told, requested } = worlds[which];
            expect(told).toHaveLength(2);
            expect(told[0].title).toMatch(new RegExp(`^${item}: about [\\d.]+[KM]? gp expected$`));
            expect(told[1].title).toMatch(/^\d+ things about your gear$/);
            for (const asked of [/^prices$/, /^prices-5m$/, /^prices-1h$/, /^money-making$/, /timeseries\?id=/, /1h\?timestamp=/]) {
              expect(requested).toContainEqual(expect.stringMatching(asked));
            }
          }
        });

        it('the page is told that the rest of Bank has come', () => {
          for (const { sent } of [worlds.first, worlds.second]) {
            expect(sent).toContainEqual({ event: 'portfolio-checked', payload: { accountId: ACCOUNT } });
          }
        });
        return;
      }

      it('nobody is told of a trade or of gear', () => {
        expect([...worlds.first.told, ...worlds.second.told]).toEqual([]);
      });

      it('the page is sent nothing that depends on a price', () => {
        expect(worlds.second.sent).toEqual(worlds.first.sent);
        expect(pricesIn(worlds.first.sent, figures.first)).toEqual([]);
      });

      if (isMain) return;

      it('nothing is written that depends on a price', () => {
        const kept = ['accounts', 'market', 'portfolio', 'trades'].map((folder) => `${folder}/${ACCOUNT}.json`);

        expect(Object.keys(worlds.first.files)).toEqual(expect.arrayContaining([...kept, 'settings.json']));
        expect(worlds.second.files).toEqual(worlds.first.files);
      });

      it('no price is asked for', () => {
        const requested = new Set([...worlds.first.requested, ...worlds.second.requested]);

        expect([...requested].filter((name) => GATED.includes(name) || name.startsWith('http'))).toEqual([]);
      });
    });
  }
}

describe('an account that was only seen in a League', () => {
  it('is unknown', async () => {
    const seen = await worldOf('league', 'first', true);
    const unknown = await worldOf('unknown', 'first', true);

    expect(seen.market).toBe('unknown');
    expect(seen.answers).toEqual(unknown.answers);
    expect(seen.told).toEqual(unknown.told);
    expect(new Set(seen.requested)).toEqual(new Set(unknown.requested));
  }, NO_LIMIT);
});

describe('the source', () => {
  const filesIn = (dir) => readdirSync(path.join(root, dir), { recursive: true })
    .map((name) => `${dir}/${String(name).replaceAll('\\', '/')}`).filter((file) => file.endsWith('.js'));
  // The code of a file without its comments.
  const codeOf = (file) => readFileSync(path.join(root, file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '');
  const naming = (pattern) => filesIn('src').filter((file) => pattern.test(codeOf(file))).sort();

  it('names the address of the prices only where they are fetched', () => {
    expect(naming(/\bPRICES_BASE\b/)).toEqual(['src/main/portfolio/past.js', 'src/main/wiki/index.js', 'src/main/wiki/prices.js']);
    expect(naming(/prices\.runescape\.wiki/)).toEqual(['src/main/wiki/prices.js']);
  });

  // By the name alone and not by its call, since a file can import it under another one.
  it('makes the histories and the prices of 30 days and of a day ago in index.js alone', () => {
    expect(naming(/(?<!function )\bcreateTimeseriesCache\b/)).toEqual(['src/main/index.js']);
    expect(naming(/(?<!function )\bcreatePastPrices\b/)).toEqual(['src/main/index.js']);
  });

  // The names under which code holds prices as they come, whatever the form of the function that is given them. The desk of Bank is
  // handed the prices of 30 days ago as `past`. What the gate gives it and what it hands on is called that too, so for that name only
  // what the desk is made from is read.
  const PRICES_AS_THEY_COME = /\b(?:datasets|timeseries|pastPrices|dayPrices)\b/g;
  const DESK_OF_BANK = /\b(?:function createPortfolioDesk|const createPortfolioDesk =)\s*\((.*?)\)\s*(?:=>\s*)?\{\n/s;
  function pricesHeldBy(code) {
    const parts = DESK_OF_BANK.exec(code)?.[1] ?? '';
    return [...new Set([...code.match(PRICES_AS_THEY_COME) ?? [], ...parts.match(/\bpast\b/g) ?? []])];
  }

  it.each([
    ['a function', 'function createX({ gate, timeseries }) {\n  return 1;\n}', ['timeseries']],
    ['a function on one line', 'function createX({ timeseries }) { return timeseries; }', ['timeseries']],
    ['an arrow function', "const createX = ({ gate, datasets }) => datasets.get('prices');", ['datasets']],
    ['a method', 'const desk = {\n  view({ pastPrices }) {\n    return pastPrices.held();\n  },\n};', ['pastPrices']],
    ['all parts under one name', 'function createX(parts) {\n  return parts.timeseries;\n}', ['timeseries']],
    ['the desk of Bank', 'export function createPortfolioDesk({\n  store, past, emit = () => {}, now,\n}) {\n  past.ask();\n}', ['past']],
    ['the desk of Bank as an arrow function', 'export const createPortfolioDesk = ({ past }) => {\n  past.ask();\n};', ['past']],
    ['nothing but the gate', 'function createPortfolioDesk({ gate }) {\n  const { past } = gate.pricesOf(id);\n  return past.held();\n}', []],
  ])('knows prices as they come in %s', (form, code, found) => {
    expect(pricesHeldBy(code)).toEqual(found);
  });

  for (const file of ['src/main/engines.js', ...filesIn('src/main/trading'), 'src/main/portfolio/desk.js']) {
    it(`${file} is given no prices but those of the gate`, () => {
      expect(pricesHeldBy(codeOf(file))).toEqual([]);
    });
  }
});
