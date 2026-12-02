// A small client for the Chrome DevTools Protocol, so a real browser can be driven with no dependency.
// It starts the Chrome that is already installed (see findChrome), in headless mode.
//
// jsdom has no layout, so it cannot test anything that measures: positions, overflow, scrolling. A real
// browser can. Node 22 has WebSocket built in, which is all the protocol needs.

import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const CANDIDATES = [
  process.env.CHROME_PATH,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/google-chrome-stable',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
];

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** The path of an installed Chrome (or Chromium), or `null`. Set CHROME_PATH to use another one. */
export function findChrome() {
  return CANDIDATES.find((path) => path && existsSync(path)) || null;
}

function freePort() {
  return new Promise((resolve, reject) => {
    const server = createServer();

    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();

      server.close(() => resolve(port));
    });
  });
}

/**
 * Starts Chrome and connects to it.
 *
 * @param {string} chromePath
 * @param {{ width: number, height: number }} size The size of the window.
 */
export async function launch(chromePath, size) {
  const port = await freePort();
  const profile = mkdtempSync(join(tmpdir(), 'myjs-chrome-'));
  const chrome = spawn(
    chromePath,
    [
      '--headless=new',
      '--disable-gpu',
      '--no-first-run',
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${profile}`,
      'about:blank'
    ],
    { stdio: 'ignore' }
  );

  try {
    let page = null;

    for (let i = 0; i < 60 && !page; i++) {
      try {
        const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json();

        page = targets.find((target) => target.type === 'page') || null;
      } catch {
        // Chrome is not listening yet.
      }

      if (!page) {
        await sleep(250);
      }
    }

    if (!page) {
      throw new Error('Chrome did not start');
    }

    const socket = new WebSocket(page.webSocketDebuggerUrl);

    await new Promise((resolve, reject) => {
      socket.addEventListener('open', resolve);
      socket.addEventListener('error', reject);
    });

    let nextId = 0;
    const pending = new Map();
    const events = [];

    socket.addEventListener('message', (message) => {
      const data = JSON.parse(message.data);

      if (data.id && pending.has(data.id)) {
        pending.get(data.id)(data);
        pending.delete(data.id);
      } else {
        events.push(data);
      }
    });

    // A command that Chrome never answers fails after 30 s, instead of leaving the test run stuck for ever.
    const send = (method, params = {}) =>
      new Promise((resolve, reject) => {
        const id = ++nextId;
        const timer = setTimeout(() => {
          pending.delete(id);
          reject(new Error(`Chrome did not answer ${method} in 30 s`));
        }, 30000);

        pending.set(id, (data) => {
          clearTimeout(timer);
          resolve(data);
        });
        socket.send(JSON.stringify({ id, method, params }));
      });

    await send('Page.enable');
    await send('Runtime.enable');

    const browser = {
      /** Sets the size of the window, and how many device pixels there are to a pixel (2 is a retina screen). */
      resize: (width, height, scale = 1) =>
        send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile: false }),

      /** Opens a URL, and waits for the page to load. */
      async navigate(url) {
        events.length = 0;
        await send('Page.navigate', { url });

        for (let i = 0; i < 100 && !events.some((event) => event.method === 'Page.loadEventFired'); i++) {
          await sleep(100);
        }

        await sleep(100);
      },

      /** Runs an expression in the page, and returns its value. */
      async evaluate(expression) {
        const response = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });

        if (response.result.exceptionDetails) {
          const details = response.result.exceptionDetails;

          throw new Error(details.exception ? details.exception.description : details.text);
        }

        return response.result.result.value;
      },

      /**
       * Like evaluate(), but gives up on a page that does not answer: it stops the script, and returns
       * `{ hung: true }`. That is how an infinite loop shows up as a failed test, not a stuck one.
       */
      async guarded(expression, ms = 3000) {
        const request = send('Runtime.evaluate', { expression, returnByValue: true });
        const first = await Promise.race([request, sleep(ms).then(() => 'timeout')]);

        if (first === 'timeout') {
          await send('Runtime.terminateExecution');
          await request;

          return { hung: true };
        }

        const details = first.result.exceptionDetails;

        return { hung: false, value: first.result.result.value, error: details ? details.exception.description : null };
      },

      /** Moves the real mouse pointer, so the browser does its own hit-testing. */
      mouseMove: (x, y) => send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y }),

      /** Clicks with the real mouse: the browser finds the element under the pointer, as it does for a person. */
      async mouseClick(x, y) {
        await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
        await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
        await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
      },

      /** A PNG of the page (or of a part of it, `{ x, y, width, height }` on the page), as a Buffer. For looking at it. */
      async screenshot(clip) {
        const response = await send('Page.captureScreenshot', {
          format: 'png',
          captureBeyondViewport: true,
          ...(clip ? { clip: { ...clip, scale: 1 } } : {})
        });

        return Buffer.from(response.result.data, 'base64');
      },

      /** The uncaught exceptions of the page since the last navigation. */
      exceptions: () =>
        events
          .filter((event) => event.method === 'Runtime.exceptionThrown')
          .map((event) => event.params.exceptionDetails.exception?.description || event.params.exceptionDetails.text),

      async close() {
        socket.close();
        chrome.kill();
        await sleep(200);
        rmSync(profile, { recursive: true, force: true });
      }
    };

    await browser.resize(size.width, size.height);

    return browser;
  } catch (error) {
    chrome.kill();
    rmSync(profile, { recursive: true, force: true });
    throw error;
  }
}
