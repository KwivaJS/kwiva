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
      expect(manifest.dependencies["@kwivajs/core"]).toBeDefined();
      expect(manifest.dependencies["@kwivajs/http"]).toBeDefined();
      expect(manifest.dependencies["react"]).toBeDefined();
      expect(manifest.devDependencies["@kwivajs/cli"]).toBeDefined();
      expect(manifest.devDependencies["@kwivajs/testing"]).toBeDefined();
      expect(manifest.scripts["typecheck"]).toBe("tsc --noEmit");

      for (const file of [
        "tsconfig.json",
        "src/bootstrap/app.ts",
        "src/app/http/controllers/welcome.ts",
        "src/ui/layouts/root.tsx",
        "test/welcome.test.ts",
        "README.md",
        ".gitignore",
        ".env.example",
      ]) {
        expect(existsSync(join(app, file))).toBe(true);
      }
      expect(manifest.scripts["start"]).toBe("kwiva serve");
      const tsconfig = JSON.parse(
        readFileSync(join(app, "tsconfig.json"), "utf8")
      ) as { compilerOptions: { paths?: Record<string, string[]> } };
      expect(tsconfig.compilerOptions.paths?.["#/*"]).toEqual(["./src/*"]);
      const appManifest = JSON.parse(
        readFileSync(join(app, "package.json"), "utf8")
      ) as { imports?: Record<string, string> };
      expect(appManifest.imports?.["#/*"]).toBe("./src/*");
      const generated = readFileSync(join(app, "test/welcome.test.ts"), "utf8");
      expect(generated).toContain("withApp");
      expect(generated).toContain('http.get("/")');
      const rootLayout = readFileSync(
        join(app, "src/ui/layouts/root.tsx"),
        "utf8"
      );
      expect(rootLayout).toContain('from "@kwivajs/client"');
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
            name.replace("@kwivajs/", ""),
            "package.json"
          ),
          "utf8"
        )
      ) as { version: string };
      expect(String(range)).toBe(`^${pkg.version}`);
    }
  });
});
