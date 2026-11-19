/**
 * Parses a `key:value:key:value` string (the format used by `data-*` option
 * attributes such as `data-modal="width:700"`) into an object.
 *
 * Values are always strings. An empty string gives `{}`. If there is an odd
 * number of segments the last key maps to `undefined`.
 *
 * @param str - String to parse.
 * @param base - Text to strip from the front of the string before parsing.
 * @param sep - Separator between each key and value. Defaults to `:`.
 *
 * @example
 * ```ts
 * parObj('width:700:align:left'); // { width: '700', align: 'left' }
 * parObj('');                     // {}
 * ```
 */
export function parObj(str: string, base?: string, sep?: string): Record<string, string | undefined> {
  const separator = sep || ':';
  let obj: Record<string, string | undefined> = {};
  const stripped = base ? str.substr(str.indexOf(base), str.length).replace(base, '') : str;
  const arr = stripped.split(separator);

  for (let i = 0, len = arr.length; i < len; i += 2) {
    obj[arr[i]] = arr[i + 1];
  }

  // Empty input.
  if (arr[0] === '') {
    obj = {};
  }

  return obj;
}
