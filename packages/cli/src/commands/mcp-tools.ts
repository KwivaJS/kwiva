// Custom MCP tools declared under the global and module `mcp/tools/` folders.
// Shared by `kwiva mcp` and `kwiva doctor`.

import { discoverModules } from "@kwivajs/core";
import {
  bunFileUrl,
  bunJoinPath,
  bunResolvePath,
} from "@kwivajs/core/bun-native";
import { registerMcpTool, type McpTool } from "@kwivajs/mcp";

/** Custom-tool folders: the global tree plus each feature module. */
async function mcpToolFolders(root: string): Promise<string[]> {
  const folders = ["src/app/mcp/tools"];
  for (const scope of await discoverModules(root)) {
    folders.push(`src/modules/${scope.name}/mcp/tools`);
  }
  return folders;
}

/** Load custom tools declared under the global and module `mcp/tools/`. */
export async function loadCustomTools(root: string): Promise<McpTool[]> {
  const tools: McpTool[] = [];
  const seen = new Map<string, string>();
  const glob = new Bun.Glob("**/*.{ts,tsx}");
  for (const folder of await mcpToolFolders(root)) {
    const dir = bunResolvePath(root, folder);
    let entries: string[] = [];
    try {
      entries = [...glob.scanSync(dir)];
    } catch {
      continue; // folder absent
    }
    for (const entry of entries.sort()) {
      if (entry.endsWith(".test.ts")) continue;
      const source = bunJoinPath(folder, entry);
      const mod = (await import(bunFileUrl(bunJoinPath(dir, entry)))) as Record<
        string,
        unknown
      >;
      for (const [name, value] of Object.entries(mod)) {
        if (typeof value !== "object" || value === null) continue;
        const candidate = value as {
          name?: unknown;
          input?: unknown;
          handler?: unknown;
        };
        if (
          typeof candidate.name === "string" &&
          candidate.input !== undefined &&
          typeof candidate.handler === "function"
        ) {
          const previous = seen.get(candidate.name);
          if (previous !== undefined) {
            throw new Error(
              `duplicate MCP tool "${candidate.name}" (${previous} vs ${source})`
            );
          }
          seen.set(candidate.name, source);
          tools.push(registerMcpTool(name, value as McpTool));
        }
      }
    }
  }
  return tools;
}
