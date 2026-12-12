// When this GearScape was last updated. The settings keep which build ran last and since when; a start with
// another build is an update, and the Dashboard then says once what is new in it.
//
// settings.installed: { version, builtAt, since, previous } | null
//   builtAt: when the build was made. since: when it ran here for the first time, epoch milliseconds.
//   previous: the version that ran before this one; null when that is not known.
// settings.newsSeen: the version whose news the user has put away, or null.

// settings: createSettings(), loaded. build: BUILD (shared/build.js). now: epoch milliseconds.
// → what settings.installed is from now on. A build without a stamp changes nothing.
export async function noteInstalled(settings, build, now = Date.now()) {
  const { installed, newsSeen, lastActiveAccountId } = settings.get();
  if (!Number.isFinite(build.builtAt)) return installed;
  if (installed !== null && installed.version === build.version && installed.builtAt === build.builtAt) return installed;

  const sameVersion = installed !== null && installed.version === build.version;
  const next = { version: build.version, builtAt: build.builtAt, since: now, previous: sameVersion ? installed.previous : installed?.version ?? null };
  // A first start has nothing that could be new to the user. A profile that has shown an account and knows no
  // build is one of before the settings kept it: that start is an update.
  const firstStart = installed === null && lastActiveAccountId === null;
  return (await settings.set({ installed: next, newsSeen: firstStart ? build.version : newsSeen })).installed;
}
