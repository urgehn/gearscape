import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { HttpError } from '../../src/main/http.js';
import { createLicensing } from '../../src/main/licensing.js';

const PASS = 'owner-secret';
const OWNER_HASH = createHash('sha256').update(PASS).digest('hex');

function fakeSettings(initial = {}) {
  let state = { unlock: null, ownerUnlock: false, ...initial };
  const writes = [];
  return {
    writes,
    get: () => state,
    set: (patch) => {
      writes.push(patch);
      state = { ...state, ...patch };
      return state;
    },
  };
}

// Like the real settings.set: memory is updated first, then the write rejects.
function rejectingSettings(message) {
  const settings = fakeSettings();
  settings.set = async (patch) => {
    Object.assign(settings.get(), patch);
    throw new Error(message);
  };
  return settings;
}

function setup({ post, settings = fakeSettings() } = {}) {
  const calls = [];
  const http = {
    postJson: async (url, body) => {
      calls.push({ url, body });
      return post(url, body);
    },
  };
  const lic = createLicensing({ http, productId: 'prod1', settings, ownerHash: OWNER_HASH, now: () => 1234 });
  return { lic, settings, calls };
}

const clean = { success: true, purchase: { refunded: false, disputed: false, chargebacked: false } };

describe('licensing', () => {
  it('activate stores the unlock and reports unlocked on a clean purchase', async () => {
    const { lic, settings, calls } = setup({ post: () => clean });
    expect(await lic.activate('KEY-1')).toEqual({ ok: true, unlocked: true });
    expect(settings.writes).toEqual([{ unlock: { key: 'KEY-1', verifiedAt: 1234 } }]);
    expect(lic.isUnlocked()).toBe(true);
    expect(calls[0].url).toBe('https://api.gumroad.com/v2/licenses/verify');
    expect(calls[0].body).toEqual({ product_id: 'prod1', license_key: 'KEY-1' });
  });

  for (const flag of ['refunded', 'chargebacked', 'disputed']) {
    it(`activate refuses a ${flag} purchase even with success true`, async () => {
      const { lic, settings } = setup({ post: () => ({ success: true, purchase: { [flag]: true } }) });
      expect(await lic.activate('K')).toEqual({ ok: false, reason: 'refunded', unlocked: false });
      expect(settings.writes).toEqual([]);
    });
  }

  it('activate refuses success:false as invalid', async () => {
    const { lic, settings } = setup({ post: () => ({ success: false }) });
    expect(await lic.activate('K')).toEqual({ ok: false, reason: 'invalid', unlocked: false });
    expect(settings.writes).toEqual([]);
  });

  it('activate treats an HttpError status 404 as invalid', async () => {
    const { lic, settings } = setup({
      post: () => { throw new HttpError('nope', { url: 'u', status: 404, kind: 'status' }); },
    });
    expect(await lic.activate('K')).toEqual({ ok: false, reason: 'invalid', unlocked: false });
    expect(settings.writes).toEqual([]);
  });

  for (const [label, opts] of [
    ['kind network', { kind: 'network' }],
    ['kind timeout', { kind: 'timeout' }],
    ['status 500', { kind: 'status', status: 500 }],
    ['status 429', { kind: 'status', status: 429 }],
    ['kind parse', { kind: 'parse', status: 200 }],
  ]) {
    it(`activate treats an HttpError with ${label} as network`, async () => {
      const { lic, settings } = setup({ post: () => { throw new HttpError('x', { url: 'u', ...opts }); } });
      expect(await lic.activate('K')).toEqual({ ok: false, reason: 'network', unlocked: false });
      expect(settings.writes).toEqual([]);
    });
  }

  it('activate fails closed on success:true without a purchase object', async () => {
    for (const result of [{ success: true }, { success: true, purchase: null }]) {
      const { lic, settings } = setup({ post: () => result });
      expect(await lic.activate('K')).toEqual({ ok: false, reason: 'invalid', unlocked: false });
      expect(settings.writes).toEqual([]);
    }
  });

  it('activate treats a null or undefined result as invalid', async () => {
    for (const result of [null, undefined]) {
      const { lic, settings } = setup({ post: () => result });
      expect(await lic.activate('K')).toEqual({ ok: false, reason: 'invalid', unlocked: false });
      expect(settings.writes).toEqual([]);
    }
  });

  it('activate rejects an empty or blank key without calling http', async () => {
    for (const key of ['', '   ', undefined, null]) {
      const { lic, settings, calls } = setup({ post: () => clean });
      expect(await lic.activate(key)).toEqual({ ok: false, reason: 'invalid', unlocked: false });
      expect(calls).toEqual([]);
      expect(settings.writes).toEqual([]);
    }
  });

  it('activate on a network error reports network and stays locked', async () => {
    const { lic, settings } = setup({ post: () => { throw new Error('offline'); } });
    expect(await lic.activate('K')).toEqual({ ok: false, reason: 'network', unlocked: false });
    expect(settings.writes).toEqual([]);
  });

  it('a failed activation reports the existing unlock state', async () => {
    const settings = fakeSettings({ unlock: { key: 'OLD', verifiedAt: 1 } });
    const { lic } = setup({ post: () => ({ success: false }), settings });
    expect((await lic.activate('K')).unlocked).toBe(true);
  });

  it('isUnlocked is true with a stored unlock or the owner flag, false otherwise', () => {
    const none = setup({ post: () => clean });
    expect(none.lic.isUnlocked()).toBe(false);
    expect(setup({ post: () => clean, settings: fakeSettings({ unlock: { key: 'A', verifiedAt: 1 } }) }).lic.isUnlocked()).toBe(true);
    expect(setup({ post: () => clean, settings: fakeSettings({ unlock: { key: '', verifiedAt: 1 } }) }).lic.isUnlocked()).toBe(false);
    expect(setup({ post: () => clean, settings: fakeSettings({ ownerUnlock: true }) }).lic.isUnlocked()).toBe(true);
  });

  it('status reports unlocked, owner and hasLicense', () => {
    const { lic } = setup({ post: () => clean, settings: fakeSettings({ ownerUnlock: true }) });
    expect(lic.status()).toEqual({ unlocked: true, owner: true, hasLicense: false });
  });

  it('setOwnerOverride toggles only with the right passphrase', async () => {
    const { lic, settings } = setup({ post: () => clean });
    expect(await lic.setOwnerOverride('wrong')).toEqual({ ok: false, owner: false, unlocked: false });
    expect(settings.writes).toEqual([]);
    expect(await lic.setOwnerOverride(PASS)).toEqual({ ok: true, owner: true, unlocked: true });
    // Toggled off again: still ok, because the passphrase matched.
    expect(await lic.setOwnerOverride(PASS)).toEqual({ ok: true, owner: false, unlocked: false });
    // A wrong passphrase leaves the state as it is, also while the override is on.
    await lic.setOwnerOverride(PASS);
    expect(await lic.setOwnerOverride('wrong')).toEqual({ ok: false, owner: true, unlocked: true });
  });

  it('activate still succeeds for the session when the settings write rejects', async () => {
    const settings = rejectingSettings('EPERM');
    const { lic } = setup({ post: () => clean, settings });
    await expect(lic.activate('KEY-1')).resolves.toEqual({ ok: true, unlocked: true });
    expect(lic.isUnlocked()).toBe(true);
  });

  it('setOwnerOverride still succeeds for the session when the settings write rejects', async () => {
    const settings = rejectingSettings('ENOSPC');
    const { lic } = setup({ post: () => clean, settings });
    await expect(lic.setOwnerOverride(PASS)).resolves.toEqual({ ok: true, owner: true, unlocked: true });
    expect(lic.isUnlocked()).toBe(true);
  });
});
