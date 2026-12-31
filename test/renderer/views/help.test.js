import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { toString } from '../../../src/renderer/html.js';
import help from '../../../src/renderer/views/help.js';
import { emptyMarket } from '../../../src/shared/market/file.js';

// As running text: without the ends of its lines and its marks for bold text and names.
const running = (file) => readFileSync(new URL(`../../../${file}`, import.meta.url), 'utf8').replace(/\s+/g, ' ').replace(/[*`]/g, '');
const readme = running('README.md');
const yourData = running('docs/YOUR-DATA.md'); // where the README sends whoever wants to know what is read and kept

// What both say of the files, in the same words.
const APART = ['in total and in each skill', 'hiscores', 'League', '"This is my own save"'];
const IN_THE_FILE = [
  'only the days, never times or places', 'first saw each piece', 'when it was gone', "since when it's been in your bank", 'the days PvMCore could look', 'what an alert told you',
  "Older versions kept your experience here too. It stays, and isn't used any more",
];
const STILL_NOTED = ['With the days turned off, only what alerts told you is still noted', "What's there already stays"];
// Each field of the file of the market (shared/market/file.js), in the words of a player.
const IN_THE_MARKET_FILE = {
  periods: 'where each of your characters plays: main game or Hardcore Worlds, from when to when, whether PvMCore saw it or you chose it',
  events: 'what you changed',
  asked: 'your last answer',
  records: 'the records you left out or answered for: item, price, amount and time',
  cuts: 'which two records are one offer that ran while you moved',
  save: 'your total experience, your experience in each skill, the day it was last seen',
  guess: 'the same three from before PvMCore counted something it had no proof was yours',
  names: 'the names your character had, when, and what you said of them, whether two of your accounts turned out to be different players',
  claimed: 'when you last said that a save was your own',
  strangeAt: 'when another save was last seen',
  heard: 'which hiscores your levels came from',
  judgedAt: 'when PvMCore last looked',
  lostAt: 'when a damaged file was set aside',
  clockOff: "when your computer's clock was wrong",
};
const NOT_IN_IT = 'No worlds, places or bank';
const ASKS_AGAIN = 'If you delete market, PvMCore asks again where you play';
// What a line of the notes holds about the player (shared/exchange/notes.js), when one is written, and what they are good for so far.
const IN_THE_NOTES = [
  'every offer PvMCore saw in your Grand Exchange slots, for any item, and when',
  "your world, whether you were on the surface of the map, your total experience, the number RuneLite gives your account (your name until that's known), PvMCore's version, and whether it took the save for your own and what told it so",
  'The world and the map tell which market an offer was in, because Hardcore Worlds have their own. The experience tells another save from yours',
  'It writes the same down without an offer too: when PvMCore starts or closes, when you log in or change worlds, when you first come to the surface there, and about every ten minutes, in a League too, and with the days turned off',
  "PvMCore looks at them once, to see whether your character was on Hardcore Worlds earlier. They aren't used for your trades yet", 'one or more files for each month, named after that number or name, and no .bak file',
  // How much: held to by the tests of the notes (test/shared/exchange/notes.test.js).
  "They stay until you delete them, and there's no limit", 'about 1 KB for an hour with nothing new, and about 150 bytes for each change', 'Three hours of trading a day, with a change every minute, come to about 1 MB a month',
  'To stop them, turn off "Grand Exchange" in the settings of Account Data Exporter. Bank then stops seeing what you buy and sell too',
  "Then log in to each account once: until you do, PvMCore notes that account's last offers again each time it starts, also after you deleted the notes",
];
const THE_MAP = 'For its notes of your Grand Exchange offers, PvMCore also reads where you are on the map, and keeps only whether that\'s on the surface';
// The other file GearScape reads (main/sync/runeliteConfig.js): what of it is kept, and what is only looked at.
const RUNELITES_OWN = [
  "From RuneLite's own file of your characters it reads their names and account numbers, kill counts, personal bests, Slayer task and Quest Helper's copy of your bank",
  "It also looks at whether a character has played another mode, such as a League, and at when your trades there were made, to see whether the oldest are from before Hardcore Worlds opened, and keeps only that answer",
];
const TO_DELETE = ['close PvMCore', "an account's files in it and the .bak files beside them", 'Removing an account in PvMCore leaves these files'];
const COUNT_APART = 'Add what\'s missing yourself. If it\'s then counted as one with the offer PvMCore saw, press "Count separately" beside that offer';
const ALERTS = "alerts when a price moves or valuable gear isn't seen in use";
// The answer to a question, as it is read.
const answerTo = (markup, question) => {
  const [, answer] = markup.split(`<summary class="faq-q">${question}</summary><p class="faq-a">`);
  return answer.slice(0, answer.indexOf('</p>')).replace(/<\/?strong>/g, '');
};

describe('the Help view', () => {
  const markup = toString(help.render(null, { now: 0 }));

  it('says how to add what Bank missed', () => {
    expect(answerTo(markup, 'How does PvMCore know what I paid?')).toContain(COUNT_APART);
  });

  it('says that a purchase in doubt says so on its own row', () => {
    expect(answerTo(markup, 'How does PvMCore know what I paid?')).toContain('A purchase that may be there twice, or may be short, says so beside it.');
  });

  it('is a static view that needs no data', async () => {
    expect(help.id).toBe('help');
    expect(help.title).toBe('Help');
    expect(help.actions).toEqual({});
    expect(help.inputs).toEqual({});
    expect(await help.load()).toBe(null);
  });

  it('renders real markup built with html, opening with a tag', () => {
    expect(markup.startsWith('<')).toBe(true);
    expect(markup).toContain('<details');
    expect(markup).not.toContain('&lt;details');
  });

  it('answers the paywall questions', () => {
    expect(markup).toContain("What's free, and what's premium?");
    expect(markup).toContain('How do I unlock premium?');
    expect(markup).toContain("Where's my license key?");
    expect(markup).toContain('How do updates work?');
    expect(markup).toContain('Can I get a refund?');
  });

  // The same as the README says, and as the app does it (shared/licensing/freeTier.js, main/engines.js).
  it('tells what is free from what is premium', () => {
    const [, answer] = /what's premium\?<\/summary><p class="faq-a">(.*?)<\/p>/.exec(markup);
    const [free, premium] = answer.split('Premium adds');
    for (const text of ['which bosses you\'re ready for', 'skilling', 'what you paid', 'Giant Mole, General Graardor, Dagannoth Rex, Sarachnis and Zulrah']) expect(free).toContain(text);
    for (const text of ['every other boss', 'Upgrades', 'GE Trading', 'live-gear glow', 'five more themes', '30 days', 'price charts', ALERTS]) expect(premium).toContain(text);
    expect(readme).toContain(ALERTS);
  });

  it('says how PvMCore knows what was paid and what is used, and what it cannot see', () => {
    expect(markup).toContain('How does PvMCore know what I paid?');
    const paid = answerTo(markup, 'How does PvMCore know what I paid?');
    expect(paid).toContain('while PvMCore is closed isn\'t seen');
    // The same order again (shared/portfolio/book.js): the slots look empty for a moment after a login.
    expect(paid).toContain('within a few minutes or after a restart');
    expect(paid).toContain('taken for the first one');
    expect(paid).toContain('Add what\'s missing yourself');
    expect(markup).toContain('How does it know which gear I use?');
    expect(markup).toContain('nothing is seen on mobile');
    // How to turn it off, by the words of the page, and what is noted all the same.
    expect(markup).toContain('"Note which days I use my gear"');
    expect(markup).toContain('Grand Exchange offers are noted either way');
  });

  it('says what Bank reads from the plugin, and where the files are', () => {
    const read = answerTo(markup, 'What does Bank read from RuneLite?');
    for (const text of ['Account Data Exporter', 'worn gear', 'storage', 'Grand Exchange offers', 'in a fight', 'world', 'saved setups']) expect(read).toContain(text);
    // What tells a League from the account, and what the player can do where that went wrong, by the words of the page.
    for (const text of APART) expect(read).toContain(text);
    // The button corrects what comes. A purchase already noted from the other save is put aside by hand (components/portfolio/history.js).
    expect(read).toContain(THE_MAP);
    for (const text of RUNELITES_OWN) expect(read).toContain(text);
    expect(read).toContain('PvMCore never changes those files');
    expect(read).toContain('A purchase it already noted from the other save stays until you press "Leave out" beside it.');
    expect(markup).toContain('%APPDATA%\\GearScape');
    for (const folder of ['portfolio', 'gear-use', 'trades', 'market', 'ge-notes']) expect(markup).toContain(`<strong>${folder}</strong>`);
  });

  // An alt, a second main or an iron has a save of its own as well.
  it('speaks of no main save, and neither do the README and the page on your data', () => {
    for (const text of [markup, readme, yourData]) expect(text).not.toMatch(/main save/i);
  });

  // All that the file of the days holds (shared/portfolio/use.js). What tells another save from the account's own, and what an alert told,
  // is noted whether or not the days are.
  it('says all that is kept, what the switch leaves on, and how to delete it', () => {
    const kept = answerTo(markup, 'What does PvMCore keep about my gear and my offers, and can I delete it?');
    for (const text of ['five folders', ...IN_THE_FILE, ...STILL_NOTED, ...TO_DELETE, ...Object.values(IN_THE_MARKET_FILE), NOT_IN_IT, ASKS_AGAIN]) expect(kept).toContain(text);
    const notes = answerTo(markup, 'What are the notes of my Grand Exchange offers?');
    for (const text of ['ge-notes', ...IN_THE_NOTES, ...TO_DELETE.slice(0, 1)]) expect(notes).toContain(text);
    // What the notes no longer hold is not said of them either.
    for (const text of [notes, yourData]) expect(text).not.toContain('part of the map');
  });

  it('has words for every field of the file of the market', () => {
    const told = ['version', 'accountId', 'isSaveSeen']; // what a file is of, and whether its save was seen or carried over
    expect([...Object.keys(IN_THE_MARKET_FILE), ...told].sort()).toEqual([...new Set([...Object.keys(emptyMarket()), ...told])].sort());
  });

  it('says how it knows where a character plays, what follows from it, and what it can get wrong', () => {
    const where = answerTo(markup, 'Where does my character play, and why does it matter?');
    for (const text of [
      'Hardcore Worlds have their own Grand Exchange, so main game prices would be wrong there', 'from your world while you\'re on the surface of the map',
      "When it can't tell, it asks you, and shows no prices until it knows", 'keep the market they were made in, and only those from the main game are counted',
      'You can change it on the Account page', 'There are no prices for Hardcore Worlds yet',
      "The list is good for 60 days, and only while your computer's clock is right",
      "When a League can't be told from your own save, PvMCore counts nothing of it and asks you. One that nothing gives away can still be taken for your own. If you moved on the day you installed this version, look through that day's trades",
    ]) expect(where).toContain(text);
  });

  // The owner took the risk of the prices and of the list of worlds. Nobody cleared either.
  it('claims no permission for the prices or for the list of worlds', () => {
    for (const text of [readme, yourData, markup]) expect(text).not.toMatch(/\b(?:cleared|approved|permitted|permission|authori[sz]ed)\b/i);
  });

  it('says on the page on your data what it says here of the files, and which hosts are asked for what', () => {
    expect(readme).toContain('(docs/YOUR-DATA.md)');
    for (const text of ['portfolio', 'gear-use', 'trades', 'market', 'ge-notes', ...Object.values(IN_THE_MARKET_FILE), NOT_IN_IT, ASKS_AGAIN, '%APPDATA%\\GearScape', THE_MAP, ...RUNELITES_OWN, ...APART, ...IN_THE_FILE, ...STILL_NOTED, ...IN_THE_NOTES, ...TO_DELETE]) expect(yourData).toContain(text);
    for (const text of ['Grand Exchange prices', 'earlier prices', 'the hiscores, to look up your levels by your name, those of Hardcore Worlds too for a character that plays or may play there', 'GitHub, to check for a newer release', 'Gumroad, to check a license key']) expect(yourData).toContain(text);
    // Nobody's own folder.
    for (const text of [readme, yourData, markup]) expect(text).not.toMatch(/[A-Z]:\\Users/i);
  });

  it('carries the Jagex disclaimer verbatim', () => {
    expect(markup).toContain('This content is not endorsed by or affiliated with Jagex.');
  });

  it('never leaks the owner override', () => {
    expect(markup.toLowerCase()).not.toContain('passphrase');
    expect(markup).not.toContain('91b0a0e7');
  });
});

const plainOf = (markup) => markup.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');

describe('the Help view header and FAQ', () => {
  const markup = toString(help.render(null, { now: 0 }));

  it('opens with a section header and keeps all eighteen FAQ items', () => {
    expect(markup).toContain('<div class="section-header"><div class="section-title">Help</div><div class="section-desc">');
    expect(markup.match(/<details class="faq-item"/g)).toHaveLength(18);
    expect(plainOf(markup)).toContain('buy one for 10M and one for 12M, sell one for 13M, and the sale is held against 11M');
  });
});
