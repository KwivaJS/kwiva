import { afterEach, describe, expect, test } from "bun:test";
import { resetRegistry } from "@kwivajs/data";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";

import { ensurePanelPages } from "./ensure-pages";

// The model registry is process-global; other test files in this package
// register the same model names, so start each file from a clean registry.
resetRegistry();

const roots: string[] = [];

afterEach(() => {
  for (const root of roots.splice(0))
    rmSync(root, { recursive: true, force: true });
});

async function fixture(
  enabled = true,
  extraPanels: readonly string[] = [],
  modelName = "Post"
): Promise<string> {
  const root = mkdtempSync(join(import.meta.dir, "..", "..", ".tmp-panel-"));
  roots.push(root);
  const write = async (path: string, source: string) => {
    await Bun.write(join(root, path), source);
  };
  await write(
    "src/config/panel.ts",
    `import { defineConfig } from "@kwivajs/core";\nexport default defineConfig({ enabled: ${String(enabled)}, route: "/panel" });\n`
  );
  for (const [index, route] of extraPanels.entries()) {
    await write(
      `src/app/panel/panels/panel-${String(index)}.ts`,
      `import { definePanel } from "@kwivajs/panel";\nexport const Panel${String(index)} = definePanel({ label: "Extra ${String(index)}", route: "${route}" });\n`
    );
  }
  await write(
    "src/app/models/post.ts",
    `import { defineModel } from "@kwivajs/data";\nexport const ${modelName} = defineModel((f) => ({ id: f.id(), title: f.string() }));\n`
  );
  await write(
    "src/app/panel/resources/post-resource.ts",
    `import { definePanelResource } from "@kwivajs/panel";\nimport { ${modelName} } from "../../models/post";\nexport const ${modelName}Resource = definePanelResource({ model: ${modelName}, label: "Posts", slug: "posts" });\n`
  );
  return root;
}

describe("ensurePanelPages", () => {
  test("emits concrete pages under src/ui/pages/panel and is idempotent", async () => {
    const root = await fixture();
    const written = await ensurePanelPages(root);
    expect(written).toContain("panel/index.tsx");
    expect(written).toContain("panel/posts/index.tsx");
    expect(written).toContain("panel/posts/$id/edit.tsx");
    expect(written).toContain("panel/nav.gen.ts");
    const file = join(root, "src/.kwiva/pages/panel/posts/index.tsx");
    const first = await Bun.file(file).text();
    expect(first).toContain("createGeneratedPage");
    await ensurePanelPages(root);
    expect(await Bun.file(file).text()).toBe(first);
  });

  test("every additional panel base gets a dashboard index", async () => {
    const root = await fixture(true, ["/admin"], "AdminPost");
    const written = await ensurePanelPages(root);
    expect(written).toContain("panel/index.tsx");
    expect(written).toContain("admin/index.tsx");
    const extra = await Bun.file(
      join(root, "src/.kwiva/pages/admin/index.tsx")
    ).text();
    expect(extra).toContain('"dashboard"');
    // Shared resources stay under the primary base only.
    expect(written.some((file) => file.startsWith("admin/posts"))).toBe(false);
  });

  test("does nothing when Panel is disabled", async () => {
    const root = await fixture(false, [], "DisabledPost");
    expect(await ensurePanelPages(root)).toEqual([]);
  });
});
