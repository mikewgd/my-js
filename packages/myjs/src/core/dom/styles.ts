/**
 * Inline styles for {@link setStyles}, keyed by DOM property name (camelCase),
 * e.g. `{ marginLeft: '5px' }`. Numbers are converted to strings. `null` and
 * `undefined` clear the property.
 *
 * Not limited to the names in `lib.dom`, so vendor properties such as
 * `msTransform` are allowed.
 */
export type StyleValues = Record<string, string | number | null | undefined>;

/**
 * Sets the `transition` of an element, with the `-webkit-` prefixed property as well.
 *
 * @param element - Element to style.
 * @param value - The transition, e.g. `'opacity 0.3s ease'`.
 */
export function cssTransition(element: HTMLElement, value: string): void {
  element.style.webkitTransition = value;
  element.style.transition = value;
}

/**
 * Sets the `transform` of an element, with the `-webkit-` prefixed property as well.
 *
 * @param element - Element to style.
 * @param value - The transform, e.g. `'translateX(-100px)'`.
 */
export function cssTransform(element: HTMLElement, value: string): void {
  element.style.webkitTransform = value;
  element.style.transform = value;
}

/**
 * Returns the computed value of a CSS property, e.g. `'10px'`. It is `''` if the
 * property does not exist.
 *
 * Pass an array of properties to read several at once. The result then maps each
 * property to its value.
 *
 * Properties are CSS names, with hyphens: `'margin-right'`, not `'marginRight'`.
 * Note that {@link setStyles} takes camelCase names instead.
 *
 * @param element - Element to read from.
 * @param property - CSS property name.
 *
 * @example
 * ```ts
 * getStyle(box, 'margin-right');                  // '10px'
 * getStyle(box, ['margin-right', 'margin-left']); // { 'margin-right': '10px', 'margin-left': '10px' }
 * ```
 */
export function getStyle(element: Element, property: string): string;
/**
 * @param element - Element to read from.
 * @param properties - CSS property names.
 */
export function getStyle(element: Element, properties: string[]): Record<string, string>;
export function getStyle(element: Element, properties: string | string[]): string | Record<string, string> {
  const computed = window.getComputedStyle(element, null);

  if (typeof properties === 'string') {
    return computed.getPropertyValue(properties);
  }

  const styles: Record<string, string> = {};

  for (let i = 0, len = properties.length; i < len; i++) {
    styles[properties[i]] = computed.getPropertyValue(properties[i]);
  }

  return styles;
}

/**
 * Sets inline styles on an element.
 *
 * Properties are DOM names, in camelCase: `marginLeft`, not `margin-left`. They are
 * assigned to `element.style` as they are, as the original did. (`style.setProperty`
 * needs hyphenated names and silently ignores camelCase ones.)
 *
 * @param element - Element to style.
 * @param styles - Property names and values.
 *
 * @example
 * ```ts
 * setStyles(tooltip, { top: '20px', marginLeft: '5px' });
 * setStyles(tooltip, { marginLeft: null }); // clears it
 * ```
 */
export function setStyles(element: HTMLElement, styles: StyleValues): void {
  // Assigned by name, so it is indexed as a plain record.
  const style = element.style as unknown as Record<string, string>;

  for (const property in styles) {
    if (Object.prototype.hasOwnProperty.call(styles, property)) {
      const value = styles[property];

      style[property] = value === null || value === undefined ? '' : String(value);
    }
  }
}
