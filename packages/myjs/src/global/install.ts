/** The `window.ML` object of the classic <script> builds: one object that holds every component. */
export interface MLGlobal {
  [name: string]: unknown;
}

/**
 * Used by the classic <script> builds. Creates (or extends) `window.ML` and attaches `members`.
 *
 * It merges instead of overwriting, so several per-component bundles can be
 * loaded on the same page.
 */
export function installGlobals(members: Record<string, unknown>): void {
  const w = window as unknown as { ML?: MLGlobal };
  const ML: MLGlobal = (w.ML = w.ML || {});

  for (const name in members) {
    if (Object.prototype.hasOwnProperty.call(members, name)) {
      ML[name] = members[name];
    }
  }
}
