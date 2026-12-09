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

  test("rejects duplicate names before freezing earlier tools", () => {
    const first = echoTool("unique_name");
    const second = echoTool("same_name");
    const third = echoTool("same_name");
    expect(() => toolProviderFromTools([first, second, third])).toThrow(
      /duplicate MCP tool name/
    );
    expect(Object.isFrozen(first)).toBe(false);
    expect(Object.isFrozen(second)).toBe(false);
  });

  test("freezes tools once bound", () => {
    const first = echoTool("same_name");
    const provider = toolProviderFromTools([first]);
    expect(provider.tools).toEqual([first]);
    expect(Object.isFrozen(first)).toBe(true);
    expect(() => first.bindName("same_name")).not.toThrow();
    expect(() => first.bindName("other_name")).toThrow(/already bound/);
  });
});
