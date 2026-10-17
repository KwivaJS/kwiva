// @kwiva/cli — the `kwiva` binary (M4: dev/build/test; full suite in M8).

import { main } from "./commands";

export {
  buildClientBundle,
  describeApp,
  discoverPageFiles,
  emitClientEntry,
} from "./build";
export type { ClientBuildOptions, ClientBuildResult, EntryPage } from "./build";
export {
  bootDevServer,
  bumpGeneration,
  emitServeFile,
  readGeneration,
} from "./dev";
export type { DevServer, DevServerOptions } from "./dev";
export {
  buildCommand,
  devCommand,
  isClientOnlyChange,
  isIgnorableChange,
  testCommand,
} from "./commands";
export type { BuildCommandOptions, DevCommandOptions } from "./commands";
export {
  collectPages,
  collectRoutes,
  emitRouteTree,
  scanLayoutFiles,
  templateParams,
  writeRouteTree,
} from "./route-tree";
export type { CollectedPage, CollectedRoute } from "./route-tree";
export { introspect } from "./introspect";
export type { IntrospectedType } from "./introspect";

if (import.meta.main) {
  await main(process.argv.slice(2));
}
