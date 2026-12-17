// @kwivajs/cli — command domain: `defineCommand`, parsing, discovery, dispatch.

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
export { formatCommandHelp, parseCommandArgs } from "./parse";
export { formatCommandList } from "./list";
export type { CommandHelpOptions, ParsedArgs } from "./parse";
export type { CommandListOptions } from "./list";
export { parseSignature } from "./signature";
export type { ArgumentSpec, OptionSpec, SignatureSpec } from "./signature";
export {
  commandName,
  dispatchAppCommand,
  loadAppCommands,
  runDefinition,
} from "./runner";
export type { ContextFactory } from "./runner";
