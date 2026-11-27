/**
 * Returns the value of a `data-*` attribute, or `null` if it is not set.
 *
 * Reads the attribute directly because `element.dataset` does not exist in IE10.
 *
 * @param element - Element to read from.
 * @param name - Attribute name without the `data-` prefix.
 */
// TODO: Allow if name not provided to show all `data-` prefixed attributes?
export function data(element: Element, name: string): string | null {
  return element.getAttribute('data-' + name);
}

/**
 * Returns the value of an attribute, or `null` if it is not set.
 *
 * Pass an array of names to read several at once. The result then maps each
 * name to its value, and attributes that are not set are left out.
 *
 * Every attribute is returned as a string, including `class` and `style`. (The
 * original `ML.El.getAttr(el, 'style')` returned the `style` object instead.
 * Use `element.style` for that.)
 *
 * @param element - Element to read from.
 * @param name - Attribute name, e.g. `href`.
 *
 * @example
 * ```ts
 * getAttr(link, 'href');                // '/docs' or null
 * getAttr(link, ['href', 'rel']);       // { href: '/docs', rel: 'next' }
 * ```
 */
export function getAttr(element: Element, name: string): string | null;
/**
 * @param element - Element to read from.
 * @param names - Attribute names, e.g. `['href', 'rel']`.
 */
export function getAttr(element: Element, names: string[]): Record<string, string>;
export function getAttr(element: Element, names: string | string[]): string | null | Record<string, string> {
  if (typeof names === 'string') {
    return element.getAttribute(names);
  }

  const attrs: Record<string, string> = {};

  for (let i = 0, len = names.length; i < len; i++) {
    const value = element.getAttribute(names[i]);

    if (value !== null) {
      attrs[names[i]] = value;
    }
  }

  return attrs;
}
