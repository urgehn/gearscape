// Locates the RuneLite directory and the files the sync providers read from it.
// Everything here only lists and stats; nothing is ever written inside the RuneLite directory.

import fs from 'node:fs/promises';
import path from 'node:path';

const PROFILES_DIR = 'profiles2';
// The folder of the plugin "Account Data Exporter". RuneLite asks its plugins to keep their files in plugin-data, and moves
// the whole folder there for a plugin that begins to: from then on nothing new comes to the old place.
const EXPORTER_DIR = 'account-data-exporter';
const PLUGIN_DATA_DIR = 'plugin-data';
// RuneLite keeps all per-account ("RS profile") config in one profile with the fixed id -1.
const RSPROFILE_FILE = '$rsprofile--1.properties';
const RSPROFILE_PATTERN = /^\$rsprofile-.*\.properties$/;

export function defaultRuneliteDir(homedir) {
  return path.join(homedir, '.runelite');
}

function isConfigured(runeliteDir) {
  return typeof runeliteDir === 'string' && runeliteDir !== '';
}

// → the places the folder of the exporter can be in, the old one first.
export function exporterDirs(runeliteDir) {
  return [path.join(runeliteDir, EXPORTER_DIR), path.join(runeliteDir, PLUGIN_DATA_DIR, EXPORTER_DIR)];
}

async function isDirectory(target) {
  try {
    return (await fs.stat(target)).isDirectory();
  } catch {
    return false;
  }
}

export async function findRsProfileFile(runeliteDir) {
  if (!isConfigured(runeliteDir)) return null;
  const profilesDir = path.join(runeliteDir, PROFILES_DIR);
  let entries;
  try {
    entries = await fs.readdir(profilesDir, { withFileTypes: true });
  } catch {
    return null;
  }
  const names = entries
    .filter((entry) => entry.isFile() && RSPROFILE_PATTERN.test(entry.name))
    .map((entry) => entry.name)
    .sort();
  if (names.length === 0) return null;
  return path.join(profilesDir, names.includes(RSPROFILE_FILE) ? RSPROFILE_FILE : names[0]);
}

export async function runeliteStatus(runeliteDir) {
  if (!isConfigured(runeliteDir)) {
    return { dir: null, exists: false, hasProfiles: false, hasExporter: false };
  }
  const [exists, profileFile, ...exporters] = await Promise.all([
    isDirectory(runeliteDir),
    findRsProfileFile(runeliteDir),
    ...exporterDirs(runeliteDir).map(isDirectory),
  ]);
  return { dir: runeliteDir, exists, hasProfiles: profileFile !== null, hasExporter: exporters.includes(true) };
}
