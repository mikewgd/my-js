import { nodeArr } from '../utils/array';
import { hasClass } from './classes';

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

/**
 * Returns the closest ancestor with a given tag name and class name.
 *
 * Starts at the parent, so the element itself is never returned. It takes one
 * tag name and one class name, and both must match.
 *
 * @param element - Element to start from.
 * @param tag - Tag name, in upper case in HTML documents: `'DIV'`, not `'div'`.
 * @param classN - A single class name.
 * @returns The ancestor, or `false` if there is none.
 *
 * @example
 * ```ts
 * const carousel = findParent(slide, 'DIV', 'js-carousel-initialized');
 * if (carousel) {
 *   // ...
 * }
 * ```
 */
export function findParent<T extends Element = HTMLElement>(element: Element, tag: string, classN: string): T | false {
  let node: Node | null = element.parentNode;

  while (node) {
    if (node.nodeType === Node.ELEMENT_NODE && (node as Element).tagName === tag && hasClass(node as Element, classN)) {
      return node as T;
    }

    node = node.parentNode;
  }

  return false;
}
