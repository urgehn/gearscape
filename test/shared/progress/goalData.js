// Test data of the goals (stage 3b part 1, task 7): the progress catalogue of the fixtures with the
// shipped milestones, the synthetic accounts in the forms of the dry run (plan 5.12), the boss rows
// of the boss list for such an account, and the goals built from all of it. Every account is
// "Test Main" with one of the four synthetic banks; nothing here is real account data.
import { readFileSync } from 'node:fs';
import { testAccount } from '../../../scripts/smoke-profile.mjs';
import { applyPartial, emptyAccount } from '../../../src/shared/account.js';
import { buildReadiness, killCount } from '../../../src/shared/bosses/readiness.js';
import { buildProgressCatalogue } from '../../../src/shared/progress/catalogue.js';
import { buildGoals } from '../../../src/shared/progress/goals.js';
import { summariseVariants } from '../../../src/shared/setup/buildSetup.js';
import { reqContext } from '../../../src/shared/setup/context.js';
import { FIXTURE_NOW, catalogue as bossCatalogue, contextFor, index, prices, readinessCall } from '../setup/data.js';
import { DIARY_FIXTURES, caCompletion, caPage, caRows, diaryPage, globals, guidePage, questListHtml, questRows, unlocksPage } from './data.js';

const json = (file) => JSON.parse(readFileSync(new URL(file, import.meta.url), 'utf8'));
export const questNames = () => json('../../../src/shared/data/quest-names.json');
export const milestones = () => json('../../../src/shared/data/milestones.json');
const bossKeys = () => json('../../../src/shared/data/boss-keys.json');
// The table of transports, whose item methods make a diary reward one that matters (D15).
export const transports = () => once('transports', () => json('../../../src/shared/data/transports.json'));

const built = new Map();
const once = (key, build) => {
  if (!built.has(key)) built.set(key, build());
  return built.get(key);
};

// The value of progress-pages over the fixture pages, with the wiki's globals.
function pagesValue() {
  const pages = [...DIARY_FIXTURES.map(diaryPage), guidePage(), unlocksPage(), caPage(), caCompletion()];
  return {
    pages: Object.fromEntries(pages.map((page) => [page.title, { revid: page.revid, timestamp: page.timestamp, content: page.content }])),
    order: pages.map((page) => page.title),
    globals: globals(),
  };
}

// → the values of the four progress datasets over the fixtures, as the registry holds them (plan
// 5.4): { quests, 'quest-list', 'progress-pages', 'combat-achievements' }, built once.
export const progressDatasetValues = () => once('dataset values', () => ({
  quests: { rows: questRows() },
  'quest-list': { html: questListHtml() },
  'progress-pages': pagesValue(),
  'combat-achievements': { tasks: caRows().map(({ name, tier, monster, id, type, task }) => ({ name, tier, monster, id, type, task })) },
}));

// → the ProgressCatalogue of the fixtures and the shipped milestones.json, built once.
export const progressCatalogue = () => once('catalogue', () => {
  const values = progressDatasetValues();
  return buildProgressCatalogue({
    quests: values.quests,
    questList: values['quest-list'],
    pages: values['progress-pages'],
    caTasks: values['combat-achievements'],
    milestones: milestones(),
    questNames: questNames(),
    bossKeys: bossKeys(),
    index: index(),
  });
});

// The forms of the dry run (plan 5.12) this task's tests use:
//   full        the exporter's skills, bank, quests, diaries and Combat Achievements with the task list
//   tiersOnly   as full, Combat Achievements without the task list
//   noExporter  skills from the hiscores (with xp), the bank from Quest Helper; no quests, diaries or ca
//   manual      as noExporter, with the states set by hand and the marks `manual` gives
export const GOAL_FORMS = Object.freeze(['full', 'tiersOnly', 'noExporter', 'manual']);
const AT = FIXTURE_NOW;

// → an account of the bank in a form, stored through the account model as the app would hold it.
// manual: { quests, unlocks } set by hand, merged over the empty entries. openQuests: quests left
// open besides the profile's one (testAccount). activities: the kill counts of the hiscores by the
// boss's hiscores name.
// The same arguments give the same account object, so that its boss rows are built once.
export function goalAccount(bankName, form, { manual = {}, openQuests = [], activities = null } = {}) {
  return once(`account ${JSON.stringify([bankName, form, manual, openQuests, activities])}`, () => makeAccount(bankName, form, { manual, openQuests, activities }));
}

function makeAccount(bankName, form, { manual, openQuests, activities }) {
  if (!GOAL_FORMS.includes(form)) throw new Error(`no form "${form}"; the forms are ${GOAL_FORMS.join(', ')}`);
  const exporter = form === 'full' || form === 'tiersOnly';
  const partial = testAccount(bankName, AT, { progress: exporter ? form : 'none', openQuests });
  const sections = {
    ...(exporter
      ? partial.sections
      : {
        skills: { ...partial.sections.skills, source: 'hiscores' },
        bank: { ...partial.sections.bank, source: 'questhelper' },
      }),
    ...(activities === null ? {} : { activities: { value: activities, at: AT, source: 'hiscores' } }),
  };
  const { account } = applyPartial(emptyAccount('rsn:test main', 'Test Main'), { ...partial, modeSource: exporter ? 'exporter' : 'hiscores', sections }, AT);
  return {
    ...account,
    manual: { ...account.manual, quests: { ...(manual.quests ?? {}) }, unlocks: { ...(manual.unlocks ?? {}) } },
  };
}

// → [BossRow] of the boss list for an account, built as the engines build them (src/main/engines.js,
// buildRows) over the boss catalogue of the setup fixtures; kept per account object.
const rowsMade = new WeakMap();
export function bossRowsFor(account) {
  if (rowsMade.has(account)) return rowsMade.get(account);
  const ctx = contextFor(account);
  const rows = bossCatalogue().bosses.map((entry) => {
    const call = readinessCall(entry, account);
    return {
      ...buildReadiness(entry, ctx, call, entry.activity ? summariseVariants(ctx, call) : null),
      key: entry.key,
      name: entry.name,
      wikiPage: entry.wikiPage,
      activityId: `boss:${entry.key}`,
      onTask: call.taskCtx.own ?? call.taskCtx.onTask,
    };
  });
  rowsMade.set(account, rows);
  return rows;
}

// → the context evaluateReq reads for the goals of an account: the account, what it holds, the kill
// counts of the boss catalogue and the progress catalogue's tables.
export function goalCtx(account, catalogue = progressCatalogue()) {
  const { questPoints, caTiers, questParts } = catalogue;
  const bosses = bossCatalogue().bosses;
  const kcOf = (key) => {
    const entry = bosses.find((boss) => boss.key === key);
    return entry ? killCount(entry, account) : null;
  };
  return reqContext(contextFor(account, { questPoints, caTiers, questParts }), { kcOf });
}

// → the context goalPanel() and the views read for an account (plan 5.7): what it holds, the
// item index and the prices of the setup fixtures, its boss rows, its goals, a SlayerView of the
// test and the shipped table of transports.
export function panelCtx(account, { goals = goalsFor(account), task = null, rows = bossRowsFor(account) } = {}) {
  return { account, reqCtx: goalCtx(account), index: index(), prices: prices(), rows, goals, task, transports: transports() };
}

// → the account with some sections replaced or added: { name: value } (a value of null takes the
// section out), each dated and sourced as the account's skills are.
export function withSections(account, values) {
  const { at, source } = account.sections.skills;
  const sections = { ...account.sections };
  for (const [name, value] of Object.entries(values)) {
    if (value === null) delete sections[name];
    else sections[name] = { value, at, source };
  }
  return { ...account, sections };
}

// → the goals of an account, over the fixtures: rows (or the boss rows built for it), the boss
// entries of the setup fixtures, a SlayerView of the test (null for none) and the shipped table
// of transports.
export function goalsFor(account, { rows = bossRowsFor(account), task = null, catalogue = progressCatalogue() } = {}) {
  return buildGoals({ account, catalogue, rows, entries: bossCatalogue().bosses, task, reqCtx: goalCtx(account, catalogue), transports: transports() });
}
