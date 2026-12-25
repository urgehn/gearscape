// Watches over the loading of the main bundle in a development run that was given a profile of its own
// (devProfile.js). It has to be the first import of index.js and imports nothing: the imports of a file
// run ahead of its first line, and where one of them breaks (a module with an error, a package that is
// not installed) that line is never reached. Electron would show the error, stay up and open the normal
// profile. Such a run ends here instead.
export const PROFILE_ENV = 'GEARSCAPE_USER_DATA_DIR';

// → loaded(), to be called once the profile is settled; from then on errors are Electron's again.
export function guardLoad(proc) {
  // Electron sets defaultApp in every run that was handed an app to start, and in no packaged one.
  if (proc.defaultApp !== true || proc.env[PROFILE_ENV] === undefined) return () => {};
  const end = (error) => {
    console.error('GearScape could not be loaded, so nothing was started:');
    console.error(error);
    proc.exit(1);
  };
  proc.on('uncaughtException', end);
  return () => proc.off('uncaughtException', end);
}

export const loaded = guardLoad(process);
