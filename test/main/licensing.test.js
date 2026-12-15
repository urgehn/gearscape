import { createHash, createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { HttpError } from '../../src/main/http.js';
import { createLicensing } from '../../src/main/licensing.js';

const PASS = 'owner-secret';
const OWNER_HASH = createHash('sha256').update(PASS).digest('hex');
const SECRET = 'test-app-secret';
// Mirrors licensing.js sign(): the signatures a stored record must carry to be believed.
const sign = (...parts) => createHmac('sha256', SECRET).update(parts.join('|')).digest('hex');
const signedUnlock = (key, verifiedAt) => ({ key, verifiedAt, sig: sign('unlock', String(key), String(verifiedAt)) });
const OWNER_TOKEN = sign('owner');
const GRACE_MS = 30 * 24 * 60 * 60 * 1000;
const NOW = 1_700_000_000_000;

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

function setup({ post, settings = fakeSettings(), now = () => NOW } = {}) {
  const calls = [];
  const http = {
    postJson: async (url, body) => {
      calls.push({ url, body });
      return post(url, body);
    },
  };
  const lic = createLicensing({ http, productId: 'prod1', settings, ownerHash: OWNER_HASH, secret: SECRET, now });
  return { lic, settings, calls };
}

const clean = { success: true, purchase: { refunded: false, disputed: false, chargebacked: false } };

describe('licensing', () => {
  it('activate stores a signed unlock and reports unlocked on a clean purchase', async () => {
    const { lic, settings, calls } = setup({ post: () => clean });
    expect(await lic.activate('KEY-1')).toEqual({ ok: true, unlocked: true });
    expect(settings.writes).toEqual([{ unlock: signedUnlock('KEY-1', NOW) }]);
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
    const settings = fakeSettings({ unlock: signedUnlock('OLD', NOW) });
    const { lic } = setup({ post: () => ({ success: false }), settings });
    expect((await lic.activate('K')).unlocked).toBe(true);
  });

  it('isUnlocked is true with a valid signed unlock or the owner token, false otherwise', () => {
    expect(setup({ post: () => clean }).lic.isUnlocked()).toBe(false);
    expect(setup({ post: () => clean, settings: fakeSettings({ unlock: signedUnlock('A', NOW) }) }).lic.isUnlocked()).toBe(true);
    expect(setup({ post: () => clean, settings: fakeSettings({ unlock: { key: '', verifiedAt: NOW, sig: sign('unlock', '', String(NOW)) } }) }).lic.isUnlocked()).toBe(false);
    expect(setup({ post: () => clean, settings: fakeSettings({ ownerUnlock: OWNER_TOKEN }) }).lic.isUnlocked()).toBe(true);
  });

  it('ignores an unlock whose signature does not match (a hand-edited settings file)', () => {
    // A record with a bad signature, or none at all, is not believed — the whole point of the guard.
    for (const unlock of [
      { key: 'FAKE', verifiedAt: NOW, sig: 'deadbeef' },
      { key: 'FAKE', verifiedAt: NOW }, // unsigned
      { ...signedUnlock('REAL', NOW), key: 'SWAPPED' }, // signature of a different key
    ]) {
      expect(setup({ post: () => clean, settings: fakeSettings({ unlock }) }).lic.isUnlocked()).toBe(false);
    }
  });

  it('ignores an owner flag that is not the signed token (a hand-edited settings file)', () => {
    for (const ownerUnlock of [true, 'true', 'deadbeef', sign('not-owner')]) {
      expect(setup({ post: () => clean, settings: fakeSettings({ ownerUnlock }) }).lic.isUnlocked()).toBe(false);
    }
  });

  it('honours a verified licence offline only within the grace window', () => {
    const within = setup({ post: () => clean, settings: fakeSettings({ unlock: signedUnlock('A', NOW - GRACE_MS) }), now: () => NOW });
    expect(within.lic.isUnlocked()).toBe(true);
    const expired = setup({ post: () => clean, settings: fakeSettings({ unlock: signedUnlock('A', NOW - GRACE_MS - 1) }), now: () => NOW });
    expect(expired.lic.isUnlocked()).toBe(false);
    expect(expired.lic.status()).toEqual({ unlocked: false, owner: false, hasLicense: false });
  });

  it('status reports unlocked, owner and hasLicense', () => {
    const { lic } = setup({ post: () => clean, settings: fakeSettings({ ownerUnlock: OWNER_TOKEN }) });
    expect(lic.status()).toEqual({ unlocked: true, owner: true, hasLicense: false });
  });

  describe('refresh (re-verify the cached licence against Gumroad)', () => {
    it('does nothing and makes no request when there is no valid cache', async () => {
      const { lic, settings, calls } = setup({ post: () => clean, settings: fakeSettings({ unlock: { key: 'X', verifiedAt: NOW } }) });
      await lic.refresh();
      expect(calls).toEqual([]);
      expect(settings.writes).toEqual([]);
    });

    it('re-signs with a fresh time on a clean answer, resetting the grace', async () => {
      const settings = fakeSettings({ unlock: signedUnlock('KEY', NOW - 1000) });
      const { lic, calls } = setup({ post: () => clean, settings, now: () => NOW });
      await lic.refresh();
      expect(calls[0].body).toEqual({ product_id: 'prod1', license_key: 'KEY' });
      expect(settings.writes).toEqual([{ unlock: signedUnlock('KEY', NOW) }]);
    });

    it('clears the cache when Gumroad answers 404 (revoked or bad key)', async () => {
      const settings = fakeSettings({ unlock: signedUnlock('KEY', NOW) });
      const { lic } = setup({ post: () => { throw new HttpError('nope', { url: 'u', status: 404, kind: 'status' }); }, settings });
      await lic.refresh();
      expect(settings.writes).toEqual([{ unlock: null }]);
      expect(lic.isUnlocked()).toBe(false);
    });

    for (const flag of ['refunded', 'chargebacked', 'disputed']) {
      it(`clears the cache when the purchase is ${flag}`, async () => {
        const settings = fakeSettings({ unlock: signedUnlock('KEY', NOW) });
        const { lic } = setup({ post: () => ({ success: true, purchase: { [flag]: true } }), settings });
        await lic.refresh();
        expect(settings.writes).toEqual([{ unlock: null }]);
        expect(lic.isUnlocked()).toBe(false);
      });
    }

    it('clears the cache on success:false', async () => {
      const settings = fakeSettings({ unlock: signedUnlock('KEY', NOW) });
      const { lic } = setup({ post: () => ({ success: false }), settings });
      await lic.refresh();
      expect(settings.writes).toEqual([{ unlock: null }]);
    });

    it('keeps the cache on a transient failure (offline, timeout, 5xx)', async () => {
      for (const thrown of [new Error('offline'), new HttpError('x', { url: 'u', kind: 'timeout' }), new HttpError('x', { url: 'u', kind: 'status', status: 500 })]) {
        const settings = fakeSettings({ unlock: signedUnlock('KEY', NOW) });
        const { lic } = setup({ post: () => { throw thrown; }, settings });
        await lic.refresh();
        expect(settings.writes).toEqual([]);
        expect(lic.isUnlocked()).toBe(true);
      }
    });
  });

  it('setOwnerOverride toggles the signed token only with the right passphrase', async () => {
    const { lic, settings } = setup({ post: () => clean });
    expect(await lic.setOwnerOverride('wrong')).toEqual({ ok: false, owner: false, unlocked: false });
    expect(settings.writes).toEqual([]);
    expect(await lic.setOwnerOverride(PASS)).toEqual({ ok: true, owner: true, unlocked: true });
    expect(settings.get().ownerUnlock).toBe(OWNER_TOKEN);
    // Toggled off again: still ok, because the passphrase matched.
    expect(await lic.setOwnerOverride(PASS)).toEqual({ ok: true, owner: false, unlocked: false });
    expect(settings.get().ownerUnlock).toBe(false);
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
