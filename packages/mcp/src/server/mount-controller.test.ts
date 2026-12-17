import { describe, expect, test } from "bun:test";

import { defineMiddleware, type HttpContext } from "@kwivajs/http";

import { defineMcpTool } from "../tool/define-mcp-tool";
import { toolProviderFromTools } from "../tool/provider";
import { mountMcpController } from "./mount-controller";

const authMiddleware = defineMiddleware((_ctx, next) => next());
const resolveScope = () => ({ user: { id: "u-1" } });

function context(request: Request, body?: unknown): HttpContext {
  return { request, body } as unknown as HttpContext;
}

function rpcRequest(method: string): { request: Request; body: unknown } {
  const body = { jsonrpc: "2.0", id: 1, method, params: {} };
  const request = new Request("http://localhost/mcp", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
    },
    body: JSON.stringify(body),
  });
  return { request, body };
}

async function resultText(response: Response): Promise<string> {
  const raw = await response.text();
  const dataLine = raw.split("\n").find((line) => line.startsWith("data:"));
  return dataLine === undefined ? raw : dataLine.slice(5).trim();
}

describe("mountMcpController", () => {
  test("mounts config.route as a POST controller route", () => {
    const controller = mountMcpController(
      { enabled: true, route: "/agent" },
      { tools: [], resolveScope, middleware: [authMiddleware] }
    );
    expect(controller.prefix).toBe("");
    expect(controller.middleware).toEqual([authMiddleware]);
    expect(
      controller.routes.map((route) => [route.method, route.fullPath])
    ).toEqual([["POST", "/agent"]]);
  });

  test("does not mount anything when disabled", () => {
    const controller = mountMcpController({ enabled: false }, { tools: [] });
    expect(controller.routes).toEqual([]);
  });

  test("session auth requires an explicit scope resolver", () => {
    expect(() =>
      mountMcpController(
        { enabled: true },
        { tools: [], middleware: [authMiddleware] }
      )
    ).toThrow(/resolveScope is required/);
  });

  test("config-provided resolveScope satisfies the auth requirement", async () => {
    const controller = mountMcpController(
      { enabled: true, resolveScope },
      { tools: [], middleware: [authMiddleware] }
    );
    const { request, body } = rpcRequest("tools/list");
    const response = (await controller.routes[0]!.handler!(
      context(request, body)
    )) as Response;
    expect(response.status).toBe(200);
  });

  test("session auth requires auth middleware on the mount", () => {
    expect(() =>
      mountMcpController({ enabled: true }, { tools: [], resolveScope })
    ).toThrow(/auth middleware/);
  });

  test("the route handler delegates to the MCP HTTP handler", async () => {
    const tool = defineMcpTool({
      name: "ping",
      ability: "drafts.read",
      handler: () => ({ pong: true }),
    });
    const controller = mountMcpController(
      { enabled: true },
      { tools: [tool], resolveScope, middleware: [authMiddleware] }
    );
    const handler = controller.routes[0]?.handler;
    expect(handler).toBeDefined();
    const { request, body } = rpcRequest("tools/list");
    const response = (await handler!(context(request, body))) as Response;
    expect(response.status).toBe(200);
    const listed = JSON.parse(await resultText(response)) as {
      result: { tools: Array<{ name: string }> };
    };
    expect(listed.result.tools.map((item) => item.name)).toEqual(["ping"]);
  });

  test("accepts tools from a provider", async () => {
    const tool = defineMcpTool({
      name: "from_provider",
      ability: "drafts.read",
      handler: () => ({ ok: true }),
    });
    const controller = mountMcpController(
      { enabled: true },
      {
        providers: [toolProviderFromTools([tool])],
        resolveScope,
        middleware: [authMiddleware],
      }
    );
    const { request, body } = rpcRequest("tools/list");
    const response = (await controller.routes[0]!.handler!(
      context(request, body)
    )) as Response;
    const listed = JSON.parse(await resultText(response)) as {
      result: { tools: Array<{ name: string }> };
    };
    expect(listed.result.tools.map((item) => item.name)).toEqual([
      "from_provider",
    ]);
  });

  test("keeps the auth guard for unauthenticated HTTP", () => {
    expect(() =>
      mountMcpController(
        { transport: "streamable", auth: "none" },
        { tools: [] }
      )
    ).toThrow(/auth "none"/);
  });

  test("the mounted handler rejects auth none with 401", async () => {
    const controller = mountMcpController(
      { enabled: true, transport: "stdio", auth: "none" },
      { tools: [] }
    );
    const { request, body } = rpcRequest("tools/list");
    const response = (await controller.routes[0]!.handler!(
      context(request, body)
    )) as Response;
    expect(response.status).toBe(401);
    expect(await response.text()).toContain("kwiva doctor");
  });
});
