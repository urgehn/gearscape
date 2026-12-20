// Magic usage: how Magic is used in a setup, shown below the setup doll. It reads what the main
// process puts on the SetupView (view.magicUsage, bosses/magicUsage.js) and the runes the shown
// inventory's pouch holds, and lays out the attack style/weapon/spellbook, each spell with its
// purpose, when to use it, whether it is required, and its rune cost, and then what each rune in
// the pouch is for. A rune is only ever labelled with a spell that is actually in this setup; a
// rune no setup spell uses stays "purpose not confirmed" rather than being guessed. It draws
// nothing where the setup has no magic-usage data, and invents nothing.
//
// Provenance is on screen: a confirmed fact carries no chip; an estimate or an unknown is marked,
// so a judgement never reads as a settled fact.

import '../styles/magic.css';
import { html } from '../html.js';
import { runePurposes } from '../../shared/bosses/magicUsage.js';
import { itemIcon } from './itemIcon.js';

const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isText = (value) => typeof value === 'string' && value !== '';
const listOf = (value) => (Array.isArray(value) ? value : []);
const cap = (value) => (isText(value) ? value.charAt(0).toUpperCase() + value.slice(1) : '');

// A small provenance chip. A confirmed fact carries none; an estimate or an unknown is marked. The
// class names are written in full (not built from the status) so the dead-CSS guard sees them.
const chip = (status) =>
  (status === 'estimated' ? html`<span class="magic-chip magic-chip-estimated">estimate</span>`
    : status === 'unknown' ? html`<span class="magic-chip magic-chip-unknown">not confirmed</span>`
      : '');

// "4 Death, 2 Blood" from { 'Death rune': 4, 'Blood rune': 2 }; drops the trailing " rune".
const runeCost = (runes) =>
  Object.entries(isRecord(runes) ? runes : {})
    .map(([name, qty]) => `${qty} ${name.replace(/ rune$/i, '')}`)
    .join(', ');

// view: a SetupView. pouchRunes: the runes the shown inventory's rune pouch holds, each with
// ref.wikiName and ref.image (invPanel's shape); may be empty. → the "Magic usage" section, or ''
// where the setup carries no magic-usage data or there is nothing to show.
export function magicUsage(view, pouchRunes = []) {
  const usage = view?.magicUsage;
  if (!isRecord(usage) || usage.hasContent !== true) return '';

  const runes = listOf(pouchRunes).filter((rune) => isText(rune?.ref?.wikiName));
  const imageOf = new Map(runes.map((rune) => [rune.ref.wikiName.toLowerCase(), rune.ref.image]));
  const { explained, unexplained } = runePurposes(usage, runes.map((rune) => rune.ref.wikiName));

  // MAGIC USAGE: the attack style, the weapon, the method and the spellbook, each with its status.
  const facts = [];
  if (isRecord(usage.style)) facts.push(['Style', cap(usage.style.value), usage.style.status, null]);
  if (isRecord(usage.weapon)) {
    // Add "(powered staff)" from the flag, but never twice if the name already says it.
    const named = usage.weapon.powered && !/powered staff/i.test(usage.weapon.name) ? `${usage.weapon.name} (powered staff)` : usage.weapon.name;
    facts.push(['Weapon', named, usage.weapon.status, usage.weapon.note]);
  }
  if (isRecord(usage.method)) facts.push(['Method', cap(usage.method.value), usage.method.status, null]);
  if (isRecord(usage.spellbook)) facts.push(['Spellbook', usage.spellbook.value, usage.spellbook.status, null]);
  const factRows = facts.map(([label, value, status, note]) => html`<div class="magic-row"><span class="magic-key">${label}</span><span class="magic-val">${value}${chip(status)}</span>${isText(note) ? html`<span class="magic-note">${note}</span>` : ''}</div>`);

  // SPELL TO USE: each spell with its book and level, effect, purpose, when, required/optional, and
  // its rune cost (a verified cost carries no chip; an estimated one is marked).
  const spellRows = listOf(usage.spells).map((entry) => {
    const spell = entry.spell;
    const book = [spell.spellbook, Number.isFinite(spell.level) ? `level ${spell.level}` : null].filter(Boolean).join(' · ');
    const cost = runeCost(spell.runes);
    return html`<li class="magic-spell"><div class="magic-spell-head"><span class="magic-spell-name">${spell.name}</span>${book === '' ? '' : html`<span class="magic-spell-book">${book}</span>`}<span class="magic-req ${entry.required ? 'magic-req-yes' : 'magic-req-no'}">${entry.required ? 'required' : 'optional'}</span>${chip(entry.status)}</div>${
      isText(spell.effect) ? html`<div class="magic-spell-effect">${spell.effect}</div>` : ''
    }${
      isText(entry.role) ? html`<div class="magic-line"><span class="magic-key">Purpose</span><span class="magic-val">${entry.role}</span></div>` : ''
    }${
      isText(entry.when) ? html`<div class="magic-line"><span class="magic-key">When</span><span class="magic-val">${entry.when}</span></div>` : ''
    }${
      cost === '' ? '' : html`<div class="magic-line"><span class="magic-key">Runes</span><span class="magic-val">${cost}${spell.runeStatus === 'verified' ? '' : chip('estimated')}</span></div>`
    }${
      isText(spell.requires) ? html`<div class="magic-spell-requires">${spell.requires}</div>` : ''
    }</li>`;
  });

  // RUNE POUCH — what are these runes for: each pouch rune mapped to the setup's spells that use it;
  // a rune no setup spell uses stays "purpose not confirmed".
  const runeRows = runes.length === 0 ? [] : [
    ...explained.map((item) => html`<div class="magic-rune"><span class="magic-rune-name">${itemIcon({ name: item.rune, image: imageOf.get(item.rune.toLowerCase()) })}${item.rune}</span><span class="magic-rune-for">${item.spells.map((spell) => spell.name).join(', ')}</span></div>`),
    ...unexplained.map((name) => html`<div class="magic-rune magic-rune-unknown"><span class="magic-rune-name">${itemIcon({ name, image: imageOf.get(name.toLowerCase()) })}${name}</span><span class="magic-rune-for">purpose not confirmed</span></div>`),
  ];

  const notes = listOf(usage.notes).filter(isText);

  return html`<div class="magic-usage" data-reveal><div class="setup-sub">Magic usage</div>${
    factRows.length === 0 ? '' : html`<div class="magic-facts">${factRows}</div>`
  }${
    spellRows.length === 0 ? '' : html`<div class="magic-block"><div class="magic-head">Spell to use</div><ul class="magic-spells">${spellRows}</ul></div>`
  }${
    runeRows.length === 0 ? '' : html`<div class="magic-block"><div class="magic-head">Rune pouch — what are these runes for?</div><div class="magic-runes">${runeRows}</div></div>`
  }${
    notes.length === 0 ? '' : html`<div class="magic-block"><div class="magic-head">Notes</div><ul class="magic-notes">${notes.map((note) => html`<li>${note}</li>`)}</ul></div>`
  }</div>`;
}
