// Makes the built library available to the docs pages as plain files, the same
// way a visitor's site would load them:
//
//   /myjs/js/<name>.js    <- packages/myjs/dist/global/
//   /myjs/css/<name>.css  <- packages/myjs/dist/css/
//
// dev:   a middleware serves them straight from dist, so `npm run dev` at the
//        repo root (which rebuilds the library on change) shows edits on reload.
// build: they are copied into the site output.
//
// A production build needs the library built first (`npm run build:lib`) and fails
// fast without it. In dev a missing dist/ only warns: `npm run dev` builds the
// library at the same time, and files are served as soon as they exist.

import { cpSync, createReadStream, existsSync, statSync } from 'node:fs';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const dist = fileURLToPath(new URL('../../../packages/myjs/dist/', import.meta.url));

// URL prefix -> folder inside dist
const MOUNTS = { '/myjs/js/': 'global', '/myjs/css/': 'css' };

const TYPES = {
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.map': 'application/json; charset=utf-8'
};

export function myjsAssets() {
  return {
    name: 'myjs-assets',
    hooks: {
      'astro:config:setup': ({ command, logger }) => {
        if (existsSync(join(dist, 'manifest.json'))) return;

        if (command === 'build') {
          throw new Error('packages/myjs/dist is missing. Run `npm run build:lib` from the repo root first.');
        }

        logger.warn(
          'packages/myjs/dist is not built yet; demos will 404 until it is (`npm run dev` at the repo root builds it).'
        );
      },

      'astro:server:setup': ({ server }) => {
        server.middlewares.use((req, res, next) => {
          const url = (req.url || '').split('?')[0];

          for (const [prefix, folder] of Object.entries(MOUNTS)) {
            if (!url.startsWith(prefix)) continue;

            const base = join(dist, folder) + sep;
            const file = normalize(join(base, url.slice(prefix.length)));

            // Stay inside dist/<folder>; no `..` escapes.
            if (file.startsWith(base) && existsSync(file) && statSync(file).isFile()) {
              res.setHeader('Content-Type', TYPES[extname(file)] || 'application/octet-stream');
              res.setHeader('Cache-Control', 'no-cache');
              createReadStream(file).pipe(res);
              return;
            }
          }

          next();
        });
      },

      'astro:build:done': ({ dir }) => {
        const out = fileURLToPath(dir);
        cpSync(join(dist, 'global'), join(out, 'myjs', 'js'), { recursive: true });
        cpSync(join(dist, 'css'), join(out, 'myjs', 'css'), { recursive: true });
      }
    }
  };
}
