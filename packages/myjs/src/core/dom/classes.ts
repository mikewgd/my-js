import { isUndef } from '../utils/types';

/**
 * Returns `true` if an element has a class name.
 *
 * Returns `false` for elements without `classList` (SVG elements in IE).
 *
 * @param element - Element to check.
 * @param classN - The class name to look for.
 */
export function hasClass(element: Element, classN: string): boolean {
  if (isUndef(element.classList)) {
    return false;
  }

  return element.classList.contains(classN);
}

/**
 * Adds a class name to an element.
 *
 * @param element - Element to add the class to.
 * @param classN - A single class name (no spaces).
 */
export function addClass(element: Element, classN: string): void {
  element.classList.add(classN);
}

/**
 * Removes class name(s) from an element.
 *
 * @param element - Element to remove the class from.
 * @param classN - Class name to remove.
 * @param multiple - Treat `classN` as a space-separated list. IE10/11 do
 * not support `classList.remove(a, b)`, so each name is removed in turn.
 */
export function removeClass(element: Element, classN: string, multiple?: boolean): void {
  if (multiple) {
    const names = classN.split(' ');

    for (let i = 0, len = names.length; i < len; i++) {
      element.classList.remove(names[i]);
    }
  } else {
    element.classList.remove(classN);
  }
}

/**
 * Adds a class name if the element does not have it, removes it if it does.
 *
 * IE10/11 ignore the second argument of `classList.toggle(name, force)`, so
 * this is built on {@link hasClass}, {@link addClass} and {@link removeClass}.
 *
 * @param element - Element to toggle the class on.
 * @param classN - A single class name (no spaces).
 * @param force - `true` always adds the class, `false` always removes it.
 * @returns `true` if the element has the class afterwards.
 *
 * @example
 * ```ts
 * toggleClass(menu, 'open');          // add if missing, remove if present
 * toggleClass(menu, 'open', isWide);  // add when isWide is true, else remove
 * ```
 */
export function toggleClass(element: Element, classN: string, force?: boolean): boolean {
  const add = force === undefined ? !hasClass(element, classN) : Boolean(force);

  if (add) {
    addClass(element, classN);
  } else {
    removeClass(element, classN);
  }

  return add;
}
