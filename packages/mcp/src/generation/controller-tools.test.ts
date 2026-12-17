import { describe, expect, test } from "bun:test";

import type { ManifestEntry } from "@kwivajs/http";

import { validateMcpConfig } from "../config/mcp-config";
import { toolName } from "../tool/define-mcp-tool";
import { generateControllerTools } from "./controller-tools";
import type { ControllerExecutor } from "./controller-tools";

function entry(
  routeId: string,
  permission?: string,
  method: ManifestEntry["method"] = "POST"
): ManifestEntry {
  return {
    routeId,
    method,
    path: "/summary",
    fullPath: "/reports/summary",
    permission,
    middleware: [],
    beforeHandle: [],
    afterHandle: [],
    handler: () => null,
  } as ManifestEntry;
}

describe("generateControllerTools", () => {
  test("derives {controller}_{action} from the manifest and filters by opt-in", async () => {
    const config = validateMcpConfig({ controllers: ["Reports"] });
    const calls: string[] = [];
    const executor: ControllerExecutor = {
      async invoke(key, input) {
        calls.push(`${key}:${String(input["range"])}`);
        return { total: 42 };
      },
    };
    const tools = generateControllerTools({
      config,
      manifest: [
        entry("ReportsController.summary", "reports.read"),
        entry("OtherController.index"),
        entry("ReportsController.stream", undefined, "WS"),
      ],
      executor,
    });
    expect(tools.map(toolName)).toEqual(["reports_summary"]);
    expect(tools[0]?.ability).toBe("reports.read");
    const result = await tools[0]?.handler({
      input: { range: "week" },
      session: null,
    });
    expect(result).toEqual({ total: 42 });
    expect(calls).toEqual(["reports_summary:week"]);
  });

  test("no opt-in means no controller tools", () => {
    const config = validateMcpConfig({});
    expect(
      generateControllerTools({
        config,
        manifest: [entry("ReportsController.summary")],
      })
    ).toEqual([]);
  });
});
