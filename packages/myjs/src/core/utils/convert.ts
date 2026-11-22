/**
 * Converts the strings `'true'` and `'false'` into booleans.
 *
 * Any other value, including other strings, is returned unchanged. Used to
 * read boolean options out of `data-*` attributes, which are always strings.
 *
 * @param value - The value to convert.
 *
 * @example
 * ```ts
 * bool('true');  // true
 * bool('false'); // false
 * bool('none');  // 'none'
 * bool(1);       // 1
 * ```
 */
export function bool<T>(value: T): T | boolean {
  if (typeof value === 'string') {
    if (value === 'true') {
      return true;
    }

    if (value === 'false') {
      return false;
    }
  }

  return value;
}
