import { describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { planConstruct, writeConstruct } from "./generator";
import { MAKE_KINDS, MAKE_TARGETS, isMakeKind } from "./registry";

const AT = new Date(2026, 0, 2, 3, 4, 5);

describe("make registry", () => {
  test("registers one generator per construct", () => {
    expect(MAKE_KINDS).toHaveLength(19);
    expect(new Set(MAKE_KINDS).size).toBe(19);
    expect(isMakeKind("model")).toBe(true);
    expect(isMakeKind("nope")).toBe(false);
  });

  test("every target lands in its documented folder", () => {
    for (const kind of MAKE_KINDS) {
      const file = planConstruct(kind, "BlogPost", AT);
      expect(
        file.relativePath.startsWith(`${MAKE_TARGETS[kind].folder}/`)
      ).toBe(true);
      expect(file.content.length).toBeGreaterThan(0);
    }
  });
});

describe("planConstruct", () => {
  test("models keep the entity name and use the model folder", () => {
    const file = planConstruct("model", "BlogPost", AT);
    expect(file.relativePath).toBe("src/app/models/blog-post.ts");
    expect(file.content).toContain("export const BlogPost = defineModel");
  });

  test("controllers derive the route prefix and const suffix", () => {
    const file = planConstruct("controller", "Posts", AT);
    expect(file.relativePath).toBe(
      "src/app/http/controllers/posts-controller.ts"
    );
    expect(file.content).toContain("export const PostsController");
    expect(file.content).toContain('prefix: "/posts"');
  });

  test("does not duplicate a suffix the name already carries", () => {
    const file = planConstruct("controller", "PostsController", AT);
    expect(file.relativePath).toBe(
      "src/app/http/controllers/posts-controller.ts"
    );
    expect(file.content).toContain("export const PostsController");
    expect(file.content).not.toContain("PostsControllerController");
  });

  test("pages are tsx with a JSX body", () => {
    const file = planConstruct("page", "Home", AT);
    expect(file.relativePath).toBe("src/ui/pages/home-page.tsx");
    expect(file.content).toContain("<main>Home</main>");
  });

  test("commands carry their dispatch name", () => {
    const file = planConstruct("command", "SendEmail", AT);
    expect(file.relativePath).toBe("src/app/commands/send-email-command.ts");
    expect(file.content).toContain('name: "send-email"');
    expect(file.content).toContain("export const SendEmailCommand");
  });

  test("mcp tools land in src/app/mcp/tools with the Tool suffix", () => {
    const file = planConstruct("mcp-tool", "DraftInvoice", AT);
    expect(file.relativePath).toBe("src/app/mcp/tools/draft-invoice-tool.ts");
    expect(file.content).toContain("defineMcpTool");
    expect(file.content).toContain("export const DraftInvoiceTool");
  });

  test("migrations are timestamped and snake-cased", () => {
    const file = planConstruct("migration", "CreatePosts", AT);
    expect(file.relativePath).toBe(
      "src/database/migrations/20260102030405_create_posts.ts"
    );
    expect(file.content).toContain(
      'defineMigration("20260102030405_create_posts"'
    );
    expect(file.content).toContain('createTable("create_posts"');
  });

  test("config files use a default export", () => {
    const file = planConstruct("config", "mail", AT);
    expect(file.relativePath).toBe("src/config/mail.ts");
    expect(file.content).toContain("export default defineConfig");
  });

  test("rejects an empty name", () => {
    expect(() => planConstruct("model", "   ", AT)).toThrow(/name is required/);
  });
});

describe("writeConstruct", () => {
  test("creates nested folders and refuses to overwrite", () => {
    const root = mkdtempSync(join(tmpdir(), "kwiva-make-"));
    try {
      const path = writeConstruct(root, "job", "SendEmail", AT);
      expect(path).toBe("src/app/jobs/send-email-job.ts");
      const content = readFileSync(join(root, path), "utf8");
      expect(content).toContain("export const SendEmailJob = defineJob");
      expect(() => writeConstruct(root, "job", "SendEmail", AT)).toThrow(
        /already exists/
      );
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
