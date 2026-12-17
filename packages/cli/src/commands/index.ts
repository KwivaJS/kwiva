// Command exports and the binary entry point. Dispatch lives in
// `src/application/run.ts` (ADR-0133); this module keeps the public command
// functions available for programmatic use.

import { run } from "../application/run";

export {
  createCommand,
  keyGenerateCommand,
  migrateCommand,
  migrateDownCommand,
  migrateGenerateCommand,
  migrateStatusCommand,
  routeListCommand,
  seedCommand,
  taskCommand,
} from "./app";
export { buildCommand } from "./build";
export type { BuildCommandOptions } from "./build";
export { devCommand } from "./dev";
export type { DevCommandOptions } from "./dev";
export { isClientOnlyChange, isIgnorableChange } from "./watch";
export { testCommand } from "./test";
export { workflowsInspectCommand, workflowsWorkCommand } from "./workflows";
export type {
  WorkflowRunStatus,
  WorkflowsInspectOptions,
  WorkflowsWorkOptions,
} from "./workflows";
export {
  mcpCommand,
  mcpPrintConfigCommand,
  searchReindexCommand,
  storageClearCommand,
  storageSyncCommand,
} from "./platform";
export { doctorCommand } from "./doctor";
export {
  panelBuildCommand,
  panelDoctorCommand,
  panelInstallCommand,
  platformPanelCommands,
} from "./panel";
export { maintenanceCommands, maintenanceStore } from "./maintenance";
export { langCommands, langListCommand, makeLangCommand } from "./lang";
export {
  agentCommands,
  benchmarkApp,
  collectSnapshot,
  createAgentCommands,
} from "./agent";
export type { AgentApp, AgentRuntime, BenchmarkResult } from "./agent";

/** Parse argv (`kwiva <command> [...]`), dispatch, and exit on failure. */
export async function main(argv: ReadonlyArray<string>): Promise<void> {
  const code = await run(argv);
  if (code !== 0) process.exit(code);
}
