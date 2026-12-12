// "Copy to RuneLite": the setup on screen as text for the plugin Inventory Setups or for Bank Tags
// (shared/setup/exportSetup.js), put on the clipboard by the main process. The control stands at the
// head of a setup (setupPanel.js) as a fold; what it holds are the two buttons and, under them, what to
// do in RuneLite, which after a press says what was copied.
import { bankTagText, hasItems, inventorySetupsText, itemsOf } from '../../shared/setup/exportSetup.js';
import { html } from '../html.js';
import { drawsAnything, foundOnly, shownOfPage } from './foundOnly.js';

export const COPY_LABEL = 'Copy to RuneLite';
const SAID = 'setup-copy-said';

// The two texts, by the name the buttons carry: the label of the button and where the text goes.
const FORMATS = Object.freeze({
  setups: { label: 'Inventory Setups', where: 'In RuneLite, click the green import button of the Inventory Setups panel, choose Import setup and paste.' },
  tags: { label: 'Bank Tags', where: 'In RuneLite, open the bank, right-click the + of the tag tabs and choose Import tag tab.' },
});
const HOW = 'Copies the gear and the inventory on screen. Pick the RuneLite plugin you use.';
const NOTHING = 'There is nothing to copy: no item of this setup was found.';
const FAILED = 'The setup could not be copied.';

const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

// view: a SetupView. tab: the place of the inventory chosen, or nothing. → the inventory the setup
// draws first: the chosen one of its own, else the first of the page that draws anything; as it is
// drawn; null where it draws none.
function inventoryOf(view, tab) {
  const { inventories, extras } = shownOfPage(view);
  const own = inventories[Number.isInteger(tab) && tab >= 0 && tab < inventories.length ? tab : 0];
  const asDrawn = (inventory) => (view.result.mode === 'bank' ? foundOnly(inventory) : inventory);
  if (own !== undefined) return asDrawn(own);
  return extras.map(asDrawn).find(drawsAnything) ?? null;
}

// → the text of a format for the setup on screen, or null where it has nothing to copy. view, tab: as
// inventoryOf() takes them.
export function textOfSetup(view, format, tab = null) {
  if (!isRecord(view?.result) || !Object.hasOwn(FORMATS, format)) return null;
  const items = itemsOf(view.result, inventoryOf(view, tab));
  if (!hasItems(items)) return null;
  const label = view.variants?.find?.((variant) => variant?.id === view.result.variantId)?.label ?? '';
  const name = [view.activity?.title ?? view.activity?.name ?? '', label].filter((part) => part !== '').join(' - ');
  return format === 'tags' ? bankTagText(name, items) : inventorySetupsText(name, items, { exactWorn: view.result.mode === 'bank' });
}

// What the fold holds.
export const copyBody = () => html`<div class="setup-copy">${Object.entries(FORMATS).map(
  ([format, { label }]) => html`<button type="button" class="btn btn-sm" id="setup-copy-${format}" data-action="setup-copy" data-format="${format}">${label}</button>`,
)}<span class="setup-copy-said" id="${SAID}" role="status">${HOW}</span></div>`;

// The action 'setup-copy' of the views. ctx: the handler context. view: the SetupView on screen, as the
// view checked it. Copies the setup and says so in the place of the line beside the buttons.
export async function copySetup(ctx, view, format) {
  if (!isRecord(view) || !Object.hasOwn(FORMATS, format)) return;
  const say = (text) => ctx.patch(`#${SAID}`, html`${text}`);
  const text = textOfSetup(view, format, ctx.state?.inventoryTab);
  if (text === null) {
    say(NOTHING);
    return;
  }
  const copied = await ctx.api.setup.copy(text).catch(() => false);
  say(copied === true ? `Copied for ${FORMATS[format].label}. ${FORMATS[format].where}` : FAILED);
}
