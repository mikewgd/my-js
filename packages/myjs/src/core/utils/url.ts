/**
 * Returns a query string, ready to append to a URL after `?`.
 *
 * A string is returned as it is, so callers can accept either form. For an
 * object, each own property becomes a `key=value` pair with both sides passed
 * through `encodeURIComponent`. Properties whose value is `null` or `undefined`
 * are left out.
 *
 * @param values - A query string, or an object of parameter names and values.
 *
 * @example
 * ```ts
 * urlParams('animal=cat&fruit=apple');            // 'animal=cat&fruit=apple'
 * urlParams({ animal: 'cat', fruit: 'apple' });   // 'animal=cat&fruit=apple'
 * urlParams({ q: 'a b', skip: undefined });       // 'q=a%20b'
 * ```
 */
export function urlParams(values: object | string): string {
  if (typeof values === 'string') {
    return values;
  }

  const bag = values as Record<string, unknown>;
  const result: string[] = [];

  for (const prop in bag) {
    if (Object.prototype.hasOwnProperty.call(bag, prop)) {
      const value = bag[prop];

      if (value !== undefined && value !== null) {
        result.push(encodeURIComponent(prop) + '=' + encodeURIComponent(String(value)));
      }
    }
  }

  return result.join('&');
}
