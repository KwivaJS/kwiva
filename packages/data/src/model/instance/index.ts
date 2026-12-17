// @kwivajs/data — hydrated instance domain.
export { InstanceBase } from "./base";
export type {
  AnyInstance,
  InstanceApi,
  InstanceRow,
  ManyToManyHandle,
  PivotSyncResult,
  PivotToggleResult,
} from "./base";
export { makeManyToManyHandle } from "./pivot";
export {
  createInstance,
  filterInput,
  prepareWrite,
  stampDefaults,
} from "./hydrate";
export { resolveFieldRef } from "./keys";
