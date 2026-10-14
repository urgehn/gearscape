// Notices a new Slayer task (amendment 11.8). The main process hands the watcher the active
// account after everything that can have changed it; the watcher compares the task with the
// last one it knew and sends at most one 'slayer-task-changed' event. The renderer answers
// that with a banner, or with a switch to the Slayer view when the payload asks for one.
//
// Three things it must not do. Announce the task the app starts with: the account on disk can
// be a day old, so nothing is compared before the first sync cycle of the session has read the
// files, and the first task seen after that is the baseline. Announce the task of an account
// that just became active: its first task is its baseline too. Switch the view for a task that
// may be minutes old: only a task the exporter reported asks for the view.

import { reason } from '../shared/setup/reasons.js';
import { taskChange, taskMoment } from '../shared/slayer/change.js';

const EVENT = 'slayer-task-changed';
// The sources a Slayer section can come from. The source is text from an account file, so
// any other is logged in these words and not as it stands.
const SOURCES = ['exporter', 'runelite'];
const OTHER_SOURCE = 'another source';

const messageOf = (error) => (error instanceof Error ? error.message : String(error));

// settings: the app settings ({ get() }); slayerAutoOpen is read when a task changes.
// emit(event, payload): sends an event to the window.
// → { observe(account, syncState) }
export function createSlayerWatch({ settings, emit }) {
  if (typeof settings?.get !== 'function') throw new TypeError('createSlayerWatch: settings must be the app settings');
  if (typeof emit !== 'function') throw new TypeError('createSlayerWatch: emit must be a function');

  let held = null; // { id, moment }: the account watched, and the last moment of its task that was known

  // The payload of the event (plan 5.8). kind: 'new' | 'done'. before, now: the moments.
  function payloadOf(accountId, kind, before, now) {
    const isNew = kind === 'new';
    const reasons = isNew
      ? [reason('SLAYER_TASK_CHANGED', { task: now.name, amount: now.amount }), ...(now.canLag ? [reason('SLAYER_LAG')] : [])]
      : [reason('SLAYER_TASK_DONE', { task: before.name })];
    return {
      accountId,
      kind,
      task: isNew ? { name: now.name, amount: now.amount } : null,
      previous: before.key === null ? null : { name: before.name },
      canLag: now.canLag,
      // The view is asked for only where the task is seconds old and the user has not said no.
      open: isNew && !now.canLag && settings.get().slayerAutoOpen === true,
      reasons,
    };
  }

  // account: the active account, or null when there is none. syncState: sync.state().
  function observe(account, syncState) {
    // Before the first cycle the account shows what an earlier run stored.
    if (!(Number.isInteger(syncState?.cycles) && syncState.cycles > 0)) return;
    if (account === null || account === undefined) {
      held = null;
      return;
    }

    const section = account.sections?.slayer;
    const now = taskMoment(section);
    if (held === null || held.id !== account.id) {
      held = { id: account.id, moment: now };
      return;
    }
    const before = held.moment;
    // A moment that is not known says nothing: the task before it stays the one to compare with.
    if (now.known) held.moment = now;
    const kind = taskChange(before, now);
    if (kind === null) return;

    // The baseline has moved already, so an event that cannot be sent is not sent again.
    const payload = payloadOf(account.id, kind, before, now);
    try {
      emit(EVENT, payload);
    } catch (error) {
      console.error('Slayer task change was not delivered:', messageOf(error));
      return;
    }
    // One line per event, to read a report of "it did not open" against. It names neither the
    // task nor the account.
    const source = SOURCES.includes(section?.source) ? section.source : OTHER_SOURCE;
    console.info(`slayer task change: ${kind}, ${source}, ${payload.open ? 'opens' : 'does not open'} the view`);
  }

  return { observe };
}
