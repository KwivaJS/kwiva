// HTTP (Streamable) mount (ADR-0021 D2) — wraps the sealed adapter with
// method guards and the "never serve unauthenticated HTTP" rule.

import { KwivaError } from "@kwivajs/core";

import { createMcpFetch as createEngineFetch } from "../mcp/mcp-adapter";
import type { McpHandler } from "../contract/types";
import type { McpServerOptions } from "./factory";
import { makeRegistrarFactory } from "./factory";

function problemResponse(status: number, code: string, text: string): Response {
  return new Response(
    JSON.stringify({
      isError: true,
      content: [
        { type: "text", text: JSON.stringify({ code, message: text }) },
      ],
    }),
    {
      status,
      headers: { "content-type": "application/json" },
    }
  );
}

/**
 * Create the MCP HTTP handler. GET/HEAD are rejected with a 405 tool problem;
 * `auth: "none"` is rejected with 401 and a `kwiva doctor` hint.
 *
 * Session/bearer verification stays in the app's normal HTTP pipeline: the
 * v2 engine performs no token verification, and `resolveScope` is the seam
 * that hands the already-resolved identity/tenancy to the tool envelope.
 */
export function createMcpServerHandler(options: McpServerOptions): McpHandler {
  if (options.config.auth !== "none" && options.resolveScope === undefined) {
    throw new KwivaError(
      "BAD_REQUEST",
      'mcp.resolveScope is required when mcp.auth is "session" or "bearer" — an anonymous scope is not a safe default'
    );
  }
  const engine = createEngineFetch(makeRegistrarFactory(options), {
    responseMode: options.config.responseMode,
  });
  return {
    fetch(request: Request): Promise<Response> {
      if (request.method === "GET" || request.method === "HEAD") {
        return Promise.resolve(
          problemResponse(
            405,
            "METHOD_NOT_ALLOWED",
            "MCP streamable HTTP accepts POST only"
          )
        );
      }
      if (options.config.auth === "none") {
        return Promise.resolve(
          problemResponse(
            401,
            "UNAUTHORIZED",
            'MCP over HTTP requires session/bearer auth; use transport "stdio" for auth "none" (see kwiva doctor)'
          )
        );
      }
      return engine.fetch(request);
    },
  };
}
