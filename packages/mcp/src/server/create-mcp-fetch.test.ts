import { beforeEach, describe, expect, test } from "bun:test";

import { currentTenant } from "@kwivajs/core";
import { PolicyRegistry, definePolicy } from "@kwivajs/auth";

import { validateMcpConfig } from "../config/mcp-config";
import type { McpHandler, McpTool } from "../contract/types";
import { generateModelTools } from "../generation/model-tools";
import type { ModelToolExecutor } from "../generation/model-tools";
import { defineMcpTool, registerMcpTool } from "../tool/define-mcp-tool";
import { registerInvoiceModel } from "../tests/fixtures/model";
import { createMcpServerHandler } from "./create-mcp-fetch";
import { makeTestRateLimiter } from "./factory";
import type { McpServerOptions } from "./factory";

let nextId = 0;

function rpcRequest(method: string, params: unknown = {}): Request {
  nextId += 1;
  return new Request("http://localhost/mcp", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: nextId,
      method,
      params,
    }),
  });
}

interface RpcReply {
  status: number;
  result: Record<string, unknown> | undefined;
  raw: string;
}

async function rpc(
  handler: McpHandler,
  method: string,
  params: unknown = {}
): Promise<RpcReply> {
  const response = await handler.fetch(rpcRequest(method, params));
  const raw = await response.text();
  const dataLine = raw.split("\n").find((line) => line.startsWith("data:"));
  const parsed = JSON.parse(
    dataLine === undefined ? raw : dataLine.slice(5).trim()
  ) as { result?: Record<string, unknown> };
  return { status: response.status, result: parsed.result, raw };
}

function textOf(reply: RpcReply): string {
  const content = reply.result?.["content"] as
    Array<{ text: string }> | undefined;
  return content?.[0]?.text ?? "";
}

function customTool(): McpTool {
  const tool = defineMcpTool({
    description: "Draft a collection email",
    ability: "drafts.read",
    input: {
      invoiceId: { type: "string", required: true, description: "Invoice id" },
    },
    handler: ({ input }) => ({ drafted: input["invoiceId"] }),
  });
  return registerMcpTool("DraftInvoiceEmail", tool);
}

function modelExecutor(): ModelToolExecutor {
  return {
    async list() {
      return [{ id: "i-1" }];
    },
    async get() {
      return { id: "i-1" };
    },
    async create() {
      return { id: "i-2" };
    },
    async update() {
      return { id: "i-1" };
    },
    async remove() {
      return { deleted: true };
    },
  };
}

function policyRegistry(): PolicyRegistry {
  const registry = new PolicyRegistry();
  registry.register({
    invoices: definePolicy({
      list: () => true,
      get: () => true,
      create: () => false,
      update: () => true,
      delete: () => true,
    }) as never,
    drafts: definePolicy({ read: () => true }) as never,
  });
  return registry;
}

function build(overrides: Partial<McpServerOptions> = {}): McpHandler {
  const config =
    overrides.config ??
    validateMcpConfig({ models: ["Invoice"], enabled: true });
  const tools = overrides.tools ?? [
    ...generateModelTools({ config, executor: modelExecutor() }),
    customTool(),
  ];
  const options: McpServerOptions = {
    config,
    tools,
    resolveScope: () => ({
      user: { id: "u-1" },
      policies: policyRegistry(),
      tenantId: "t-1",
    }),
    rateLimiter: makeTestRateLimiter(),
    ...overrides,
  };
  return createMcpServerHandler(options);
}

describe("MCP HTTP handler", () => {
  beforeEach(() => {
    registerInvoiceModel();
  });

  test("tools/list exposes generated and custom tools", async () => {
    const reply = await rpc(build(), "tools/list");
    expect(reply.status).toBe(200);
    const tools = reply.result?.["tools"] as Array<{ name: string }>;
    expect(tools.map((tool) => tool.name)).toEqual([
      "invoices_list",
      "invoices_get",
      "invoices_create",
      "invoices_update",
      "invoices_delete",
      "DraftInvoiceEmailTool",
    ]);
  });

  test("readOnly hides mutation tools from tools/list", async () => {
    const config = validateMcpConfig({
      models: ["Invoice"],
      readOnly: true,
      enabled: true,
    });
    const reply = await rpc(build({ config }), "tools/list");
    const tools = reply.result?.["tools"] as Array<{ name: string }>;
    expect(tools.map((tool) => tool.name)).toEqual([
      "invoices_list",
      "invoices_get",
      "DraftInvoiceEmailTool",
    ]);
  });

  test("an allowed call returns a success tool result", async () => {
    const reply = await rpc(build(), "tools/call", {
      name: "invoices_list",
      arguments: {},
    });
    expect(reply.result?.["isError"]).toBeUndefined();
    expect(textOf(reply)).toContain("i-1");
  });

  test("a policy denial is an isError tool result with FORBIDDEN", async () => {
    const reply = await rpc(build(), "tools/call", {
      name: "invoices_create",
      arguments: { amount: 100 },
    });
    expect(reply.status).toBe(200);
    expect(reply.result?.["isError"]).toBe(true);
    expect(textOf(reply)).toContain("FORBIDDEN");
  });

  test("a mismatched tenant id is refused", async () => {
    const reply = await rpc(build(), "tools/call", {
      name: "invoices_list",
      arguments: { tenantId: "t-2" },
    });
    expect(reply.result?.["isError"]).toBe(true);
    expect(textOf(reply)).toContain("Tenant mismatch");
  });

  test("missing tenant fails closed when requireTenant is set", async () => {
    const handler = build({
      resolveScope: () => ({ user: { id: "u-1" }, policies: policyRegistry() }),
      requireTenant: true,
    });
    const reply = await rpc(handler, "tools/call", {
      name: "invoices_list",
      arguments: {},
    });
    expect(reply.result?.["isError"]).toBe(true);
    expect(textOf(reply)).toContain("Tenant scope is required");
  });

  test("a scope without a tenant does not create an empty tenant", async () => {
    let seen: string | undefined = "unset";
    const tool = registerMcpTool(
      "TenantProbe",
      defineMcpTool({
        description: "Report the ambient tenant",
        ability: "drafts.read",
        input: {},
        handler: () => {
          seen = currentTenant()?.tenantId;
          return { ok: true };
        },
      })
    );
    const handler = build({
      tools: [tool],
      resolveScope: () => ({ user: { id: "u-1" }, policies: policyRegistry() }),
    });
    const reply = await rpc(handler, "tools/call", {
      name: "TenantProbeTool",
      arguments: {},
    });
    expect(reply.result?.["isError"]).toBeUndefined();
    expect(seen).toBeUndefined();
  });

  test("validation failure is a tool error carrying fields", async () => {
    const reply = await rpc(build(), "tools/call", {
      name: "DraftInvoiceEmailTool",
      arguments: {},
    });
    expect(reply.result?.["isError"]).toBe(true);
    const text = textOf(reply);
    expect(text).toContain("fields");
    expect(text).toContain("invoiceId");
  });

  test("GET and HEAD are rejected with 405", async () => {
    const handler = build();
    const get = await handler.fetch(new Request("http://localhost/mcp"));
    const head = await handler.fetch(
      new Request("http://localhost/mcp", { method: "HEAD" })
    );
    expect(get.status).toBe(405);
    expect(head.status).toBe(405);
  });

  test("HTTP rejects auth none with 401 and a doctor hint", async () => {
    const handler = build({
      config: validateMcpConfig({ transport: "stdio", auth: "none" }),
    });
    const reply = await handler.fetch(rpcRequest("tools/list"));
    expect(reply.status).toBe(401);
    expect(await reply.text()).toContain("kwiva doctor");
  });

  test("session/bearer auth requires an explicit scope resolver", () => {
    expect(() =>
      createMcpServerHandler({
        config: validateMcpConfig({ enabled: true }),
        tools: [],
      })
    ).toThrow(/resolveScope is required/);
  });

  test("rate limiting returns a RATE_LIMITED tool error", async () => {
    const handler = build({
      rateLimitWindow: { max: 1, windowMs: 60_000 },
    });
    await rpc(handler, "tools/call", {
      name: "invoices_list",
      arguments: {},
    });
    const reply = await rpc(handler, "tools/call", {
      name: "invoices_list",
      arguments: {},
    });
    expect(reply.result?.["isError"]).toBe(true);
    expect(textOf(reply)).toContain("RATE_LIMITED");
  });
});
