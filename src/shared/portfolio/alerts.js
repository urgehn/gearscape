// What the player is told of the gear while Bank is not on screen, and in what words: a price that moved far
// within 30 days, and valuable gear that is no longer seen in use. Pure: the timer and the notification are
// the main process's (main/portfolio/alerts.js).

import { formatGp } from '../format.js';
import { daysBetween } from './days.js';
import { percentOf } from './trend.js';

// The same thing is told again after this many days at the earliest.
const REPEAT_DAYS = 30;
// How many lines a notification has room for.
const LINES = 4;

export const toldKey = ({ kind, key }) => `${kind}:${key}`;

const movedFar = ({ month, monthGp }, { moveShare, moveGp }) => month !== null && monthGp !== null
  && Math.abs(month.share) >= moveShare && Math.abs(monthGp) >= moveGp;

// → what there is to tell of one item. Nothing of gear the player keeps, nor of gear that is used where
// GearScape does not look. Of ammunition, whose use it cannot see, the price alone; so too where it is not known
// whether the player keeps it.
function newsOf({ key, name, value, use, month, monthGp, blind, spent, keep }, settings) {
  if (keep === true || blind !== null) return [];
  const news = [];
  if (movedFar({ month, monthGp }, settings) && month.gp !== 0) {
    const kind = month.gp < 0 ? 'fall' : 'rise';
    if (kind === 'fall' ? settings.alertDrop : settings.alertRise) news.push({ key, name, kind, gp: monthGp, share: month.share, value });
  }
  const turnedIdle = use.state === 'idle' && use.seenBefore && !spent && keep === false;
  if (settings.alertUnused && turnedIdle && value !== null && value >= settings.minValue) news.push({ key, name, kind: 'idle', gp: null, share: null, value });
  return news;
}

// What a line is about, in gp: the move, or the gear that lies there.
const sizeOf = ({ gp, value }) => (gp === null ? value : Math.abs(gp));

// items: [{ key, name, value, use: of useOf(), month: of moveOf()|null, monthGp: of all copies|null, blind,
// spent, keep: null where the marks could not be read }]. settings: a bundle of settings.js. told: { [toldKey]: day }, what was told of before.
// → [{ key, name, kind: 'fall'|'rise'|'idle', gp, share, value }], the largest first; gp and share are null
// for 'idle'. Empty once anything was told today: all of a day goes into one notification.
export function worthTelling(items, settings, told, today) {
  if (!settings.alerts || Object.values(told).includes(today)) return [];
  const isDue = (news) => {
    const before = told[toldKey(news)];
    if (before === undefined) return true;
    const since = daysBetween(before, today);
    return since < 0 || since >= REPEAT_DAYS; // under 0: the clock was set back
  };
  return items.flatMap((item) => newsOf(item, settings)).filter(isDue).sort((a, b) => sizeOf(b) - sizeOf(a));
}

const happened = ({ kind, share }) => (kind === 'idle' ? 'not seen in use lately' : `${kind === 'fall' ? 'down' : 'up'} ${percentOf(share)} in 30 days`);
const signed = (gp) => `${gp > 0 ? '+' : ''}${formatGp(gp)}`;

// found: of worthTelling(), one at least. → { title, body }
export function alertText(found) {
  if (found.length === 1) {
    const [news] = found;
    const { name, kind, gp, value } = news;
    return {
      title: `${name}: ${happened(news)}`,
      body: kind === 'idle'
        ? `It's worth ${formatGp(value)}. Open Bank to have a look.`
        : `That's ${formatGp(Math.abs(gp))} ${kind === 'fall' ? 'less' : 'more'}. You have ${formatGp(value)} of it now.`,
    };
  }
  const shown = found.length > LINES ? found.slice(0, LINES - 1) : found;
  const lines = shown.map((news) => `${news.name}: ${happened(news)} (${news.kind === 'idle' ? formatGp(news.value) : signed(news.gp)})`);
  if (found.length > shown.length) lines.push(`And ${found.length - shown.length} more in Bank`);
  return { title: `${found.length} things about your gear`, body: lines.join('\n') };
}
