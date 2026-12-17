// @kwivajs/mcp — Kwiva-owned contract types (ADR-0021).
//
// Every type in this file is engine-agnostic: the MCP v2 engine types never
// appear here, so no public export from this package leaks the engine. The
// structural mirror of Standard Schema below is intentionally minimal — it
// carries only what the framework needs to validate input and advertise a
// JSON Schema, and it is assignable from real Standard Schema libraries.

import type { User } from "@kwivajs/core";

// ---------------------------------------------------------------------------
// Input schemas
// ---------------------------------------------------------------------------

/** A single JSON-Schema field in a `{ field: schema }` input map. */
export interface McpJsonField {
  type: "string" | "number" | "integer" | "boolean" | "array" | "object";
  description?: string;
  required?: boolean;
  enum?: string[];
  items?: McpJsonField;
  properties?: Record<string, McpJsonField>;
}

/** A plain `{ field: schema }` map — the simple alternative to a Standard Schema. */
export type McpFieldMap = Record<string, McpJsonField>;

/** A validation issue reported by a Standard Schema. */
export interface McpSchemaIssue {
  message: string;
  path?: ReadonlyArray<string | number>;
}

/** Result of a Standard Schema `validate` call (Kwiva-owned structural mirror). */
export type McpSchemaResult<T> =
  | { value: T; issues?: undefined }
  | { value?: undefined; issues: ReadonlyArray<McpSchemaIssue> };

/** The JSON-Schema converter half of a Standard Schema. */
export interface McpSchemaJsonConverter {
  input: (options: { target: string }) => Record<string, unknown>;
  output?: (options: { target: string }) => Record<string, unknown>;
}

/**
 * Minimal Standard Schema shape accepted by `defineMcpTool`. Real Zod v4 /
 * Valibot schemas satisfy this structurally without any dependency on them.
 */
export interface McpStandardSchema<TInput = unknown, TOutput = TInput> {
  readonly "~standard": {
    readonly version: 1;
    readonly vendor?: string;
    readonly validate: (
      value: unknown
    ) => McpSchemaResult<TOutput> | Promise<McpSchemaResult<TOutput>>;
    readonly jsonSchema?: McpSchemaJsonConverter;
  };
}

/** Accepted `input` forms for an MCP tool. */
export type McpInput = McpStandardSchema | McpFieldMap;

// ---------------------------------------------------------------------------
// Tool results
// ---------------------------------------------------------------------------

/** A single text content block in a tool result. */
export interface McpTextContent {
  type: "text";
  text: string;
}

/** Kwiva-owned tool result. The adapter maps this to the engine wire result. */
export interface McpToolResult {
  content: McpTextContent[];
  isError?: boolean;
  structuredContent?: Record<string, unknown>;
}

/** The minimal object a custom tool handler may return to signal a result. */
export interface McpToolHandlerResult {
  content: McpTextContent[];
  isError?: boolean;
  structuredContent?: Record<string, unknown>;
}

// ---------------------------------------------------------------------------
// Tools
// ---------------------------------------------------------------------------

/** What a tool handler receives. The ambient request context is via ALS. */
export interface McpToolInvocation<TInput = Record<string, unknown>> {
  input: TInput;
  session: User | null | undefined;
}

/** A custom tool handler. Return a value or an `McpToolResult`. */
export type McpToolHandler<TInput = Record<string, unknown>> = (
  invocation: McpToolInvocation<TInput>
) => unknown | Promise<unknown>;

/** A declared MCP tool (custom or generated). Name is bound at registration. */
export interface McpTool {
  readonly description: string | undefined;
  readonly input: McpInput;
  readonly ability: string;
  readonly handler: McpToolHandler;
  readonly name: string | undefined;
  bindName(name: string): void;
}

/** Options for `defineMcpTool`. */
export interface DefineMcpToolOptions {
  description?: string;
  input?: McpInput;
  ability: string;
  handler: McpToolHandler;
  /** Explicit name (optional); discovery binds the const name when omitted. */
  name?: string;
}

// ---------------------------------------------------------------------------
// Engine adapter surface (Kwiva-owned shapes the adapter implements)
// ---------------------------------------------------------------------------

/** Registration metadata passed to the engine adapter. */
export interface McpToolRegistration {
  description: string | undefined;
  inputJsonSchema: Record<string, unknown>;
}

/** Kwiva-owned callback shape the adapter converts to an engine tool callback. */
export type McpToolCallback = (
  input: Record<string, unknown>
) => McpToolResult | Promise<McpToolResult>;

/** The only engine-facing seam the rest of the package sees. */
export interface McpToolRegistrar {
  registerTool(
    name: string,
    registration: McpToolRegistration,
    callback: McpToolCallback
  ): void;
}

/** Kwiva-owned context the engine hands to a factory (no engine types). */
export interface McpFactoryContext {
  request?: Request;
}

/** Registers the full tool set on a fresh per-request / per-connection server. */
export type McpRegistrarFactory = (
  registrar: McpToolRegistrar,
  ctx: McpFactoryContext
) => void | Promise<void>;

/** Web-standard handler returned by the adapter. Never an engine type. */
export interface McpHandler {
  fetch(request: Request): Promise<Response>;
}

/**
 * Response shaping for one MCP HTTP exchange (ADR-0021 D1):
 * - `auto` (default) upgrades to SSE only when the exchange needs it,
 * - `sse` always streams,
 * - `json` never streams, so mid-call notifications are dropped.
 */
export type McpResponseMode = "auto" | "sse" | "json";

/** Handle for a running stdio MCP server. */
export interface McpStdioHandle {
  close(): Promise<void>;
}
