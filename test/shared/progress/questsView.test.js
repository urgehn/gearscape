// The Quests tab's view model (the stage 3b part 1 plan, D9, D10, D28; 5.7) over the progress
// fixtures for the synthetic banks in the forms of the dry run (goalData.js). Every number pinned
// here is worked out by hand from the fixtures, with the working beside it.
import { describe, expect, it } from 'vitest';
import { leafUnits } from '../../../src/shared/progress/goals.js';
import { questsView } from '../../../src/shared/progress/questsView.js';
import { byName } from '../../../src/shared/progress/rank.js';
import { reason } from '../../../src/shared/setup/reasons.js';
import { goalAccount, goalsFor, progressCatalogue, withSections } from './goalData.js';

const viewOf = (account) => questsView({ account, catalogue: progressCatalogue(), goals: goalsFor(account) });
const rowOf = (view, name) => {
  const found = view.rows.find((row) => row.name === name);
  if (!found) throw new Error(`no row ${name}`);
  return found;
};

// The first twelve quests of the fixture catalogue with their points on the quest list.
const TWELVE = [
  ["Cook's Assistant", 1], ['Romeo & Juliet', 5], ['Demon Slayer', 3], ['Shield of Arrav', 1], ['The Restless Ghost', 1], ['Ernest the Chicken', 4],
  ["Doric's Quest", 1], ["Black Knights' Fortress", 3], ['Goblin Diplomacy', 5], ["Pirate's Treasure", 2], ['Dragon Slayer I', 2], ['Druidic Ritual', 4],
];

describe('questsView', () => {
  it("questsView: in the guide's order; manual where the section is missing; finished and qp null without states; a state set by hand says stateFrom manual", () => {
    const full = viewOf(goalAccount('mid', 'full'));
    // Every quest of the catalogue once: the 140 of the fixtures.
    expect(full.rows).toHaveLength(140);
    expect(new Set(full.rows.map((row) => row.goalId)).size).toBe(140);
    // The guide's order: Learning the Ropes (row 1) is no quest of the fixtures, Cook's Assistant
    // is row 2, Sheep Shearer (3), Misthalin Mystery (4) and Prince Ali Rescue (5) are not cut into
    // them either, The Restless Ghost is row 6. The two the guide does not list follow, by name:
    // Barbarian Training and Mage Arena I (miniquests). Recipe for Disaster, which the guide lists by
    // its parts, stands at the place of its first part, Another Cook's Quest (row 56), before it
    // (the review of the built work, finding 14).
    expect(full.rows.slice(0, 2).map((row) => [row.name, row.guideAt])).toEqual([["Cook's Assistant", 2], ['The Restless Ghost', 6]]);
    expect(full.rows.slice(-2).map((row) => [row.name, row.guideAt, row.mini])).toEqual([['Barbarian Training', null, true], ['Mage Arena I', null, true]]);
    const rfd = full.rows.findIndex((row) => row.name === 'Recipe for Disaster');
    expect(full.rows.slice(rfd - 1, rfd + 2).map((row) => [row.name, row.guideAt])).toEqual([
      ['Fairytale I - Growing Pains', 55], ['Recipe for Disaster', null], ["Recipe for Disaster - Another Cook's Quest", 56],
    ]);
    const placed = full.rows.filter((row) => row.guideAt !== null).map((row) => row.guideAt);
    expect([...placed].sort((a, b) => a - b)).toEqual(placed);
    expect(rowOf(full, 'Dragon Slayer II')).toMatchObject({ guideAt: 228, state: 'FINISHED', stateFrom: 'sync', settable: false, members: true, qp: 5, difficulty: 'Grandmaster', length: 'Very Long' });
    expect(full.manual).toBe(false);
    expect(full.notes).toEqual([]);
    expect(full.source).toEqual({ source: 'exporter', at: goalAccount('mid', 'full').sections.quests.at });

    // Without the exporter: no state, every quest but the one with parts can be set, no count.
    const none = viewOf(goalAccount('mid', 'noExporter'));
    expect(none.manual).toBe(true);
    expect(none.source).toBeNull();
    expect(none.notes).toEqual([reason('QUEST_STATES_UNKNOWN')]);
    expect(none.rows.every((row) => row.state === null && row.stateFrom === null)).toBe(true);
    expect(none.rows.filter((row) => !row.settable).map((row) => row.name)).toEqual(['Recipe for Disaster']);
    // 140 quests, the ten parts of Recipe for Disaster counted through it and the eight miniquests of
    // the fixture list left out (finding 14): 122.
    expect(full.rows.filter((row) => row.mini).map((row) => row.name)).toEqual([
      "Alfred Grimhand's Barcrawl", 'Enter the Abyss', 'Lair of Tarn Razorlor', 'Curse of the Empty Lord', "The General's Shadow", 'His Faithful Servants', 'Barbarian Training', 'Mage Arena I',
    ]);
    expect(none.totals).toEqual({ finished: null, total: 122, qp: null, lines: [] });

    // A state set by hand.
    const hand = viewOf(goalAccount('mid', 'manual', { manual: { quests: { "Cook's Assistant": 'FINISHED', 'Dragon Slayer I': 'IN_PROGRESS' } } }));
    expect(rowOf(hand, "Cook's Assistant")).toMatchObject({ state: 'FINISHED', stateFrom: 'manual', settable: true, notes: [reason('QUEST_STATE_MANUAL')] });
    expect(rowOf(hand, 'Dragon Slayer I')).toMatchObject({ state: 'IN_PROGRESS', stateFrom: 'manual', settable: true });
    // A synced state outranks one set by hand, and a quest the sync names cannot be set.
    const both = viewOf(goalAccount('mid', 'full', { manual: { quests: { 'Dragon Slayer II': 'NOT_STARTED' } } }));
    expect(rowOf(both, 'Dragon Slayer II')).toMatchObject({ state: 'FINISHED', stateFrom: 'sync', settable: false });
  });

  it('questsView: twelve states set by hand give finished { value: 12, exact: false } and QUEST_FINISHED says at least 12', () => {
    const view = viewOf(goalAccount('mid', 'manual', { manual: { quests: Object.fromEntries(TWELVE.map(([name]) => [name, 'FINISHED'])) } }));

    // 140 quests, the ten parts of Recipe for Disaster counted through it and no miniquest: 122.
    expect(view.totals.finished).toEqual({ value: 12, exact: false });
    expect(view.totals.total).toBe(122);
    // 1 + 5 + 3 + 1 + 1 + 4 + 1 + 3 + 5 + 2 + 2 + 4 = 32 points at least: the others are not known.
    expect(view.totals.qp).toEqual({ value: 32, exact: false });
    expect(view.totals.lines).toEqual([
      reason('QUEST_FINISHED', { n: 12, total: 122, exact: false }),
      reason('QUEST_POINTS_HELD', { points: 32, exact: false }),
    ]);
    expect(view.manual).toBe(true);
  });

  it("questsView: with the exporter's every state and the section questPoints, both totals are exact", () => {
    const catalogue = progressCatalogue();
    // Every quest of the catalogue by the game's name, Dragon Slayer II not started.
    const quests = Object.fromEntries(catalogue.quests.map((entry) => [entry.name, entry.name === 'Dragon Slayer II' ? 'NOT_STARTED' : 'FINISHED']));
    const account = withSections(goalAccount('mid', 'full'), { quests, questPoints: { points: 260 } });
    const view = viewOf(account);

    // 122 counted, all but Dragon Slayer II finished.
    expect(view.totals.finished).toEqual({ value: 121, exact: true });
    // The exporter's own count stands, whatever the sum says (248, below).
    expect(view.totals.qp).toEqual({ value: 260, exact: true });
    expect(view.totals.lines).toEqual([
      reason('QUEST_FINISHED', { n: 121, total: 122, exact: true }),
      reason('QUEST_POINTS_HELD', { points: 260, exact: true }),
    ]);

    // Without the section: the sum of the states, exact where no quest of the table that is worth
    // points is of unknown state. The table holds the 150 quests of the fixture list (the parent of
    // Recipe for Disaster left out); the eleven that are no quest of the catalogue are miniquests
    // of 0 points. 253 in all (catalogue.test.js), less Dragon Slayer II's 5: 248.
    const summed = viewOf(withSections(goalAccount('mid', 'full'), { quests, questPoints: null }));
    expect(summed.totals.qp).toEqual({ value: 248, exact: true });
    // One quest worth points without a state: a lower bound. Cook's Assistant's 1 is left out.
    const { "Cook's Assistant": _cook, ...lacking } = quests;
    const bound = viewOf(withSections(goalAccount('mid', 'full'), { quests: lacking, questPoints: null }));
    expect(bound.totals.qp).toEqual({ value: 247, exact: false });
    expect(bound.totals.finished).toEqual({ value: 120, exact: false });
  });

  it("questsView: Recipe for Disaster is not settable and takes its parts' state; each part is settable where the sync gives it no state", () => {
    const parts = progressCatalogue().questParts['recipe for disaster'];
    expect(parts).toHaveLength(10);

    // The ten parts set by hand, the parent's own state not synced (the form manual).
    const hand = viewOf(goalAccount('mid', 'manual', { manual: { quests: Object.fromEntries(parts.map((name) => [name, 'FINISHED'])) } }));
    expect(rowOf(hand, 'Recipe for Disaster')).toMatchObject({ state: 'FINISHED', stateFrom: 'parts', settable: false, notes: [reason('QUEST_PARTS', { n: 10 })] });
    for (const name of parts) expect(rowOf(hand, name), name).toMatchObject({ state: 'FINISHED', stateFrom: 'manual', settable: true, parent: 'Recipe for Disaster' });
    // One part started: the parent is in progress; one part without a state: not known.
    const started = viewOf(goalAccount('mid', 'manual', { manual: { quests: Object.fromEntries(parts.map((name, i) => [name, i === 0 ? 'IN_PROGRESS' : 'FINISHED'])) } }));
    expect(rowOf(started, 'Recipe for Disaster').state).toBe('IN_PROGRESS');
    const open = viewOf(goalAccount('mid', 'manual', { manual: { quests: Object.fromEntries(parts.slice(1).map((name) => [name, 'FINISHED'])) } }));
    expect(rowOf(open, 'Recipe for Disaster')).toMatchObject({ state: null, stateFrom: null, settable: false });

    // The exporter names the parent itself (test/fixtures/setup/quests.json) and its parts by their
    // pages, not by the game's names: the parent is the sync's, each part can be set.
    const full = viewOf(goalAccount('mid', 'full'));
    expect(rowOf(full, 'Recipe for Disaster')).toMatchObject({ state: 'FINISHED', stateFrom: 'sync', settable: false });
    for (const name of parts) expect(rowOf(full, name), name).toMatchObject({ state: null, settable: true });
  });

  it('questsView: each row counts what of its requirement is missing or not known, and carries its line', () => {
    const view = viewOf(goalAccount('mid', 'noExporter'));
    const goals = goalsFor(goalAccount('mid', 'noExporter'));
    for (const row of view.rows) {
      const goal = goals.find((candidate) => candidate.id === row.goalId);
      // A choice that is not met counts once, by its own status (the review of the built work,
      // finding 2): the units of leafUnits().
      const hard = leafUnits(goal.leaves.filter((leaf) => !leaf.soft));
      expect(row.unmet, row.name).toBe(hard.filter((unit) => unit.status === 'unmet').length);
      expect(row.unknown, row.name).toBe(hard.filter((unit) => unit.status === 'unknown').length);
      expect(row.line, row.name).toEqual(goal.line);
    }
    // Cook's Assistant has no requirement.
    expect(rowOf(view, "Cook's Assistant")).toMatchObject({ unmet: 0, unknown: 0, line: reason('GOAL_MET') });
  });

  it('questsView: a missing dataset is named', () => {
    const catalogue = { ...progressCatalogue(), guide: null, missing: ['quest-list', 'combat-achievements'] };
    const view = questsView({ account: goalAccount('mid', 'full'), catalogue, goals: [] });
    expect(view.missing).toEqual(['quest-list']);
    // Without the guide every quest is ordered by name.
    expect(view.rows.every((row) => row.guideAt === null)).toBe(true);
    expect(view.rows.map((row) => row.name)).toEqual([...view.rows.map((row) => row.name)].sort(byName));
  });
});
