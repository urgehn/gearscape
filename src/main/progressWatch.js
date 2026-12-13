// Notices when the active account finishes something — a quest, an Achievement Diary tier or a
// Combat Achievement task — and sends one 'progress-completed' event, which the renderer answers
// with a short sound (the completion-sound feature). The Slayer task is watched on its own
// (slayerWatch.js), so a finished task is not counted here.
//
// Like the Slayer watcher: nothing is announced before the first sync cycle of the session has read
// the files, and the first counts seen for an account — or for one that has just become active —
// are its baseline. Two more things keep it quiet when it should be (completion.js carries the
// detail): a kind's section first appearing is adopted as the baseline, not counted as a burst of
// completions, which matters because the sections of an account arrive over several sync cycles;
// and the baseline only rises, so a momentary bad read that lowers a count does not make its
// recovery look like a fresh completion.

import { completionCounts, completionGains, nextBaseline } from '../shared/progress/completion.js';

const EVENT = 'progress-completed';

const messageOf = (error) => (error instanceof Error ? error.message : String(error));

// emit(event, payload): sends an event to the window. → { observe(account, syncState) }
export function createProgressWatch({ emit }) {
  if (typeof emit !== 'function') throw new TypeError('createProgressWatch: emit must be a function');

  let held = null; // { id, counts }: the account watched and the highest counts seen for it

  // account: the active account, or null when there is none. syncState: sync.state().
  function observe(account, syncState) {
    // Before the first cycle the account shows what an earlier run stored.
    if (!(Number.isInteger(syncState?.cycles) && syncState.cycles > 0)) return;
    if (account === null || account === undefined) {
      held = null;
      return;
    }

    const counts = completionCounts(account);
    if (held === null || held.id !== account.id) {
      held = { id: account.id, counts };
      return;
    }
    const before = held.counts;
    held.counts = nextBaseline(before, counts);
    const kinds = completionGains(before, counts);
    if (kinds.length === 0) return;

    try {
      emit(EVENT, { accountId: account.id, kinds });
    } catch (error) {
      console.error('Completion was not delivered:', messageOf(error));
      return;
    }
    // One line per event, for a log to read against. It names neither the account nor the counts.
    console.info(`progress completed: ${kinds.join(', ')}`);
  }

  return { observe };
}
