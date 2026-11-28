import { describe, expect, test } from "bun:test";

import { defineMcpTool } from "./define-mcp-tool";
import { toolProviderFromTools } from "./provider";

function echoTool(name: string) {
  return defineMcpTool({
    name,
    description: `Echo ${name}`,
    ability: "drafts.read",
    input: {
      invoiceId: { type: "string", required: true, description: "Invoice id" },
    },
    handler: ({ input, session }) => ({
      invoiceId: input["invoiceId"],
      user: session?.id ?? null,
    }),
  });
}

describe("toolProviderFromTools", () => {
  test("lists names, descriptions and JSON schemas uniformly", () => {
    const provider = toolProviderFromTools([
      echoTool("invoices_list"),
      echoTool("invoices_get"),
    ]);
    expect(provider.listTools()).toEqual([
      {
        name: "invoices_list",
        description: "Echo invoices_list",
        inputJsonSchema: {
          type: "object",
          properties: {
            invoiceId: { type: "string", description: "Invoice id" },
          },
          required: ["invoiceId"],
        },
      },
      {
        name: "invoices_get",
        description: "Echo invoices_get",
        inputJsonSchema: {
          type: "object",
          properties: {
            invoiceId: { type: "string", description: "Invoice id" },
          },
          required: ["invoiceId"],
        },
      },
    ]);
  });

  test("invokes a named tool and passes the session through", async () => {
    const provider = toolProviderFromTools([echoTool("invoices_get")]);
    const result = await provider.invoke(
      "invoices_get",
      { invoiceId: "i-1" },
      { session: { id: "u-1" } }
    );
    expect(result).toEqual({ invoiceId: "i-1", user: "u-1" });
    await expect(provider.invoke("missing", {})).rejects.toThrow(
      /unknown MCP tool/
    );
  });

  test("rejects duplicate names and freezes tools once bound", () => {
    const first = echoTool("same_name");
    const second = echoTool("same_name");
    expect(() => toolProviderFromTools([first, second])).toThrow(
      /duplicate MCP tool name/
    );
    const provider = toolProviderFromTools([first]);
    expect(provider.tools).toEqual([first]);
    expect(Object.isFrozen(first)).toBe(true);
    expect(() => first.bindName("same_name")).toThrow(/frozen/);
  });
});
