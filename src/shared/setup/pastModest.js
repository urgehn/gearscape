// A bank past a table for modest gear (ruling G of the second round of the bank's best). A near-maxed bank
// opened a "Low level" tab first: at Barrows "Magic (Low level)" fitted it by .82 against .76 for "High
// level", at Sarachnis .79 against .55, at Hespori "Entry level" .84 against .74, at the Royal Titans
// "Ranged (Low Level)" .80 against .67. The low table fits so well because the bank's best (better.js)
// stands above its picks, and such a table counts what stands above a pick as the pick. Where that
// happened to several picks of a modest table, the account is past that table: the strongest whole table
// of the same style on the page that is not modest opens first, when its weapon slot holds a weapon of its
// own list, or one the bank holds better than a weapon of that list (better.js: the Ghrazi rapier worn above the
// listed Abyssal tentacle at Sarachnis). "Strongest" is the first of them in the order of orderVariants() (coverage.js), which places
// the tables of one footing by how well the bank fits them.
//
// The measure: three or more of the table's listed slots hold what the bank holds above the pick, or a
// third of them (a table that lists six slots). A table is modest as better.js reads it (isModest()): its
// label says so ("Budget", "Low level", "Entry level"), or variant-rules.json names it.
//
// What stays first: a table the task forces or prefers (amendment 11.6); and a table the account chose,
// which defaultVariantId() of buildSetup.js asks before any order. What may open instead is a whole table of
// the wiki written for everyone (not special, not avoided, no requirement unmet), of the same combat class.
// The sentence of the table shown first says what it is past (VARIANT_PAST).

const COMBAT = ['melee', 'ranged', 'magic'];
// How many replaced picks make a table one the bank is past, and what share of its listed slots does.
export const PAST_ABOVE = 3;
export const PAST_SHARE = 1 / 3;

const listOf = (value) => (Array.isArray(value) ? value : []);
const isUnmet = (summary) => listOf(summary.requires).some((requirement) => requirement?.status === 'unmet');

// summary: a VariantSummary of summariseVariants(), with its counts. → whether the bank is past it.
export function isPast(summary) {
  const { higher, listed } = summary ?? {};
  return summary?.modest === true && Number.isInteger(higher) && Number.isInteger(listed) && listed > 0
    && (higher >= PAST_ABOVE || higher >= listed * PAST_SHARE);
}

// Whether a table may open in the place of one the bank is past: whole, of the wiki for everyone, not
// modest, of the style, and worn with a weapon of its own list or with one above a weapon of it.
const holdsListedWeapon = ({ weapon }) => Number.isInteger(weapon?.wikiRow) || (typeof weapon?.above === 'string' && weapon.above !== '');
const mayOpen = (summary, cls) => summary.kind === 'table' && summary.partial !== true && summary.special !== true && summary.avoid !== true
  && summary.forced !== true && !isUnmet(summary) && summary.modest !== true && summary.combatClass === cls && holdsListedWeapon(summary);

// sorted: [VariantSummary] in the order of orderVariants() without this rule ({ past: false }).
// → { past, opens }: the first table, which the bank is past, and the table that opens in its place;
// null where the first table stays first.
export function passedModest(sorted) {
  const tables = listOf(sorted).filter((summary) => summary?.kind === 'table');
  const [first] = tables;
  if (first === undefined || first.forced === true || first.preferred === true || !isPast(first) || !COMBAT.includes(first.combatClass)) return null;
  const opens = tables.find((summary) => summary !== first && mayOpen(summary, first.combatClass)) ?? null;
  return opens === null ? null : { past: first, opens };
}

// What VARIANT_PAST says: the table the bank is past, how many of its listed slots hold something above
// the pick, of how many.
export const pastParams = ({ past }) => ({ past: past.label, above: past.higher, of: past.listed });

// said: the parameters of a VARIANT_PAST reason. passed: what passedModest() answers for the summaries of
// the call. variantId: the variant of the setup. → [what is wrong], each a text after "variant reason: ".
export function pastFaults(said, passed, variantId) {
  if (passed === null) return ['says the bank is past a table, and the first table is no modest table the bank is past'];
  if (passed.opens.id !== variantId) return [`says the bank is past "${passed.past.label}", and "${passed.opens.label}" opens in its place`];
  const own = pastParams(passed);
  return Object.keys(own).filter((key) => said?.[key] !== own[key])
    .map((key) => `says the bank is past "${said?.past}", above ${said?.above} of its ${said?.of} picks, and it is past "${own.past}", above ${own.above} of its ${own.of}`).slice(0, 1);
}
