import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Ajax, Events } from '../../src';
import type { AjaxOptions } from '../../src';

// jsdom would make real network requests, so every test runs against this fake.
// It records what the code does to the XHR and lets a test finish the request.
class FakeXHR extends EventTarget {
  static instances: FakeXHR[] = [];

  readyState = 0;
  status = 0;
  responseType = '';
  withCredentials = false;
  opened: { method: string; url: string } | null = null;
  headers: Record<string, string> = {};
  sendCalls: unknown[] = [];
  order: string[] = [];

  constructor() {
    super();
    FakeXHR.instances.push(this);
  }

  open(method: string, url: string): void {
    this.order.push('open');
    this.opened = { method, url };
  }

  setRequestHeader(name: string, value: string): void {
    this.headers[name] = value;
  }

  send(body: unknown): void {
    this.order.push('send');
    this.sendCalls.push(body);
  }

  /** Finishes the request, the way the browser does. */
  respond(status: number): void {
    this.readyState = 4;
    this.status = status;
    this.dispatchEvent(new Event('readystatechange'));
  }
}

/** An XHR without `withCredentials`, like a browser that cannot do CORS. */
class NoCorsXHR extends FakeXHR {
  constructor() {
    super();
    delete (this as unknown as Record<string, unknown>).withCredentials;
  }
}

const request = () => FakeXHR.instances[FakeXHR.instances.length - 1];
const send = (params: Partial<AjaxOptions> = {}) => new Ajax({ url: 'http://localhost/api', ...params });

beforeEach(() => {
  FakeXHR.instances = [];
  vi.stubGlobal('XMLHttpRequest', FakeXHR);
});

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.innerHTML = '';
  Events.length = 0;
});

describe('sending', () => {
  it('sends the request as soon as it is created', () => {
    send();

    expect(FakeXHR.instances).toHaveLength(1);
    expect(request().opened).toEqual({ method: 'GET', url: 'http://localhost/api' });
    expect(request().sendCalls).toHaveLength(1);
  });

  it('sets the response type after open(), as IE requires', () => {
    send({ responseType: 'json' });

    expect(request().order).toEqual(['open', 'send']);
    expect(request().responseType).toBe('json');
  });

  it('exposes the XHR it used', () => {
    const ajax = send();

    expect(ajax.xhr).toBe(request());
  });

  it('uses the defaults', () => {
    send();

    expect(request().opened?.method).toBe('GET');
    expect(request().responseType).toBe('text');
    expect(request().withCredentials).toBe(false);
    expect(request().headers).toEqual({ 'Content-type': 'application/x-www-form-urlencoded' });
  });
});

describe('method', () => {
  it.each(['GET', 'POST', 'PUT', 'DELETE'] as const)('accepts %s', (method) => {
    send({ method });

    expect(request().opened?.method).toBe(method);
  });

  it('ignores case', () => {
    send({ method: 'post' });

    expect(request().opened?.method).toBe('POST');
  });

  it('falls back to GET for an unknown method', () => {
    send({ method: 'PATCH' as AjaxOptions['method'] });

    expect(request().opened?.method).toBe('GET');
  });
});

describe('url and environment', () => {
  it('throws when the url is missing', () => {
    expect(() => new Ajax({} as AjaxOptions)).toThrow('Not a valid URL.');
    expect(() => new Ajax(undefined as unknown as AjaxOptions)).toThrow('Not a valid URL.');
    expect(() => new Ajax({ url: null } as unknown as AjaxOptions)).toThrow('Not a valid URL.');
    expect(FakeXHR.instances).toHaveLength(0);
  });

  it('throws for an empty url, or one that is only spaces, or not a string', () => {
    expect(() => send({ url: '' })).toThrow('Not a valid URL.');
    expect(() => send({ url: '   ' })).toThrow('Not a valid URL.');
    expect(() => send({ url: 42 as unknown as string })).toThrow('Not a valid URL.');
    expect(FakeXHR.instances).toHaveLength(0);
  });

  // The check used to want a last path segment, so these were rejected.
  it('accepts a url that ends in a slash, and the root', () => {
    send({ url: 'http://localhost/api/users/' });
    expect(request().opened?.url).toBe('http://localhost/api/users/');

    send({ url: '/' });
    expect(request().opened?.url).toBe('/');

    send({ url: 'http://localhost/api/?page=2' });
    expect(request().opened?.url).toBe('http://localhost/api/?page=2');
  });

  it('throws when the settings are not an object', () => {
    expect(() => new Ajax('http://localhost/api' as unknown as AjaxOptions)).toThrow('Parameters must be objects.');
  });

  it('throws when the page is not served over http (file://)', () => {
    vi.stubGlobal('location', { host: '' });

    expect(() => send()).toThrow('Must be hosted on a server.');
    expect(FakeXHR.instances).toHaveLength(0);
  });
});

describe('data', () => {
  it('sends an object URL-encoded as the body', () => {
    send({ method: 'POST', data: { name: 'john smith', age: 22 } });

    expect(request().sendCalls).toEqual(['name=john%20smith&age=22']);
  });

  it('sends PUT and DELETE bodies too', () => {
    send({ method: 'PUT', data: { a: 1 } });
    expect(request().sendCalls).toEqual(['a=1']);

    send({ method: 'DELETE', data: { b: 2 } });
    expect(request().sendCalls).toEqual(['b=2']);
  });

  it('sends an empty string when there is no data', () => {
    send({ method: 'POST' });

    expect(request().sendCalls).toEqual(['']);
  });

  it('sends a query string as it is, as the body', () => {
    send({ method: 'POST', data: 'a=1&b=two' });

    expect(request().sendCalls).toEqual(['a=1&b=two']);
  });

  it('ignores data that is neither an object nor a string', () => {
    send({ method: 'POST', data: 5 as unknown as object });

    expect(request().sendCalls).toEqual([null]);
  });

  // A GET has no body: the data went nowhere. It is in the URL now.
  it('adds the data of a GET to the url, URL-encoded', () => {
    send({ data: { q: 'cats and dogs', page: 2 } });

    expect(request().opened?.url).toBe('http://localhost/api?q=cats%20and%20dogs&page=2');
    expect(request().sendCalls).toEqual([null]);
  });

  it('continues a query string the url already has, and takes a query string as data', () => {
    send({ url: 'http://localhost/api?x=1', data: { a: 2 } });
    expect(request().opened?.url).toBe('http://localhost/api?x=1&a=2');

    send({ data: 'a=1&b=2' });
    expect(request().opened?.url).toBe('http://localhost/api?a=1&b=2');
  });

  it('adds nothing to the url of a GET with no data, or with empty data', () => {
    send();
    expect(request().opened?.url).toBe('http://localhost/api');

    send({ data: {} });
    expect(request().opened?.url).toBe('http://localhost/api');

    send({ data: '' });
    expect(request().opened?.url).toBe('http://localhost/api');
  });

  it('does not put the data of POST, PUT or DELETE in the url', () => {
    (['POST', 'PUT', 'DELETE'] as const).forEach((method) => {
      send({ method, data: { a: 1 } });

      expect(request().opened?.url).toBe('http://localhost/api');
    });
  });
});

describe('headers', () => {
  it('sets each header', () => {
    send({ headers: { Accept: 'application/json', 'X-Test': '1' } });

    expect(request().headers).toMatchObject({ Accept: 'application/json', 'X-Test': '1' });
  });

  // The merge was shallow, so giving any header removed the default one.
  it('adds the headers to the default Content-type', () => {
    send({ headers: { Accept: 'application/json' } });

    expect(request().headers).toEqual({
      Accept: 'application/json',
      'Content-type': 'application/x-www-form-urlencoded'
    });
  });

  it('lets a header replace the default of the same name, whatever the case', () => {
    send({ headers: { 'content-type': 'application/json' } });
    expect(request().headers).toEqual({ 'content-type': 'application/json' });

    send({ headers: { 'CONTENT-TYPE': 'text/plain', Accept: 'x' } });
    expect(request().headers).toEqual({ 'CONTENT-TYPE': 'text/plain', Accept: 'x' });

    send({ headers: { 'Content-type': 'text/plain' } });
    expect(request().headers).toEqual({ 'Content-type': 'text/plain' });
  });

  it('uses the default when the headers are not an object, and does not change the default for the next request', () => {
    send({ headers: null as unknown as Record<string, string> });
    expect(request().headers).toEqual({ 'Content-type': 'application/x-www-form-urlencoded' });

    send({ headers: 'Accept' as unknown as Record<string, string> });
    expect(request().headers).toEqual({ 'Content-type': 'application/x-www-form-urlencoded' });

    send({ headers: { 'X-One': '1' } });
    send();
    expect(request().headers).toEqual({ 'Content-type': 'application/x-www-form-urlencoded' });
  });
});

describe('responseType', () => {
  it('falls back to text when it is empty', () => {
    send({ responseType: '' });

    expect(request().responseType).toBe('text');
  });
});

describe('cors', () => {
  it('sets withCredentials', () => {
    send({ cors: true });

    expect(request().withCredentials).toBe(true);
  });

  it('reads "true" and "false" as booleans, as for data-* options', () => {
    send({ cors: 'true' as unknown as boolean });
    expect(request().withCredentials).toBe(true);

    send({ cors: 'false' as unknown as boolean });
    expect(request().withCredentials).toBe(false);
  });

  it('falls back to false for any other value', () => {
    send({ cors: 'yes' as unknown as boolean });

    expect(request().withCredentials).toBe(false);
  });

  it('throws, before sending anything, when the browser cannot do it', () => {
    vi.stubGlobal('XMLHttpRequest', NoCorsXHR);

    expect(() => send({ cors: true })).toThrow('CORS is not supported.');
    expect(request().opened).toBeNull();
    expect(Events).toHaveLength(0);
  });

  it('does not need withCredentials when cors is off', () => {
    vi.stubGlobal('XMLHttpRequest', NoCorsXHR);

    expect(() => send()).not.toThrow();
  });
});

describe('callbacks', () => {
  it('calls success with the xhr, and only the xhr, for a 2xx status', () => {
    const success = vi.fn();
    const error = vi.fn();
    send({ success, error });

    request().respond(200);

    expect(success).toHaveBeenCalledTimes(1);
    expect(success.mock.calls[0]).toEqual([request()]);
    expect(error).not.toHaveBeenCalled();
  });

  it.each([200, 201, 204, 299])('treats %i as success', (status) => {
    const success = vi.fn();
    send({ success });

    request().respond(status);

    expect(success).toHaveBeenCalledTimes(1);
  });

  it.each([0, 199, 300, 404, 500])('treats %i as an error', (status) => {
    const success = vi.fn();
    const error = vi.fn();
    send({ success, error });

    request().respond(status);

    expect(error).toHaveBeenCalledTimes(1);
    expect(error.mock.calls[0]).toEqual([request()]);
    expect(success).not.toHaveBeenCalled();
  });

  it('waits until the request is complete', () => {
    const success = vi.fn();
    send({ success });

    request().readyState = 3;
    request().dispatchEvent(new Event('readystatechange'));

    expect(success).not.toHaveBeenCalled();
  });

  it('works without callbacks', () => {
    send();

    expect(() => request().respond(200)).not.toThrow();
  });

  it('calls the callback once, however often the event fires', () => {
    const success = vi.fn();
    send({ success });

    request().respond(200);
    request().respond(200);

    expect(success).toHaveBeenCalledTimes(1);
  });
});

describe('listener cleanup', () => {
  // The original never removed its listener, so Events kept every request.
  it('removes its listener from Events when the request completes', () => {
    send();
    expect(Events).toHaveLength(1);

    request().respond(200);

    expect(Events).toHaveLength(0);
  });

  it('also does when the callback throws', () => {
    // An exception in a listener does not reach dispatchEvent(); the page sees it as an
    // uncaught error. Catch it here the way window.onerror would.
    const uncaught = vi.fn((e: ErrorEvent) => {
      e.preventDefault();
      e.stopImmediatePropagation();
    });
    window.addEventListener('error', uncaught, true);

    send({
      success: () => {
        throw new Error('boom');
      }
    });
    request().respond(200);

    window.removeEventListener('error', uncaught, true);

    expect(uncaught).toHaveBeenCalledTimes(1);
    expect(uncaught.mock.calls[0][0].message).toContain('boom');
    expect(Events).toHaveLength(0);
  });
});

describe('JSONP', () => {
  const scripts = () => Array.from(document.querySelectorAll('script'));

  it('adds a script to the page and does not use an XHR', () => {
    const ajax = send({ method: 'JSONP', jsonpCallback: 'cb' });

    expect(FakeXHR.instances).toHaveLength(0);
    expect(ajax.xhr).toBeNull();
    expect(scripts()).toHaveLength(1);
  });

  it('puts the data and the callback name in the url', () => {
    send({ method: 'JSONP', jsonpCallback: 'cb', data: { name: 'john smith', age: 22 } });

    expect(scripts()[0].getAttribute('src')).toBe('http://localhost/api?name=john%20smith&age=22&callback=cb');
  });

  it('continues a url that already has a query string', () => {
    send({ method: 'JSONP', url: 'http://localhost/api?x=1', jsonpCallback: 'cb', data: { a: 2 } });

    expect(scripts()[0].getAttribute('src')).toBe('http://localhost/api?x=1&a=2&callback=cb');
  });

  // Original behavior: the separator is added even when there is no data.
  it('leaves a stray & in front of callback when there is no data (original behavior)', () => {
    send({ method: 'JSONP', jsonpCallback: 'cb' });

    expect(scripts()[0].getAttribute('src')).toBe('http://localhost/api?&callback=cb');
  });

  it('ignores case, like every other method', () => {
    send({ method: 'jsonp', jsonpCallback: 'cb' });

    expect(scripts()).toHaveLength(1);
  });
});
