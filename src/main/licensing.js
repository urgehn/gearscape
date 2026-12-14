// Licensing: the single source of truth for "is the app unlocked". Unlocked means a verified
// Gumroad license (cached in settings so the app works offline) or the owner override.
import { createHash } from 'node:crypto';
import { HttpError } from './http.js';

const VERIFY_URL = 'https://api.gumroad.com/v2/licenses/verify';

function sha256hex(text) {
  return createHash('sha256').update(String(text)).digest('hex');
}

export function createLicensing({ http, productId, settings, ownerHash, now }) {
  function hasLicense() {
    const unlock = settings.get().unlock;
    return Boolean(unlock) && typeof unlock.key === 'string' && unlock.key !== '';
  }
  function isOwner() {
    return settings.get().ownerUnlock === true;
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
    // success:true can still accompany a refunded or charged-back sale.
    const purchase = result.purchase;
    if (!purchase || typeof purchase !== 'object') return failure('invalid');
    if (purchase.refunded === true || purchase.chargebacked === true || purchase.disputed === true) {
      return failure('refunded');
    }
    // settings.set is async and its write can reject (disk full, EPERM). The in-memory state is
    // already applied, so activation still succeeds for this session; it just may not persist.
    try {
      await settings.set({ unlock: { key, verifiedAt: now() } });
    } catch {
      /* in-memory state already applied; swallow so activation still succeeds this session */
    }
    return { ok: true, unlocked: true };
  }

  async function setOwnerOverride(passphrase) {
    // ok: the passphrase matched and the override was toggled (it may now be off). A wrong
    // passphrase changes nothing and answers ok:false.
    const ok = sha256hex(passphrase) === ownerHash;
    if (ok) {
      try {
        await settings.set({ ownerUnlock: !isOwner() });
      } catch {
        /* in-memory state already applied; swallow so the override still works this session */
      }
    }
    return { ok, owner: isOwner(), unlocked: isUnlocked() };
  }

  return { status, activate, setOwnerOverride, isUnlocked };
}
