// Which GearScape this is: the version, which is the first of releases.json and that of package.json (a test
// holds the two together), and when and from which commit the build that runs was made. webpack puts the stamp in (webpack.build.js); without one (the tests) both are null.

import releases from './releases.json';

const stamp = typeof BUILD_STAMP === 'undefined' ? null : BUILD_STAMP;

// { version: 'a.b.c', builtAt: epoch milliseconds|null, commit: string|null }
export const BUILD = Object.freeze({ version: releases[0].version, builtAt: stamp?.at ?? null, commit: stamp?.commit ?? null });
