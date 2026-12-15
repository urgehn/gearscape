// Licensing: the single source of truth for "is the app unlocked". Unlocked means a Gumroad licence
// that still verifies, or the owner override. Two things harden it against the obvious bypasses:
//
//  - The cached licence and the owner flag are each bound with an HMAC over an app secret, so neither
//    can be forged by hand-editing the settings file: a record without a matching signature is
//    ignored. (activate() and setOwnerOverride() are the only ways to write a valid one.)
//  - The cached licence is re-checked against Gumroad at startup (refresh()), with an offline grace
//    window so the app still works without a connection. A fake, refunded or revoked key is dropped
//    the next time the app reaches Gumroad; after the grace runs out, an unverifiable cache locks.
//
// This is not unbreakable — the app runs on the player's machine and the source is public, so a
// determined developer can recompile without the check, and the app secret is in the source. It
// stops the trivial file-edit and fake-key bypasses, which is the realistic threat; it does not
// pretend to stop a developer.
import { createHash, createHmac } from 'node:crypto';
import { HttpError } from './http.js';

const VERIFY_URL = 'https://api.gumroad.com/v2/licenses/verify';
// How long a verified licence keeps the app unlocked offline before it must reach Gumroad again.
const GRACE_MS = 30 * 24 * 60 * 60 * 1000;

function sha256hex(text) {
  return createHash('sha256').update(String(text)).digest('hex');
}

// autoUpdater-style injection: http (postJson), productId (Gumroad), settings (the store), ownerHash
// (sha256 of the owner passphrase), secret (the app secret the signatures are bound to), now (clock).
export function createLicensing({ http, productId, settings, ownerHash, secret, now }) {
  // An HMAC over the app secret binds a stored value to this build: a settings file edited by hand
  // cannot carry a matching signature without the secret.
  const sign = (...parts) => createHmac('sha256', String(secret)).update(parts.join('|')).digest('hex');
  const unlockSig = (key, verifiedAt) => sign('unlock', String(key), String(verifiedAt));
  const ownerToken = () => sign('owner');

  // The cached licence, but only if it is well formed and its signature matches; null otherwise. A
  // tampered or unsigned (legacy, hand-written) record counts as no licence.
  function storedUnlock() {
    const unlock = settings.get().unlock;
    if (!unlock || typeof unlock.key !== 'string' || unlock.key === '' || !Number.isFinite(unlock.verifiedAt) || typeof unlock.sig !== 'string') {
      return null;
    }
    return unlock.sig === unlockSig(unlock.key, unlock.verifiedAt) ? unlock : null;
  }
  function hasLicense() {
    const unlock = storedUnlock();
    return unlock !== null && now() - unlock.verifiedAt <= GRACE_MS;
  }
  function isOwner() {
    return settings.get().ownerUnlock === ownerToken();
  }
  function isUnlocked() {
    return hasLicense() || isOwner();
  }
  function status() {
    return { unlocked: isUnlocked(), owner: isOwner(), hasLicense: hasLicense() };
  }
  function failure(reason) {
    return { ok: false, reason, unlocked: isUnlocked() };
  }

  // A clean verify answer: success, and a purchase that is not refunded, charged back or disputed.
  function isClean(result) {
    const purchase = result && result.success === true ? result.purchase : null;
    return Boolean(purchase) && typeof purchase === 'object' && purchase.refunded !== true && purchase.chargebacked !== true && purchase.disputed !== true;
  }

  // Writes a freshly signed cache for `key`, stamped now. settings.set may reject (disk full, EPERM);
  // the in-memory state is already applied, so it is swallowed and the caller still sees the unlock.
  async function store(key) {
    const verifiedAt = now();
    try {
      await settings.set({ unlock: { key, verifiedAt, sig: unlockSig(key, verifiedAt) } });
    } catch {
      /* in-memory state already applied; swallow so activation still succeeds this session */
    }
  }

  async function clear() {
    try {
      await settings.set({ unlock: null });
    } catch {
      /* in-memory state already applied */
    }
  }

  async function activate(key) {
    if (typeof key !== 'string' || key.trim() === '') return failure('invalid');
    let result;
    try {
      result = await http.postJson(VERIFY_URL, { product_id: productId, license_key: key });
    } catch (err) {
      // Only a 404 (bad, disabled or revoked key) is a definitive invalid key. Everything else
      // (offline, timeout, 5xx, 429, odd responses) is retryable, so it reports 'network'.
      const definitive = err instanceof HttpError && err.kind === 'status' && err.status === 404;
      return failure(definitive ? 'invalid' : 'network');
    }
    if (!result || result.success !== true) return failure('invalid');
    const purchase = result.purchase;
    if (!purchase || typeof purchase !== 'object') return failure('invalid');
    if (purchase.refunded === true || purchase.chargebacked === true || purchase.disputed === true) {
      return failure('refunded');
    }
    await store(key);
    return { ok: true, unlocked: true };
  }

  // Re-checks the cached licence against Gumroad, for the app to call at startup. A key Gumroad
  // rejects as bad (404) or that is refunded/charged back/disputed is cleared, so premium turns off.
  // A clean answer re-signs the cache with a fresh time, resetting the offline grace. Any other
  // failure (offline, timeout, 5xx) is left alone: the cache stands until the grace runs out. A
  // forged or missing cache is ignored — there is nothing to re-check.
  async function refresh() {
    const unlock = storedUnlock();
    if (unlock === null) return;
    let result;
    try {
      result = await http.postJson(VERIFY_URL, { product_id: productId, license_key: unlock.key });
    } catch (err) {
      if (err instanceof HttpError && err.kind === 'status' && err.status === 404) await clear();
      return;
    }
    if (isClean(result)) await store(unlock.key);
    else await clear();
  }

  async function setOwnerOverride(passphrase) {
    // ok: the passphrase matched and the override was toggled (it may now be off). A wrong passphrase
    // changes nothing and answers ok:false. The stored value is a signed token, never a bare flag, so
    // the override cannot be turned on by editing the settings file.
    const ok = sha256hex(passphrase) === ownerHash;
    if (ok) {
      const turnOn = !isOwner();
      try {
        await settings.set({ ownerUnlock: turnOn ? ownerToken() : false });
      } catch {
        /* in-memory state already applied; swallow so the override still works this session */
      }
    }
    return { ok, owner: isOwner(), unlocked: isUnlocked() };
  }

  return { status, activate, setOwnerOverride, isUnlocked, refresh };
}
