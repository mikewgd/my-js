import { bool } from './convert';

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

/**
 * Returns `true` if the value is a number, or can be read as one.
 *
 * This is the original `!isNaN(val)`, kept on purpose: options read from
 * `data-*` attributes are strings (`data-tooltip="delayTime:500"` gives `'500'`),
 * and the components validate them with this function. It is therefore `true`
 * for numeric strings and also for `''`, `null`, `true` and `[]`. It is not a
 * type guard for that reason: a `true` result does not mean `typeof val === 'number'`.
 *
 * @param val - Value to test.
 */
export function isNum(val: unknown): boolean {
  return !isNaN(val as number);
}

/**
 * Returns `true` if the value is a boolean, or the string `'true'` or `'false'`.
 *
 * The value goes through {@link bool} first, so the strings count. It is not a
 * type guard for that reason: a `true` result does not mean `typeof val === 'boolean'`.
 *
 * @param val - Value to test.
 */
export function isBool(val: unknown): boolean {
  return typeof bool(val) === 'boolean';
}
