/**
 * Throws unless `value` is an element.
 *
 * @param value - What to check.
 * @param message - The message of the error. Say what the element is for.
 * @throws If `value` is `null`, `undefined`, or anything that is not an element.
 *
 * @example
 * ```ts
 * assertElement(element, 'The carousel element must be an HTMLElement.');
 * ```
 */
export function assertElement(value: unknown, message?: string): asserts value is HTMLElement {
  if (!value || (value as Node).nodeType !== 1) {
    throw new Error(message || 'Expected an element.');
  }
}

/** Attributes for {@link create}. Values are converted to strings. */
export type ElementAttrs = Record<string, string | number>;

/**
 * Creates an element with attributes.
 *
 * @param tag - Tag name, e.g. `div`.
 * @param attrs - Attributes to set. Use the key `class` for the class name.
 *
 * @example
 * ```ts
 * const div = create('div', { id: 'test-elem', class: 'cool-div' });
 * ```
 */
export function create<K extends keyof HTMLElementTagNameMap>(tag: K, attrs?: ElementAttrs): HTMLElementTagNameMap[K];
export function create(tag: string, attrs?: ElementAttrs): HTMLElement;
export function create(tag: string, attrs?: ElementAttrs): HTMLElement {
  const elem = document.createElement(tag);

  if (attrs) {
    for (const name in attrs) {
      if (Object.prototype.hasOwnProperty.call(attrs, name)) {
        if (name === 'class') {
          elem.className = String(attrs[name]);
        } else {
          elem.setAttribute(name, String(attrs[name]));
        }
      }
    }
  }

  return elem;
}

/**
 * Removes the whitespace-only text nodes inside a node, at every depth.
 *
 * This changes the node it is given and returns it. Use it to stop the gaps
 * between inline elements, which come from the whitespace in the HTML source.
 *
 * @param node - Node to clean, usually an element.
 * @returns The same node.
 *
 * @example
 * ```ts
 * clean($q('.menu')); // '<ul> <li>a</li> <li>b</li> </ul>' becomes '<ul><li>a</li><li>b</li></ul>'
 * ```
 */
export function clean<T extends Node>(node: T): T {
  for (let i = 0; i < node.childNodes.length; i++) {
    const child = node.childNodes[i];

    if (child.nodeType === Node.TEXT_NODE && child.nodeValue !== null && !/\S/.test(child.nodeValue)) {
      node.removeChild(child);
      i--;
    } else if (child.nodeType === Node.ELEMENT_NODE) {
      clean(child);
    }
  }

  return node;
}
