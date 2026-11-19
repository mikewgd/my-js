/**
 * Returns `true` if a value is `null`, `undefined` or `false`.
 *
 * Note: despite the name, `false` also counts as "undefined". That is kept from
 * the original `ML.isUndef` so existing callers behave the same.
 *
 * @param val - Value to test.
 * @param empty - Also treat an empty string (`''`) as undefined.
 */
export function isUndef(val: unknown, empty?: boolean): boolean {
  let undef = val === null || val === false || val === undefined;

  if (empty) {
    undef = undef || val === '';
  }

  return undef;
}

/**
 * Returns `true` if the value is a string primitive.
 *
 * @param val - Value to test.
 */
export function isString(val: unknown): val is string {
  return typeof val === 'string';
}
