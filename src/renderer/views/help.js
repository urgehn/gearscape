// Help / FAQ: a static reference page, pinned at the foot of the sidebar by Settings. Ten common
// questions, mostly about the paywall, as native <details> so the page opens as a short list and
// the reader expands what they need. No data and no actions — load returns null, render is pure.
//
// The questions and answers are written as html`` values, not interpolated strings, so the
// apostrophes in them stay literal (an interpolated value would be escaped to &#39;). The text is
// source, never user data, so this is safe.
import '../styles/help.css';
import { html } from '../html.js';

// Every answer is one or two plain sentences. Keep it human and short; see the design doc
// (docs/superpowers/specs/2026-12-15-gearscape-faq-design.md) for the agreed copy.
const FAQ = [
  {
    q: html`What's free, and what's premium?`,
    a: html`Free: five bosses (Giant Mole, General Graardor, Dagannoth Rex, Sarachnis, Zulrah), plus progress tracking, skilling, and the dashboard. Premium unlocks every other boss, upgrade paths, getting-there routes, the live-gear glow, GE Trading, and the extra themes.`,
  },
  {
    q: html`How do I unlock premium?`,
    a: html`Buy GearScape on Gumroad — $7, one-time. You'll get a license key. Paste it in Settings and hit Activate.`,
  },
  {
    q: html`Where's my license key?`,
    a: html`In your Gumroad receipt email, and on the download page right after you buy.`,
  },
  {
    q: html`Does it work offline?`,
    a: html`Yes. Once activated it works offline — it only needs to reach the internet about once a month to re-check your key.`,
  },
  {
    q: html`Can I use one key on more than one PC?`,
    a: html`Yes. Paste the same key on each.`,
  },
  {
    q: html`It says my key is invalid, or it won't connect.`,
    a: html`"Invalid" means the key is wrong — check for typos. Anything else is usually a connection hiccup; try again in a minute.`,
  },
  {
    q: html`How do updates work?`,
    a: html`GearScape checks on its own and downloads new versions in the background. When one's ready, a bar at the top offers "Restart to update" — or just quit, and it installs the next time you open the app.`,
  },
  {
    q: html`Is this against the rules? Is it tied to Jagex?`,
    a: html`This content is not endorsed by or affiliated with Jagex. GearScape just reads your RuneLite export to show you plans — it doesn't play the game for you.`,
  },
  {
    q: html`Can I get a refund?`,
    a: html`No refunds — it's a license key. The free version lets you try before you buy.`,
  },
  {
    q: html`Where does my data go?`,
    a: html`It stays on your machine. GearScape reads your RuneLite export locally — it doesn't upload your bank or progress. Trades you write down in GE Trading stay there too.`,
  },
];

export default {
  id: 'help',
  title: 'Help',
  actions: {},
  inputs: {},

  async load() {
    return null;
  },

  // Static: no data, no state. The markup opens with a tag (no leading whitespace) so the
  // index.test.js /^</ check holds.
  render() {
    return html`<div class="stack faq"><div class="section-header"><div class="section-title">Help</div><div class="section-desc">Quick answers about premium, keys and your data.</div></div>${FAQ.map(
      ({ q, a }) => html`<details class="faq-item"><summary class="faq-q">${q}</summary><p class="faq-a">${a}</p></details>`,
    )}</div>`;
  },
};
