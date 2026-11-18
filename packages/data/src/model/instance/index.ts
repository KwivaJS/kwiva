// @kwiva/data — hydrated instance domain.
export { InstanceBase } from "./base";
export type { AnyInstance, InstanceApi, InstanceRow } from "./base";
export {
  createInstance,
  filterInput,
  prepareWrite,
  stampDefaults,
} from "./hydrate";
export { resolveFieldRef } from "./keys";
