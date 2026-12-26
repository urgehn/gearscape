// What the player is told of the gear while Bank is not on screen, and in what words: a price that moved far
// within 30 days, and valuable gear that is not seen in use. Pure: the timer and the notification are the main
// process's (main/portfolio/alerts.js).

import { formatGp } from '../format.js';
import { daysBetween } from './days.js';
import { percentOf } from './trend.js';

// The same thing is told again after this many days at the earliest.
const REPEAT_DAYS = 30;
// How many lines a notification has room for.
const LINES = 4;

// What it is written down by that an item was told of, one for each kind of news.
export const toldKeys = ({ key, kinds }) => kinds.map((kind) => `${kind}:${key}`);

// 'fall', 'rise', or null where the price did not move as far as the player asked for, or not in a way that is told.
function moveKind({ month, monthGp }, { moveShare, moveGp, alertDrop, alertRise }) {
  if (month === null || monthGp === null || month.gp === 0) return null;
  if (Math.abs(month.share) < moveShare || Math.abs(monthGp) < moveGp) return null;
  if (month.gp < 0) return alertDrop ? 'fall' : null;
  return alertRise ? 'rise' : null;
}

// → what there is to tell of one item. Nothing of gear the player keeps, nor of gear that is used where
// GearScape does not look. Of ammunition, whose use it cannot see, the price alone; so too where it is not known
// whether the player keeps it.
function kindsOf(item, settings) {
  const { value, use, blind, spent, keep } = item;
  if (keep === true || blind !== null) return [];
  const liesThere = use.state === 'idle' && !spent && keep === false && value !== null && value >= settings.minValue;
  return [moveKind(item, settings), settings.alertUnused && liesThere ? 'idle' : null].filter((kind) => kind !== null);
}

const isIdle = ({ kinds }) => kinds.includes('idle');
const isMove = ({ gp }) => gp !== null;

// What a line is about, in gp: the move, or the gear that lies there.
const sizeOf = (news) => Math.max(Math.abs(news.gp ?? 0), isIdle(news) ? news.value : 0);

// items: [{ key, name, value, use: of useOf(), month: of moveOf()|null, monthGp: of all copies|null, blind,
// spent, keep: null where the marks could not be read }]. settings: a bundle of settings.js. told: { [one of toldKeys()]: day }, what was told of before.
// → [{ key, name, kinds: ['fall'|'rise', 'idle'], gp, share, value }], one for each item, the largest first; gp and share
// are of the move, null where none is told. Empty once anything was told today: all of a day goes into one notification.
export function worthTelling(items, settings, told, today) {
  if (!settings.alerts || Object.values(told).includes(today)) return [];
  const isDue = (toldKey) => {
    const before = told[toldKey];
    if (before === undefined) return true;
    const since = daysBetween(before, today);
    return since < 0 || since >= REPEAT_DAYS; // under 0: the clock was set back
  };
  return items.map((item) => {
    const { key, name, value, month, monthGp } = item;
    const kinds = kindsOf(item, settings).filter((kind) => isDue(...toldKeys({ key, kinds: [kind] })));
    const move = kinds.some((kind) => kind !== 'idle') ? { gp: monthGp, share: month.share } : { gp: null, share: null };
    return { key, name, kinds, ...move, value };
  }).filter(({ kinds }) => kinds.length > 0).sort((a, b) => sizeOf(b) - sizeOf(a));
}

const NOT_SEEN = 'not seen in use lately';
const happened = (news) => [
  ...(isMove(news) ? [`${news.gp < 0 ? 'down' : 'up'} ${percentOf(news.share)} in 30 days`] : []),
  ...(isIdle(news) ? [NOT_SEEN] : []),
].join(', ');
const amount = ({ gp, value }) => (gp === null ? formatGp(value) : `${gp > 0 ? '+' : ''}${formatGp(gp)}`);

// found: of worthTelling(), one at least. → { title, body }
export function alertText(found) {
  if (found.length === 1) {
    const [news] = found;
    const { name, gp, value } = news;
    return {
      title: `${name}: ${happened(news)}`,
      body: isMove(news)
        ? `That's ${formatGp(Math.abs(gp))} ${gp < 0 ? 'less' : 'more'}. You have ${formatGp(value)} of it now.`
        : `It's worth ${formatGp(value)}. Open Bank to have a look.`,
    };
  }
  // Where it is all there is to tell, the title says it once for all of them.
  const allIdle = !found.some(isMove);
  const shown = found.length > LINES ? found.slice(0, LINES - 1) : found;
  const lines = shown.map((news) => `${news.name}: ${allIdle ? amount(news) : `${happened(news)} (${amount(news)})`}`);
  if (found.length > shown.length) lines.push(`And ${found.length - shown.length} more in Bank`);
  return { title: allIdle ? `${found.length} valuable pieces ${NOT_SEEN}` : `${found.length} things about your gear`, body: lines.join('\n') };
}
