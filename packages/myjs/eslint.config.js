import { defineConfig, globalIgnores } from 'eslint/config';
import tseslint from 'typescript-eslint';
import compat from 'eslint-plugin-compat';
import jsdoc from 'eslint-plugin-jsdoc';

// How IE10 safety is enforced, and where each layer stops. Every gap listed here was checked
// with probe snippets, so do not assume a layer catches something it is not listed as catching.
//
//   1. tsconfig `lib`              Catches NOTHING of this. TypeScript 6.0.3's lib.dom.d.ts
//                                  includes the whole ES2015 lib, so Object.assign, Array.from,
//                                  Promise, Number.isNaN... all type-check (they only fail once
//                                  "DOM" is removed from `lib`).
//   2. eslint-plugin-compat        Web globals and ES built-ins missing from `browserslist`:
//                                  Promise, Map, Object.assign, Array.from, and methods on
//                                  literals ([].includes()). It MISSES anything called directly
//                                  in an `if (...)` condition, methods on variables
//                                  (list.includes(x): it has no types) and DOM methods (el.closest()).
//   3. rules below                 The rest, by name: ES2015+ statics and methods, and the DOM
//                                  methods IE10 lacks that we know about. Add to the list when you
//                                  find more.
//   4. es-check (npm run check:es5) the OUTPUT contains no syntax newer than ES5.
//
// Spread is banned where it compiles to `concat`. Babel is told to treat every iterable as an
// array (see scripts/build.mjs), so `[...nodeList]` becomes `[].concat(nodeList)` and silently
// gives `[nodeList]`, in every browser (also `f(0, ...nodeList)` and `new C(0, ...nodeList)`).
// A lone `f(...args)` becomes `apply` and is fine, as are object spread, rest parameters, array
// rest patterns and for...of. Use nodeArr(x) or a.concat(b) instead.
//
// None of these run code in IE10: the unit tests and the smoke test run in jsdom, which is not IE, so they prove logic
// and wiring, not compatibility. IE10 is designed for and statically checked, not tested.
//
// The conventions of the code are enforced here too, where a rule can say them (see the last block). The ones a
// rule cannot judge are in CLAUDE.md.

// ES2015+ statics, by name. eslint-plugin-compat knows most of these but skips them inside `if (...)`.
const ES2015_STATICS = {
  Number: ['isNaN', 'isFinite', 'isInteger', 'isSafeInteger', 'parseFloat', 'parseInt'],
  Object: [
    'assign',
    'entries',
    'values',
    'is',
    'fromEntries',
    'setPrototypeOf',
    'getOwnPropertySymbols',
    'getOwnPropertyDescriptors'
  ],
  Array: ['from', 'of'],
  Math: [
    'trunc',
    'sign',
    'log10',
    'log2',
    'log1p',
    'expm1',
    'cbrt',
    'hypot',
    'fround',
    'clz32',
    'imul',
    'sinh',
    'cosh',
    'tanh',
    'asinh',
    'acosh',
    'atanh'
  ],
  String: ['fromCodePoint', 'raw']
};

// ES2015+ methods, by name only: without types a rule cannot know the receiver is an array or a
// string, so any `.find(` is flagged. Not listed on purpose: `normalize`, `fill` and `repeat`,
// which are also names IE10 does have (Node.normalize(), canvas fill(), KeyboardEvent.repeat).
const ES2015_METHODS = [
  'includes',
  'startsWith',
  'endsWith',
  'padStart',
  'padEnd',
  'find',
  'findIndex',
  'findLast',
  'findLastIndex',
  'copyWithin',
  'flat',
  'flatMap',
  'codePointAt',
  'trimStart',
  'trimEnd',
  'matchAll',
  'replaceAll',
  'at'
];

const es2015Properties = [
  ...Object.entries(ES2015_STATICS).flatMap(([object, properties]) =>
    properties.map((property) => ({
      object,
      property,
      message: `${object}.${property}() is ES2015+ and does not exist in IE10.`
    }))
  ),
  ...ES2015_METHODS.map((property) => ({
    property,
    message: `.${property}() is ES2015+ and does not exist in IE10. Use an ES5 equivalent (indexOf, a loop, ...).`
  }))
];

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
          message: '#private fields compile to WeakMap, which IE10 does not have. Use the TypeScript `private` keyword.'
        },
        {
          selector: 'CallExpression[callee.property.name="toggle"][arguments.length>1]',
          message: 'classList.toggle(name, force): IE10/11 ignore the second argument. Use addClass/removeClass.'
        },
        {
          selector: 'NewExpression[callee.name="Event"]',
          message: 'new Event() does not exist in IE10. Use document.createEvent("Event") and initEvent().'
        },
        {
          selector: 'CallExpression[callee.property.name="remove"][arguments.length=0]',
          message: 'Element.remove() does not exist in IE10. Use element.parentNode.removeChild(element).'
        },
        {
          selector:
            ':matches(ArrayExpression, :matches(CallExpression, NewExpression)[arguments.length>1]) > SpreadElement',
          message:
            'This spread compiles to [].concat(x), which is only right for a real array: [...nodeList] gives [nodeList]. Use nodeArr(x) or a.concat(b). (A lone f(...args) is fine.)'
        }
      ],
      'no-restricted-globals': [
        'error',
        // Found by accident: it passed typecheck and eslint-plugin-compat, and would throw in IE10.
        { name: 'globalThis', message: 'globalThis is ES2020 and does not exist in IE10. Use window.' }
      ],
      'no-restricted-properties': [
        'error',
        { property: 'closest', message: 'Element.closest() does not exist in IE10. Walk up parentNode instead.' },
        { property: 'matches', message: 'Element.matches() is only msMatchesSelector in IE10.' },
        { property: 'dataset', message: 'element.dataset does not exist in IE10. Use data() from core.' },
        { property: 'append', message: 'ParentNode.append() does not exist in IE10. Use appendChild().' },
        { property: 'prepend', message: 'ParentNode.prepend() does not exist in IE10. Use insertBefore().' },
        { property: 'replaceWith', message: 'ChildNode.replaceWith() does not exist in IE10. Use replaceChild().' },
        ...es2015Properties
      ]
    }
  },

  {
    // Conventions of the source. A rule here is the documentation of the convention: the comment says what it protects.
    files: ['src/**/*.ts'],
    plugins: { jsdoc },
    rules: {
      // The options a class is given are called `settings` (a constructor) or `options` (one call). `params` is
      // what the old code called them, and the two mixed.
      'id-denylist': ['error', 'params'],

      // A class reads from the top: its fields, the constructor, the public methods, then the private ones. (An
      // arrow-function property, such as an event handler, counts as a method.)
      '@typescript-eslint/member-ordering': 'error',

      // Every function and method has a comment that says what it is for, private or not: a public one is the
      // API reference, a private one is for whoever reads the code. A line is enough. The constructor is
      // documented by its class.
      'jsdoc/require-jsdoc': [
        'error',
        {
          publicOnly: false,
          checkConstructors: false,
          checkGetters: true,
          require: { FunctionDeclaration: true, MethodDefinition: true, ClassDeclaration: true },
          contexts: ['PropertyDefinition[value.type="ArrowFunctionExpression"]']
        }
      ]
    }
  }
]);
