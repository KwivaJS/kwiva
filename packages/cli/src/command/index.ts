// @kwiva/cli — command domain: `defineCommand`, parsing, discovery, dispatch.

export { defineCommand } from "./define-command";
export type {
  CommandArgValue,
  CommandArgs,
  CommandContext,
  CommandDefinition,
  CommandIO,
  CommandInput,
  CommandParams,
  CommandProgress,
  ParsedOptionValue,
  ParsedOptions,
} from "./define-command";
export {
  formatCommandHelp,
  formatCommandList,
  parseCommandArgs,
} from "./parse";
export type {
  CommandHelpOptions,
  CommandListOptions,
  ParsedArgs,
} from "./parse";
export { parseSignature } from "./signature";
export type { ArgumentSpec, OptionSpec, SignatureSpec } from "./signature";
export {
  commandName,
  dispatchAppCommand,
  loadAppCommands,
  runDefinition,
} from "./runner";
export type { ContextFactory } from "./runner";
