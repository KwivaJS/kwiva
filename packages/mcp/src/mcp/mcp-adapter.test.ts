import { describe, expect, test } from "bun:test";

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
