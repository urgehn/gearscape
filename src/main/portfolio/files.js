// What GearScape keeps on disk of an account's gear, one small file per account each: in `portfolio` what was
// bought and sold (shared/portfolio/book.js), in `gear-use` the days it was used (shared/portfolio/use.js). Two
// files, because the use is written every day the account is played and the book only when something was traded:
// a write that goes wrong can cost only the one. How both are kept from getting lost stands in accountFiles.js.
// No market price is in either. What is handed out here is shared: treat it as read-only.

import path from 'node:path';
import { BOOK_VERSION, cleanBook, emptyBook, mergeBooks } from '../../shared/portfolio/book.js';
import { USE_VERSION, cleanUse, emptyUse, mergeUse } from '../../shared/portfolio/use.js';
import { createAccountFiles } from '../accountFiles.js';

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

// name: what the content is called in a change, 'book' or 'use'. clean(raw) → { [name]: content, dropped }.
function createStore({ name, lists, objects, clean, ...options }) {
  const files = createAccountFiles({
    ...options,
    what: name,
    isWhole: (raw) => lists.every((key) => Array.isArray(raw[key])) && objects.every((key) => isObject(raw[key])),
    clean: (raw) => {
      const { [name]: value, dropped } = clean(raw);
      return { value, dropped };
    },
    // Both contents are plain objects with the fields of their file.
    pack: (content) => content,
  });

  return {
    // account: { id, rsn }. → its content, empty for an account without one. Rejects with an AccountFileError
    // when the file is there but cannot be read.
    get: files.get,

    // One change: fn(content, { now, newId }) → { [name]: content, ...rest }. → what fn answered, once it is on
    // disk. Rejects, with nothing changed, as `change` in accountFiles.js does.
    async change(account, fn) {
      const { value, ...rest } = await files.change(account, async (content, help) => {
        const { [name]: next, ...answer } = await fn(content, help);
        return { ...answer, value: next };
      });
      return { ...rest, [name]: value };
    },
  };
}

// dir: the userData folder of the app.
// mayJoin(id, namedId) → true where what is under the name of an account may be folded into it (accountFiles.js).
export function createPortfolioFiles({ dir, now, newId, mayJoin }) {
  return {
    book: createStore({
      name: 'book',
      dir: path.join(dir, 'portfolio'),
      version: BOOK_VERSION,
      empty: emptyBook,
      lists: ['entries', 'offers'],
      objects: ['marks'],
      clean: cleanBook,
      merge: mergeBooks,
      now,
      newId,
      mayJoin,
    }),
    use: createStore({
      name: 'use',
      dir: path.join(dir, 'gear-use'),
      version: USE_VERSION,
      empty: emptyUse,
      lists: ['days', 'fights', 'bankDays'],
      objects: ['items', 'told'],
      clean: cleanUse,
      merge: mergeUse,
      now,
      newId,
      mayJoin,
    }),
  };
}
