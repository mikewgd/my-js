// Entry for the classic <script> build (dist/global/carousel.js): exposes ML.Carousel.
// Every component has a tiny global.ts like this one. The build discovers them,
// so adding a component never means editing the build.
import { installGlobals } from '../../global/install';
import { Carousel } from './carousel';

installGlobals({ Carousel: Carousel });
