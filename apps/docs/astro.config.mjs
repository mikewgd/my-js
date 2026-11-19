// @ts-check
import { defineConfig } from 'astro/config';
import starlight from '@astrojs/starlight';
import starlightTypeDoc, { typeDocSidebarGroup } from 'starlight-typedoc';
import { myjsAssets } from './integrations/myjs-assets.mjs';

// https://astro.build/config
export default defineConfig({
  site: 'https://myjs.mikewgd.com',
  integrations: [
    // Serves/copies the built library (packages/myjs/dist) at /myjs/js and /myjs/css.
    myjsAssets(),

    starlight({
      title: 'myjs',
      description: 'Dependency-free UI components written in TypeScript, compiled to ES5 (IE10+).',
      social: [{ icon: 'github', label: 'GitHub', href: 'https://github.com/mikewgd/my-js' }],
      customCss: ['./src/styles/demo.css'],

      // The live demos run the real built library, so every page loads it. The
      // script is deliberately not deferred: demo scripts run inline right after
      // their markup and need `ML` to exist already.
      head: [
        { tag: 'link', attrs: { rel: 'stylesheet', href: '/myjs/css/myjs.css' } },
        { tag: 'script', attrs: { src: '/myjs/js/ml.js' } }
      ],

      plugins: [
        // API reference generated from the TSDoc comments in the library source.
        starlightTypeDoc({
          entryPoints: ['../../packages/myjs/src/index.ts'],
          tsconfig: '../../packages/myjs/tsconfig.json',
          output: 'api',
          sidebar: { label: 'API reference', collapsed: true }
        })
      ],

      sidebar: [
        { label: 'Guides', items: [{ label: 'Getting started', slug: 'guides/getting-started' }] },
        // One page per component: add src/content/docs/components/<name>.mdx.
        { label: 'Components', items: [{ autogenerate: { directory: 'components' } }] },
        typeDocSidebarGroup
      ]
    })
  ]
});
