import { describe, expect, test } from "bun:test";

import type { McpRegistrarFactory } from "../contract/types";
import { createMcpFetch } from "./mcp-adapter";

async function rpc(
  handler: ReturnType<typeof createMcpFetch>,
  method: string,
  params: unknown = {}
): Promise<Record<string, unknown>> {
  const response = await handler.fetch(
    new Request("http://localhost/mcp", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    })
  );
  const raw = await response.text();
  const line = raw.split("\n").find((entry) => entry.startsWith("data:"));
  return JSON.parse(line === undefined ? raw : line.slice(5).trim()) as Record<
    string,
    unknown
  >;
}

describe("mcp-adapter", () => {
  test("json responseMode is opt-in; the default keeps notifications", () => {
    const factory: McpRegistrarFactory = (registrar) => {
      registrar.registerTool(
        "ping",
        { description: "Ping tool", inputJsonSchema: { type: "object" } },
        async () => ({ content: [{ type: "text", text: "pong" }] })
      );
    };
    const warn = console.warn;
    const warnings: string[] = [];
    console.warn = (...args: unknown[]) => {
      warnings.push(args.map(String).join(" "));
    };
    try {
      createMcpFetch(factory);
      expect(warnings).toEqual([]);
      createMcpFetch(factory, { responseMode: "json" });
      expect(warnings.some((line) => line.includes("responseMode"))).toBe(true);
    } finally {
      console.warn = warn;
    }
  });

  test("every response mode still serves tool calls", async () => {
    const factory: McpRegistrarFactory = (registrar) => {
      registrar.registerTool(
        "ping",
        { description: "Ping tool", inputJsonSchema: { type: "object" } },
        async () => ({ content: [{ type: "text", text: "pong" }] })
      );
    };
    for (const responseMode of ["auto", "sse", "json"] as const) {
      const handler = createMcpFetch(factory, { responseMode });
      const listed = await rpc(handler, "tools/list");
      const tools = (listed["result"] as { tools: Array<{ name: string }> })
        .tools;
      expect(tools.map((tool) => tool.name)).toEqual(["ping"]);
    }
  });

  test("registers a tool and advertises its JSON Schema", async () => {
    const handler = createMcpFetch((registrar) => {
      registrar.registerTool(
        "ping",
        {
          description: "Ping tool",
          inputJsonSchema: {
            type: "object",
            properties: { value: { type: "string" } },
          },
        },
        async (input) => ({
          content: [{ type: "text", text: `pong:${String(input["value"])}` }],
        })
      );
    });
    const listed = await rpc(handler, "tools/list");
    const tools = (listed["result"] as { tools: Array<{ name: string }> })
      .tools;
    expect(tools.map((tool) => tool.name)).toEqual(["ping"]);

    const called = await rpc(handler, "tools/call", {
      name: "ping",
      arguments: { value: "x" },
    });
    const result = called["result"] as {
      content: Array<{ text: string }>;
    };
    expect(result.content[0]?.text).toBe("pong:x");
  });
});
