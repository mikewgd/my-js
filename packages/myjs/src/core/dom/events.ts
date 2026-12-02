import { isUndef } from '../utils/types';

/** A listener registered through {@link evt}: `[target, type, callback]`. */
export type BoundEvent = [EventTarget, string, EventListener];

/**
 * Every listener registered through {@link evt} that has not been removed with
 * {@link removeEvt}.
 */
export const Events: BoundEvent[] = [];

/**
 * Creates a `CustomEvent` without patching `window`.
 *
 * IE10/11 expose `CustomEvent` as an object, not a constructor, so
 * `new CustomEvent()` throws there. This feature-detects and falls back instead
 * of patching `window.CustomEvent`, so importing this module has no side effects.
 */
function createCustomEvent<T>(name: string, detail: T): CustomEvent<T> {
  if (typeof CustomEvent === 'function') {
    return new CustomEvent(name, { detail: detail });
  }

  const e = document.createEvent('CustomEvent');
  e.initCustomEvent(name, false, false, detail);
  return e;
}

/**
 * Adds an event listener and records it in {@link Events}.
 *
 * @param element - Element, `document` or `window` to listen on.
 * @param type - Event type, e.g. `click`.
 * @param cb - Listener.
 * @param capture - Use the capture phase. Defaults to `false`.
 */
export function evt(element: EventTarget, type: string, cb: EventListener, capture?: boolean): void {
  element.addEventListener(type, cb, Boolean(capture));
  Events.push([element, type, cb]);
}

/**
 * Removes an event listener added with {@link evt} and drops it from
 * {@link Events}.
 *
 * @param element - The element the listener is bound to.
 * @param type - Event type.
 * @param cb - The same function that was passed to {@link evt}.
 * @param capture - Must match the value used when adding. Defaults to `false`.
 */
export function removeEvt(element: EventTarget, type: string, cb: EventListener, capture?: boolean): void {
  element.removeEventListener(type, cb, Boolean(capture));

  for (let i = Events.length - 1; i >= 0; i--) {
    const bound = Events[i];

    if (bound[0] === element && bound[1] === type && bound[2] === cb) {
      Events.splice(i, 1);
    }
  }
}

/**
 * Returns `true` if a listener added with {@link evt} is still bound.
 *
 * Pass the listener function itself: that works everywhere. Passing its name as
 * a string is only kept for old callers, and relies on `Function.name`, which
 * IE10 does not have, so there it never matches.
 *
 * @param element - The element the listener was added to.
 * @param type - Event type, e.g. `keydown`.
 * @param handler - The listener function, or its name.
 *
 * @example
 * ```ts
 * if (!isBound(document, 'keydown', onKeydown)) {
 *   evt(document, 'keydown', onKeydown);
 * }
 * ```
 */
export function isBound(element: EventTarget, type: string, handler: EventListener | string): boolean {
  for (let i = 0, len = Events.length; i < len; i++) {
    const bound = Events[i];

    if (bound[0] !== element || bound[1] !== type) {
      continue;
    }

    // `Function.name` is ES2015, so it is not in this project's `lib`.
    const match = typeof handler === 'string' ? (bound[2] as { name?: string }).name === handler : bound[2] === handler;

    if (match) {
      return true;
    }
  }

  return false;
}

/**
 * Dispatches a custom event carrying `data` in `event.detail`.
 *
 * @param name - Name of the custom event.
 * @param data - Value delivered as `event.detail`.
 * @param element - Element to dispatch on. Defaults to `document`.
 */
export function customEventTrigger<T = unknown>(name: string, data?: T, element?: EventTarget | null): void {
  const target: EventTarget = isUndef(element) ? document : (element as EventTarget);
  target.dispatchEvent(createCustomEvent(name, data));
}

/**
 * Dispatches a plain event, as the browser does for its own (`change`, `click`, ...). It bubbles unless
 * `bubbles` is `false`, and it carries no data: use {@link customEventTrigger} for that.
 *
 * `new Event()` does not exist in IE10, so the event is made with `document.createEvent()`.
 *
 * @param element - Element, `document` or `window` to dispatch on.
 * @param type - Event type, e.g. `change`.
 * @param bubbles - Whether the event bubbles. Defaults to `true`.
 *
 * @example
 * ```ts
 * select.selectedIndex = 2;
 * triggerEvent(select, 'change');
 * ```
 */
export function triggerEvent(element: EventTarget, type: string, bubbles?: boolean): void {
  const e = document.createEvent('Event');

  e.initEvent(type, bubbles !== false, false);
  element.dispatchEvent(e);
}

/**
 * Calls `callback` when the DOM is ready: at once if it already is, or when `DOMContentLoaded` fires.
 *
 * @param callback - What to do.
 * @returns A function that cancels the wait. It does nothing once `callback` has been called.
 *
 * @example
 * ```ts
 * const cancel = ready(() => start());
 * // later, if it is not needed any more:
 * cancel();
 * ```
 */
export function ready(callback: () => void): () => void {
  if (document.readyState !== 'loading') {
    callback();

    return () => {};
  }

  const handler = (): void => {
    removeEvt(document, 'DOMContentLoaded', handler);
    callback();
  };

  evt(document, 'DOMContentLoaded', handler);

  return () => removeEvt(document, 'DOMContentLoaded', handler);
}

/**
 * Returns the element an event was fired on.
 *
 * Text nodes are resolved to their parent element. (The old IE6-8 fallbacks,
 * `window.event` and `srcElement`, are gone: IE10 always passes the event and
 * sets `target`.)
 *
 * @param e - The event object.
 */
export function clicked(e: Event): HTMLElement {
  let node = e.target as Node;

  if (node.nodeType === 3) {
    node = node.parentNode as Node;
  }

  return node as HTMLElement;
}
