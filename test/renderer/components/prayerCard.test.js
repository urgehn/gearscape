// The PRAYER block of the Setup card (components/prayerCard.js, the prayer rulings P5): the body
// that stands between the equipment doll and the inventory in the panel, and at the top of the
// full list and of "Recommended (wiki)". It reads the PrayerAnswer the main process puts on the
// SetupView (view.prayer, bosses/prayers.js) and that module's word and picture tables; it makes
// up no sentence and no figure, and draws nothing where the answer is none.
import { describe, expect, it } from 'vitest';
import { prayerCard } from '../../../src/renderer/components/prayerCard.js';
import { wikiImageUrl } from '../../../src/renderer/components/itemIcon.js';
import { setupPanel } from '../../../src/renderer/components/setupPanel.js';
import { CLASS_SKILLS, PRAYERS, PRAYER_WORDS, prayerAnswer } from '../../../src/shared/bosses/prayers.js';
import { escapeHtml, toString } from '../../../src/renderer/html.js';
import { skillIconUrl } from '../../../src/shared/skills.js';
import { NOW, setupView } from '../views/samples.js';

const card = (prayer) => toString(prayerCard({ prayer }));
const image = (file) => escapeHtml(wikiImageUrl(file));
// A row of the curated table (boss-prayers.json): the shape prayerAnswer reads.
const rowOf = (parts, note = null) => ({ key: 'sample', parts, note });
// A monster with its attacks (attacks.js): the shape the rule and the attacks line read.
const monster = (name, attacks) => ({ name, page: name, attacks });
const sentencesIn = (markup) => [...markup.matchAll(/<span class="reason-text">([^<]*)<\/span>/g)].map((match) => match[1]);

describe('a part of the prayer card', () => {
  it('shows the protection prayer by its picture and name, and the sentence with the source mark', () => {
    const answer = prayerAnswer({ row: rowOf([{ pray: ['magic'], text: 'Keep Protect from Magic up the whole fight.', source: 'Kraken/Strategies' }]), level: 99 });
    const markup = card(answer);

    expect(markup).toContain('<div class="prayer-card">');
    expect(markup).toContain(`<img class="prayer-img" src="${image('Protect from Magic.png')}" alt="Protect from Magic" width="40" height="40" loading="lazy">`);
    expect(markup).toContain('<span class="prayer-title">Protect from Magic</span>');
    // The sentence is a quiet line, with the wiki mark whose tooltip names the page behind it.
    expect(sentencesIn(markup)).toEqual(['Keep Protect from Magic up the whole fight.']);
    expect(markup).toContain('<span class="reason-src reason-src-wiki" role="img" aria-label="Wiki · Kraken/Strategies" title="Wiki · Kraken/Strategies"></span>');
  });

  it('names each prayer with the id the table gives, and the page it was read from', () => {
    const answer = prayerAnswer({ row: rowOf([{ name: 'Melee phase', pray: ['melee'], text: 'Melee it.', source: 'Vorkath/Strategies' }], 'A note.'), level: 99 });
    const markup = card(answer);

    expect(markup).toContain('<div class="prayer-part-name">Melee phase</div>');
    expect(markup).toContain(`src="${image('Protect from Melee.png')}" alt="Protect from Melee"`);
    expect(markup).toContain('title="Wiki · Vorkath/Strategies"');
  });

  it('fades a prayer the account is too low for and says how far it falls short', () => {
    const answer = prayerAnswer({ row: rowOf([{ pray: ['melee'], text: 'Melee it.', source: 'X' }]), level: 38 });
    const markup = card(answer);

    expect(markup).toContain('<span class="prayer-one prayer-short">');
    expect(markup).toContain(`<span class="prayer-lacks">${PRAYER_WORDS.needs({ level: PRAYERS.melee.level, lacks: PRAYERS.melee.level - 38 })}</span>`);
    expect(markup).toContain('Needs 43 Prayer, you have 38');
  });

  it('nothing is faded where the account has the level, and nothing where its level is not known', () => {
    for (const level of [99, null]) {
      const markup = card(prayerAnswer({ row: rowOf([{ pray: ['melee'], text: 'Melee it.', source: 'X' }]), level }));
      expect(markup, String(level)).not.toContain('prayer-short');
      expect(markup, String(level)).not.toContain('prayer-lacks');
    }
  });

  it('puts two prayers to switch between side by side, the first the table names first, with the switch mark between', () => {
    const answer = prayerAnswer({ row: rowOf([{ pray: ['magic', 'missiles'], text: 'Flick between them.', source: 'X' }]), level: 99 });
    const markup = card(answer);
    const titles = [...markup.matchAll(/<span class="prayer-title">([^<]*)<\/span>/g)].map((match) => match[1]);

    expect(titles).toEqual(['Protect from Magic', 'Protect from Missiles']);
    expect([...markup.matchAll(/<span class="prayer-switch" aria-hidden="true">⇄<\/span>/g)]).toHaveLength(1);
    // The mark stands between the two prayers, not before the first.
    expect(markup.indexOf('prayer-switch')).toBeGreaterThan(markup.indexOf('Protect from Magic'));
    expect(markup.indexOf('prayer-switch')).toBeLessThan(markup.indexOf('Protect from Missiles'));
  });

  it('shows the plain sign where a part names no prayer', () => {
    const answer = prayerAnswer({ row: rowOf([{ pray: [], text: 'It does not attack: no prayer is needed.', source: 'X' }]), level: 99 });
    const markup = card(answer);

    expect(markup).toContain(`<div class="prayer-none">${PRAYER_WORDS.none}</div>`);
    expect(markup).not.toContain('prayer-img');
    expect(sentencesIn(markup)).toEqual(['It does not attack: no prayer is needed.']);
  });
});

describe('the "Attacks with" line', () => {
  it('names each style once with the skill icon of its class and the max hit where it is one figure', () => {
    const answer = prayerAnswer({ monsters: [monster('Kraken', [{ kind: 'magic', label: 'Magic', max: 30, through: false }])], level: 99 });
    const markup = card(answer);

    expect(markup).toContain(`<span class="prayer-attacks-label">${PRAYER_WORDS.attacksWith}</span>`);
    expect(markup).toContain(`<img class="prayer-skill" src="${escapeHtml(skillIconUrl(CLASS_SKILLS.magic))}" alt="Magic" width="18" height="18" loading="lazy">`);
    expect(markup).toContain('<span class="prayer-attack-text">Magic, up to 30</span>');
  });

  it('gives dragonfire no skill icon: no protection prayer blocks it, unlike the ranged attack beside it', () => {
    const answer = prayerAnswer({ monsters: [monster('Vorkath', [{ kind: 'dragonfire', label: 'Dragonfire', max: 121, through: false }, { kind: 'ranged', label: 'Ranged', max: 32, through: false }])], level: 99 });
    const markup = card(answer);

    // Dragonfire has no class in CLASS_SKILLS, so its entry is the text alone, no skill icon.
    expect(markup).toContain('<span class="prayer-attack"><span class="prayer-attack-text">Dragonfire, up to 121</span></span>');
    // The ranged attack is the only one of the two with a class, so there is one skill icon.
    expect([...markup.matchAll(/<img class="prayer-skill"/g)]).toHaveLength(1);
    expect(markup).toContain(`<img class="prayer-skill" src="${escapeHtml(skillIconUrl(CLASS_SKILLS.ranged))}" alt="Ranged" width="18" height="18" loading="lazy">`);
  });

  it('gives a penetrating attack no icon, though it keeps its class, unlike the blockable one beside it', () => {
    // A Kraken task: a blockable Magic (up to 13) and a Magic that goes through prayer (up to 28).
    // Both keep the magic class, but only the one a prayer blocks carries a prayer-style icon.
    const answer = prayerAnswer({ monsters: [monster('Kraken', [
      { kind: 'magic', label: 'Magic', max: 13, through: false },
      { kind: 'magic', label: 'Magic', max: 28, through: true },
    ])], level: 99 });
    const markup = card(answer);

    // One icon, for the blockable Magic; the penetrating one is its text alone.
    expect([...markup.matchAll(/<img class="prayer-skill"/g)]).toHaveLength(1);
    expect(markup).toContain('<span class="prayer-attack"><span class="prayer-attack-text">Magic, up to 28</span></span>');
    expect(markup).toContain('<span class="prayer-attack-text">Magic, up to 13</span>');
  });
});

describe('the note and the line of old data', () => {
  it('writes the note as a quiet line and marks the old-data line', () => {
    const markup = card({ parts: [], attacks: [], note: 'Phase at 25%.', missing: 'What it attacks with comes with the next fetch of the monster data.' });

    expect(sentencesIn(markup)).toEqual(['Phase at 25%.', 'What it attacks with comes with the next fetch of the monster data.']);
    expect(markup).toContain('<div class="reason reason-quiet reason-info prayer-missing">');
  });
});

describe('where there is nothing to say', () => {
  it('draws nothing for a skill (no answer) and for an empty answer', () => {
    expect(card(undefined)).toBe('');
    expect(card(null)).toBe('');
    expect(prayerAnswer({})).toBeNull();
    expect(card({ parts: [], attacks: [], note: null, missing: null })).toBe('');
  });
});

// The hooks into the panel (setupDoll.js, setupPanel.js): the block appears in the field between
// the doll and the inventory, and at the top of the list, in both modes; and only where there is
// a prayer answer.
describe('the PRAYER block in the Setup card', () => {
  const draw = (view, state = {}) => toString(setupPanel(view, { now: NOW, ...state }));
  const ANSWER = prayerAnswer({
    row: rowOf([{ pray: ['magic'], text: 'Keep Protect from Magic up the whole fight.', source: 'Kraken/Strategies' }]),
    monsters: [monster('Kraken', [{ kind: 'magic', label: 'Magic', max: 30, through: false }])],
    level: 99,
  });
  const withPrayer = (kind) => ({ ...setupView(kind), prayer: ANSWER });

  it('stands as a column between the equipment and the inventory in the panel', () => {
    const markup = draw(withPrayer('bank'));

    expect(markup).toContain('<div class="doll-layout has-prayer">');
    expect(markup).toContain('<div class="doll-col doll-prayer"><div class="setup-sub">Prayer</div><div class="prayer-card">');
    // Gear, then prayer, then the inventory: the field between the doll and the inventory.
    expect(markup.indexOf('doll-gear')).toBeLessThan(markup.indexOf('doll-prayer'));
    expect(markup.indexOf('doll-prayer')).toBeLessThan(markup.indexOf('doll-pack'));
    // Drawn once: the list body is not reached in the panel presentation.
    expect([...markup.matchAll(/class="prayer-card"/g)]).toHaveLength(1);
  });

  it('leads the full list of slot rows', () => {
    const markup = draw(withPrayer('bank'), { details: true });

    expect(markup).toContain('<div class="setup-block"><div class="setup-sub">Prayer</div><div class="prayer-card">');
    expect(markup.indexOf('prayer-card')).toBeLessThan(markup.indexOf('setup-slots'));
    expect([...markup.matchAll(/class="prayer-card"/g)]).toHaveLength(1);
  });

  it('stands in "Recommended (wiki)" too, in the panel and in the list', () => {
    expect(draw(withPrayer('recommended'))).toContain('<div class="doll-col doll-prayer">');
    expect(draw(withPrayer('recommended'), { details: true })).toContain('<div class="setup-block"><div class="setup-sub">Prayer</div>');
  });

  it('is absent, and the layout is unchanged, where the activity has no prayer answer', () => {
    const markup = draw(setupView('bank'));

    expect(markup).toContain('<div class="doll-layout">');
    expect(markup).not.toContain('has-prayer');
    expect(markup).not.toContain('doll-prayer');
    expect(markup).not.toContain('class="prayer-card"');
  });
});
