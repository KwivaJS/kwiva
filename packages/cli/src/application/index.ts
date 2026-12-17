// @kwivajs/cli — command application domain (ADR-0133, ADR-0135).
export { CLI_VERSION, callCommand, run, type RunOptions } from "./run";
export { allCommands } from "./registry";
export { parseGlobalFlags, type GlobalFlags, type GlobalParse } from "./flags";
export { resolveCommand, visibleCommands, type Resolution } from "./resolve";
export {
  ArtisanStartingEvent,
  CommandFinishedEvent,
  CommandStartingEvent,
  emitLifecycle,
} from "./events";
