// What a build says of itself, put into both bundles as BUILD_STAMP (src/shared/build.js reads it): when it
// was made, and from which commit. Read once per run of webpack, so the two bundles of one build agree.
const { execFileSync } = require('node:child_process');
const { DefinePlugin } = require('webpack');

function commitOf() {
  try {
    return execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: __dirname, encoding: 'utf8' }).trim() || null;
  } catch {
    return null; // a copy of the sources without git
  }
}

const STAMP = { at: Date.now(), commit: commitOf() };

module.exports = () => new DefinePlugin({ BUILD_STAMP: JSON.stringify(STAMP) });
