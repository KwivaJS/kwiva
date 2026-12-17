// defineCommand now lives in @kwivajs/core (the app-facing factory belongs in
// the kernel, not the binary package). Re-exported here so existing app
// imports from @kwivajs/cli keep working.

export {
  defineCommand,
  type CommandArgValue,
  type CommandArgs,
  type CommandContext,
  type CommandDefinition,
  type CommandIO,
  type CommandInput,
  type CommandParams,
  type CommandProgress,
  type ParsedOptionValue,
  type ParsedOptions,
} from "@kwivajs/core";
