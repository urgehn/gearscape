// The order of the setups of an activity in the strip of the setup panel (D36 of the stage 2a
// plan; the set alternative plan, D18 and its 5.4): the gear tables, then the special-purpose
// ones, then those the account is known not to meet a requirement of, then the tables that list
// only a part of a setup, then the wiki's examples; and every set tab right after the table it is
// built on. The engines and the panel order setups and tabs with this one function (rule 21 of
// the plan).

// The kinds of a setup GearScape builds on a table of the wiki (setTabs.js): a set tab, and the
// one "Void with switches" of an activity.
export const TAB_KINDS = Object.freeze(['set', 'switches']);

const listOf = (value) => (Array.isArray(value) ? value : []);
const isText = (value) => typeof value === 'string' && value !== '';

// summary: a VariantSummary or a TabSummary. → whether it is a tab.
export const isTab = (summary) => TAB_KINDS.includes(summary?.kind);

const STRIP_GROUPS = [0, 1, 2, 3, 4];
// summary: a VariantSummary or a TabSummary. → its group: gear tables 0, special-purpose 1, a
// requirement known not to be met 2, a part of a setup 3, the wiki's examples 4. A requirement
// that is not known moves nothing. A tab has the group of its base, which it is worked out from:
// a tab copies its base's special, partial and requires.
export function stripGroup(summary) {
  if (summary?.kind === 'example') return 4;
  if (summary?.partial === true) return 3;
  if (listOf(summary?.requires).some((entry) => entry?.status === 'unmet')) return 2;
  return summary?.special === true ? 1 : 0;
}

// summaries: [VariantSummary] in wiki order, then any tabs [TabSummary] in the order setTabsOf()
// gives them (the engines hand on [...summaries, ...tabs]). → the same summaries in the order of
// the strip, as a new list: the groups in order, the wiki's order inside each, and every tab right
// after its base, the tabs of one base in the order they were given. A tab whose base is not among
// the summaries stands at the end of its group.
export function stripOrder(summaries) {
  const given = listOf(summaries);
  const tabs = given.filter(isTab);
  const tables = given.filter((summary) => !isTab(summary));
  const tabsOf = (base) => tabs.filter((tab) => isText(tab.baseId) && tab.baseId === base?.id);
  const placed = new Set();
  return STRIP_GROUPS.flatMap((group) => {
    const inGroup = tables.filter((summary) => stripGroup(summary) === group).flatMap((base) => {
      const own = tabsOf(base);
      own.forEach((tab) => placed.add(tab));
      return [base, ...own];
    });
    const lost = tabs.filter((tab) => !placed.has(tab) && !tables.some((base) => base?.id === tab.baseId) && stripGroup(tab) === group);
    return [...inGroup, ...lost];
  });
}

// The setups of the strip that are no whole gear table of the wiki are offered behind "More
// setups": the special-purpose tables, the tables that list a part of a setup, the wiki's examples
// (groups 1, 3 and 4) and every tab. A gear table the account is known not to meet a requirement
// of stays in the row, with what it needs.
const MORE_GROUPS = [1, 3, 4];
export const inMore = (summary) => isTab(summary) || MORE_GROUPS.includes(stripGroup(summary));
