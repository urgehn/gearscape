# Releasing GearScape

Releases are published only by the `release` GitHub Actions workflow. It runs when a `v*` tag is pushed, or when started by hand from the Actions tab with a tag and a channel.

## The release contract

`scripts/release-contract.mjs` runs as the first step of the workflow and rejects bad combinations before anything is built or published.

- The version in `package.json` must be `X.Y.Z` (stable) or `X.Y.Z-beta.N` (beta). Anything else, such as `-rc.1`, is rejected.
- The tag must equal `v` plus the package version, for example `v2.4.2-beta.1`. electron-builder tags the release from `package.json`, so a different tag would publish to the wrong place.
- The channel must match the version. A beta version cannot be released as stable, and a stable version cannot be released as beta. On a tag push the channel is derived from the version.
- A manual dispatch is only accepted when it is started from the tag itself. The "Use workflow from" ref must be a tag, and it must equal the tag you type in. A branch dispatch, or a tag that differs from the selected ref, is rejected in the first step. This guarantees the built commit is the tagged commit.
- A beta is published as a GitHub **prerelease**. A stable is published as a normal **release**. The workflow passes this to electron-builder as `-c.publish.releaseType=...`. It also passes the electron-builder publish channel derived from the version: beta maps to `beta` (publishes `beta.yml`) and stable maps to `latest` (publishes `latest.yml`), so a beta install reads `beta.yml` directly and stable reads `latest.yml`.

Because every beta is a prerelease, `https://github.com/urgehn/gearscape/releases/latest/download/GearScape-Setup.exe` (the README stable link) can never resolve to a beta. GitHub's `releases/latest` skips prereleases. The updater is unchanged: beta users get prereleases, stable users get only stable releases, and downgrades stay disabled.

Local `npm run publish` is blocked for a beta version: it exits before building and points the maintainer to the `release` GitHub Actions workflow, so a beta can never be published without the prerelease flag. For a stable version it still creates only a draft (the default in `electron-builder.yml`), which is not public.

## First beta release

1. Make sure `package.json` has the beta version, for example `2.4.2-beta.1` (or bump to `2.4.2-beta.N`).
2. Commit it.
3. Create the tag `v2.4.2-beta.N` on that commit.
4. Push the tag, or start the workflow by hand with "Use workflow from" set to that tag, the same tag typed in, and channel `beta`.
5. The workflow validates the contract, runs the tests and the build, then publishes a GitHub prerelease.

The installer is available from that specific release page. `releases/latest` does not move until a stable release ships.

## Later stable release

1. Set `package.json` to `2.4.2` (no suffix).
2. Commit it.
3. Create the tag `v2.4.2`.
4. Push the tag, or start the workflow by hand with "Use workflow from" set to that tag, the same tag typed in, and channel `stable`.
5. The workflow validates the contract, runs the tests and the build, then publishes a normal release. `releases/latest/download/GearScape-Setup.exe` now resolves to it.

## Still pending

Code signing is not set up, so Windows SmartScreen will warn on the installer. That is outside this contract.
