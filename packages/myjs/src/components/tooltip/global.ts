// Entry for the classic <script> build (dist/global/tooltip.js): exposes ML.Tooltip.
// Every component has a tiny global.ts like this one. The build discovers them,
// so adding a component never means editing the build.
import { installGlobals } from '../../global/install';
import { Tooltip } from './tooltip';

installGlobals({ Tooltip: Tooltip });
