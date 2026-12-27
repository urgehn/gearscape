// Help / FAQ: a static reference page, pinned at the foot of the sidebar by Settings. Common
// questions about premium, the gear in Bank and the user's data, as native <details> so the page opens as a
// short list and the reader expands what they need. No data and no actions — load returns null, render is pure.
//
// The questions and answers are written as html`` values, not interpolated strings, so the
// apostrophes in them stay literal (an interpolated value would be escaped to &#39;). The text is
// source, never user data, so this is safe.
import '../styles/help.css';
import { html } from '../html.js';

// Every answer is a few plain sentences. Keep it human and short; see the design doc
// (docs/superpowers/specs/2026-12-15-gearscape-faq-design.md) for the agreed copy. What is free and what is premium
// is told in the README too: the two say the same.
const FAQ = [
  {
    q: html`What's free, and what's premium?`,
    a: html`Free: which bosses you're ready for, your progress, Slayer tasks, skilling, and your bank: what your gear is worth, what you paid for it and which of it you use. Setups and routes come with five bosses: Giant Mole, General Graardor, Dagannoth Rex, Sarachnis and Zulrah. Premium adds setups and routes for every other boss, Upgrades, GE Trading, the live-gear glow and five more themes. In Bank it adds how prices moved over 30 days, price charts, your purchases from My Trades, which bosses need your gear, what may be worth selling, and alerts when a price moves or valuable gear isn't seen in use.`,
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
    q: html`How does GearScape know what I paid?`,
    a: html`You type it in on the item's page in Bank, or GearScape sees you buy it on the Grand Exchange while RuneLite and GearScape are both open. An offer you make and collect while GearScape is closed isn't seen, and the very same order placed again within a few minutes or after a restart can be taken for the first one. Add what's missing yourself. If it's then counted as one with the offer GearScape saw, press "Count separately" beside that offer. Ironman accounts see value and use only.`,
  },
  {
    q: html`How does it know which gear I use?`,
    a: html`While RuneLite and GearScape are both open, it looks at what you wear, and at what you carry in a fight, and notes the day. Quick switches can be missed, and nothing is seen on mobile or while GearScape is closed. That's why it says "not seen in use" and never "not used". To turn it off, open Limits at the bottom of Bank and untick "Note which days I use my gear". Grand Exchange offers are noted either way.`,
  },
  {
    q: html`What does Bank read from RuneLite?`,
    a: html`The file that the plugin Account Data Exporter writes: your bank, inventory, worn gear and storage, your Grand Exchange offers, whether you're in a fight, your world, your experience in total and in each skill, and your saved setups. The experience, held against your hiscores or what GearScape saw before, tells a League or a beta world apart from your own save. If GearScape guesses wrong, press "This is my main save" in Bank. A purchase it already noted from the other save stays until you press "Leave out" beside it. For its notes of your Grand Exchange offers, GearScape also reads where you are on the map, and keeps only whether that's on the surface. GearScape never changes that file.`,
  },
  {
    q: html`Where does my data go?`,
    a: html`It stays on your machine. GearScape reads your RuneLite export locally — it doesn't upload your bank or progress. It looks up your levels on the hiscores by your name, and gets setups and prices from the OSRS Wiki.`,
  },
  {
    q: html`What does GearScape keep about my gear and my offers, and can I delete it?`,
    a: html`It keeps four folders in %APPDATA%\\GearScape, with a file for each account. <strong>portfolio</strong> has what you paid and sold for, the offers it saw for gear and when, and what you marked. It holds 5,000 offers for each account. When it's full, the oldest gear you bought and sold again goes first, and what you earned on it no longer counts in "Earned by selling". <strong>gear-use</strong> has the days you wore a piece or had it in a fight: only the days, never times or places. It also has when GearScape first saw each piece, when it was gone, since when it's been in your bank, the days GearScape could look, and what an alert told you and when. To keep a League or beta world apart from your own save, it has your total experience, your experience in each skill and the day it was last seen, and that other save's total and day. With the days turned off, only the experience and what alerts told you are still noted. What's there already stays. <strong>trades</strong> has what you wrote down in GE Trading. <strong>ge-notes</strong> has the notes of your Grand Exchange offers, which the next answer is about. To delete any of it, close GearScape, then delete the folder, or an account's files in it and the .bak files beside them. Removing an account in GearScape leaves these files, so they're back if you show it again.`,
  },
  {
    q: html`What are the notes of my Grand Exchange offers?`,
    a: html`The folder <strong>ge-notes</strong> in %APPDATA%\\GearScape has every offer GearScape saw in your Grand Exchange slots, for any item, and when. With each are your world, whether you were on the surface of the map, your total experience, the number RuneLite gives your account (your name until that's known), GearScape's version, and whether it took the save for your own and what told it so. The world and the map tell which market an offer was in, because Hardcore Worlds have their own. The experience tells another save from yours. It writes the same down without an offer too: when GearScape starts or closes, when you log in or change worlds, when you first come to the surface there, and about every ten minutes, in a League too, and with the days turned off. Nothing in GearScape uses these notes yet. A later version may use them for your trades. An account has one or more files for each month, named after that number or name, and no .bak file. They stay until you delete them, and there's no limit: it's about 1 KB for an hour with nothing new, and about 150 bytes for each change. Three hours of trading a day, with a change every minute, come to about 1 MB a month. To stop them, turn off "Grand Exchange" in the settings of Account Data Exporter. Bank then stops seeing what you buy and sell too. Then log in to each account once: until you do, GearScape notes that account's last offers again each time it starts, also after you deleted the notes. To delete them, close GearScape, then delete the folder, or an account's files in it.`,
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
    return html`<div class="stack faq"><div class="section-header"><div class="section-title">Help</div><div class="section-desc">Quick answers about premium, keys, your gear and your data.</div></div>${FAQ.map(
      ({ q, a }) => html`<details class="faq-item"><summary class="faq-q">${q}</summary><p class="faq-a">${a}</p></details>`,
    )}</div>`;
  },
};
