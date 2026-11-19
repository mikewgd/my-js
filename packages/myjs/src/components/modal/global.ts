// Entry for the classic <script> build (dist/global/modal.js): exposes ML.Modal.
// Every component has a tiny global.ts like this one. The build discovers them,
// so adding a component never means editing the build.
import { installGlobals } from '../../global/install';
import { Modal } from './modal';

installGlobals({ Modal: Modal });
