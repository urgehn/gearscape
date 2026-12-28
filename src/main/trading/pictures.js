// The picture of an item for its notification: the one the page shows, asked of the wiki when an alert is sent and held in
// memory for the next one of the same item.

import { wikiImageUrl } from '../../shared/wikiImage.js';

const TIMEOUT_MS = 4000;
const KEPT = 20;

// fetchImpl: fetch(url, init). toImage(bytes) → the picture as a notification takes it, or null where it is none.
// → (name) → Promise of the picture, null where it does not come in time.
export function createPictures({ fetchImpl, userAgent, toImage, timeoutMs = TIMEOUT_MS }) {
  const held = new Map();

  return async function pictureOf(name) {
    if (held.has(name)) return held.get(name);
    try {
      const answer = await fetchImpl(wikiImageUrl(name), { headers: { 'User-Agent': userAgent }, signal: AbortSignal.timeout(timeoutMs) });
      const picture = answer.ok ? toImage(Buffer.from(await answer.arrayBuffer())) : null;
      if (picture === null) return null;
      if (held.size >= KEPT) held.delete(held.keys().next().value);
      held.set(name, picture);
      return picture;
    } catch {
      return null; // an alert goes out without its picture sooner than late
    }
  };
}
