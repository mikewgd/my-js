/**
 * Converts a `NodeList` (or any array-like) into a real array.
 *
 * IE10 has no `Array.from`, so this uses `Array.prototype.slice`.
 *
 * @param nodeList - Nodes from `querySelectorAll`, `childNodes`, etc.
 */
export function nodeArr<T = HTMLElement>(nodeList: ArrayLike<T>): T[] {
  return Array.prototype.slice.call(nodeList);
}
