import { isUndef } from '../utils/types';

/**
 * Returns `true` if an element has a class name.
 *
 * Returns `false` for elements without `classList` (SVG elements in IE).
 *
 * @param elem - Element to check.
 * @param className - The class name to look for.
 */
export function hasClass(elem: Element, className: string): boolean {
  if (isUndef(elem.classList)) {
    return false;
  }

  return elem.classList.contains(className);
}

/**
 * Adds a class name to an element.
 *
 * @param elem - Element to add the class to.
 * @param className - A single class name (no spaces).
 */
export function addClass(elem: Element, className: string): void {
  elem.classList.add(className);
}

/**
 * Removes class name(s) from an element.
 *
 * @param elem - Element to remove the class from.
 * @param className - Class name to remove.
 * @param multiple - Treat `className` as a space-separated list. IE10/11 do
 * not support `classList.remove(a, b)`, so each name is removed in turn.
 */
export function removeClass(elem: Element, className: string, multiple?: boolean): void {
  if (multiple) {
    const names = className.split(' ');

    for (let i = 0, len = names.length; i < len; i++) {
      elem.classList.remove(names[i]);
    }
  } else {
    elem.classList.remove(className);
  }
}
