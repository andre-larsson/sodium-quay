import * as T from 'three';

// The palette was tuned as plain display colours, so colour management stays off.
// This module is imported before any colour or material is created.
T.ColorManagement.enabled = false;

export { T };
export const V3 = T.Vector3;
