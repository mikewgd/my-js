// Entry for the classic <script> build (dist/global/dropdown.js): exposes ML.Dropdown.
//
// Like the original, this converts the page by itself, and `ML.Dropdown` is a function: calling it
// converts the <select>s that were added since. (Load-time work belongs here, never in dropdown.ts,
// so importing the module stays free of side effects. The class is the module build's export.)
import { installGlobals } from '../../global/install';
import { Dropdown } from './dropdown';

const dropdown = new Dropdown();

installGlobals({
  Dropdown: function () {
    dropdown.init();
  }
});

dropdown.init();
