// How the Advisor explains a recommendation, in three registers that are never blurred together
// (the Layer 2 design). Every line is built from a fixed template — the app never writes free prose
// about the player — and each register answers a different question honestly:
//
//   fact  — what the account actually is (hiscores, bank, Slayer task, Wilderness). Not in dispute.
//   you   — what the PLAYER has told the app or chosen. Emitted only with real backing: a stored
//           preference that bears on this boss, a star, an "already doing", a postpone. Never inferred.
//           The gp line appears only on score-ordered cards (Almost, Long-term, Snoozed), because only
//           there does the gp preference actually affect order; never on Ready or Discovery.
//   guess — a neutral note about the ACTIVITY itself ("usually fought with magic"), hedged, and never
//           a claim about the player's taste or what they will enjoy.
//
// Two hard rules the tests pin:
//   - No line ever asserts the player's taste ("you like/enjoy/love", "suits you", "might suit"). The
//     app may say what the player TOLD it ("you told me you prefer magic"); it may never infer liking.
//   - Cold start (the player has told the app nothing at all) shows FACTS ONLY — no you, no guess —
//     so a brand-new account is never greeted with invented personalization.

import { LENGTHS, SOCIAL, STYLES } from './model.js';
import { checkReason, reasonSentence } from '../setup/reasons.js';
import { LADDER_TIERS } from '../bosses/ladder.js';

export const REGISTERS = Object.freeze(['fact', 'you', 'guess']);

const line = (register, text) => ({ register, text });

const STYLE_WORDS = { melee: 'melee', ranged: 'ranged', magic: 'magic', mixed: 'two styles (switching mid-fight)' };
const SOCIAL_WORDS = { solo: 'solo content', group: 'team content', either: 'either solo or in a team' };
const LENGTH_WORDS = { short: 'shorter encounters', long: 'longer encounters' };

// A stated social preference matches only when the boss fits it: solo matches solo or either, group
// matches group or either. A preference of 'either' is neutral and a boss with no social value
// matches nothing. Shared by scoring and the "you" line so they never disagree.
export function socialMatches(pref, value) {
  return (pref === 'solo' && (value === 'solo' || value === 'either')) || (pref === 'group' && (value === 'group' || value === 'either'));
}

// A stated gp reward preference matches only a boss whose catalogue-derived rewardGp is strictly true.
// False or absent never matches and never penalises. Shared by scoring and the "you" line.
export function rewardMatches(prefs, traits) {
  const rewards = Array.isArray(prefs?.rewards) ? prefs.rewards : [];
  return rewards.includes('gp') && traits?.rewardGp === true;
}

const styleWord = (s) => (STYLES.includes(s) ? STYLE_WORDS[s] : null);
const socialWord = (s) => (SOCIAL.includes(s) ? SOCIAL_WORDS[s] : null);
const lengthWord = (l) => (LENGTHS.includes(l) ? LENGTH_WORDS[l] : null);

// Account facts drawn from the readiness row. Always allowed, in any state, cold start included.
// Gap lines come from the row's own Reasons (what is missing / what cannot be checked). reasonSentence
// throws on a malformed reason, and this runs inside the whole Advisor build, so a faulty reason is
// skipped rather than allowed to take every lane down.
const GAP_LINES = 2;
function gapLines(reasons, now) {
  const out = [];
  for (const r of Array.isArray(reasons) ? reasons : []) {
    if (out.length >= GAP_LINES) break;
    try {
      if (checkReason(r).length > 0) continue;
      out.push(line('fact', reasonSentence(r, { now })));
    } catch { /* malformed reason: no line */ }
  }
  return out;
}

export function factLines(row, { now } = {}) {
  const out = [];
  if (!row) return out;
  if (row.wilderness) out.push(line('fact', 'This fight is in the Wilderness — you can be attacked and lose items here.'));
  if (row.onTask === true) out.push(line('fact', 'This is your current Slayer task.'));
  if (row.state === 'ready') out.push(line('fact', 'Your gear and stats cover the usual setup.'));
  else if (row.state === 'caution') {
    const gaps = gapLines(row.cautions, now);
    out.push(...(gaps.length ? gaps : [line('fact', 'You can take this on, with a few gaps in the usual setup.')]));
    if (LADDER_TIERS.indexOf(row.tier) >= LADDER_TIERS.indexOf('Elite')) {
      out.push(line('fact', `This is ${row.tier}-tier — you meet the stat floor, but the usual gear, supplies and access are a big step up.`));
    }
  }
  else if (row.state === 'locked') {
    const gaps = gapLines(row.blockers, now);
    out.push(...(gaps.length ? gaps : [line('fact', 'Some requirements for this are not met yet.')]));
  } else if (row.state === 'unknown') out.push(...gapLines(row.unknowns, now));
  return out;
}

// The player's own stored choices, each tied to why this boss is in front of them. A preference line
// appears only when that preference actually bears on THIS boss (its authored trait, or the
// Wilderness fact), so it appears only where it bears on this boss, not on every card. The gp line is
// further gated on `scored` (the card sits in a lane ordered by score), so it is never shown where the
// gp preference has no effect on order.
export function youLines({ preferences, traits, row, favourite, doing, latestDecision, scored } = {}) {
  const out = [];
  if (favourite) out.push(line('you', 'You starred this.'));
  if (doing) out.push(line('you', "You marked this as something you're already doing."));
  if (latestDecision?.action === 'accept') out.push(line('you', 'You said yes to this earlier.'));
  if (latestDecision?.action === 'postpone') out.push(line('you', 'You set this aside earlier — it is back on the list.'));
  const p = preferences ?? {};
  const t = traits ?? {};
  if (p.style && t.style === p.style && styleWord(p.style)) out.push(line('you', `You told me you prefer ${styleWord(p.style)}.`));
  if (socialMatches(p.social, t.social) && socialWord(p.social)) {
    out.push(line('you', `You told me you prefer ${socialWord(p.social)}.`));
  }
  if (p.length && t.length === p.length && lengthWord(p.length)) out.push(line('you', `You told me you prefer ${lengthWord(p.length)}.`));
  if (scored && rewardMatches(p, t)) out.push(line('you', "You told me you're after gp."));
  if (p.avoidWilderness && row?.wilderness) out.push(line('you', 'You told me you would rather stay out of the Wilderness.'));
  return out;
}

// Neutral, hedged notes about the activity itself — never about the player.
export function guessLines({ traits } = {}) {
  const out = [];
  const t = traits ?? {};
  if (t.style && styleWord(t.style)) out.push(line('guess', `Usually fought with ${styleWord(t.style)}.`));
  if (t.social === 'group') out.push(line('guess', 'Usually done in a team.'));
  if (t.length && lengthWord(t.length)) out.push(line('guess', `Usually a ${t.length} encounter.`));
  return out;
}

// The ordered why-list for one recommendation: facts (gold), then the player's own choices (blue),
// then neutral activity notes (purple). At cold start — the player has told the app nothing anywhere
// — only facts are shown, so a new account sees no invented personalization.
export function explainWhy({ row, cold, preferences, traits, favourite, doing, latestDecision, scored, now } = {}) {
  const facts = factLines(row, { now });
  if (cold) return facts;
  return [
    ...facts,
    ...youLines({ preferences, traits, row, favourite, doing, latestDecision, scored }),
    ...guessLines({ traits }),
  ];
}
