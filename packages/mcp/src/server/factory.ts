// Shared tool-envelope: per-request auth/tenant re-entry, ability check,
// rate limiting, validation and audit (ADR-0021 D4/D5/D7). Used by both the
// HTTP and stdio transports so policy can never diverge between them.

import {
  createRateLimiter,
  defaultRateLimiter,
  runWithAuth,
  runWithTenant,
  type Logger,
  type RateLimiter,
  type RateLimitWindow,
  type User,
} from "@kwivajs/core";
import { can } from "@kwivajs/auth";

import type { ValidatedMcpConfig } from "../config/mcp-config";
import type {
  McpRegistrarFactory,
  McpTool,
  McpToolResult,
} from "../contract/types";
import { inputToJsonSchema } from "../tool/input-to-json-schema";
import { validateToolInput } from "../tool/validate";
import { toolName } from "../tool/define-mcp-tool";
import {
  normalizeHandlerResult,
  toolError,
  toolErrorFromException,
} from "./tool-results";

/** Default fixed window for aggregate MCP tool traffic. */
export const DEFAULT_RATE_WINDOW: RateLimitWindow = {
  max: 120,
  windowMs: 60_000,
};

/** Ambient identity/tenancy resolved for one MCP request or connection. */
export interface McpRequestScope {
  user?: User | null;
  policies?: unknown;
  tenantId?: string;
}

/** Resolves the ambient scope from the incoming request. */
export type McpScopeResolver = (
  request: Request | undefined
) => McpRequestScope | Promise<McpRequestScope>;

/** Options shared by the HTTP handler and stdio transports. */
export interface McpServerOptions {
  config: ValidatedMcpConfig;
  tools: McpTool[];
  resolveScope?: McpScopeResolver;
  logger?: Logger;
  rateLimiter?: RateLimiter;
  rateLimitWindow?: RateLimitWindow;
  /** Fail closed when no tenant scope is present (default: false). */
  requireTenant?: boolean;
}

/** Everything one tool invocation needs. */
export interface ToolExecutionArgs {
  tool: McpTool;
  name: string;
  input: Record<string, unknown>;
  scope: McpRequestScope;
  options: McpServerOptions;
}

function checkRateLimit(
  options: McpServerOptions,
  scope: McpRequestScope
): McpToolResult | undefined {
  const limiter = options.rateLimiter ?? defaultRateLimiter();
  const window = options.rateLimitWindow ?? DEFAULT_RATE_WINDOW;
  const result = limiter.check(`mcp:${scope.user?.id ?? "anon"}`, window);
  return result.ok
    ? undefined
    : toolError("RATE_LIMITED", "Too many MCP tool calls");
}

function resolvedTenant(scope: McpRequestScope): string | undefined {
  const value = scope.tenantId;
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function tenantGuard(
  scope: McpRequestScope,
  input: Record<string, unknown>,
  requireTenant: boolean
): McpToolResult | undefined {
  const tenant = resolvedTenant(scope);
  const provided = input["tenantId"];
  if (typeof provided === "string" && provided.length > 0) {
    if (tenant === undefined || provided !== tenant) {
      return toolError("FORBIDDEN", "Tenant mismatch");
    }
  }
  if (requireTenant && tenant === undefined) {
    return toolError("FORBIDDEN", "Tenant scope is required");
  }
  return undefined;
}

async function invokeAuthorized(
  args: ToolExecutionArgs,
  input: Record<string, unknown>
): Promise<McpToolResult> {
  if (!can(args.tool.ability)) {
    return toolError("FORBIDDEN", `Not allowed: ${args.tool.ability}`);
  }
  const tenantFailure = tenantGuard(
    args.scope,
    input,
    args.options.requireTenant ?? args.options.config.requireTenant
  );
  if (tenantFailure !== undefined) return tenantFailure;
  const value = await args.tool.handler({
    input,
    session: args.scope.user ?? null,
  });
  return normalizeHandlerResult(value);
}

async function executeGuarded(args: ToolExecutionArgs): Promise<McpToolResult> {
  try {
    const limited = checkRateLimit(args.options, args.scope);
    if (limited !== undefined) return limited;
    const parsed = await validateToolInput(args.tool.input, args.input);
    if (!parsed.ok) {
      return toolError("VALIDATION", parsed.message, parsed.fields);
    }
    const tenant = resolvedTenant(args.scope);
    const invoke = () => invokeAuthorized(args, parsed.value);
    return await runWithAuth(
      { user: args.scope.user, policies: args.scope.policies },
      () =>
        tenant === undefined
          ? invoke()
          : runWithTenant({ tenantId: tenant }, invoke)
    );
  } catch (error) {
    return toolErrorFromException(error);
  }
}

function auditToolCall(
  logger: Logger | undefined,
  args: ToolExecutionArgs,
  result: McpToolResult,
  started: number
): void {
  logger?.info("mcp.tool", {
    event: "mcp.tool",
    tool: args.name,
    principal: args.scope.user?.id ?? null,
    elapsedMs: Date.now() - started,
    outcome: result.isError === true ? "error" : "ok",
  });
}

/** Execute one tool with the full envelope; always resolves to a tool result. */
export async function executeToolCall(
  args: ToolExecutionArgs
): Promise<McpToolResult> {
  const started = Date.now();
  const result = await executeGuarded(args);
  auditToolCall(args.options.logger, args, result, started);
  return result;
}

async function resolveScope(
  options: McpServerOptions,
  request: Request | undefined
): Promise<McpRequestScope> {
  if (options.resolveScope === undefined) return {};
  return options.resolveScope(request);
}

/** Build the per-server registrar factory used by both transports. */
export function makeRegistrarFactory(
  options: McpServerOptions
): McpRegistrarFactory {
  return async (registrar, ctx) => {
    const scope = await resolveScope(options, ctx.request);
    const seen = new Set<string>();
    for (const tool of options.tools) {
      const name = toolName(tool);
      if (seen.has(name)) {
        throw new Error(`duplicate MCP tool name "${name}"`);
      }
      seen.add(name);
      registrar.registerTool(
        name,
        {
          description: tool.description,
          inputJsonSchema: inputToJsonSchema(tool.input),
        },
        (input) => executeToolCall({ tool, name, input, scope, options })
      );
    }
  };
}

/** Exposed for tests that need an isolated limiter instance. */
export function makeTestRateLimiter(): RateLimiter {
  return createRateLimiter();
}
