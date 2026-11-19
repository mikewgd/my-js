import { nodeArr } from '../utils/array';

/**
 * Returns the first element matching a selector.
 *
 * @param selector - CSS selector.
 * @throws If nothing matches.
 */
export function $q<T extends Element = HTMLElement>(selector: string): T {
  const el = document.querySelector<T>(selector);

  if (el === null) {
    throw new Error('Element can\'t be found.');
  }

  return el;
}

/**
 * Returns every element matching a selector, as an array.
 *
 * Never throws; returns `[]` when nothing matches. (The original `ML.El.$qAll`
 * documented that it throws, but its check could never fail. This keeps the
 * behavior and fixes the docs.)
 *
 * @param selectors - CSS selector(s).
 */
export function $qAll<T extends Element = HTMLElement>(selectors: string): T[] {
  return nodeArr<T>(document.querySelectorAll<T>(selectors));
}
