// In-process MCP client test — the real `@modelcontextprotocol/client`
// talks to Kwiva's sealed server adapter over a linked in-memory transport.

import { Client, InMemoryTransport } from "@modelcontextprotocol/client";
import { describe, expect, test } from "bun:test";
import { PolicyRegistry, definePolicy } from "@kwivajs/auth";

import { validateMcpConfig } from "../config/mcp-config";
import { createMcpServer } from "../mcp/mcp-adapter";
import {
  makeRegistrarFactory,
  makeTestRateLimiter,
  type McpServerOptions,
} from "../server/factory";
import { defineMcpTool, registerMcpTool } from "../tool/define-mcp-tool";

describe("in-process MCP client", () => {
  test("discovers and calls a Kwiva tool", async () => {
    const policies = new PolicyRegistry();
    policies.register({
      drafts: definePolicy({ read: () => true }) as never,
    });
    const tool = registerMcpTool(
      "Ping",
      defineMcpTool({
        description: "Report liveness",
        ability: "drafts.read",
        input: {},
        handler: () => ({ pong: true }),
      })
    );
    const options: McpServerOptions = {
      config: validateMcpConfig({ enabled: true, models: [] }),
      tools: [tool],
      resolveScope: () => ({ user: { id: "u-1" }, policies }),
      rateLimiter: makeTestRateLimiter(),
    };
    const server = await createMcpServer(makeRegistrarFactory(options));
    const [clientTransport, serverTransport] =
      InMemoryTransport.createLinkedPair();
    const client = new Client({ name: "kwiva-test", version: "1.0.0" });
    await Promise.all([
      server.connect(serverTransport),
      client.connect(clientTransport),
    ]);
    try {
      const listed = await client.listTools();
      expect(listed.tools.map((item) => item.name)).toContain("PingTool");
      const result = await client.callTool({
        name: "PingTool",
        arguments: {},
      });
      expect(result.isError).toBeUndefined();
      expect(JSON.stringify(result.content)).toContain("pong");
    } finally {
      await client.close();
      await server.close();
    }
  });
});
