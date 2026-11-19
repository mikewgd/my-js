import { defineConfig, globalIgnores } from 'eslint/config';
import tseslint from 'typescript-eslint';
import compat from 'eslint-plugin-compat';

// How IE10 safety is enforced, and where each layer stops:
//
//   1. tsconfig `lib: ES5 + DOM`   JS built-ins newer than ES5 (Object.assign,
//                                  Array.from, ...) are compile errors.
//   2. eslint-plugin-compat        Web APIs missing from `browserslist`, but only
//                                  GLOBALS: Promise, fetch, Map, ... It does NOT see
//                                  methods on DOM objects (el.closest(), ...).
//   3. rules below                 The DOM methods/properties IE10 lacks that
//                                  we know about. Add to the list when you find more.
//   4. es-check (npm run check:es5) the OUTPUT contains no syntax newer than ES5.
//
// None of these run code in IE10. See "Testing in IE10" in MIGRATION.md.
export default defineConfig([
  globalIgnores(['dist/**', 'coverage/**']),

  tseslint.configs.recommended,

  {
    files: ['src/**/*.ts'],
    ...compat.configs['flat/recommended']
  },

  {
    files: ['src/**/*.ts'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: 'PrivateIdentifier',
          message:
            '#private fields compile to WeakMap, which IE10 does not have. Use the TypeScript `private` keyword.'
        },
        {
          selector: 'CallExpression[callee.property.name="toggle"][arguments.length>1]',
          message: 'classList.toggle(name, force): IE10/11 ignore the second argument. Use addClass/removeClass.'
        }
      ],
      'no-restricted-properties': [
        'error',
        { property: 'closest', message: 'Element.closest() does not exist in IE10. Walk up parentNode instead.' },
        { property: 'matches', message: 'Element.matches() is only msMatchesSelector in IE10.' },
        { property: 'dataset', message: 'element.dataset does not exist in IE10. Use data() from core.' },
        { property: 'append', message: 'ParentNode.append() does not exist in IE10. Use appendChild().' },
        { property: 'prepend', message: 'ParentNode.prepend() does not exist in IE10. Use insertBefore().' },
        { property: 'replaceWith', message: 'ChildNode.replaceWith() does not exist in IE10. Use replaceChild().' }
      ]
    }
  }
]);
