import { bool } from './convert';
import { isBool } from './types';

/**
 * Reads a whole number out of a setting that can be a number or a string (from a `data-*` attribute).
 *
 * @param value - The setting.
 * @param fallback - What to use when `value` is not a number.
 *
 * @example
 * ```ts
 * toInt('300', 150);  // 300
 * toInt('wide', 150); // 150
 * ```
 */
export function toInt(value: unknown, fallback: number): number {
  const number = parseInt(String(value), 10);

  return isNaN(number) ? fallback : number;
}

/**
 * Reads a boolean out of a setting that can be a boolean or the string `'true'` or `'false'`
 * (from a `data-*` attribute).
 *
 * @param value - The setting.
 * @param fallback - What to use when `value` is neither.
 *
 * @example
 * ```ts
 * toBool('false', true); // false
 * toBool('maybe', true); // true
 * ```
 */
export function toBool(value: unknown, fallback: boolean): boolean {
  return isBool(value) ? bool(value) === true : fallback;
}

/**
 * Keeps a number between a minimum and a maximum.
 *
 * @param value - The number.
 * @param min - The smallest it can be.
 * @param max - The largest it can be.
 *
 * @example
 * ```ts
 * clamp(12, 0, 5); // 5
 * ```
 */
export function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}
