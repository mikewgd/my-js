/**
 * Merges two objects into a new one. Values in `options` win over `defaults`.
 *
 * Only own, enumerable properties are copied, and the merge is shallow. Neither
 * argument is modified.
 *
 * @typeParam D - Shape of the defaults.
 * @typeParam O - Shape of the options.
 * @param defaults - Default settings.
 * @param options - Settings that override the defaults.
 * @returns A new object with the properties of both.
 * @throws If either argument is not an object.
 *
 * @example
 * ```ts
 * extend({ width: 700, align: 'center' }, { width: 400 });
 * // { width: 400, align: 'center' }
 * ```
 */
// NOTE: Is this even needed? Is extends widely supported?
export function extend<D extends object, O extends object>(defaults: D, options: O): D & O {
  const extended: Record<string, unknown> = {};

  if (typeof defaults !== 'object' || typeof options !== 'object') {
    throw new Error('Parameters must be objects.');
  }

  for (const prop in defaults) {
    if (Object.prototype.hasOwnProperty.call(defaults, prop)) {
      extended[prop] = defaults[prop];
    }
  }

  for (const prop in options) {
    if (Object.prototype.hasOwnProperty.call(options, prop)) {
      extended[prop] = options[prop];
    }
  }

  return extended as D & O;
}
