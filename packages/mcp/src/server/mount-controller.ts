// HTTP mount seam (ADR-0021 D2) — turn an MCP config + tool set into a Kwiva
// Controller that `bootApp` can mount. @kwiva/mcp already depends on
// @kwiva/http, so this adds no package edge (http stays mcp-agnostic).

import {
  defineController,
  type Controller,
  type HttpContext,
} from "@kwiva/http";

import {
  validateMcpConfig,
  type McpConfig,
  type ValidatedMcpConfig,
} from "../config/mcp-config";
import { registerMcpTools } from "../tool/define-mcp-tool";
import { createMcpServerHandler } from "./create-mcp-fetch";
import type { McpTool } from "../contract/types";
import type { McpToolProvider } from "../tool/provider";
import type { McpServerOptions } from "./factory";

/**
 * Everything except `config` (validated from the first argument). Tools may
 * be supplied directly or via providers built from generated tool arrays.
 */
export type MountMcpControllerOptions = Omit<
  McpServerOptions,
  "config" | "tools"
> & {
  tools?: McpTool[];
  providers?: readonly McpToolProvider[];
};

function toolsOf(options: MountMcpControllerOptions): McpTool[] {
  const fromProviders = (options.providers ?? []).flatMap((provider) => [
    ...provider.tools,
  ]);
  return [...(options.tools ?? []), ...fromProviders];
}

/**
 * Rebuild the request after the HTTP pipeline parsed its JSON body: the MCP
 * handler needs the original method/headers/URL and a fresh readable stream.
 */
function forwardedRequest(ctx: HttpContext): Request {
  const original = ctx.request;
  if (original.method === "GET" || original.method === "HEAD") {
    return new Request(original.url, {
      method: original.method,
      headers: original.headers,
    });
  }
  if (ctx.body === undefined && !original.bodyUsed) return original;
  const body =
    ctx.body === undefined
      ? null
      : typeof ctx.body === "string"
        ? ctx.body
        : JSON.stringify(ctx.body);
  // GET/HEAD returned above; the remaining verbs all permit a body.
  const method = original.method as "POST" | "PUT" | "PATCH" | "DELETE";
  return new Request(original.url, {
    method,
    headers: original.headers,
    body,
  });
}

/**
 * Mount `McpConfig.route` as a POST controller route backed by the sealed MCP
 * HTTP handler. Config validation runs here too, so `auth: "none"` with the
 * streamable transport is rejected before the server starts.
 */
export function mountMcpController(
  config: McpConfig | ValidatedMcpConfig,
  options: MountMcpControllerOptions
): Controller {
  const validated: ValidatedMcpConfig = validateMcpConfig(config);
  const tools = registerMcpTools(toolsOf(options));
  const { providers: _providers, ...serverOptions } = options;
  const handler = createMcpServerHandler({
    ...serverOptions,
    config: validated,
    tools,
  });
  return defineController({
    routes: (api) => {
      api.post(validated.route, {
        handler: (ctx) => handler.fetch(forwardedRequest(ctx)),
      });
    },
  });
}
