// Maps the old `ML.*` / `ML.El.*` names onto the new core functions, so pages
// written for the old build keep working with the new global bundles.
//
// When you port a helper from legacy/_source/js/globals.js into src/core/,
// add it here too. `npm run status` lists what is still missing, and
// test/global/compat.test.ts fails if a core helper is not wired up here.
import * as core from '../core';

export interface MLGlobal {
  El?: Record<string, unknown>;
  [name: string]: unknown;
}

export function installCompat(ML: MLGlobal): void {
  // ML.*  (old name -> core function)
  ML.isUndef = core.isUndef;
  ML.isString = core.isString;
  ML.nodeArr = core.nodeArr;
  ML.parObj = core.parObj;
  ML.isNum = core.isNum;
  ML.isBool = core.isBool;
  ML.bool = core.bool;
  ML.extend = core.extend;
  ML.urlParams = core.urlParams;
  ML.windowDimen = core.windowDimen;

  // ML.El.*
  const El = (ML.El = ML.El || {});
  El.$q = core.$q;
  El.$qAll = core.$qAll;
  El.findParent = core.findParent;
  El.hasClass = core.hasClass;
  El.addClass = core.addClass;
  El.removeClass = core.removeClass;
  El.toggleClass = core.toggleClass;
  El.evt = core.evt;
  El.removeEvt = core.removeEvt;
  El.isBound = core.isBound;
  El.customEventTrigger = core.customEventTrigger;
  El.clicked = core.clicked;
  El.create = core.create;
  El.clean = core.clean;
  El.data = core.data;
  El.getAttr = core.getAttr;
  El.Events = core.Events;
  El.position = core.position;
  El.dimens = core.dimens;
  El.collides = core.collides;
  El.cssTransform = core.cssTransform;
  El.cssTransition = core.cssTransition;
  El.getStyle = core.getStyle;
  El.setStyles = core.setStyles;
}
