// @kwiva/cli — command domain: `defineCommand`, parsing, discovery, dispatch.

export { defineCommand, optionKind } from "./define-command";
export type {
  CommandDefinition,
  CommandOption,
  CommandOptionKind,
  CommandOptions,
} from "./define-command";
export {
  formatCommandHelp,
  formatCommandList,
  parseCommandArgs,
} from "./parse";
export type { ParsedArgs } from "./parse";
export { dispatchAppCommand, loadAppCommands } from "./runner";
