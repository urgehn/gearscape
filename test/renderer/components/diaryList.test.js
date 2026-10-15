// The Achievement Diaries tab of Quests & Diaries (the stage 3b part 1 plan, 5.10, D15): the notes,
// "Closest" with each tier's gap and the requirements of it not known, then every area as a fold of its
// own with its four tiers: whether each is done, what it requires with the marks, its rewards.
import { describe, expect, it } from 'vitest';
import { DIARY_TIER_LABELS, areaKey, diaryGoalsOnScreen, diaryList, diaryMarksOnScreen } from '../../../src/renderer/components/diaryList.js';
import { escapeHtml, toString } from '../../../src/renderer/html.js';
import { describeReq } from '../../../src/shared/requirements/evaluate.js';
import { reason, reasonSentence } from '../../../src/shared/setup/reasons.js';
import { HAND_MARKS, HOSTILE, HOSTILE_ESCAPED, NOW, count, diariesTabView } from '../views/samples.js';

const draw = (view, folds = {}) => toString(diaryList(view, { now: NOW, folds }));
const sentence = (given) => escapeHtml(reasonSentence(given, { now: NOW }));
const openArea = (key) => ({ diaryArea: { [key]: true } });
// The part of a markup from the card with `marker` to its end.
function cardOf(markup, marker) {
  const at = markup.indexOf(marker);
  if (at === -1) return null;
  const start = markup.lastIndexOf('<section', at);
  let depth = 0;
  for (const match of markup.slice(start).matchAll(/<(\/?)section\b/g)) {
    depth += match[1] === '' ? 1 : -1;
    if (depth === 0) return markup.slice(start, start + match.index + '</section>'.length);
  }
  throw new Error(`the card of "${marker}" is not closed`);
}

describe('diaryList', () => {
  it('diaryList: without diaries no tier says done and the closest list is absent; DIARY_TIERS_ONLY stands; a tier without the section has I have this', () => {
    const view = diariesTabView({ form: 'noExporter' });
    expect(view.closest).toEqual([]);
    const key = areaKey(view.areas[0]);
    const markup = draw(view, openArea(key));
    // No "Closest" card, and no tier of the open area called done.
    expect(markup).not.toContain('diary-closest');
    expect(markup).not.toContain('>Done</span>');
    expect(count(markup, '<span class="badge badge-muted">Not known</span>')).toBe(4);
    // The notes: that the tiers are not known, and that the sync gives tiers, not tasks.
    expect(markup).toContain(sentence(reason('DIARY_UNKNOWN')));
    expect(markup).toContain(sentence(reason('DIARY_TIERS_ONLY')));
    // Each tier of the open area has "I have this", with the mark of the tier and an id of its own.
    for (const tier of view.areas[0].tiers) {
      expect(markup).toContain(`<button type="button" class="btn btn-sm goal-mark" id="diary-mark-${key}-${tier.tier}" data-action="progress-mark" data-mark="${tier.mark.id}" data-have="yes">I have this</button>`);
    }
    expect([...diaryMarksOnScreen(view, openArea(key))]).toEqual(expect.arrayContaining(view.areas[0].tiers.map((tier) => tier.mark.id)));
    // Of an area that is closed, nothing is on screen.
    for (const tier of view.areas[1].tiers) expect(diaryMarksOnScreen(view, openArea(key)).has(tier.mark.id)).toBe(false);

    // With the exporter's tiers: DIARY_TIERS_ONLY still stands, and no tier has a mark.
    const full = diariesTabView();
    const synced = draw(full, openArea(areaKey(full.areas[0])));
    expect(synced).toContain(sentence(reason('DIARY_TIERS_ONLY')));
    expect(synced).not.toContain('data-action="progress-mark" data-mark="progress:diary:');

    // A tier marked: done, with "Undo".
    const hand = diariesTabView({ form: 'hand' });
    const handMarkup = draw(hand, openArea('kourend-and-kebos'));
    expect(handMarkup).toContain(`id="diary-mark-kourend-and-kebos-easy" data-action="progress-mark" data-mark="${HAND_MARKS.diary}" data-have="undo">Undo</button>`);
    expect(count(handMarkup, '<span class="badge badge-green">Done</span>')).toBe(1);
  });

  it('diaryList: an area’s fold opens its four tiers', () => {
    const view = diariesTabView();
    const keys = view.areas.map(areaKey);
    expect(keys).toEqual(['kourend-and-kebos', 'lumbridge-and-draynor', 'morytania', 'western-provinces']);
    const closed = draw(view);
    // Every area a fold of its own, closed at first, named by the area and kept by its key.
    for (const [i, area] of view.areas.entries()) {
      expect(closed).toContain(`<button type="button" class="fold-toggle" id="fold-diaryArea-${keys[i]}" data-action="fold" data-fold="diaryArea" data-key="${keys[i]}" aria-expanded="false"><span class="fold-sign" aria-hidden="true"></span>${escapeHtml(area.area)}</button>`);
    }
    expect(closed).not.toContain('diary-tier"');
    // One opened: its four tiers in order, each with its word, its requirement lines and the way to
    // its page; the others stay closed.
    const open = draw(view, openArea('morytania'));
    expect(open).toContain('id="fold-diaryArea-morytania" data-action="fold" data-fold="diaryArea" data-key="morytania" aria-expanded="true">');
    expect(open).toContain('id="fold-diaryArea-western-provinces" data-action="fold" data-fold="diaryArea" data-key="western-provinces" aria-expanded="false">');
    const area = view.areas[2];
    const names = [...open.matchAll(/<span class="diary-tier-name">([^<]*)<\/span>/g)].map((match) => match[1]);
    expect(names).toEqual(Object.values(DIARY_TIER_LABELS));
    for (const tier of area.tiers) {
      expect(open).toContain(`<button type="button" class="btn btn-sm" id="diary-open-morytania-${tier.tier}" data-action="quests-open" data-goal="${tier.goalId}">What do I need</button>`);
      for (const leaf of tier.requirements) expect(open).toContain(sentence(leaf.reason));
      if (tier.gap !== null) expect(open).toContain(sentence(tier.gap.line));
    }
    // The rewards that matter in sight, the others behind a fold of their own per tier.
    const hard = area.tiers.find((tier) => tier.tier === 'hard');
    const matter = hard.rewards.filter((reward) => reward.matters !== null);
    expect(matter.length).toBeGreaterThan(0);
    for (const reward of matter) expect(open).toContain(sentence(reward.matters));
    expect(open).toContain('id="fold-diaryRewards-morytania-hard" data-action="fold" data-fold="diaryRewards" data-key="morytania-hard" aria-expanded="false">');
    // The pages the tab opens are those of the tiers on screen.
    expect([...diaryGoalsOnScreen(view, openArea('morytania'))]).toEqual(expect.arrayContaining(area.tiers.map((tier) => tier.goalId)));
    expect(diaryGoalsOnScreen(view, openArea('morytania')).has(view.areas[0].tiers[3].goalId)).toBe(false);
    // The words of a tier's state: done or not, from the exporter.
    for (const tier of area.tiers) {
      expect(open).toContain(tier.done === true ? '<span class="badge badge-green">Done</span>' : '<span class="badge badge-muted">Not done</span>');
    }
    // A list: every line quiet, its source a mark, the notes above it included; the tags in full are
    // the page's.
    const body = open.slice(open.indexOf('<section class="card diary-closest">'));
    expect(body).not.toContain('reason-tag');
  });

  it('diaryList: a closest tier lists its unknown leaves as not known', () => {
    const view = diariesTabView();
    // Five closest tiers (diariesView.test.js), Western Provinces Easy among them with its chompy line.
    expect(view.closest.map((entry) => entry.goalId)).toEqual([
      'diary:kourend-and-kebos:easy', 'diary:kourend-and-kebos:medium', 'diary:western-provinces:easy', 'diary:western-provinces:medium', 'diary:morytania:hard',
    ]);
    const card = cardOf(draw(view), 'diary-closest');
    expect(card).toContain('<div class="card-title">Closest</div>');
    expect(card).toContain(sentence(reason('DIARY_CLOSEST')));
    for (const [i, entry] of view.closest.entries()) {
      // The title of the tier opens its page; its gap is said.
      expect(card).toContain(`<button type="button" class="goal-name" id="closest-open-${i}" data-action="quests-open" data-goal="${entry.goalId}">${escapeHtml(describeReq({ t: 'diary', area: entry.area, tier: entry.tier }))}</button>`);
      expect(card).toContain(sentence(entry.gap.line));
    }
    // Western Provinces Easy: its one requirement not known, "not known" with "I have this".
    const western = view.areas.find((area) => area.area === 'Western Provinces').tiers.find((tier) => tier.tier === 'easy');
    const unknown = western.requirements.filter((leaf) => leaf.status === 'unknown' && !leaf.soft);
    expect(unknown).toHaveLength(1);
    expect(unknown[0].reason.code).toBe('REQ_UNKNOWN');
    expect(view.closest[2].gap.unknown).toBe(1);
    expect(card).toContain(sentence(unknown[0].reason));
    expect(card).toContain(`<button type="button" class="btn btn-sm goal-mark" id="closest-2-mark-0" data-action="progress-mark" data-mark="${unknown[0].mark.id}" data-have="yes">I have this</button>`);
    // A met requirement of it is not in the card: only those not known are.
    const met = western.requirements.find((leaf) => leaf.status === 'met');
    expect(card).not.toContain(sentence(met.reason));
    // Its mark is on screen with the list closed, and so is the way to each closest tier's page.
    expect(diaryMarksOnScreen(view, {}).has(unknown[0].mark.id)).toBe(true);
    for (const entry of view.closest) expect(diaryGoalsOnScreen(view, {}).has(entry.goalId)).toBe(true);
    // The closest come before the areas.
    const markup = draw(view);
    expect(markup.indexOf('diary-closest')).toBeLessThan(markup.indexOf('diary-areas'));
  });

  it('diaryList: says which wiki data is missing, and escapes what comes from the wiki', () => {
    expect(draw(diariesTabView({ form: 'noExporter', missing: ['progress-pages'] }))).toContain('<div class="note-box">Some wiki data is not downloaded yet: Diaries, quest guide and Combat Achievements.');
    const view = diariesTabView();
    view.areas[0] = { ...view.areas[0], area: HOSTILE };
    const markup = draw(view);
    expect(markup).not.toContain('<img');
    expect(count(markup, HOSTILE_ESCAPED)).toBe(1);
  });
});
