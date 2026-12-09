// Module config (ADR-0108).
//
// `src/modules/<scope>/config.ts` may default-export a plain object. It is
// namespaced under `config.modules.<scope>` only; module config can never
// mutate a global section. Env overrides follow the global convention:
// `modules.blog.postsPerPage` → `MODULES_BLOG_POSTS_PER_PAGE`.

import { bunExists, bunFileUrl, bunJoinPath } from "../../bun-native";
import type { ConfigDefinition } from "../../config/define-config";
import { applyEnvOverrides } from "../../config/env";
import { isRecord } from "../../guards";
import { moduleFolder } from "./folders";
import type { ModuleScope } from "./types";

/** Load and merge every module's optional `config.ts`. */
export async function applyModuleConfigs(
  config: ConfigDefinition,
  modules: readonly ModuleScope[],
  root: string,
  env: Record<string, string | undefined>
): Promise<void> {
  if (modules.length === 0) return;
  const existing = config["modules"];
  const sections: Record<string, unknown> = isRecord(existing)
    ? { ...existing }
    : {};
  for (const scope of modules) {
    const file = bunJoinPath(root, moduleFolder(scope.name), "config.ts");
    if (!(await bunExists(file))) continue;
    const mod = (await import(bunFileUrl(file))) as { default?: unknown };
    if (!isRecord(mod.default)) {
      throw new TypeError(
        `module config ${moduleFolder(scope.name)}/config.ts must default-export an object`
      );
    }
    const section = { ...mod.default };
    // `applyEnvOverrides` maps `section.keyPath`; wrap the module section so
    // the scope participates: modules.blog.postsPerPage →
    // MODULES_BLOG_POSTS_PER_PAGE.
    applyEnvOverrides({ [scope.name]: section }, "modules", env);
    const previous = sections[scope.name];
    sections[scope.name] = {
      ...(isRecord(previous) ? previous : {}),
      ...section,
    };
  }
  config["modules"] = sections;
}
