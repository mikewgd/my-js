/**
 * Returns the value of a `data-*` attribute, or `null` if it is not set.
 *
 * Reads the attribute directly because `element.dataset` does not exist in IE10.
 *
 * @param element - Element to read from.
 * @param name - Attribute name without the `data-` prefix.
 */
export function data(element: Element, name: string): string | null {
  return element.getAttribute('data-' + name);
}
