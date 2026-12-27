// Which snapshot of the exporter is news, by the time it carries. An account can have more than one file: latest.json beside its
// own, and the ones from before RuneLite moved the plugin's folder. While the plugin replaces the newest, that one cannot be
// read, and an older file is all there is to see: a snapshot from before the last is passed over. Only where such ones go on, each
// later than the one before, is it the clock of the computer that was set back.
//
// A snapshot counts as the last one of its name only once took() says so. One that could not be used is news again.
export function createSnapshotOrder() {
  const names = new Map(); // name → { at: the time of the last one taken, earlier: that of one from before it, passed over, or null }

  function isNext(name, at) {
    const last = names.get(name);
    if (last === undefined || at > last.at) return true;
    if (at === last.at) return false;
    if (last.earlier !== null && at > last.earlier) return true;
    last.earlier = at;
    return false;
  }

  return {
    isNext,
    took: (name, at) => { names.set(name, { at, earlier: null }); },
    forget: (name) => { names.delete(name); },
  };
}
