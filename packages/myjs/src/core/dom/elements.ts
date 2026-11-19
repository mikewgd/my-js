type Attrs = Record<string, string | number>;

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
export function create<K extends keyof HTMLElementTagNameMap>(tag: K, attrs?: Attrs): HTMLElementTagNameMap[K];
export function create(tag: string, attrs?: Attrs): HTMLElement;
export function create(tag: string, attrs?: Attrs): HTMLElement {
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
