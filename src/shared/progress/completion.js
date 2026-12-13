// What an account has completed, counted so a watcher can tell when something new is finished (the
// completion-sound feature, main/progressWatch.js). Three counts that only ever rise as the player
// finishes things: quests finished, Achievement Diary tiers done, and Combat Achievement tasks
// completed. The Slayer task is watched on its own (main/slayerWatch.js); this covers the rest.

import { sectionValue } from '../account.js';
import { questKey } from '../requirements/evaluate.js';
import { DIARY_TIERS } from './diaries.js';

const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const listOf = (value) => (Array.isArray(value) ? value : []);
const intOf = (value) => (Number.isInteger(value) ? value : 0);

export const COMPLETION_KINDS = Object.freeze(['quests', 'diaries', 'ca']);

// The quests the account has finished, from the synced section and the states set by hand, each
// quest counted once. The synced state wins over a manual one, as findQuestState reads it.
function questsFinished(account) {
  const states = new Map();
  for (const record of [account?.manual?.quests, sectionValue(account, 'quests')]) {
    if (!isRecord(record)) continue;
    for (const [name, state] of Object.entries(record)) {
      const key = questKey(name);
      if (key !== '') states.set(key, state);
    }
  }
  let count = 0;
  for (const state of states.values()) if (state === 'FINISHED') count += 1;
  return count;
}

// The Achievement Diary tiers the account has done: a tier counts where its value is true, as
// evaluateDiary reads it (threeValued: only true is met).
function diaryTiersDone(account) {
  const diaries = sectionValue(account, 'diaries');
  if (!isRecord(diaries)) return 0;
  let count = 0;
  for (const area of Object.values(diaries)) {
    if (!isRecord(area)) continue;
    for (const tier of DIARY_TIERS) if (area[tier] === true) count += 1;
  }
  return count;
}

// The Combat Achievement tasks the account has completed: the sum of each tier's `completed` count,
// which the exporter writes into the ca section. Needs no wiki data (caPoints does; this does not).
function caTasksDone(account) {
  let count = 0;
  for (const tier of listOf(sectionValue(account, 'ca')?.tiers)) {
    if (isRecord(tier) && Number.isInteger(tier.completed) && tier.completed > 0) count += tier.completed;
  }
  return count;
}

// The counts of what the account has completed, by kind. Each only rises as things are finished.
export function completionCounts(account) {
  return { quests: questsFinished(account), diaries: diaryTiersDone(account), ca: caTasksDone(account) };
}

// The kinds whose count rose from `before` to `now` — so something of that kind was completed.
// Empty when nothing rose or there is no baseline (before not counts). A count that falls (a
// correction, or an account read in a worse state) is no completion and is passed over.
export function completionGains(before, now) {
  if (!isRecord(before) || !isRecord(now)) return [];
  return COMPLETION_KINDS.filter((kind) => now[kind] > before[kind] && Number.isInteger(before[kind]) && Number.isInteger(now[kind]));
}

// The baseline to hold after seeing `now`: the higher of each count, so a momentary bad read that
// lowers a count does not make its later recovery look like a fresh completion.
export function maxCounts(before, now) {
  return Object.fromEntries(COMPLETION_KINDS.map((kind) => [kind, Math.max(intOf(before?.[kind]), intOf(now?.[kind]))]));
}
