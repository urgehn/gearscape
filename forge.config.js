const { FusesPlugin } = require('@electron-forge/plugin-fuses');
const { FuseV1Options, FuseVersion } = require('@electron/fuses');

// The same policy as the <meta> tag in src/index.html. The packaged app gets
// it from that tag; the dev server also sends it as a header, replacing
// Forge's looser default, so development runs under the production policy.
const CONTENT_SECURITY_POLICY =
  "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; " +
  "img-src 'self' data: https://oldschool.runescape.wiki https://tools.runescape.wiki; connect-src 'self'";

module.exports = {
  packagerConfig: {
    asar: true,
    // Without an extension: the packager adds the one its platform needs,
    // .ico on Windows, and writes that icon into the executable.
    icon: './assets/icon',
  },
  rebuildConfig: {},
  makers: [
    {
      name: '@electron-forge/maker-squirrel',
      config: {
        // The icon of the installer, Setup.exe.
        setupIcon: './assets/icon.ico',
        // A stable installer filename (no version), so one permanent link always points at the
        // newest build: github.com/urgehn/gearscape/releases/latest/download/GearScape-Setup.exe.
        // The auto-updater reads the RELEASES manifest and the .nupkg, never this name, so a fixed
        // name is safe. The README's Download button uses that permanent link.
        setupExe: 'GearScape-Setup.exe',
      },
    },
    {
      name: '@electron-forge/maker-zip',
      platforms: ['darwin'],
    },
    {
      name: '@electron-forge/maker-deb',
      config: {},
    },
    {
      name: '@electron-forge/maker-rpm',
      config: {},
    },
  ],
  publishers: [
    {
      // Builds and uploads a GitHub release for the current version, tagged vX.Y.Z — the releases
      // the update check (update.js) and the one-click updater (autoUpdate.js, via
      // update.electronjs.org) read from. The release is created as a draft so it can be reviewed
      // before it goes live; publishing the draft is what offers the update to players.
      //
      // This is the single release path: `npm run publish` (cuts the draft locally) → review on
      // GitHub → publish the draft. The tag is taken from package.json, so it always matches the
      // build. There is deliberately no release-on-tag CI workflow — a tag created by publishing a
      // draft would re-trigger it and collide with the release that already exists.
      name: '@electron-forge/publisher-github',
      config: {
        repository: { owner: 'urgehn', name: 'gearscape' },
        draft: true,
        prerelease: false,
      },
    },
  ],
  plugins: [
    {
      name: '@electron-forge/plugin-webpack',
      config: {
        mainConfig: './webpack.main.config.js',
        devContentSecurityPolicy: CONTENT_SECURITY_POLICY,
        renderer: {
          config: './webpack.renderer.config.js',
          entryPoints: [
            {
              html: './src/index.html',
              js: './src/renderer/index.js',
              name: 'main_window',
              preload: {
                js: './src/preload.js',
              },
            },
          ],
        },
      },
    },
    // Fuses are used to enable/disable various Electron functionality
    // at package time, before code signing the application
    new FusesPlugin({
      version: FuseVersion.V1,
      [FuseV1Options.RunAsNode]: false,
      [FuseV1Options.EnableCookieEncryption]: true,
      [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false,
      [FuseV1Options.EnableNodeCliInspectArguments]: false,
      [FuseV1Options.EnableEmbeddedAsarIntegrityValidation]: true,
      [FuseV1Options.OnlyLoadAppFromAsar]: true,
    }),
  ],
};
