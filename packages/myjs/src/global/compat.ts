// Maps the old `ML.*` / `ML.El.*` names onto the new core functions, so pages
// written for the old build keep working with the new global bundles.
//
// When you port a helper from legacy/_source/js/globals.js into src/core/,
// add it here too. `npm run status` lists what is still missing.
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

  // ML.El.*
  const El = (ML.El = ML.El || {});
  El.$q = core.$q;
  El.$qAll = core.$qAll;
  El.hasClass = core.hasClass;
  El.addClass = core.addClass;
  El.removeClass = core.removeClass;
  El.evt = core.evt;
  El.removeEvt = core.removeEvt;
  El.customEventTrigger = core.customEventTrigger;
  El.clicked = core.clicked;
  El.create = core.create;
  El.data = core.data;
  El.Events = core.Events;
}
