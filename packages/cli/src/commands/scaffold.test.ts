// `kwiva new` scaffold contract (R-10): a fresh app has dependencies, a
// tsconfig, a server entry, a real first test and documentation.

import { describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { createCommand } from "./app";
import { SCAFFOLD_VERSIONS } from "./scaffold-versions";

describe("kwiva new scaffold", () => {
  test("writes a runnable app tree with no manual edits", async () => {
    const root = mkdtempSync(join(tmpdir(), "kwiva-scaffold-"));
    try {
      await createCommand(root, "demo-app");
      const app = join(root, "demo-app");
      const manifest = JSON.parse(
        readFileSync(join(app, "package.json"), "utf8")
      ) as {
        dependencies: Record<string, string>;
        devDependencies: Record<string, string>;
        scripts: Record<string, string>;
      };
      expect(manifest.dependencies["@kwiva/core"]).toBeDefined();
      expect(manifest.dependencies["@kwiva/http"]).toBeDefined();
      expect(manifest.dependencies["react"]).toBeDefined();
      expect(manifest.devDependencies["@kwiva/cli"]).toBeDefined();
      expect(manifest.devDependencies["@kwiva/testing"]).toBeDefined();
      expect(manifest.scripts["typecheck"]).toBe("tsc --noEmit");

      for (const file of [
        "tsconfig.json",
        "bootstrap/app.ts",
        "bootstrap/server.ts",
        "src/app/http/controllers/welcome.ts",
        "src/ui/layouts/root.tsx",
        "test/welcome.test.ts",
        "README.md",
        ".gitignore",
        ".env.example",
      ]) {
        expect(existsSync(join(app, file))).toBe(true);
      }
      const server = readFileSync(join(app, "bootstrap/server.ts"), "utf8");
      expect(server).toContain('from "@kwiva/cli"');
      expect(server).toContain("startApp");
      const generated = readFileSync(join(app, "test/welcome.test.ts"), "utf8");
      expect(generated).toContain("withApp");
      expect(generated).toContain('http.get("/")');
      const rootLayout = readFileSync(
        join(app, "src/ui/layouts/root.tsx"),
        "utf8"
      );
      expect(rootLayout).toContain('from "@kwiva/client"');
      expect(rootLayout).toContain("<ClientProvider");
      expect(rootLayout).toContain("dehydratedState={queryState");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test("scaffold versions match the packages being released", async () => {
    for (const [name, range] of Object.entries(SCAFFOLD_VERSIONS)) {
      const pkg = JSON.parse(
        readFileSync(
          join(
            import.meta.dir,
            "../../../..",
            "packages",
            name.replace("@kwiva/", ""),
            "package.json"
          ),
          "utf8"
        )
      ) as { version: string };
      expect(String(range)).toBe(`^${pkg.version}`);
    }
  });
});
