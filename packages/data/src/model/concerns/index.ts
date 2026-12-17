// @kwivajs/data — model concerns (partition/system-fields/indexes/class/statics).
export { partitionFields, ensureImplicitPk } from "./partition";
export type { PartitionedFields } from "./partition";
export { injectSystemFields } from "./system-fields";
export type { SystemFieldFlags } from "./system-fields";
export { buildIndexes } from "./indexes";
export type { IndexOptions } from "./indexes";
export { createModelClass } from "./class";
export { attachStatics } from "./statics";
