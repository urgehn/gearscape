// What an account has completed, counted so a watcher can tell when something new is finished (the
// completion-sound feature, main/progressWatch.js). Three counts that only ever rise as the player
// finishes things: quests finished, Achievement Diary tiers done, and Combat Achievement tasks
// completed. The Slayer task is watched on its own (main/slayerWatch.js); this covers the rest.
//
// A count is null while its section is not known yet — the account has no such section, or it has
// not been synced in this session. This matters because the sections of an account arrive over
// several sync cycles (sync applies partials): a count that started as a number would jump from 0
// to its real value as the section loads and look like a burst of completions. null keeps the
// watcher quiet until a section is first seen; see main/progressWatch.js.

import { sectionValue } from '../account.js';
import { questKey } from '../requirements/evaluate.js';
import { DIARY_TIERS } from './diaries.js';

const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const listOf = (value) => (Array.isArray(value) ? value : []);
// The three states the game and the app give a quest. A value that is none of them is not a state
// (questStateIn skips it), so it neither counts nor hides a finished quest from the other source.
const QUEST_STATES = ['NOT_STARTED', 'IN_PROGRESS', 'FINISHED'];

export const COMPLETION_KINDS = Object.freeze(['quests', 'diaries', 'ca']);

// The quests the account has finished, from the synced section and the states set by hand, each
// quest counted once. The synced state wins over a manual one, and a value that is no quest state
// is passed over, as findQuestState reads it. null when neither source is present.
function questsFinished(account) {
  const synced = sectionValue(account, 'quests');
  const manual = account?.manual?.quests;
  if (!isRecord(synced) && !isRecord(manual)) return null;
  const states = new Map();
  for (const record of [manual, synced]) {
    if (!isRecord(record)) continue;
    for (const [name, state] of Object.entries(record)) {
      const key = questKey(name);
      if (key !== '' && QUEST_STATES.includes(state)) states.set(key, state);
    }
  }
  let count = 0;
  for (const state of states.values()) if (state === 'FINISHED') count += 1;
  return count;
}

// The Achievement Diary tiers the account has done: a tier counts where its value is true, as
// evaluateDiary reads it (threeValued: only true is met). null without the section.
function diaryTiersDone(account) {
  const diaries = sectionValue(account, 'diaries');
  if (!isRecord(diaries)) return null;
  let count = 0;
  for (const area of Object.values(diaries)) {
    if (!isRecord(area)) continue;
    for (const tier of DIARY_TIERS) if (area[tier] === true) count += 1;
  }
  return count;
}

// The Combat Achievement tasks the account has completed: the sum of each tier's `completed` count,
// which the exporter writes into the ca section. Needs no wiki data (caPoints does; this does not).
// null without the section.
function caTasksDone(account) {
  const section = sectionValue(account, 'ca');
  if (!isRecord(section)) return null;
  let count = 0;
  for (const tier of listOf(section.tiers)) {
    if (isRecord(tier) && Number.isInteger(tier.completed) && tier.completed > 0) count += tier.completed;
  }
  return count;
}

// The counts of what the account has completed, by kind: a number, or null where the kind's section
// is not known yet. Each number only rises as things are finished.
export function completionCounts(account) {
  return { quests: questsFinished(account), diaries: diaryTiersDone(account), ca: caTasksDone(account) };
}

// The kinds whose count rose from `before` to `now` — so something of that kind was completed. A
// kind counts only where both are numbers: a section first appearing (null before a number) is not
// a completion, and neither is a count that falls. Empty without a record on either side.
export function completionGains(before, now) {
  if (!isRecord(before) || !isRecord(now)) return [];
  return COMPLETION_KINDS.filter((kind) => Number.isInteger(before[kind]) && Number.isInteger(now[kind]) && now[kind] > before[kind]);
}

// The baseline to hold after seeing `now`. Per kind: a section first seen (a number where the
// baseline was null) is adopted as the baseline, so its appearance is never a completion; after
// that the higher of the two is kept, so a momentary bad read that lowers a count does not make its
// recovery look like a fresh completion; a count that goes back to null (a section lost) keeps the
// baseline it had.
export function nextBaseline(before, now) {
  const result = {};
  for (const kind of COMPLETION_KINDS) {
    const was = before?.[kind];
    const is = now?.[kind];
    if (!Number.isInteger(is)) result[kind] = Number.isInteger(was) ? was : null;
    else if (!Number.isInteger(was)) result[kind] = is;
    else result[kind] = Math.max(was, is);
  }
  return result;
}
