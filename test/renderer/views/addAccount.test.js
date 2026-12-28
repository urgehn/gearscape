// The add-by-name form that the Account view (while there is no account) and the Settings view
// (always) share: its markup, its messages and the handler behind it.
import { describe, expect, it, vi } from 'vitest';
import { html, toString } from '../../../src/renderer/html.js';
import { ADD_ERRORS, addAccount, addForm, addMessage, rsnInput } from '../../../src/renderer/views/addAccount.js';
import { HOSTILE, HOSTILE_ESCAPED, count, fakeContext } from './samples.js';

const lastPatch = (ctx) => {
  const [selector, safe] = ctx.patch.mock.calls.at(-1);
  return [selector, toString(safe)];
};

describe('ADD_ERRORS', () => {
  it('words the four answers accounts.add() can give', () => {
    expect(ADD_ERRORS).toEqual({
      'not-found': 'No player with that name on the hiscores',
      invalid: 'That is not a valid player name',
      network: 'Could not reach the hiscores',
      busy: 'The hiscores are busy. Try again in a few minutes.',
    });
    expect(Object.isFrozen(ADD_ERRORS)).toBe(true);
  });
});

describe('addMessage', () => {
  it('says nothing while nothing happened', () => {
    expect(addMessage({})).toBe('');
    expect(addMessage({ adding: null, addError: null, added: { id: 'rsn:iron tester', rsn: 'Iron Tester' } })).toBe('');
  });

  it.each([
    ['not-found', 'No player with that name on the hiscores'],
    ['invalid', 'That is not a valid player name'],
    ['network', 'Could not reach the hiscores'],
    ['busy', 'The hiscores are busy. Try again in a few minutes.'],
    ['something new', 'The account could not be added'],
    ['constructor', 'The account could not be added'],
  ])('shows the error %s as "%s"', (addError, text) => {
    expect(toString(addMessage({ addError }))).toBe(`<span class="form-error" role="alert">${text}</span>`);
  });

  it('says that the lookup is running, which outranks an earlier error', () => {
    expect(toString(addMessage({ adding: 'Iron Tester', addError: 'network' }))).toBe(
      '<span class="text-muted">Looking up Iron Tester on the hiscores\u2026</span>',
    );
  });

  it('escapes the name that is looked up', () => {
    const message = toString(addMessage({ adding: HOSTILE }));

    expect(message).not.toContain('<img');
    expect(message).toContain(HOSTILE_ESCAPED);
  });
});

describe('addForm', () => {
  it('is a name field of at most 12 characters, a button, and a place for the message', () => {
    const form = toString(addForm({}));

    expect(form).toMatch(/<input type="text"[^>]*data-input="rsn"[^>]*data-enter="add-account"[^>]*maxlength="12"[^>]*value="">/);
    expect(form).toContain('aria-label="Player name"');
    expect(form).toContain('<button type="button" class="btn btn-primary" data-action="add-account">Add account</button>');
    expect(form).toContain('<div class="form-message" id="add-account-message"></div>');
    expect(count(form, 'data-input="rsn"')).toBe(1);
  });

  it('keeps the typed name when it is rendered again, escaped', () => {
    expect(toString(addForm({ rsn: 'Iron "Tester"' }))).toContain('value="Iron &quot;Tester&quot;"');
  });

  it('shows the message of the form in the message element', () => {
    expect(toString(addForm({ addError: 'network' }))).toContain(
      '<div class="form-message" id="add-account-message"><span class="form-error" role="alert">Could not reach the hiscores</span></div>',
    );
  });

  it('shows the note of the view only while the form has no message of its own', () => {
    const note = html`<span class="form-ok">Added Iron Tester.</span>`;

    expect(toString(addForm({}, note))).toContain('id="add-account-message"><span class="form-ok">Added Iron Tester.</span></div>');
    expect(toString(addForm({ addError: 'invalid' }, note))).not.toContain('form-ok');
    expect(toString(addForm({ adding: 'Test Main' }, note))).not.toContain('form-ok');
  });
});

describe('addAccount', () => {
  it('looks the trimmed name up, remembers what was added and loads the view again', async () => {
    const calls = [];
    const add = vi.fn(async () => {
      calls.push('add');
      return { ok: true, id: 'rsn:iron tester' };
    });
    const ctx = fakeContext(vi, { api: { accounts: { add } }, state: { rsn: '  Iron Tester ', addError: 'network' } });
    ctx.reload.mockImplementation(async () => {
      // By the time the view is rendered again the state says what happened.
      calls.push(['reload', structuredClone(ctx.state)]);
    });

    await addAccount(ctx);

    expect(add.mock.calls).toEqual([['Iron Tester']]);
    const settled = { rsn: '', adding: null, addError: null, added: { id: 'rsn:iron tester', rsn: 'Iron Tester' } };
    expect(calls).toEqual(['add', ['reload', expect.objectContaining(settled)]]);
    expect(ctx.state).toMatchObject(settled);
  });

  it('chooses no account by itself: it neither pins the new one nor changes a setting', async () => {
    const select = vi.fn();
    const set = vi.fn();
    const ctx = fakeContext(vi, {
      api: { accounts: { add: vi.fn(async () => ({ ok: true, id: 'rsn:iron tester' })), select }, settings: { set } },
      state: { rsn: 'Iron Tester' },
    });

    await addAccount(ctx);

    expect(select).not.toHaveBeenCalled();
    expect(set).not.toHaveBeenCalled();
  });

  it('says that it is looking the name up while the call runs', async () => {
    let finish;
    const add = vi.fn(() => new Promise((resolve) => { finish = resolve; }));
    const ctx = fakeContext(vi, { api: { accounts: { add } }, state: { rsn: 'Iron Tester' } });

    const done = addAccount(ctx);

    expect(lastPatch(ctx)).toEqual(['#add-account-message', '<span class="text-muted">Looking up Iron Tester on the hiscores\u2026</span>']);
    finish({ ok: false, error: 'not-found' });
    await done;
  });

  it.each([
    ['not-found', 'No player with that name on the hiscores'],
    ['invalid', 'That is not a valid player name'],
    ['network', 'Could not reach the hiscores'],
  ])('shows the answer %s under the form and keeps the typed name', async (error, text) => {
    const ctx = fakeContext(vi, {
      api: { accounts: { add: vi.fn(async () => ({ ok: false, error })) } },
      state: { rsn: 'Iron Tester' },
    });

    await addAccount(ctx);

    expect(lastPatch(ctx)).toEqual(['#add-account-message', `<span class="form-error" role="alert">${text}</span>`]);
    expect(ctx.state).toMatchObject({ rsn: 'Iron Tester', adding: null, addError: error, added: null });
    expect(ctx.reload).not.toHaveBeenCalled();
  });

  it.each([[undefined], [''], ['   ']])('refuses the empty name %j without asking the hiscores', async (rsn) => {
    const add = vi.fn();
    const ctx = fakeContext(vi, { api: { accounts: { add } }, state: { rsn } });

    await addAccount(ctx);

    expect(add).not.toHaveBeenCalled();
    expect(lastPatch(ctx)[1]).toContain('That is not a valid player name');
    expect(ctx.state.adding).toBeNull();
  });

  it('does not start a second lookup while one is running', async () => {
    const add = vi.fn();
    const ctx = fakeContext(vi, { api: { accounts: { add } }, state: { rsn: 'Iron Tester', adding: 'Iron Tester' } });

    await addAccount(ctx);

    expect(add).not.toHaveBeenCalled();
    expect(ctx.patch).not.toHaveBeenCalled();
  });

  it('shows a message and passes the error on when the call itself fails', async () => {
    const failure = new Error("Error invoking remote method 'gs:accounts:add'");
    const ctx = fakeContext(vi, {
      api: { accounts: { add: vi.fn(async () => { throw failure; }) } },
      state: { rsn: 'Iron Tester' },
    });

    await expect(addAccount(ctx)).rejects.toBe(failure);

    expect(lastPatch(ctx)[1]).toContain('The account could not be added');
    expect(ctx.state.adding).toBeNull();
    expect(ctx.reload).not.toHaveBeenCalled();
  });

  it('forgets the account added before as soon as another name is tried', async () => {
    const ctx = fakeContext(vi, {
      api: { accounts: { add: vi.fn(async () => ({ ok: false, error: 'not-found' })) } },
      state: { rsn: 'Nobody Here', added: { id: 'rsn:iron tester', rsn: 'Iron Tester' } },
    });

    await addAccount(ctx);

    expect(ctx.state.added).toBeNull();
  });
});

describe('rsnInput', () => {
  it('keeps what is typed in the view state and renders nothing', () => {
    const ctx = fakeContext(vi);

    rsnInput(ctx, 'Iron Te');

    expect(ctx.state.rsn).toBe('Iron Te');
    expect(ctx.patch).not.toHaveBeenCalled();
    expect(ctx.reload).not.toHaveBeenCalled();
  });
});
