// Where the update check may run. It installs GearScape, writes a profile where the app keeps the
// user's own and ends the app again, so it must never start on a computer somebody uses: only on
// a machine GitHub made for this one job and throws away after it.

// → why this is no such machine, one reason per line; [] where it is one. A runner of one's own
// (RUNNER_ENVIRONMENT "self-hosted") is a computer that stays, so it is refused as well.
export function notThrowaway(env, platform) {
  const reasons = [];
  if (platform !== 'win32') reasons.push(`the app is updated on Windows only, and this is ${platform}`);
  if (env.GITHUB_ACTIONS !== 'true') reasons.push('this is no GitHub Actions job (GITHUB_ACTIONS is not "true")');
  if (env.RUNNER_ENVIRONMENT !== 'github-hosted') reasons.push('this is no machine of GitHub\'s own (RUNNER_ENVIRONMENT is not "github-hosted")');
  return reasons;
}

// installed: what Windows lists as installed GearScape, [{ name }]. folders: the folders of
// GearScape that exist. → why the machine is not clean; [] where it is. This holds even where the
// variables above were set by hand.
export function leftovers({ installed, folders }) {
  return [
    ...installed.map(({ name }) => `${name} is installed here`),
    ...folders.map((folder) => `there is a folder of GearScape here: ${folder}`),
  ];
}

// The app is started as a user's Windows would start it. It must read the public feed as anybody
// does, so no token reaches it, and none of the switches of a development or smoke run does.
const HIDDEN = [/TOKEN/i, /SECRET/i, /PASSWORD/i, /^ACTIONS_/i, /^GEARSCAPE_/i, /^ELECTRON_/i, /^NODE_/i];
export function appEnv(env) {
  return Object.fromEntries(Object.entries(env).filter(([name]) => !HIDDEN.some((pattern) => pattern.test(name))));
}
