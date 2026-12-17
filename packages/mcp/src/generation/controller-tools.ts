// Controller tool generation from the HTTP route manifest (ADR-0021 D3).
//
// Deliberate limitation: a controller handler needs the full HttpContext and
// the async HTTP pipeline. These tools carry the manifest's exact name,
// description, input schema and permission; supply a `ControllerExecutor` that
// invokes the controller (or the typed client) for the actual call.

import { toSnakeCase } from "@kwivajs/core";
import type { ManifestEntry } from "@kwivajs/http";
import type { McpInput, McpTool } from "../contract/types";
import type { ValidatedMcpConfig } from "../config/mcp-config";
import { defineMcpTool } from "../tool/define-mcp-tool";

/** Invokes a generated controller tool. The key is `{controller}_{action}`. */
export interface ControllerExecutor {
  invoke(key: string, input: Record<string, unknown>): Promise<unknown>;
}

/** Options for `generateControllerTools`. */
export interface GenerateControllerToolsOptions {
  config: ValidatedMcpConfig;
  /** Assembled HTTP route manifest; defaults to none. */
  manifest?: ManifestEntry[];
  /** Invocation seam; defaults to a clear "not configured" error. */
  executor?: ControllerExecutor;
}

function controllerAndAction(entry: ManifestEntry): {
  controller: string;
  action: string;
} {
  const parts = (entry.routeId ?? "").split(".");
  const rawController = parts[0] ?? entry.namePrefix ?? "app";
  const controller = rawController.replace(/Controller$/, "");
  const rawAction = parts[1] ?? `${entry.method}_${entry.path}`;
  return {
    controller: toSnakeCase(controller),
    action: toSnakeCase(
      rawAction.replace(/^\/+|\/+$/g, "").replace(/[/:]/g, "_")
    ),
  };
}

function optedIn(controller: string, names: string[]): boolean {
  if (names.length === 0) return false;
  return names.some(
    (name) =>
      toSnakeCase(name.replace(/Controller$/, "")) === controller ||
      name.toLowerCase() === controller.toLowerCase()
  );
}

function manifestInput(entry: ManifestEntry): McpInput {
  const schema = entry.input as
    | (NonNullable<ManifestEntry["input"]> & {
        "~standard": {
          jsonSchema?: {
            input: (o: { target: string }) => Record<string, unknown>;
          };
        };
      })
    | undefined;
  if (schema?.["~standard"].jsonSchema === undefined) return {};
  return schema as unknown as McpInput;
}

function unconfiguredExecutor(): ControllerExecutor {
  return {
    async invoke(key) {
      throw new Error(
        `controller tool "${key}" has no ControllerExecutor — wire one in generateControllerTools() to invoke the HTTP pipeline`
      );
    },
  };
}

function toolForEntry(
  entry: ManifestEntry,
  executor: ControllerExecutor
): McpTool {
  const { controller, action } = controllerAndAction(entry);
  const key = `${controller}_${action}`;
  return defineMcpTool({
    name: key,
    description:
      entry.description ??
      entry.summary ??
      `Invoke ${controller}.${action} (${entry.method} ${entry.fullPath})`,
    input: manifestInput(entry),
    ability: entry.permission ?? `${controller}.${action}`,
    handler: ({ input }) => executor.invoke(key, input),
  });
}

/** Generate `{controller}_{action}` tools from opted-in manifest entries. */
export function generateControllerTools(
  options: GenerateControllerToolsOptions
): McpTool[] {
  const executor = options.executor ?? unconfiguredExecutor();
  const tools: McpTool[] = [];
  for (const entry of options.manifest ?? []) {
    if (entry.method === "WS" || entry.handler === undefined) continue;
    const { controller } = controllerAndAction(entry);
    if (!optedIn(controller, options.config.controllers)) continue;
    tools.push(toolForEntry(entry, executor));
  }
  return tools;
}
