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
      social: [{ icon: 'github', label: 'GitHub', href: 'https://github.com/mikewgd/my-js-clean' }],
      customCss: ['./src/styles/demo.css'],

      // The live demos run the real built library, so every page loads it. The
      // script is deliberately not deferred: demo scripts run inline right after
      // their markup and need `ML` to exist already.
      //
      // The library's CSS is NOT loaded here. Its class names are generic (`.dropdown`), and Starlight
      // uses some of them itself: the all-in-one `myjs.css` made Starlight's mobile table of contents
      // (a `<div class="dropdown">`) 94px wide on every page. A page that needs component CSS loads
      // only that file, with a `head` entry in its frontmatter (see components/modal.mdx).
      head: [
        // `ml.js` converts every <select> on the page, which is what Dropdown does, and that would
        // replace Starlight's own theme picker on every page. This gives each <select> outside a demo
        // the class `system`, the library's opt-out. It has to come first: DOMContentLoaded listeners
        // run in the order they were added, and `ml.js` adds its own when it loads.
        {
          tag: 'script',
          content:
            "document.addEventListener('DOMContentLoaded', function () {" +
            " var selects = document.querySelectorAll('select');" +
            ' for (var i = 0; i < selects.length; i++) {' +
            " if (!selects[i].closest('.demo-stage')) { selects[i].classList.add('system'); }" +
            ' }' +
            '});'
        },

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
        {
          label: 'Guides',
          items: [
            { label: 'Getting started', slug: 'guides/getting-started' },
            { label: 'Helpers', slug: 'guides/helpers' },
            { label: 'Ideas', slug: 'guides/ideas' }
          ]
        },
        // One page per component: add src/content/docs/components/<name>.mdx. A component has markup or CSS.
        { label: 'Components', items: [{ autogenerate: { directory: 'components' } }] },
        // One page per utility: add src/content/docs/utilities/<name>.mdx. A utility is behavior only.
        { label: 'Utilities', items: [{ autogenerate: { directory: 'utilities' } }] },
        typeDocSidebarGroup
      ]
    })
  ]
});
