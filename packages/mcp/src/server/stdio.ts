// stdio transport (ADR-0021 D2/D6) — local child processes only. Unlike the
// HTTP mount, `auth: "none"` is the only accepted mode here.

import { KwivaError } from "@kwivajs/core";

import { runMcpStdio, type McpStdioOptions } from "../mcp/mcp-adapter";
import type { McpStdioHandle } from "../contract/types";
import type { McpServerOptions } from "./factory";
import { makeRegistrarFactory } from "./factory";

/** Options for `runStdio`. */
export interface RunStdioOptions extends McpServerOptions {
  onerror?: (error: Error) => void;
}

/**
 * Serve the configured tools over stdio. Rejects any auth mode other than
 * "none" — the HTTP mount is the only place identity can be established.
 */
export function runStdio(options: RunStdioOptions): McpStdioHandle {
  if (options.config.auth !== "none") {
    throw new KwivaError(
      "BAD_REQUEST",
      'stdio MCP requires auth "none"; session/bearer auth is only available over the HTTP mount'
    );
  }
  const engineOptions: McpStdioOptions = {};
  if (options.onerror !== undefined) engineOptions.onerror = options.onerror;
  return runMcpStdio(makeRegistrarFactory(options), engineOptions);
}
