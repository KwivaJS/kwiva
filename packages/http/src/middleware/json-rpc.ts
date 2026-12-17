// JSON-RPC 2.0 middleware over HTTP: POST + JSON body, one request or a batch.
// Handlers are plain functions (`methods[method](params, ctx)`) and may be sync
// or async; the middleware owns the envelope, notification and error mapping.
//
// HTTP status mapping: 200 for every valid JSON-RPC envelope (protocol errors
// included), 204 for notifications, 405 for non-POST, 415 for non-JSON bodies.

import { ValidationError } from "@kwivajs/core";

import type { HttpContext } from "../pipeline/context";
import { defineMiddleware, type Middleware } from "./define-middleware";

export type JsonRpcId = string | number | null;

export type JsonRpcParams = Record<string, unknown> | unknown[];

export type JsonRpcHandler = (
  params: JsonRpcParams | undefined,
  ctx: HttpContext
) => unknown;

export interface JsonRpcError {
  code: number;
  message: string;
  data?: unknown;
}

export interface JsonRpcSuccess {
  jsonrpc: "2.0";
  id: JsonRpcId;
  result: unknown;
}

export interface JsonRpcFailure {
  jsonrpc: "2.0";
  id: JsonRpcId;
  error: JsonRpcError;
}

export type JsonRpcResponse = JsonRpcSuccess | JsonRpcFailure;

/** Returned by `onError` to customize the default -32603 error body. */
export type JsonRpcErrorOverride = Partial<JsonRpcError>;

export interface JsonRpcOptions {
  /** Method name → handler. */
  methods: Record<string, JsonRpcHandler>;
  /**
   * Called for unexpected handler failures (everything but ValidationError,
   * which maps to -32602). Return an object to override the -32603 body.
   */
  onError?: (error: unknown, ctx: HttpContext) => JsonRpcErrorOverride | void;
}

/** Standard JSON-RPC 2.0 error codes. */
export const JSON_RPC_ERROR_CODES = {
  parse: -32700,
  invalidRequest: -32600,
  methodNotFound: -32601,
  invalidParams: -32602,
  internal: -32603,
} as const;

interface ValidRequest {
  method: string;
  params: JsonRpcParams | undefined;
  id: JsonRpcId;
  /** False for notifications (no `id` member): never answered. */
  hasId: boolean;
}

type Validated = { request: ValidRequest } | { error: JsonRpcFailure };

type PayloadRead = { payload: unknown } | { error: JsonRpcFailure };

function failure(
  id: JsonRpcId,
  code: number,
  message: string,
  data?: unknown
): JsonRpcFailure {
  const error: JsonRpcError = { code, message };
  if (data !== undefined) error.data = data;
  return { jsonrpc: "2.0", id, error };
}

function success(id: JsonRpcId, result: unknown): JsonRpcSuccess {
  return { jsonrpc: "2.0", id, result: result === undefined ? null : result };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isId(value: unknown): value is JsonRpcId {
  return (
    value === null || typeof value === "string" || typeof value === "number"
  );
}

/** Echo a valid id on invalid-request errors; null when undetectable. */
function errorIdOf(value: unknown): JsonRpcId {
  if (!isRecord(value)) return null;
  const id = value["id"];
  return isId(id) ? id : null;
}

function validateRequest(value: unknown): Validated {
  const invalid = (): Validated => ({
    error: failure(
      errorIdOf(value),
      JSON_RPC_ERROR_CODES.invalidRequest,
      "Invalid Request"
    ),
  });
  if (!isRecord(value)) return invalid();
  if (value["jsonrpc"] !== "2.0") return invalid();
  const method = value["method"];
  if (typeof method !== "string") return invalid();
  const params = value["params"];
  if (params !== undefined && !Array.isArray(params) && !isRecord(params))
    return invalid();
  const hasId = Object.hasOwn(value, "id") && value["id"] !== undefined;
  const id = hasId ? value["id"] : null;
  if (hasId && !isId(id)) return invalid();
  return {
    request: {
      method,
      params: params as JsonRpcParams | undefined,
      id: id as JsonRpcId,
      hasId,
    },
  };
}

async function dispatch(
  request: ValidRequest,
  options: JsonRpcOptions,
  ctx: HttpContext
): Promise<JsonRpcResponse | undefined> {
  const handler = Object.hasOwn(options.methods, request.method)
    ? options.methods[request.method]
    : undefined;
  if (handler === undefined) {
    // Notifications are never answered, not even for unknown methods.
    if (!request.hasId) return undefined;
    return failure(
      request.id,
      JSON_RPC_ERROR_CODES.methodNotFound,
      `Method not found: ${request.method}`
    );
  }
  try {
    const result = await handler(request.params, ctx);
    return request.hasId ? success(request.id, result) : undefined;
  } catch (error) {
    if (!request.hasId) return undefined;
    if (error instanceof ValidationError)
      return failure(
        request.id,
        JSON_RPC_ERROR_CODES.invalidParams,
        error.message,
        error.fields
      );
    const override = options.onError?.(error, ctx);
    return failure(
      request.id,
      override?.code ?? JSON_RPC_ERROR_CODES.internal,
      override?.message ?? "Internal error",
      override?.data
    );
  }
}

async function handleOne(
  value: unknown,
  options: JsonRpcOptions,
  ctx: HttpContext
): Promise<JsonRpcResponse | undefined> {
  const validated = validateRequest(value);
  if ("error" in validated) return validated.error;
  return dispatch(validated.request, options, ctx);
}

async function handlePayload(
  payload: unknown,
  options: JsonRpcOptions,
  ctx: HttpContext
): Promise<JsonRpcResponse | JsonRpcResponse[] | undefined> {
  if (!Array.isArray(payload)) return handleOne(payload, options, ctx);
  // An empty batch is itself invalid: answer with one error object.
  if (payload.length === 0)
    return failure(
      null,
      JSON_RPC_ERROR_CODES.invalidRequest,
      "Invalid Request"
    );
  const responses = await Promise.all(
    payload.map((entry) => handleOne(entry, options, ctx))
  );
  const present = responses.filter(
    (response): response is JsonRpcResponse => response !== undefined
  );
  return present.length === 0 ? undefined : present;
}

function parseJson(text: string): PayloadRead {
  try {
    return { payload: JSON.parse(text) as unknown };
  } catch {
    return {
      error: failure(null, JSON_RPC_ERROR_CODES.parse, "Parse error"),
    };
  }
}

function decodeBody(body: unknown): PayloadRead {
  if (typeof body === "string") return parseJson(body);
  if (body instanceof Uint8Array)
    return parseJson(new TextDecoder().decode(body));
  if (body instanceof ArrayBuffer)
    return parseJson(new TextDecoder().decode(body));
  return { payload: body };
}

async function readPayload(ctx: HttpContext): Promise<PayloadRead> {
  if (ctx.body !== undefined) return decodeBody(ctx.body);
  // No body parser ran before this middleware: read the request stream.
  try {
    const text = await ctx.request.text();
    if (text.trim() === "")
      return {
        error: failure(null, JSON_RPC_ERROR_CODES.parse, "Parse error"),
      };
    return parseJson(text);
  } catch {
    return { error: failure(null, JSON_RPC_ERROR_CODES.parse, "Parse error") };
  }
}

function isJsonContentType(value: string | undefined): boolean {
  if (value === undefined) return false;
  const media = value.split(";")[0]?.trim().toLowerCase() ?? "";
  return media === "application/json" || media.endsWith("+json");
}

function respond(
  ctx: HttpContext,
  payload: JsonRpcResponse | JsonRpcResponse[] | undefined
): Response {
  if (payload === undefined) return ctx.noContent();
  try {
    return ctx.json(payload);
  } catch {
    return ctx.json(
      failure(null, JSON_RPC_ERROR_CODES.internal, "Internal error")
    );
  }
}

/** Define a JSON-RPC 2.0 middleware (single request or batch over POST). */
export function jsonRpc(options: JsonRpcOptions): Middleware {
  return defineMiddleware(async (ctx) => {
    if (ctx.request.method.toUpperCase() !== "POST") {
      ctx.header("Allow", "POST");
      return ctx.json(
        failure(
          null,
          JSON_RPC_ERROR_CODES.invalidRequest,
          "JSON-RPC requires POST"
        ),
        { status: 405 }
      );
    }
    const contentType =
      ctx.headers["content-type"] ??
      ctx.request.headers.get("content-type") ??
      undefined;
    if (!isJsonContentType(contentType))
      return ctx.json(
        failure(
          null,
          JSON_RPC_ERROR_CODES.invalidRequest,
          "JSON-RPC requires application/json"
        ),
        { status: 415 }
      );
    const read = await readPayload(ctx);
    if ("error" in read) return respond(ctx, read.error);
    return respond(ctx, await handlePayload(read.payload, options, ctx));
  });
}
