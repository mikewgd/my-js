// Entry for the classic <script> build (dist/global/animate.js): exposes ML.Animate.
import { installGlobals } from '../../global/install';
import { Animate } from './animate';

installGlobals({ Animate: Animate });
