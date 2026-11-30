import { bool, create, evt, extend, isBool, isUndef, removeEvt, urlParams } from '../../core';

/** The request methods {@link Ajax} supports. `JSONP` loads a `<script>` instead of using XHR. */
export type AjaxMethod = 'GET' | 'POST' | 'PUT' | 'DELETE' | 'JSONP';

/**
 * Called when a request finishes, with the `XMLHttpRequest` that made it.
 * Read the result from `xhr.response` and the status from `xhr.status`.
 */
export type AjaxCallback = (xhr: XMLHttpRequest) => void;

/** Settings for {@link Ajax}. Only `url` is required. */
export interface AjaxOptions {
  /** Request URL. A URL that ends in `/` is rejected. */
  url: string;

  /**
   * The type of request. Case does not matter. An unknown method falls back to `GET`.
   *
   * @defaultValue `'GET'`
   */
  method?: AjaxMethod | Lowercase<AjaxMethod>;

  /**
   * Headers to add to the request, with `xhr.setRequestHeader(name, value)`.
   * Giving this replaces the default; it is not merged with it.
   *
   * @defaultValue `{ 'Content-type': 'application/x-www-form-urlencoded' }`
   */
  headers?: Record<string, string>;

  /**
   * Format of `xhr.response`. See
   * [XMLHttpRequest.responseType](https://developer.mozilla.org/en-US/docs/Web/API/XMLHttpRequest/responseType).
   * An empty value falls back to `'text'`.
   *
   * @defaultValue `'text'`
   */
  responseType?: XMLHttpRequestResponseType;

  /**
   * Makes a cross-domain request with credentials: it sets `xhr.withCredentials`,
   * which sends cookies. The server must then answer with
   * `Access-Control-Allow-Credentials: true` and a specific origin, not `*`.
   * A request to a server that allows any origin needs no option at all.
   *
   * @defaultValue `false`
   */
  cors?: boolean;

  /**
   * Data to send, as an object of names and values. It is URL-encoded
   * (see {@link urlParams}).
   *
   * Sent as the body, so it only reaches the server for `POST`, `PUT` and `DELETE`,
   * and as query parameters for `JSONP`. For `GET` it is ignored.
   *
   * @defaultValue `null`
   */
  data?: object | null;

  /**
   * `JSONP` only: the name of the global function the response calls.
   * It is added to the URL as `callback=<name>`.
   */
  jsonpCallback?: string;

  /** Called when the request succeeds (status 200 to 299). Not used for `JSONP`. */
  success?: AjaxCallback;

  /** Called when the request fails (any other status). Not used for `JSONP`. */
  error?: AjaxCallback;
}

/** {@link AjaxOptions} after the defaults are applied and every value is checked. */
interface ResolvedOptions {
  method: string;
  url: string;
  headers: Record<string, string>;
  responseType: XMLHttpRequestResponseType;
  cors: boolean;
  /** The URL-encoded `data`. `null` when `data` was not an object. */
  data: string | null;
  jsonpCallback: string;
  success: AjaxCallback;
  error: AjaxCallback;
}

const DEFAULTS = {
  method: 'GET',
  url: '',
  headers: {
    'Content-type': 'application/x-www-form-urlencoded'
  } as Record<string, string>,
  responseType: 'text' as XMLHttpRequestResponseType,
  cors: false,
  data: null as object | null,
  jsonpCallback: '',
  success: (() => {}) as AjaxCallback,
  error: (() => {}) as AjaxCallback
};

/** Adds a query string to a URL, starting it with `?` or continuing it with `&`. */
function appendQuery(url: string, query: string): string {
  return url + (url.indexOf('?') === -1 ? '?' : '&') + query;
}

/**
 * Makes requests with ease.
 *
 * - Supports `GET`, `POST`, `PUT`, `DELETE` and `JSONP`.
 * - **The request is sent as soon as you create the object.** There is no separate
 *   `init()` or `send()`.
 * - For `JSONP`, set up a global callback function first and pass its name as a string in
 *   `jsonpCallback`. `success` and `error` are not called for `JSONP`.
 * - The page must be served over http(s). It throws when opened from a `file://` URL.
 *
 * @example GET request
 * ```ts
 * new Ajax({
 *   responseType: 'json',
 *   url: 'https://reqres.in/api/users/2',
 *   success: (xhr) => {
 *     console.log(xhr.response.data);
 *   },
 *   error: (xhr) => {
 *     console.log('ERROR', xhr);
 *   }
 * });
 * ```
 *
 * @example POST request
 * ```ts
 * new Ajax({
 *   url: 'https://reqres.in/api/users',
 *   method: 'POST',
 *   responseType: 'json',
 *   data: {
 *     name: 'john smith',
 *     age: 22
 *   },
 *   success: (xhr) => {
 *     console.log(xhr.response);
 *   },
 *   error: (xhr) => {
 *     console.log('ERROR', xhr);
 *   }
 * });
 * ```
 *
 * @example JSONP request
 * ```ts
 * (window as any).callbackFunction = (response: unknown) => {
 *   console.log(response);
 * };
 *
 * new Ajax({
 *   url: 'https://jsfiddle.net/echo/jsonp',
 *   method: 'JSONP',
 *   data: {
 *     name: 'john smith',
 *     age: 22
 *   },
 *   jsonpCallback: 'callbackFunction'
 * });
 * ```
 */
export class Ajax {
  /**
   * The `XMLHttpRequest` that made the request, so a caller can `abort()` it or read it later.
   * `null` for `JSONP`, which does not use one.
   */
  readonly xhr: XMLHttpRequest | null = null;

  private options: ResolvedOptions;

  /**
   * Checks the settings and sends the request.
   *
   * @param settings - The options. `url` is required.
   * @throws If the page is not served over http(s), the URL is missing or ends in `/`,
   * or `cors` is set in a browser that cannot do it.
   */
  constructor(settings: AjaxOptions) {
    this.options = this.resolveOptions(settings);

    if (this.options.method === 'JSONP') {
      this.jsonpRequest();
    } else {
      this.xhr = this.xhrRequest();
    }
  }

  /** Applies the defaults and checks every value. */
  private resolveOptions(settings: AjaxOptions): ResolvedOptions {
    const merged = extend(DEFAULTS, isUndef(settings, true) ? {} : settings);

    if (window.location.host === '') {
      throw new Error('Must be hosted on a server.');
    }

    // A missing url is rejected, as are '' and URLs that end in '/'.
    if (typeof merged.url !== 'string' || !/[^/]+$/.test(merged.url)) {
      throw new Error('Not a valid URL.');
    }

    const method = String(merged.method).toUpperCase();
    const cors = bool(merged.cors);

    return {
      method: /^GET$|^POST$|^JSONP$|^PUT$|^DELETE$/.test(method) ? method : DEFAULTS.method,
      url: merged.url,
      headers: merged.headers,
      responseType: isUndef(merged.responseType, true) ? DEFAULTS.responseType : merged.responseType,
      cors: isBool(cors) ? cors : DEFAULTS.cors,
      // `typeof null` is 'object', so no data gives '' here. A string is dropped.
      data: typeof merged.data === 'object' ? urlParams(merged.data || {}) : null,
      jsonpCallback: merged.jsonpCallback,
      success: merged.success,
      error: merged.error
    };
  }

  /** Makes a JSONP request: loads a `<script>`, because JSONP does not use an `XMLHttpRequest`. */
  private jsonpRequest(): void {
    const script = create('script');
    let url = appendQuery(this.options.url, this.options.data || '');

    url = appendQuery(url, `callback=${this.options.jsonpCallback}`);
    script.src = url;

    document.body.appendChild(script);
  }

  /** Makes the request with an `XMLHttpRequest`, and calls `success` or `error` when it finishes. */
  private xhrRequest(): XMLHttpRequest {
    const options = this.options;
    const xhr = new XMLHttpRequest();

    // Checked before anything is bound or opened, so a failure leaves nothing behind.
    if (options.cors && !('withCredentials' in xhr)) {
      throw new Error('CORS is not supported.');
    }

    const onReadyStateChange = () => {
      // Only run if the request is complete.
      if (xhr.readyState !== 4) {
        return;
      }

      // Without this, `Events` would keep every request for the life of the page.
      removeEvt(xhr, 'readystatechange', onReadyStateChange);

      if (xhr.status >= 200 && xhr.status < 300) {
        options.success(xhr);
      } else {
        options.error(xhr);
      }
    };

    evt(xhr, 'readystatechange', onReadyStateChange);

    if (options.cors) {
      xhr.withCredentials = true;
    }

    xhr.open(options.method, options.url);
    xhr.responseType = options.responseType;

    for (const header in options.headers) {
      if (Object.prototype.hasOwnProperty.call(options.headers, header)) {
        xhr.setRequestHeader(header, options.headers[header]);
      }
    }

    xhr.send(options.data);

    return xhr;
  }
}
