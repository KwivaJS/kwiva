import { describe, expect, test } from "bun:test";

import { validateMcpConfig } from "../config/mcp-config";
import { toolName } from "../tool/define-mcp-tool";
import {
  registerInternalModel,
  registerInvoiceModel,
} from "../tests/fixtures/model";
import { generateModelTools } from "./model-tools";
import type { ModelToolExecutor } from "./model-tools";

function executor(): ModelToolExecutor {
  return {
    async list() {
      return [];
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

describe("generateModelTools", () => {
  test("generates all five CRUD tools with abilities", () => {
    registerInvoiceModel();
    const config = validateMcpConfig({ models: ["Invoice"] });
    const tools = generateModelTools({ config, executor: executor() });
    expect(tools.map(toolName)).toEqual([
      "invoices_list",
      "invoices_get",
      "invoices_create",
      "invoices_update",
      "invoices_delete",
    ]);
    expect(tools.map((tool) => tool.ability)).toEqual([
      "invoices.list",
      "invoices.get",
      "invoices.create",
      "invoices.update",
      "invoices.delete",
    ]);
  });

  test("readOnly hides the mutation tools", () => {
    registerInvoiceModel();
    const config = validateMcpConfig({ models: ["Invoice"], readOnly: true });
    const tools = generateModelTools({ config, executor: executor() });
    expect(tools.map(toolName)).toEqual(["invoices_list", "invoices_get"]);
  });

  test("derives descriptions and input fields from model metadata", () => {
    registerInvoiceModel();
    const config = validateMcpConfig({ models: ["Invoice"] });
    const [listTool, , createTool] = generateModelTools({
      config,
      executor: executor(),
    });
    expect(listTool?.description).toContain("amount: Total amount in cents");
    expect(listTool?.description).toContain("memo: Free text memo");
    const input = createTool?.input as Record<string, { description?: string }>;
    expect(input["amount"]?.description).toBe("Total amount in cents");
    expect(input["memo"]?.description).toBe("Free text memo");
  });

  test("excludes models whose REST routes are disabled", () => {
    registerInternalModel();
    const config = validateMcpConfig({ models: ["InternalNote"] });
    expect(generateModelTools({ config, executor: executor() })).toEqual([]);
  });
});
