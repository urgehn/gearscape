// The result of an update check: every check that was planned, and what became of it. A check
// nobody came to is "not run", never "passed".
import { shortCommit } from './built.mjs';

const ENDED = 'the run ended before this check';

// checks: [{ id, what }], in the order they are taken. facts: what the run found out about its
// surroundings, for the reader. → the report the run fills in.
export function createReport(checks, say = () => {}) {
  const rows = new Map(checks.map(({ id, what }) => [id, { id, what, status: 'not run', detail: ENDED, skipped: false }]));
  const facts = {};
  const notes = [];

  function set(id, status, detail = '') {
    const row = rows.get(id);
    if (row === undefined) throw new Error(`the update check has no check "${id}"`);
    // A check seen to fail stays failed, whatever comes after it.
    if (row.status === 'failed') return;
    Object.assign(row, { status, detail, skipped: status === 'not run' });
    say(`${status.toUpperCase()}  ${row.what}${detail === '' ? '' : `: ${detail}`}`);
  }
  const report = {
    facts,
    pass: (id, detail) => set(id, 'passed', detail),
    fail: (id, detail) => set(id, 'failed', detail),
    // Left out on purpose. The reason is part of the result.
    skip: (id, why) => set(id, 'not run', why),
    note(text) {
      notes.push(text);
      say(`NOTE  ${text}`);
    },
    // Runs a check: it passes with what `run` gives as its detail, and fails with what it throws.
    async check(id, run) {
      try {
        const detail = await run();
        report.pass(id, detail ?? '');
        return true;
      } catch (error) {
        report.fail(id, error.message);
        return false;
      }
    },
    // The same for a check without which there is no way on: its failure ends the run.
    async need(id, run) {
      let failure = null;
      await report.check(id, async () => {
        try {
          return await run();
        } catch (error) {
          failure = error;
          throw error;
        }
      });
      if (failure !== null) throw failure;
    },
    // Whether nothing failed and nothing is missing. What was left out for a stated reason is not missing.
    sound: () => [...rows.values()].every(({ status, skipped }) => status === 'passed' || skipped),
    result: () => ({
      sound: report.sound(),
      facts: { ...facts },
      notes: [...notes],
      checks: [...rows.values()].map(({ id, what, status, detail }) => ({ id, what, status, detail })),
    }),
  };
  return report;
}

// updates: the 'update-status' events of the app, in their order: [{ state, version?, percent?, reason? }].
// → them in one line, a state that was told more than once in a row only once. The same state of
// another version, or an error for another reason, is told as one of its own.
export function trail(updates) {
  const steps = [];
  for (const { state, version, percent, reason } of updates) {
    const last = steps.at(-1);
    const same = last?.state === state && last.reason === reason && (last.version === version || last.version === undefined || version === undefined);
    if (!same) steps.push({ state, version, reason, percents: [] });
    if (percent !== undefined) steps.at(-1).percents.push(percent);
  }
  return steps.length === 0 ? 'none' : steps.map(({ state, version, reason, percents }) => {
    const [first, last] = [percents[0], percents.at(-1)];
    const how = first === undefined ? '' : first === last ? ` ${first}%` : ` ${first}% to ${last}%`;
    return `${state}${reason === undefined ? '' : ` (${reason})`}${version === undefined ? '' : ` ${version}`}${how}`;
  }).join(', ');
}

const cell = (text) => String(text).replace(/\s+/g, ' ').replace(/\|/g, '\\|').trim();
const FACTS = Object.freeze({
  windows: 'Windows', states: 'States of the updater before the update', statesAfter: 'States of the updater after the update', restart: 'The restart', views: 'Views opened',
});
const LIMITS = 'What this check cannot show: no licence is used, so in the updated app itself the paid views are seen locked, and only the smoke run opens them; the installer is not code-signed, and what Windows says to a user who downloads it with a browser is not seen; no game is played, so the file of the RuneLite plugin is an invented one; one version of Windows is tried.';

// result: report.result(); its facts name a commit only where the old version was built from it
// (built.mjs). → the summary a person reads on the page of the run.
export function markdown({ sound, facts, notes, checks }) {
  const [from, expect] = [facts.from ?? 'unknown', facts.expect ?? 'unknown'];
  const isBuild = facts.commit !== undefined;
  const lines = [
    `## Update check ${isBuild ? `of the build of ${shortCommit(facts.commit)}, numbered ${from},` : from} to ${expect}: ${sound ? 'passed' : 'FAILED'}`,
    '',
    ...(isBuild ? [`The version that is updated here was built from the commit ${facts.commit} and only carries the number ${from}, so that ${expect} is an update for it. This run says nothing of the app that was released under that number.`, ''] : []),
    '| Check | Result | What was seen |',
    '| --- | --- | --- |',
    ...checks.map(({ what, status, detail }) => `| ${cell(what)} | ${status === 'failed' ? '**failed**' : status} | ${cell(detail)} |`),
    '',
    ...Object.entries(FACTS).filter(([key]) => facts[key] !== undefined).map(([key, name]) => `- ${name}: ${cell(facts[key])}`),
    ...notes.map((note) => `- ${cell(note)}`),
    '',
    LIMITS,
    '',
  ];
  return lines.join('\n');
}
