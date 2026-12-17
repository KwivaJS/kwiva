// @kwivajs/cli — the `kwiva` binary (M4: dev/build/test; full suite in M8).

import { main } from "./commands";

export {
  ArtisanStartingEvent,
  CLI_VERSION,
  CommandFinishedEvent,
  CommandStartingEvent,
  allCommands,
  callCommand,
  emitLifecycle,
  parseGlobalFlags,
  resolveCommand,
  run,
  visibleCommands,
} from "./application";
export type {
  GlobalFlags,
  GlobalParse,
  Resolution,
  RunOptions,
} from "./application";
export {
  buildClientBundle,
  describeApp,
  discoverPageFiles,
  emitClientEntry,
} from "./server/build";
export type {
  ClientBuildOptions,
  ClientBuildResult,
  EntryPage,
} from "./server/build";
export {
  bootDevServer,
  bumpGeneration,
  emitServeFile,
  readGeneration,
} from "./server/dev";
export { applyConfigSections, loadAppConfig } from "./server/config-sections";
export type { DevServer, DevServerOptions } from "./server/dev";
export { startApp } from "./server/serve";
export type { StartAppOptions, StartedApp } from "./server/serve";
export {
  buildCommand,
  devCommand,
  doctorCommand,
  isClientOnlyChange,
  isIgnorableChange,
  mcpCommand,
  mcpPrintConfigCommand,
  searchReindexCommand,
  storageClearCommand,
  storageSyncCommand,
  testCommand,
} from "./commands";
export type { BuildCommandOptions, DevCommandOptions } from "./commands";
export {
  defineCommand,
  commandName,
  dispatchAppCommand,
  formatCommandHelp,
  formatCommandList,
  loadAppCommands,
  parseCommandArgs,
  parseSignature,
  runDefinition,
} from "./command";
export type {
  ArgumentSpec,
  CommandArgValue,
  CommandArgs,
  CommandContext,
  CommandDefinition,
  CommandHelpOptions,
  CommandIO,
  CommandInput,
  CommandListOptions,
  CommandParams,
  CommandProgress,
  ContextFactory,
  OptionSpec,
  ParsedOptionValue,
  ParsedOptions,
  ParsedArgs,
  SignatureSpec,
} from "./command";
export {
  createInput,
  createOutput,
  createSpinner,
  createStyle,
  renderBanner,
  renderError,
  suggest,
  useColor,
} from "./io";
export type {
  BannerOptions,
  ErrorFrameOptions,
  InputOptions,
  Output,
  OutputOptions,
  Style,
} from "./io";
export {
  MAKE_KINDS,
  MAKE_TARGETS,
  STUB_SOURCES,
  isMakeKind,
  listStubs,
  planConstruct,
  publishStubs,
  runMake,
  writeConstruct,
} from "./make";
export type {
  GeneratedFile,
  MakeKind,
  MakeOptions,
  MakeTarget,
  WriteOptions,
  WriteResult,
} from "./make";
export {
  collectPages,
  collectRoutes,
  emitRouteTree,
  scanLayoutFiles,
  templateParams,
  writeRouteTree,
} from "./codegen/route-tree";
export type { CollectedPage, CollectedRoute } from "./codegen/route-tree";
export { introspect } from "./codegen/introspect";
export type { IntrospectedType } from "./codegen/introspect";

if (import.meta.main) {
  await main(process.argv.slice(2));
}
