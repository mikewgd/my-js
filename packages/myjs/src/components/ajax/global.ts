// Entry for the classic <script> build (dist/global/ajax.js): exposes ML.Ajax.
import { installGlobals } from '../../global/install';
import { Ajax } from './ajax';

installGlobals({ Ajax: Ajax });
