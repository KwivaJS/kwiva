// defineCommand now lives in @kwiva/core (the app-facing factory belongs in
// the kernel, not the binary package). Re-exported here so existing app
// imports from @kwiva/cli keep working.

export {
  defineCommand,
  optionKind,
  type CommandDefinition,
  type CommandOption,
  type CommandOptionKind,
  type CommandOptions,
} from "@kwiva/core";
