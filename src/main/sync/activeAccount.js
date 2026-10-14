// Decides which account the app shows (spec section 4, "Active account").
//
// Pure function. The caller works out who is online (exporter snapshots that are logged in and
// fresh, window titles matched to accounts) and passes its previous answer back in as `currentId`.
//
// The order: the account chosen by hand, an account the exporter reports as logged in, an account
// named in a RuneLite window title, the default account, the account that was active last, none.
// The default comes before the last active account: the default is what the user set in Settings,
// and behind the last active account it would never be used again once any account had been shown.
//
// `hiddenIds` are the accounts removed from GearScape. Each is passed over at every step, as if
// it were not known: it is never shown and never listed as online.

export function resolveActiveAccount({
  selectedId,
  exporterOnline,
  windowOnline,
  currentId,
  lastActiveId,
  defaultId,
  knownIds,
  hiddenIds,
}) {
  const hidden = hiddenIds ?? new Set();
  const known = new Set([...(knownIds ?? [])].filter((id) => !hidden.has(id)));

  // Newest exporter snapshot first. Sorting a copy leaves the caller's array in its own order.
  const exporterIds = unique(
    [...(exporterOnline ?? [])]
      .sort((a, b) => b.at - a.at)
      .map((entry) => entry.id)
      .filter((id) => known.has(id)),
  );
  const windowIds = (windowOnline ?? []).filter((id) => known.has(id));
  const online = unique([...exporterIds, ...windowIds]);

  // The detected accounts are returned in manual mode too, so the UI can still list them.
  if (known.has(selectedId)) return { id: selectedId, mode: 'manual', reason: 'manual', online };

  const auto = (id, reason) => ({ id, mode: 'auto', reason, online });
  const sourceOf = (id) => (exporterIds.includes(id) ? 'exporter' : 'window');

  // With several clients logged in, stay on the account already shown instead of flipping between them.
  if (online.includes(currentId)) return auto(currentId, sourceOf(currentId));
  // `online` starts with the newest exporter account, or with the first window account when there is none.
  if (online.length > 0) return auto(online[0], sourceOf(online[0]));
  // Nobody is logged in. What the user set wins over what the app remembers.
  if (known.has(defaultId)) return auto(defaultId, 'default');
  if (known.has(lastActiveId)) return auto(lastActiveId, 'last');
  return auto(null, 'none');
}

function unique(ids) {
  return [...new Set(ids)];
}
