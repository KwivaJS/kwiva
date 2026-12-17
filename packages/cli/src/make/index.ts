// @kwivajs/cli — make domain: construct generators (`kwiva make:<kind>`).

export {
  planConstruct,
  writeConstruct,
  type WriteOptions,
  type WriteResult,
} from "./generator";
export type { GeneratedFile } from "./generator";
export { MAKE_KINDS, MAKE_TARGETS, isMakeKind } from "./registry";
export type { MakeKind, MakeTarget } from "./registry";
export { runMake, applyMake, type MakeOptions } from "./run";
export { makeCommands } from "./commands";
export { listStubs, publishStubs } from "./stubs";
export { writeModule } from "./module";
export type { WriteModuleOptions, WriteModuleResult } from "./module";
export { STUB_SOURCES } from "./stub-sources";
