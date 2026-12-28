// The recorded trades on disk: one file per account in `dir`, { version: 1, accountId, trades }. What a
// ledger holds and what may change in it is settled in shared/trading/ledger.js; how the player's own
// record is kept from getting lost, in accountFiles.js.
// Ledgers handed out here are shared objects: treat them as read-only.

import { LEDGER_VERSION, cleanLedger, emptyLedger, mergeLedgers } from '../shared/trading/ledger.js';
import { createAccountFiles } from './accountFiles.js';

// mayJoin(id, namedId) → true where what is under the name of an account may be folded into it (accountFiles.js).
export function createTrades({ dir, now, newId, mayJoin }) {
  const files = createAccountFiles({
    dir,
    what: 'trades',
    version: LEDGER_VERSION,
    empty: emptyLedger,
    isWhole: (raw) => Array.isArray(raw.trades),
    clean: (raw) => {
      const { ledger, dropped } = cleanLedger(raw);
      return { value: ledger, dropped };
    },
    pack: ({ trades }) => ({ trades }),
    merge: mergeLedgers,
    now,
    newId,
    mayJoin,
  });

  return {
    // account: { id, rsn }. → the ledger, empty for an account without one. Rejects with an
    // AccountFileError when the file is there but cannot be read.
    get: files.get,

    // One change: fn(ledger, { now, newId }) → { ledger, ...rest }, `now` being the time and newId() a new
    // id. → what fn answered, once it is on disk. Rejects, with nothing changed, with what fn throws and
    // with an AccountFileError when the file cannot be written or is of a newer version ('newer-file').
    async change(account, fn) {
      const { value, ...rest } = await files.change(account, async (ledger, help) => {
        const { ledger: next, ...answer } = await fn(ledger, help);
        return { ...answer, value: next };
      });
      return { ...rest, ledger: value };
    },
  };
}
