/** The size of the window, from {@link windowDimen}. */
export interface WindowDimens {
  /** Width in pixels. */
  w: number;
  /** Height in pixels. */
  h: number;
}

/** A position in pixels from the top left of the page, from {@link position}. */
export interface ElemPosition {
  x: number;
  y: number;
}

/** A rectangle: the size and position of an element, from {@link dimens}. */
export interface ElemDimens extends ElemPosition {
  width: number;
  height: number;
}

/**
 * Returns the inner size of the window, in pixels.
 *
 * This is `window.innerWidth` / `window.innerHeight`, so it includes any scrollbar.
 * It reads `window` when called, never when imported.
 *
 * @example
 * ```ts
 * const { w, h } = windowDimen();
 * ```
 */
export function windowDimen(): WindowDimens {
  return {
    w: window.innerWidth,
    h: window.innerHeight
  };
}

/**
 * Returns the position of an element from the top left of the page, in pixels.
 *
 * Adds up `offsetLeft` and `offsetTop` along the chain of `offsetParent`s, so
 * the result does not change when the page is scrolled.
 *
 * @param element - Element to measure.
 */
export function position(element: HTMLElement): ElemPosition {
  let x = 0;
  let y = 0;
  let node: HTMLElement | null = element;

  while (node !== null) {
    x += node.offsetLeft;
    y += node.offsetTop;
    node = node.offsetParent as HTMLElement | null;
  }

  return { x: x, y: y };
}

/**
 * Returns the size and the {@link position} of an element, in pixels.
 *
 * @param element - Element to measure.
 */
export function dimens(element: HTMLElement): ElemDimens {
  const pos = position(element);

  return {
    width: element.offsetWidth,
    height: element.offsetHeight,
    x: pos.x,
    y: pos.y
  };
}

/** An element has `nodeType` 1. Checked this way because `instanceof` fails across frames. */
function isElement(value: HTMLElement | ElemDimens): value is HTMLElement {
  return (value as HTMLElement).nodeType === 1;
}

/**
 * Returns `true` if two rectangles overlap. Rectangles that only touch count as overlapping.
 *
 * Each side can be an element, which is measured with {@link dimens}, or a
 * plain object of `width`, `height`, `x` and `y`. All four numbers are required
 * on an object: nothing checks them, and a missing one makes the result unreliable.
 *
 * @param a - First element or rectangle.
 * @param b - Second element or rectangle.
 *
 * @example
 * ```ts
 * const box = $q('.box');
 * const area = { width: 100, height: 300, x: 0, y: 200 };
 *
 * if (collides(box, area)) {
 *   console.log('Elements are colliding.');
 * }
 * ```
 */
export function collides(a: HTMLElement | ElemDimens, b: HTMLElement | ElemDimens): boolean {
  const rectA = isElement(a) ? dimens(a) : a;
  const rectB = isElement(b) ? dimens(b) : b;

  return !(
    rectA.y + rectA.height < rectB.y ||
    rectA.y > rectB.y + rectB.height ||
    rectA.x + rectA.width < rectB.x ||
    rectA.x > rectB.x + rectB.width
  );
}
