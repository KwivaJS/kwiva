// defineCommand now lives in @kwiva/core (the app-facing factory belongs in
// the kernel, not the binary package). Re-exported here so existing app
// imports from @kwiva/cli keep working.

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
} from "@kwiva/core";
