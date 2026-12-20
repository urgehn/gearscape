// How Magic is used in a setup: the attack style, the weapon or spells it uses, what each spell is
// for, when, and whether it is required or optional — resolved for a boss or a Slayer category from
// the hand-authored data/magic-usage.json, with each spell joined to its factual rune cost in
// data/spells.json. This is what the setup view's "MAGIC USAGE" / "RUNE POUCH" section reads.
//
// Discipline (see the data files): every claim carries its own status (confirmed | estimated |
// unknown); a rune is only ever explained by a spell that is actually in the setup; nothing is
// guessed. The resolver joins and shapes the data — it adds no claims of its own.

import usageData from '../data/magic-usage.json';
import spellData from '../data/spells.json';

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isText = (value) => typeof value === 'string' && value !== '';
const listOf = (value) => (Array.isArray(value) ? value : []);

export const SPELL_STATUSES = Object.freeze(['confirmed', 'estimated', 'unknown']);

// The setups, keyed by their lower-cased key, so a boss key ('the-leviathan') and a Slayer category
// ('Cave Kraken' / 'Dust Devils', however the Slayer data cases it) both resolve without regard to
// case. Boss keys are already lower-case; Slayer categories arrive lower-cased from slayerActivityId.
const SETUPS = isObject(usageData?.setups) ? usageData.setups : {};
const BY_KEY = new Map(
  Object.entries(SETUPS)
    .filter(([key]) => isText(key))
    .map(([key, entry]) => [key.toLowerCase(), { key, entry }]),
);

const SPELLS = isObject(spellData?.spells) ? spellData.spells : {};

// A resolved spell: the usage-level role/when/required/status, plus the spell's own facts from
// spells.json (name, spellbook, level, effect, runes, cost status). Null where the spell id is not
// in spells.json (a referential-integrity test guards against that ever happening in the data).
function resolveSpell(ref) {
  if (!isObject(ref) || !isText(ref.spell)) return null;
  const spell = SPELLS[ref.spell];
  if (!isObject(spell)) return null;
  return Object.freeze({
    role: isText(ref.role) ? ref.role : null,
    when: isText(ref.when) ? ref.when : null,
    required: ref.required === true,
    status: isText(ref.status) ? ref.status : 'estimated',
    spell: Object.freeze({
      id: ref.spell,
      name: isText(spell.name) ? spell.name : ref.spell,
      spellbook: isText(spell.spellbook) ? spell.spellbook : null,
      level: Number.isFinite(spell.level) ? spell.level : null,
      effect: isText(spell.effect) ? spell.effect : null,
      runes: isObject(spell.runes) ? Object.freeze({ ...spell.runes }) : Object.freeze({}),
      runeStatus: isText(spell.status) ? spell.status : null,
      requires: isText(spell.requires) ? spell.requires : null,
    }),
  });
}

function field(entry, name) {
  const value = entry?.[name];
  return isObject(value) && isText(value.value) ? Object.freeze({ value: value.value, status: isText(value.status) ? value.status : 'estimated' }) : null;
}

// The resolved "how Magic is used here" for a boss key or Slayer category, or null where the setup
// has no magic-usage entry (it is not a Magic/rune-pouch setup — the view then shows nothing).
export function magicUsageOf(key) {
  if (!isText(key)) return null;
  const hit = BY_KEY.get(key.toLowerCase());
  if (!hit) return null;
  const { entry } = hit;
  if (!isObject(entry)) return null;

  const weapon = isObject(entry.weapon) && isText(entry.weapon.name)
    ? Object.freeze({
      name: entry.weapon.name,
      powered: entry.weapon.powered === true,
      status: isText(entry.weapon.status) ? entry.weapon.status : 'estimated',
      note: isText(entry.weapon.note) ? entry.weapon.note : null,
    })
    : null;

  const spells = Object.freeze(listOf(entry.spells).map(resolveSpell).filter(Boolean));
  const notes = Object.freeze(listOf(entry.notes).filter(isText));

  return Object.freeze({
    kind: isText(entry.kind) ? entry.kind : null,
    style: field(entry, 'style'),
    method: field(entry, 'method'),
    spellbook: field(entry, 'spellbook'),
    weapon,
    spells,
    notes,
    purpose: isText(entry.purpose) ? entry.purpose : null,
    // Whether there is anything worth showing: a style, a method, a weapon, a spellbook, a spell, or
    // a note (every field the section can draw).
    hasContent: Boolean(field(entry, 'style') || field(entry, 'method') || weapon || field(entry, 'spellbook') || spells.length > 0 || notes.length > 0),
  });
}

// What each rune in a pouch is for, matched ONLY against the spells actually in this setup. Given a
// resolved usage and the rune names the pouch holds (ref.wikiName, e.g. 'Death rune'), returns the
// runes a setup spell explains and the runes no setup spell uses (their purpose stays unknown — it
// is never guessed). Case-insensitive on rune names.
export function runePurposes(usage, pouchRuneNames) {
  const runes = listOf(pouchRuneNames).filter(isText);
  const spells = isObject(usage) ? listOf(usage.spells) : [];
  const explained = [];
  const unexplained = [];
  for (const rune of runes) {
    const lower = rune.toLowerCase();
    const used = spells.filter((s) => Object.keys(s.spell.runes).some((name) => name.toLowerCase() === lower));
    if (used.length > 0) {
      explained.push({
        rune,
        spells: used.map((s) => ({ id: s.spell.id, name: s.spell.name, role: s.role, required: s.required, status: s.status })),
      });
    } else {
      unexplained.push(rune);
    }
  }
  return { explained, unexplained };
}
