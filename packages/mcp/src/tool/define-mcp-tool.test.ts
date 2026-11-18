import { describe, expect, test } from "bun:test";

import { defineMcpTool, registerMcpTool, toolName } from "./define-mcp-tool";
import { validateToolInput } from "./validate";
import { inputToJsonSchema } from "./input-to-json-schema";

function tool() {
  return defineMcpTool({
    ability: "invoices.read",
    description: "Draft an email",
    input: {
      invoiceId: { type: "string", required: true, description: "Invoice id" },
    },
    handler: () => ({ ok: true }),
  });
}

describe("defineMcpTool", () => {
  test("binds the const name with the Tool suffix", () => {
    const declared = tool();
    expect(declared.name).toBeUndefined();
    registerMcpTool("DraftInvoiceEmail", declared);
    expect(toolName(declared)).toBe("DraftInvoiceEmailTool");
    expect(() => registerMcpTool("Other", declared)).toThrow(/already bound/);
    expect(() => toolName(tool())).toThrow(/no name/);
  });

  test("keeps an explicit name unchanged", () => {
    expect(
      toolName(
        defineMcpTool({
          name: "invoices_list",
          ability: "invoices.list",
          handler: () => null,
        })
      )
    ).toBe("invoices_list");
  });

  test("advertises field descriptions in the JSON Schema", () => {
    const schema = inputToJsonSchema(tool().input);
    expect(schema).toEqual({
      type: "object",
      properties: {
        invoiceId: { type: "string", description: "Invoice id" },
      },
      required: ["invoiceId"],
    });
  });
});

describe("validateToolInput", () => {
  test("reports missing required fields", async () => {
    const result = await validateToolInput(tool().input, {});
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.fields).toEqual({ invoiceId: "required" });
  });

  test("accepts a valid field map payload", async () => {
    const result = await validateToolInput(tool().input, { invoiceId: "i-1" });
    expect(result).toEqual({ ok: true, value: { invoiceId: "i-1" } });
  });

  test("validates a Standard Schema and maps issue paths", async () => {
    const schema = {
      "~standard": {
        version: 1 as const,
        vendor: "test",
        validate: (value: unknown) =>
          typeof value === "object" && value !== null && "id" in value
            ? { value: value as Record<string, unknown> }
            : { issues: [{ message: "id is required", path: ["id"] }] },
      },
    };
    const bad = await validateToolInput(schema, {});
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.fields).toEqual({ id: "id is required" });
    const good = await validateToolInput(schema, { id: "x" });
    expect(good.ok).toBe(true);
  });
});
