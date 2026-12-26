// How a version that releases.js found complete is handed to electron-updater: as a source of updates that
// knows this one version and nothing else. Downloading it, checking it by its sha512, installing it and
// starting the new version are electron-updater's, as with a source of its own.

// Provider: electron-updater's class. info: { version, tag, files, … }, a whole update file and its tag.
// → a class for autoUpdater.setFeedURL({ provider: 'custom', updateProvider }).
export function updateProviderFor(Provider, { info, repo }) {
  return class extends Provider {
    constructor(options, updater, runtimeOptions) {
      // As electron-updater has it for GitHub, whose servers answer one range per request.
      super({ ...runtimeOptions, isUseMultipleRangeRequest: false });
    }

    async getLatestVersion() {
      return info;
    }

    resolveFiles({ tag, files }) {
      return files.map((file) => {
        // A download is only checked when there is something to check it by.
        if (!file.sha512) throw new Error(`The update file of ${tag} has no sha512 for ${file.url}`);
        return { url: new URL(`https://github.com/${repo}/releases/download/${tag}/${encodeURIComponent(file.url)}`), info: file };
      });
    }
  };
}
