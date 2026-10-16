// The Quests tab (the stage 3b part 1 plan, D9, D10, D28; 5.7): every quest of the catalogue in the
// order of the Optimal quest guide (the quests it does not list after it, by name), each with its
// state and where the state comes from, whether it can be set by hand, and what of its requirement
// is missing or not known; and the quests finished and the quest points held as counts that say
// whether they are exact.
//
// A synced state always outranks one set by hand, and only a quest the sync gives no state for can
// be set (a quest with parts never: its state is that of its parts). A count that hangs on quests
// of no state is a lower bound ("at least"), and with no state at all it is not known (null).

import { sectionValue } from '../account.js';
import { findQuestState, questKey, questPointBounds } from '../requirements/evaluate.js';
import { reason } from '../setup/reasons.js';
import { leafUnits, questGoalId } from './goals.js';
import { byName } from './rank.js';

const STATES = ['NOT_STARTED', 'IN_PROGRESS', 'FINISHED'];
// The datasets this tab reads besides the account.
const DATASETS = ['quests', 'quest-list', 'progress-pages'];

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const listOf = (value) => (Array.isArray(value) ? value : []);

// The account as the sync alone has it: without the states set by hand.
const syncedOnly = (account) => (isObject(account) ? { ...account, manual: { ...(account.manual ?? {}), quests: {} } } : account);

// Whether the account has any quest state: a synced quests section, or a state set by hand.
function hasStates(account) {
  if (sectionValue(account, 'quests') !== null) return true;
  const manual = account?.manual?.quests;
  return isObject(manual) && Object.values(manual).some((state) => STATES.includes(state));
}

// account: the account. catalogue: the ProgressCatalogue. goals: buildGoals() of the account (each
// quest's goal, the finished ones too). → QuestsView (5.7) { accountId, source, manual, notes,
// rows, totals, missing }:
//   rows: [{ goalId, name, page, parent, state, stateFrom, settable, members, mini, qp, difficulty,
//     length, guideAt, unmet, unknown, line, notes }] in the guide's order (a quest with parts, which
//     the guide does not list, at the place of its first part, before it; the review of the built
//     work, finding 14), then by name; mini: a miniquest of the quest list; stateFrom 'sync' (the exporter's), 'manual'
//     (set by hand), 'parts' (a quest with parts, by its parts, D28) or null (not known); unmet and
//     unknown the hard requirements not met and not known; line the goal's GOAL_MISSING,
//     GOAL_UNKNOWN or GOAL_MET; notes QUEST_PARTS of a quest with parts and QUEST_STATE_MANUAL of
//     a state set by hand.
//   totals: { finished: Count|null, total, qp: Count|null, lines }, Count { value, exact }: the
//     quests finished among those counted (a quest with parts once, by its derived state, its
//     parts not besides it; no miniquest, finding 14), and the quest points: the exporter's count where it gives one, else
//     the lower bound of the states (questPointBounds), exact where the upper bound equals it.
export function questsView({ account = null, catalogue = null, goals = [] } = {}) {
  const progress = catalogue ?? {};
  const quests = listOf(progress.quests);
  const parts = isObject(progress.questParts) ? progress.questParts : {};
  const byGoal = new Map(listOf(goals).map((goal) => [goal.id, goal]));
  const synced = sectionValue(account, 'quests');
  const sectionInfo = account?.sections?.quests;
  const syncOnly = syncedOnly(account);

  // The first place of each quest in the guide.
  const guideAt = new Map();
  for (const row of listOf(progress.guide)) {
    if (row?.kind !== 'quest' || !Number.isInteger(row.at)) continue;
    const key = questKey(row.name);
    if (!guideAt.has(key)) guideAt.set(key, row.at);
  }

  const rows = quests.map((entry) => {
    const ofParts = Array.isArray(parts[entry.key]) ? parts[entry.key] : null;
    const state = findQuestState(account, entry.name, ofParts === null ? null : parts);
    let stateFrom = null;
    if (state !== null && ofParts !== null) {
      // The exporter's own state of the quest, where it gives one, comes before its parts (D28).
      const own = isObject(synced) && Object.entries(synced).some(([name, value]) => questKey(name) === entry.key && STATES.includes(value));
      stateFrom = own ? 'sync' : 'parts';
    } else if (state !== null) {
      stateFrom = findQuestState(syncOnly, entry.name) !== null ? 'sync' : 'manual';
    }
    const goal = byGoal.get(questGoalId(entry.name));
    // A choice that is not met counts once (leafUnits(), the review of the built work, finding 2).
    const hard = leafUnits(listOf(goal?.leaves).filter((leaf) => !leaf.soft));
    const notes = [];
    if (ofParts !== null) notes.push(reason('QUEST_PARTS', { n: ofParts.length }));
    if (stateFrom === 'manual') notes.push(reason('QUEST_STATE_MANUAL'));
    return {
      goalId: questGoalId(entry.name),
      name: entry.name,
      page: entry.page ?? null,
      parent: entry.parent ?? null,
      state,
      stateFrom,
      settable: ofParts === null && findQuestState(syncOnly, entry.name) === null,
      members: typeof entry.members === 'boolean' ? entry.members : null,
      mini: typeof entry.mini === 'boolean' ? entry.mini : null,
      qp: Number.isInteger(entry.qp) ? entry.qp : null,
      difficulty: entry.difficulty ?? null,
      length: entry.length ?? null,
      guideAt: guideAt.get(entry.key) ?? null,
      unmet: hard.filter((unit) => unit.status === 'unmet').length,
      unknown: hard.filter((unit) => unit.status === 'unknown').length,
      line: goal?.line ?? null,
      notes,
    };
  });
  // The place of a row in the guide's order: its own, else, for a quest with parts, its first part's.
  const placeOf = (row) => {
    if (row.guideAt !== null) return row.guideAt;
    const ofParts = Array.isArray(parts[questKey(row.name)]) ? parts[questKey(row.name)] : [];
    const at = ofParts.map((part) => guideAt.get(questKey(part))).filter(Number.isInteger);
    return at.length > 0 ? Math.min(...at) : null;
  };
  const places = new Map(rows.map((row) => [row, placeOf(row)]));
  rows.sort((a, b) => {
    const [one, other] = [places.get(a), places.get(b)];
    if ((one === null) !== (other === null)) return one === null ? 1 : -1;
    return (one ?? 0) - (other ?? 0) || byName(a.name, b.name);
  });

  // The totals. A part is counted through its parent where the catalogue holds the parent.
  const held = new Set(quests.map((entry) => entry.key));
  const counted = rows.filter((row) => (row.parent === null || !held.has(questKey(row.parent))) && row.mini !== true);
  const anyState = hasStates(account) && counted.some((row) => row.state !== null);
  const finished = anyState
    ? { value: counted.filter((row) => row.state === 'FINISHED').length, exact: counted.every((row) => row.state !== null) }
    : null;

  const exactPoints = sectionValue(account, 'questPoints');
  let qp = null;
  if (isObject(exactPoints) && Number.isInteger(exactPoints.points) && exactPoints.points >= 0) qp = { value: exactPoints.points, exact: true };
  else if (anyState) {
    const bounds = questPointBounds(account, { questPoints: progress.questPoints ?? null, questParts: progress.questParts ?? null });
    if (bounds !== null) qp = { value: bounds.lower, exact: bounds.upper === bounds.lower };
  }
  const lines = [
    ...(finished === null ? [] : [reason('QUEST_FINISHED', { n: finished.value, total: counted.length, exact: finished.exact })]),
    ...(qp === null ? [] : [reason('QUEST_POINTS_HELD', { points: qp.value, exact: qp.exact })]),
  ];

  return {
    accountId: account?.id ?? null,
    source: synced === null ? null : { source: sectionInfo?.source ?? null, at: sectionInfo?.at ?? null },
    manual: synced === null,
    notes: synced === null ? [reason('QUEST_STATES_UNKNOWN')] : [],
    rows,
    totals: { finished, total: counted.length, qp, lines },
    missing: listOf(progress.missing).filter((name) => DATASETS.includes(name)),
  };
}
