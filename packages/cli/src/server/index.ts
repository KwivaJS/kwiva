// @kwiva/cli — server domain: bundle build + supervised dev server.

export {
  buildClientBundle,
  describeApp,
  discoverPageFiles,
  emitClientEntry,
  kwivaWorkspaceResolver,
} from "./build";
export type { ClientBuildOptions, ClientBuildResult, EntryPage } from "./build";
export {
  bootDevServer,
  bumpGeneration,
  emitServeFile,
  readGeneration,
} from "./dev";
export type { DevServer, DevServerOptions } from "./dev";
export { applyConfigSections, loadAppConfig } from "./config-sections";
