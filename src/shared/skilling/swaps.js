// The tools that go from one hand to the other (stage 3b part 2 plan, 4.3): an Imcando hammer, Amy's saw and
// a Bruma torch are one item each in the game, which its "Swap" option turns into the form for the other
// hand, and two items in the data. A skilling setup takes a held one for both forms, and wears it in one
// hand at a time.

// ctx: a setup context (setup/context.js). activity: the Activity of the call. → the context a setup of it is
// built and checked with: for a skilling one of an account that holds such a tool, the same one with an
// ownership that has both forms; any other context as it is. An answer of find() that is the other form than
// the one held has swapOf: the id that is held.
const made = new WeakMap();
export function withSwaps(ctx, activity) {
  const pairs = activity?.skilling === true ? ctx.skilling?.swaps ?? [] : [];
  if (!pairs.some((pair) => pair.some((id) => ctx.ownership.qty(id) > 0)) || ctx.ownership.asHeld !== undefined) return ctx;
  if (!made.has(ctx)) made.set(ctx, { ...ctx, ownership: bothForms(ctx.ownership, pairs, ctx.index) });
  return made.get(ctx);
}

// ownership: createOwnership(). pairs: [[itemId, itemId]], the two forms of each tool. → the same answers,
// with asHeld: the ownership it was made from, which knows the forms that are held.
function bothForms(ownership, pairs, index) {
  const twins = new Map(pairs.flatMap(([main, off]) => [[main, off], [off, main]]));
  const twinsOf = (ids) => [...new Set(ids)].flatMap((id) => twins.get(id) ?? []);
  const qty = (id) => ownership.qty(id) + (twins.has(id) ? ownership.qty(twins.get(id)) : 0);
  const marked = (id) => ownership.marked(id) || (twins.has(id) && ownership.marked(twins.get(id)));
  function find(ref) {
    const held = ownership.find(ref);
    if (held !== null) return { ...held, marked: marked(held.ownedId) };
    const other = ownership.find({ itemIds: twinsOf(Array.isArray(ref?.itemIds) ? ref.itemIds : []) });
    return other === null ? null : { ...other, ownedId: twins.get(other.ownedId), swapOf: other.ownedId, marked: marked(other.ownedId) };
  }
  const inSlot = (slot) => [...new Set([...ownership.inSlot(slot), ...[...twins.keys()].filter((id) => qty(id) > 0 && index.equipmentFor(id)?.slot === slot)])].sort((a, b) => a - b);
  return {
    ...ownership,
    qty,
    total: (ids) => ownership.total([...ids, ...twinsOf(ids)]),
    marked,
    find,
    inSlot,
    weapons: () => inSlot('weapon'),
    asHeld: ownership,
  };
}

// Whether two worn ids are the two forms of one tool of which the account holds a single copy.
export function isOneCopy(ctx, a, b) {
  return (ctx.skilling?.swaps ?? []).some((pair) => a !== b && pair.includes(a) && pair.includes(b)) && ctx.ownership.qty(a) < 2;
}
