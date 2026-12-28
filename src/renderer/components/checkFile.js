// "Check GearScape against the game", in the card of the data in Settings: saves what GearScape saw of the Grand Exchange
// between two times into a file (shared/exchange/checkFile.js), which the player holds against their own list. Closed until it
// is asked for: it is for whoever wants to test the app, and nobody needs it to use it.
//
// The page hands over two times and is told what came of it. Which place was picked it is not told.
import { CHECK_SPAN_MS } from '../../shared/exchange/checkFile.js';
import { html } from '../html.js';
import { fold, foldOpen } from './fold.js';

const MINUTE_MS = 60_000;
const SPAN_AT_FIRST_MS = 6 * 60 * MINUTE_MS;

const TEXTS = {
  saved: 'Saved.',
  'nothing-seen': 'GearScape saw no offers between those times.',
  'not-read': "GearScape couldn't read its notes. Try again.",
  'not-saved': "The file couldn't be saved. Try another folder.",
  'wrong-order': '"From" has to be before "To".',
  'too-long': 'Pick 7 days or less.',
};

const twoDigits = (value) => String(value).padStart(2, '0');

// A time as a field of the type datetime-local holds it: by the clock of the computer, to the minute.
function fieldTime(ms) {
  const time = new Date(ms);
  const day = [time.getFullYear(), twoDigits(time.getMonth() + 1), twoDigits(time.getDate())].join('-');
  return `${day}T${twoDigits(time.getHours())}:${twoDigits(time.getMinutes())}`;
}

// What stands in the two fields: what was typed, else the last six hours with the minute that runs.
const timesOf = ({ now, checkFrom, checkTo }) => {
  const thisMinute = Math.floor(now / MINUTE_MS) * MINUTE_MS;
  return { from: checkFrom ?? fieldTime(thisMinute - SPAN_AT_FIRST_MS), to: checkTo ?? fieldTime(thisMinute + MINUTE_MS) };
};

// The text of what came of the last press, or '' while there is nothing to say. state.checkSaid: a key of TEXTS.
function said({ checkSaid }) {
  if (!Object.hasOwn(TEXTS, checkSaid ?? '')) return '';
  return checkSaid === 'saved' ? html`<span role="status">${TEXTS.saved}</span>` : html`<span class="form-error" role="alert">${TEXTS[checkSaid]}</span>`;
}

function body(state) {
  const { from, to } = timesOf(state);
  return html`<p>Played for a while and want to know if GearScape got your offers right? Save a file of what it saw and compare it with your own list.</p>
    <p>It has your Grand Exchange offers between the two times and the gear Bank wrote down from them: item, price, amount, gp and how many minutes in. It also says when you logged in, when GearScape was closed, if the world was an ordinary or a Hardcore one, and if GearScape took it for your own save. If you played more than one account they are called 1 and 2. Your names, account numbers, experience, world numbers and dates aren't in it. Nothing is sent anywhere.</p>
    <div class="form-row check-file-times">
      <label for="check-from">From</label>
      <input type="datetime-local" class="input-full input-inline" id="check-from" data-input="check-from" value="${from}">
      <label for="check-to">To</label>
      <input type="datetime-local" class="input-full input-inline" id="check-to" data-input="check-to" value="${to}">
      <button type="button" class="btn btn-sm" data-action="save-check-file"${state.checkSaving ? html` disabled` : ''}>Save a check file</button>
    </div>
    <div class="form-message">${said(state)}</div>`;
}

// state: { now, checkFrom?, checkTo?, checkSaving?, checkSaid?, shared? }
export const checkFileFold = (state) =>
  html`<div id="check-file">${fold('check', 'Check GearScape against the game', foldOpen(state, 'check'), body(state), 'check-file')}</div>`;

// The state of the page keeps what was typed, so a page that is drawn anew meanwhile holds it.
export const CHECK_FILE_INPUTS = {
  'check-from'(ctx, value) {
    ctx.state.checkFrom = value;
  },
  'check-to'(ctx, value) {
    ctx.state.checkTo = value;
  },
};

export const CHECK_FILE_ACTIONS = {
  async 'save-check-file'(ctx) {
    const { state } = ctx;
    if (state.checkSaving) return;
    const show = () => ctx.patch('#check-file', checkFileFold(state));
    const times = timesOf(state);
    // A field that is empty or holds no time gives NaN, which is before nothing.
    const [from, to] = [times.from, times.to].map((time) => new Date(time).getTime());
    state.checkSaid = !(from < to) ? 'wrong-order' : to - from > CHECK_SPAN_MS ? 'too-long' : null;
    if (state.checkSaid !== null) {
      show();
      return;
    }
    state.checkSaving = true;
    show();
    try {
      const answer = await ctx.api.checkFile.save({ from, to });
      state.checkSaid = answer?.saved === true ? 'saved' : answer?.error ?? null;
    } finally {
      state.checkSaving = false;
      show();
    }
  },
};
