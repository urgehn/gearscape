// Licensing: the single source of truth for "is the app unlocked". Unlocked means a verified
// Gumroad license (cached in settings so the app works offline) or the owner override.
import { createHash } from 'node:crypto';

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
    let result;
    try {
      result = await http.postJson(VERIFY_URL, { product_id: productId, license_key: key });
    } catch (err) {
      // A 404 (bad, disabled or revoked key) arrives as an HttpError with the body discarded.
      return failure(err && err.name === 'HttpError' ? 'invalid' : 'network');
    }
    if (!result || result.success !== true) return failure('invalid');
    // success:true can still accompany a refunded or charged-back sale.
    const purchase = result.purchase || {};
    if (purchase.refunded === true || purchase.chargebacked === true || purchase.disputed === true) {
      return failure('refunded');
    }
    settings.set({ unlock: { key, verifiedAt: now() } });
    return { ok: true, unlocked: true };
  }

  function setOwnerOverride(passphrase) {
    if (sha256hex(passphrase) === ownerHash) settings.set({ ownerUnlock: !isOwner() });
    return status();
  }

  return { status, activate, setOwnerOverride, isUnlocked };
}
