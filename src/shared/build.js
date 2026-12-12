// Which GearScape this is: the version of package.json, and when and from which commit the build that runs was
// made. webpack puts the stamp in (webpack.build.js); without one (the tests) both are null.

import pkg from '../../package.json';

const stamp = typeof BUILD_STAMP === 'undefined' ? null : BUILD_STAMP;

// { version: 'a.b.c', builtAt: epoch milliseconds|null, commit: string|null }
export const BUILD = Object.freeze({ version: pkg.version, builtAt: stamp?.at ?? null, commit: stamp?.commit ?? null });
