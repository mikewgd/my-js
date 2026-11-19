import { installCompat } from './compat';
import type { MLGlobal } from './compat';

/**
 * Used by the classic <script> builds. Creates (or extends) `window.ML`,
 * installs the compat helpers (`ML.El.*` ...) and attaches `members`.
 *
 * It merges instead of overwriting, so several per-component bundles can be
 * loaded on the same page.
 */
export function installGlobals(members: Record<string, unknown>): void {
  const w = window as unknown as { ML?: MLGlobal };
  const ML: MLGlobal = (w.ML = w.ML || {});

  installCompat(ML);

  for (const name in members) {
    if (Object.prototype.hasOwnProperty.call(members, name)) {
      ML[name] = members[name];
    }
  }
}
