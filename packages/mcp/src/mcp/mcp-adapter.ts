// @kwivajs/mcp v2 engine adapter (ADR-0021 D1) — the ONLY file in the package
// that imports `@modelcontextprotocol/*`. Every engine type stays in here;
// callers see only the Kwiva-owned shapes from `../contract/types`.

import {
  createMcpHandler,
  McpServer,
  type CallToolResult,
  type McpServerFactory,
  type StandardSchemaWithJSON,
} from "@modelcontextprotocol/server";
import { serveStdio } from "@modelcontextprotocol/server/stdio";

import type {
  McpFactoryContext,
  McpHandler,
  McpRegistrarFactory,
  McpResponseMode,
  McpStdioHandle,
  McpToolCallback,
  McpToolRegistration,
  McpToolRegistrar,
  McpToolResult,
} from "../contract/types";

const SERVER_INFO = { name: "kwiva-mcp", version: "0.1.0" };

/** Options for the stdio engine bridge. */
export interface McpStdioOptions {
  onerror?: (error: Error) => void;
}

/**
 * A display-only Standard Schema: advertises the real JSON Schema in
 * tools/list but passes arguments through untouched. Validation and its
 * Kwiva `fields` payload live in `tool/validate.ts`, so engine rejection
 * never replaces a framework tool error.
 */
function displaySchema(
  jsonSchema: Record<string, unknown>
): StandardSchemaWithJSON<Record<string, unknown>> {
  return {
    "~standard": {
      version: 1,
      vendor: "kwiva",
      validate: (value) => ({ value: value as Record<string, unknown> }),
      jsonSchema: {
        input: () => jsonSchema,
        output: () => jsonSchema,
      },
    },
  };
}

function toEngineResult(result: McpToolResult): CallToolResult {
  return {
    content: result.content.map((item) => ({
      type: "text" as const,
      text: item.text,
    })),
    ...(result.isError === undefined ? {} : { isError: result.isError }),
    ...(result.structuredContent === undefined
      ? {}
      : { structuredContent: result.structuredContent }),
  };
}

function makeRegistrar(server: McpServer): McpToolRegistrar {
  return {
    registerTool(
      name: string,
      registration: McpToolRegistration,
      callback: McpToolCallback
    ): void {
      server.registerTool(
        name,
        {
          description: registration.description,
          inputSchema: displaySchema(registration.inputJsonSchema),
        },
        async (input) => toEngineResult(await callback(input))
      );
    },
  };
}

function makeEngineFactory(factory: McpRegistrarFactory): McpServerFactory {
  return async (ctx) => createMcpServer(factory, ctx.requestInfo);
}

/**
 * Build an engine server from Kwiva's registrar factory. Exported only from
 * this sealed module so in-process tests can attach an MCP client transport;
 * the package barrel still exports no engine type.
 */
export async function createMcpServer(
  factory: McpRegistrarFactory,
  request?: Request
): Promise<McpServer> {
  const server = new McpServer(SERVER_INFO, { capabilities: { tools: {} } });
  const kwivaCtx: McpFactoryContext = { request };
  await factory(makeRegistrar(server), kwivaCtx);
  return server;
}

/** Response-shaping options for the HTTP engine bridge. */
export interface McpFetchOptions {
  /**
   * `auto` (default) streams only when needed, `sse` always streams, and
   * `json` never streams (mid-call notifications are dropped).
   */
  responseMode?: McpResponseMode;
}

/** Wrap a Kwiva registrar factory in a web-standard, stateless MCP handler. */
export function createMcpFetch(
  factory: McpRegistrarFactory,
  options: McpFetchOptions = {}
): McpHandler {
  const handler = createMcpHandler(makeEngineFactory(factory), {
    ...(options.responseMode === undefined
      ? {}
      : { responseMode: options.responseMode }),
  });
  return {
    fetch(request: Request): Promise<Response> {
      return handler.fetch(request);
    },
  };
}

/** Bridge a Kwiva registrar factory to the v2 stdio engine entry. */
export function runMcpStdio(
  factory: McpRegistrarFactory,
  options: McpStdioOptions = {}
): McpStdioHandle {
  const engineOptions: McpStdioOptions = {};
  if (options.onerror !== undefined) engineOptions.onerror = options.onerror;
  const handle = serveStdio(makeEngineFactory(factory), engineOptions);
  return {
    close(): Promise<void> {
      return handle.close();
    },
  };
}
