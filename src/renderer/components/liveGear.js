// The live-gear set for the current setup render: the item ids the player is wearing or holding in
// the inventory right now (engines.js liveIds, from the exporter's live sections). A setup render
// sets it once from the view at the top (setLive(view.liveIds)); every item cell then asks
// isLive(id) to glow what the player already has on them, apart from what merely sits in the bank.
//
// It is a module-level set rather than a parameter threaded through every cell because the cells
// live across several files and a render builds its string synchronously in one pass. setLive is
// called at the start of each setup render, so a later render never reads an earlier one's set; a
// test that renders a cell in isolation leaves it empty (NONE), so nothing glows unless it opts in.

const NONE = new Set();
let live = NONE;

// Set the live ids for the render about to run. Accepts the view's array (or a Set); anything else
// clears it, so a missing or malformed value simply means nothing glows.
export function setLive(ids) {
  live = ids instanceof Set ? ids : new Set(Array.isArray(ids) ? ids : []);
}

// Whether the player has this item id on them right now. False for a non-integer id.
export function isLive(id) {
  return Number.isInteger(id) && live.has(id);
}
