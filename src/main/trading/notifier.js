// Shows a notification of the operating system and says whether it came through.

import { inLog } from '../inLog.js';

const WAIT_MS = 5000;

// Notification: Electron's class. onClick({ itemId }): the player clicked one. pictureOf(name) → Promise of the picture of an
// item as Notification takes it, null where there is none; the icon of the app then stands in its place.
// → notify({ itemId, title, body, picture: the name of the picture, or null }) → Promise of whether it was shown.
export function createNotifier({ Notification, icon, onClick, pictureOf = async () => null, waitMs = WAIT_MS }) {
  // A notification nobody holds on to is collected as garbage, and its click goes unheard.
  const held = new Set();

  return async function notify({ itemId, title, body, picture = null }) {
    if (!Notification.isSupported()) return false;
    const own = picture === null ? null : await pictureOf(picture).catch(() => null);
    const notification = new Notification({ title, body, icon: own ?? icon, silent: false });
    held.add(notification);
    const drop = () => held.delete(notification);
    notification.on('click', () => {
      drop();
      onClick({ itemId });
    });
    notification.on('close', drop);
    return new Promise((resolve) => {
      const timer = setTimeout(() => resolve(false), waitMs);
      const settle = (shown) => {
        clearTimeout(timer);
        resolve(shown);
      };
      notification.on('show', () => settle(true));
      notification.on('failed', (_event, error) => {
        console.error('A notification could not be shown:', inLog(error));
        drop();
        settle(false);
      });
      notification.show();
    });
  };
}
