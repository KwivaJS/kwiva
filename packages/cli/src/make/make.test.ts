import { describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { createOutput } from "../io/output";
import { planConstruct, writeConstruct } from "./generator";
import { MAKE_KINDS, MAKE_TARGETS, isMakeKind } from "./registry";
import { applyMake } from "./run";

const AT = new Date(2026, 0, 2, 3, 4, 5);

describe("make registry", () => {
  test("registers one generator per construct", () => {
    expect(MAKE_KINDS).toHaveLength(20);
    expect(new Set(MAKE_KINDS).size).toBe(20);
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
    expect(file.content).toContain('signature: "send-email"');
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

  test("rejects an empty or reserved name", () => {
    expect(() => planConstruct("model", "   ", AT)).toThrow(/name is required/);
    expect(() => planConstruct("model", "class", AT)).toThrow(/reserved/);
  });

  test("supports nested construct paths", () => {
    const file = planConstruct("model", "Admin/User", AT);
    expect(file.relativePath).toBe("src/app/models/admin/user.ts");
    expect(file.content).toContain("export const User = defineModel");
  });
});

describe("writeConstruct", () => {
  test("creates nested folders and refuses to overwrite", async () => {
    const root = mkdtempSync(join(tmpdir(), "kwiva-make-"));
    try {
      const result = await writeConstruct(root, "job", "SendEmail", {}, AT);
      expect(result).toEqual({
        relativePath: "src/app/jobs/send-email-job.ts",
        created: true,
      });
      const content = readFileSync(join(root, result.relativePath), "utf8");
      expect(content).toContain("export const SendEmailJob = defineJob");
      await expect(
        writeConstruct(root, "job", "SendEmail", {}, AT)
      ).rejects.toThrow(/already exists/);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test("supports force and dry-run", async () => {
    const root = mkdtempSync(join(tmpdir(), "kwiva-make-"));
    try {
      const first = await writeConstruct(root, "job", "SendEmail", {}, AT);
      const forced = await writeConstruct(
        root,
        "job",
        "SendEmail",
        { force: true },
        AT
      );
      expect(forced.created).toBe(true);
      const dry = await writeConstruct(
        root,
        "job",
        "Draft",
        { dryRun: true },
        AT
      );
      expect(dry.created).toBe(false);
      expect(() => readFileSync(join(root, dry.relativePath))).toThrow();
      expect(first.relativePath).toBe(forced.relativePath);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

describe("applyMake", () => {
  test("make:model companions and nested paths", async () => {
    const root = mkdtempSync(join(tmpdir(), "kwiva-make-"));
    try {
      const io = createOutput({ buffer: true, color: false });
      const code = await applyMake(
        root,
        "make:model",
        "Admin/User",
        {
          migration: true,
          factory: true,
          seeder: true,
          controller: true,
          policy: true,
          test: true,
        },
        io
      );
      expect(code).toBe(0);
      expect(existsSync(join(root, "src/app/models/admin/user.ts"))).toBe(true);
      expect(
        existsSync(join(root, "src/database/factories/admin/user-factory.ts"))
      ).toBe(true);
      expect(
        existsSync(join(root, "src/database/seeders/admin/user-seeder.ts"))
      ).toBe(true);
      expect(
        existsSync(
          join(root, "src/app/http/controllers/admin/user-controller.ts")
        )
      ).toBe(true);
      expect(
        existsSync(join(root, "src/app/policies/admin/user-policy.ts"))
      ).toBe(true);
      expect(existsSync(join(root, "src/database/migrations"))).toBe(true);
      expect(io.text()).toContain("created src/app/models/admin/user.ts");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test("make:crud emits all companions", async () => {
    const root = mkdtempSync(join(tmpdir(), "kwiva-make-"));
    try {
      const code = await applyMake(
        root,
        "make:crud",
        "Post",
        {},
        createOutput({ buffer: true, color: false })
      );
      expect(code).toBe(0);
      expect(existsSync(join(root, "src/app/models/post.ts"))).toBe(true);
      expect(
        existsSync(join(root, "src/database/factories/post-factory.ts"))
      ).toBe(true);
      expect(
        existsSync(join(root, "src/app/http/controllers/post-controller.ts"))
      ).toBe(true);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test("generated tests import the construct instead of asserting true", async () => {
    const root = mkdtempSync(join(tmpdir(), "kwiva-make-test-"));
    try {
      const code = await applyMake(
        root,
        "make:model",
        "Post",
        { test: true },
        createOutput({ buffer: true, color: false })
      );
      expect(code).toBe(0);
      const source = readFileSync(join(root, "test/post.test.ts"), "utf8");
      expect(source).toContain(
        'import * as generated from "../src/app/models/post"'
      );
      expect(source).not.toContain("expect(true)");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test("dry-run does not write and missing name can ask", async () => {
    const root = mkdtempSync(join(tmpdir(), "kwiva-make-"));
    try {
      const io = createOutput({ buffer: true, color: false });
      const code = await applyMake(
        root,
        "make:model",
        undefined,
        { dryRun: true, ask: async () => "Post" },
        io
      );
      expect(code).toBe(0);
      expect(existsSync(join(root, "src/app/models/post.ts"))).toBe(false);
      expect(io.text()).toContain("would create");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
