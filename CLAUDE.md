# Working on GearScape

These are the owner's standing rules. They hold for every session until the owner changes them.
How a release is made step by step is in [docs/RELEASING.md](docs/RELEASING.md).

## The owner is a user, not a tester

- Take a task all the way: build it, review it, test it, publish it, and check that installed apps get it.
- Never hand over a local build, a test version or an installer as a stand-in for a public release, and
  never use the owner's computer, installed app, account or licence key for testing.
- The aim is a finished product, not a stream of test versions.

## Before anything is published

- Work on a branch of its own. Change nothing that has no part in the task. Publish nothing unfinished.
- New functions and fixed faults get tests.
- All of this has to pass on the commit that is released: the full test suite (`npm test`), the build
  (`npm run build`) and the smoke run (`npm run smoke`). There is no lint or type check in this project;
  if one is added, it counts too. `npm test` needs a licensed data file that is not in this repository
  (`scripts/data/EVIDENCE.md`): never commit or copy that file. Without it, run `npm run test:ci` and say
  that the checks which need it were not run.
- Try the change in a built app, on a throwaway profile. Check that existing functions still work and that
  accounts, settings and saved data from the version before are read and kept.
- The update file must describe the very installer that is published. The release workflow checks this and
  stops if it does not.
- A failure is reported as a failure. Never hide one, and never call a check passed that was not run.

## Merging and releasing

- Everything goes in through a pull request into `work/live-gear`, where development and releases happen.
  `main` is far behind: do not merge into it just because it is the default branch.
- Never weaken branch protection, go around a required approval or force-push.
- A finished change that users can see normally ends as a public GitHub release, which installed apps find by
  themselves. The `release` workflow is the only way to publish.
- Versions only go up. Do not change the channel of a release (beta or stable) or the settings of the
  updater without checking first what it does to apps that are already installed.

## After every release: the real update

- Every published update is tested through the real GitHub releases, on a separate Windows machine: install
  the public version before it, start it, let the app find the new version by itself, update with the app's
  own button, start the new version, and check its version, its main functions, and that accounts, settings,
  saved data and history are all there.
- The job `update-check` does this after each release. Read its result; a green run is not enough if a check
  that matters was left out.
- If that machine is not available, say so. Never write that the update was tested when it was not.
- A serious fault in a release is told to the owner at once and in plain words, and a corrected version is
  prepared. A released tag is never moved.

## The report after a release

Short, and written for a user: what changed, which tests passed, whether the update was really tested and
from which version, the version published, the link to the release, and what is known not to work or was not
checked.

## Second opinions

The owner may bring notes from ChatGPT or others. Weigh them like any other review. Never write that ChatGPT
or anyone else has approved, tested or reviewed something unless the owner has shown that they did.
