import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { load } from 'js-yaml';

const cfg = load(
  readFileSync(fileURLToPath(new URL('../../electron-builder.yml', import.meta.url)), 'utf8'),
);

describe('electron-builder.yml', () => {
  it('names the product and fixes the app id', () => {
    expect(cfg.productName).toBe('GearScape');
    expect(cfg.appId).toBe('com.gearscape.app');
    expect(cfg.directories.output).toBe('out');
    expect(cfg.asar).toBe(true);
  });

  it('builds a per-user NSIS installer with a fixed name and keeps user data', () => {
    expect(cfg.win.target).toContain('nsis');
    expect(cfg.win.icon).toBe('assets/icon.ico');
    expect(cfg.nsis.artifactName).toBe('GearScape-Setup.${ext}');
    expect(cfg.nsis.perMachine).toBe(false);
    expect(cfg.nsis.oneClick).toBe(false);
    expect(cfg.nsis.allowToChangeInstallationDirectory).toBe(false);
    expect(cfg.nsis.createDesktopShortcut).toBe(true);
    expect(cfg.nsis.shortcutName).toBe('GearScape');
    expect(cfg.nsis.runAfterFinish).toBe(true);
    expect(cfg.nsis.deleteAppDataOnUninstall).toBe(false);
  });

  it('packs the built output and package.json only', () => {
    expect(cfg.files).toEqual(['dist/**/*', 'package.json']);
  });

  it('publishes to GitHub and never emits a stable latest.yml from a beta', () => {
    expect(cfg.publish).toMatchObject({ provider: 'github', owner: 'urgehn', repo: 'gearscape' });
    expect(cfg.generateUpdatesFilesForAllChannels ?? false).toBe(false);
  });

  it('restores all six Electron fuses', () => {
    expect(cfg.electronFuses).toMatchObject({
      runAsNode: false,
      enableCookieEncryption: true,
      enableNodeOptionsEnvironmentVariable: false,
      enableNodeCliInspectArguments: false,
      enableEmbeddedAsarIntegrityValidation: true,
      onlyLoadAppFromAsar: true,
    });
  });
});
