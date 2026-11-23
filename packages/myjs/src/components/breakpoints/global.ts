// Entry for the classic <script> build (dist/global/breakpoints.js): exposes ML.Breakpoints.
//
// Unlike the other components this one also starts itself, as the original did, so a page
// that only listens for `switch` events needs no setup. (Load-time work belongs here, never
// in breakpoints.ts, so importing the module stays free of side effects.)
import { installGlobals } from '../../global/install';
import { Breakpoints } from './breakpoints';

installGlobals({ Breakpoints: Breakpoints });

new Breakpoints().init();
