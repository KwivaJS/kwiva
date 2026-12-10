import { SearchTicketsTool } from "./search-tickets-tool";
import { TicketStatsTool } from "./ticket-stats-tool";
import { TriageTicketTool } from "./triage-ticket-tool";

export * from "./result";
export * from "./search-tickets-tool";
export * from "./ticket-stats-tool";
export * from "./triage-ticket-tool";

/**
 * Custom tool set consumed by `toolProviderFromTools` in the boot root.
 * Names are declared on each `defineMcpTool` call: `registerMcpTool()` seals
 * the tool, which would then reject the provider's own suffixed rebind.
 */
export const helpdeskMcpTools = [
  SearchTicketsTool,
  TicketStatsTool,
  TriageTicketTool,
] as const;
