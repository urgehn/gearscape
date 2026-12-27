// Saves the check file (shared/exchange/checkFile.js): what GearScape saw of the Grand Exchange between two times and what
// Bank made of it, for a player who holds it against the game. It is made only when the player asks for it, it goes only to
// the place the player picks, and the page never hears which that was.

import { CHECK_SPAN_MS, checkFile } from '../shared/exchange/checkFile.js';
import { inLog } from './inLog.js';

// Without a date, since the name of a file goes along with it.
const FILE_NAME = 'gearscape-check.json';

// read({ from, to }): that of the notes (exchange/notes.js).
// books(accountIds) → Promise of Map(account id → the offers of Bank's book, each with `mark`, its state).
// names() → Promise of (itemId) → the name of the item, or null.
// isShown(accountId): the account is neither hidden nor removed. worldAt(world, at) → the kind of a world then, or null.
// version: of GearScape.
// pickFile(name) → Promise of the place the player picked, or null. writeFile(place, text) → Promise.
// → { save({ from, to }) → Promise<{ saved: true } | { saved: false } | { error }> }, saved false where the player picked no
//   place. error: 'nothing-seen', 'not-read' or 'not-saved'. Rejects with a TypeError for two times that are none.
export function createCheckFile({ read, books, names, isShown, worldAt, version, pickFile, writeFile }) {
  for (const [name, given] of Object.entries({ read, books, names, isShown, worldAt, pickFile, writeFile })) {
    if (typeof given !== 'function') throw new TypeError(`createCheckFile: ${name} must be a function`);
  }

  async function contentOf(from, to) {
    const { accounts, unread } = await read({ from, to });
    // The book of an account that is not shown is nobody's to read here.
    const shown = accounts.map(({ id }) => id).filter((id) => isShown(id) === true);
    const [found, nameOf] = await Promise.all([books(shown), names()]);
    return checkFile({ accounts, unread, books: found }, { from, to, nameOf, worldAt, isShown, version });
  }

  async function save({ from, to } = {}) {
    if (!Number.isSafeInteger(from) || !Number.isSafeInteger(to) || from >= to || to - from > CHECK_SPAN_MS) {
      throw new TypeError('save: expected two times, the first before the second and at most seven days apart');
    }
    let content;
    try {
      content = await contentOf(from, to);
    } catch (error) {
      console.error('The check file could not be made:', inLog(error));
      return { error: 'not-read' };
    }
    // Known before a place is asked for, so that nobody picks one for nothing.
    if (content === null) return { error: 'nothing-seen' };
    try {
      const place = await pickFile(FILE_NAME);
      if (typeof place !== 'string' || place === '') return { saved: false };
      // In lines, so that it can be read through before it is handed to somebody.
      await writeFile(place, `${JSON.stringify(content, null, 1)}\n`);
      return { saved: true };
    } catch (error) {
      console.error('The check file could not be saved:', inLog(error));
      return { error: 'not-saved' };
    }
  }

  return { save };
}
