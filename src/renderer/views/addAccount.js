// The "add an account by name" form. The Account view shows it while there is no account, the
// Settings view always: one form, one set of messages and one handler, so both behave alike.
// A view that uses it renders addForm(state), and registers addAccount as its action
// 'add-account' and rsnInput as its input 'rsn'.
import { html } from '../html.js';

// What accounts.add() can answer, in words.
export const ADD_ERRORS = Object.freeze({
  'not-found': 'No player with that name on the hiscores',
  invalid: 'That is not a valid player name',
  network: 'Could not reach the hiscores',
  busy: 'The hiscores are busy. Try again in a few minutes.',
});

// The message under the form while a name is looked up or after it was refused. Rendered from
// the view state, so it survives a reload. '' when there is nothing to say.
export function addMessage(state) {
  if (state.adding) return html`<span class="text-muted">Looking up ${state.adding} on the hiscores\u2026</span>`;
  if (!state.addError) return '';
  return html`<span class="form-error" role="alert">${
    Object.hasOwn(ADD_ERRORS, state.addError) ? ADD_ERRORS[state.addError] : 'The account could not be added'
  }</span>`;
}

// state: { rsn?, adding?, addError? }. `note` is what the view wants to say under the form while
// the form itself has no message, for example that the last name was added.
export function addForm(state, note = '') {
  return html`<div class="form-row">
      <input type="text" class="input-full" data-input="rsn" data-enter="add-account" maxlength="12"
        placeholder="Player name" aria-label="Player name" autocomplete="off" spellcheck="false"
        value="${state.rsn ?? ''}">
      <button type="button" class="btn btn-primary" data-action="add-account">Add account</button>
    </div>
    <div class="form-message" id="add-account-message">${addMessage(state) || note}</div>`;
}

// The handler behind the form: looks the typed name up on the hiscores and adds the account.
// On success the view is loaded again and `state.added` holds { id, rsn } of the new account;
// otherwise the message under the form says why not.
export async function addAccount(ctx) {
  const { state } = ctx;
  if (state.adding) return;
  const rsn = (state.rsn ?? '').trim();
  state.added = null;
  state.addError = rsn === '' ? 'invalid' : null;
  state.adding = rsn === '' ? null : rsn;
  ctx.patch('#add-account-message', addMessage(state));
  if (rsn === '') return;

  let result;
  try {
    result = await ctx.api.accounts.add(rsn);
  } catch (error) {
    // The call itself failed. The form says so, and the caller reports the error.
    state.adding = null;
    state.addError = 'unexpected';
    ctx.patch('#add-account-message', addMessage(state));
    throw error;
  }
  state.adding = null;
  if (result.ok) {
    state.rsn = '';
    state.added = { id: result.id, rsn };
    await ctx.reload();
    return;
  }
  state.addError = result.error;
  ctx.patch('#add-account-message', addMessage(state));
}

export function rsnInput(ctx, value) {
  ctx.state.rsn = value;
}
