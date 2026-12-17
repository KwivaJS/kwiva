import { describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import type { ConfigDefinition } from "../../config/define-config";
import { assembleModules } from "../assemble-modules";
import { createKernel } from "../kernel";
import { loadAppDefinition } from "../load-app-definition";
import { applyModuleConfigs } from "./config";

function makeRoot(): string {
  return mkdtempSync(join(tmpdir(), "kwiva-assembly-"));
}

function write(root: string, relative: string, content: string): void {
  const path = join(root, relative);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
}

function moduleFile(
  prefix?: string,
  extra = "",
  identity = "BlogModule"
): string {
  const fields = [
    'kind: "module" as const',
    prefix === undefined ? "" : `prefix: ${JSON.stringify(prefix)}`,
    extra,
  ].filter(Boolean);
  return `export const ${identity} = { ${fields.join(", ")} };\n`;
}

function adminModuleFile(prefix?: string): string {
  return moduleFile(prefix, "", "AdminModule");
}

function controller(name: string, prefix: string): string {
  return `export const ${name} = {
  prefix: ${JSON.stringify(prefix)},
  routes: [{ method: "GET", path: "/", fullPath: ${JSON.stringify(prefix)}, middleware: [] }],
};
`;
}

describe("assembleModules identity and routing", () => {
  test("two modules may export the same controller const", async () => {
    const root = makeRoot();
    try {
      write(root, "src/modules/blog/module.ts", moduleFile("/blog"));
      write(root, "src/modules/admin/module.ts", adminModuleFile("/admin"));
      write(
        root,
        "src/modules/blog/http/controllers/posts.ts",
        controller("PostsController", "/posts")
      );
      write(
        root,
        "src/modules/admin/http/controllers/posts.ts",
        controller("PostsController", "/posts")
      );
      const assembly = await assembleModules({ name: "app" }, root);
      const names = assembly.registry.controllers
        .map((unit) => unit.name)
        .sort();
      expect(names).toEqual(["admin.PostsController", "blog.PostsController"]);
      const paths = assembly.registry.controllers
        .map(
          (unit) =>
            (unit.unit as { routes: Array<{ fullPath: string }> }).routes[0]
              ?.fullPath
        )
        .sort();
      expect(paths).toEqual(["/admin/posts", "/blog/posts"]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test("page routes and explicit page paths get the module prefix", async () => {
    const root = makeRoot();
    try {
      write(root, "src/modules/blog/module.ts", moduleFile("/blog"));
      write(
        root,
        "src/modules/blog/ui/pages/index.ts",
        'export const IndexPage = { kind: "page", render: () => "" };\n'
      );
      write(
        root,
        "src/modules/blog/ui/pages/about.ts",
        'export const AboutPage = { kind: "page", path: "/about", render: () => "" };\n'
      );
      const assembly = await assembleModules({ name: "app" }, root);
      const pages = assembly.registry.pages;
      expect(pages.find((unit) => unit.name === "IndexPage")?.route).toBe(
        "/blog"
      );
      const about = pages.find((unit) => unit.name === "AboutPage");
      expect((about?.unit as { path?: string }).path).toBe("/blog/about");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test("module middleware is prepended and local string refs resolve", async () => {
    const root = makeRoot();
    try {
      write(
        root,
        "src/modules/blog/module.ts",
        moduleFile("/blog", 'middleware: [{ tag: "module" }]')
      );
      write(
        root,
        "src/modules/blog/http/middleware/auth.ts",
        'export const AuthMiddleware = { tag: "auth" };\n'
      );
      write(
        root,
        "src/modules/blog/http/controllers/posts.ts",
        `export const PostsController = {
  prefix: "/posts",
  routes: [{ method: "GET", path: "/", fullPath: "/posts", middleware: ["AuthMiddleware"] }],
};
`
      );
      const assembly = await assembleModules({ name: "app" }, root);
      const controller = assembly.registry.controllers[0]?.unit as {
        routes: Array<{ middleware: unknown[] }>;
      };
      expect(controller.routes[0]?.middleware).toEqual([
        { tag: "module" },
        { tag: "auth" },
      ]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test("services are keyed by scoped name", async () => {
    const root = makeRoot();
    try {
      write(root, "src/modules/blog/module.ts", moduleFile());
      write(
        root,
        "src/modules/blog/services/greeter.ts",
        "export const Greeter = { create: () => ({}) };\n"
      );
      const assembly = await assembleModules({ name: "app" }, root);
      expect(assembly.registry.services.map((unit) => unit.name)).toEqual([
        "blog.Greeter",
      ]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

describe("assembleModules collisions", () => {
  test("model const names must be globally unique", async () => {
    const root = makeRoot();
    try {
      write(root, "src/modules/blog/module.ts", moduleFile());
      write(root, "src/modules/admin/module.ts", adminModuleFile());
      write(
        root,
        "src/modules/blog/models/post.ts",
        "export const Post = { bindName() {} };\n"
      );
      write(
        root,
        "src/modules/admin/models/post.ts",
        "export const Post = { bindName() {} };\n"
      );
      await expect(assembleModules({ name: "app" }, root)).rejects.toThrow(
        /duplicate model "Post"/
      );
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test("policy resources must be globally unique", async () => {
    const root = makeRoot();
    try {
      write(root, "src/modules/blog/module.ts", moduleFile());
      write(root, "src/modules/admin/module.ts", adminModuleFile());
      write(
        root,
        "src/modules/blog/policies/posts-policy.ts",
        "export const PostsPolicy = { view: () => true };\n"
      );
      write(
        root,
        "src/modules/admin/policies/posts-policy.ts",
        "export const PostsPolicy = { view: () => true };\n"
      );
      await expect(assembleModules({ name: "app" }, root)).rejects.toThrow(
        /duplicate policy "posts"/
      );
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test("event runtime names must be unique", async () => {
    const root = makeRoot();
    try {
      write(root, "src/modules/blog/module.ts", moduleFile());
      write(root, "src/modules/admin/module.ts", adminModuleFile());
      write(
        root,
        "src/modules/blog/events/created.ts",
        'export const CreatedEvent = { name: "TodoCreated" };\n'
      );
      write(
        root,
        "src/modules/admin/events/created.ts",
        'export const CreatedEvent = { name: "TodoCreated" };\n'
      );
      await expect(assembleModules({ name: "app" }, root)).rejects.toThrow(
        /duplicate event "TodoCreated"/
      );
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

describe("module config and kernel", () => {
  test("module config is namespaced under config.modules", async () => {
    const root = makeRoot();
    try {
      write(root, "src/modules/blog/module.ts", moduleFile());
      write(
        root,
        "src/modules/blog/config.ts",
        "export default { postsPerPage: 20 };\n"
      );
      const assembly = await assembleModules({ name: "app" }, root);
      const config: ConfigDefinition = {};
      await applyModuleConfigs(config, assembly.modules, root, {});
      const modules = config["modules"] as Record<
        string,
        { postsPerPage?: number }
      >;
      expect(modules["blog"]?.postsPerPage).toBe(20);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test("env overrides follow MODULES_<SCOPE>_<KEY>", async () => {
    const root = makeRoot();
    try {
      write(root, "src/modules/blog/module.ts", moduleFile());
      write(
        root,
        "src/modules/blog/config.ts",
        "export default { postsPerPage: 20 };\n"
      );
      const assembly = await assembleModules({ name: "app" }, root);
      const config: ConfigDefinition = {};
      await applyModuleConfigs(config, assembly.modules, root, {
        MODULES_BLOG_POSTS_PER_PAGE: "42",
      });
      const modules = config["modules"] as Record<
        string,
        { postsPerPage?: number }
      >;
      expect(modules["blog"]?.postsPerPage).toBe(42);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test("kernel exposes modules, scoped services, context bags and config", async () => {
    const root = makeRoot();
    try {
      write(
        root,
        "src/modules/blog/module.ts",
        moduleFile(
          undefined,
          'state: { fromModule: true }, decorate: { tag: "module" }'
        )
      );
      write(
        root,
        "src/modules/blog/services/greeter.ts",
        "export const Greeter = { create: () => ({ hi: true }) };\n"
      );
      write(
        root,
        "src/modules/blog/config.ts",
        "export default { postsPerPage: 5 };\n"
      );
      const kernel = await createKernel({ root });
      try {
        expect(kernel.modules.map((scope) => scope.name)).toEqual(["blog"]);
        expect(kernel.services["blog.Greeter"]).toEqual({ hi: true });
        expect(kernel.appCtx.state["fromModule"]).toBe(true);
        expect(kernel.appCtx.decorate["tag"]).toBe("module");
        const modules = kernel.config["modules"] as Record<
          string,
          { postsPerPage?: number }
        >;
        expect(modules["blog"]?.postsPerPage).toBe(5);
      } finally {
        await kernel.dispose();
      }
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

describe("loadAppDefinition", () => {
  test("falls back to a name-only definition without an app definition", async () => {
    const root = makeRoot();
    try {
      expect(await loadAppDefinition(root, "fallback")).toEqual({
        name: "fallback",
      });
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test("imports the app record from src/bootstrap/app.ts", async () => {
    const root = makeRoot();
    try {
      write(
        root,
        "src/bootstrap/app.ts",
        'export const app = { name: "loaded", modules: [] };\n'
      );
      const app = await loadAppDefinition(root);
      expect(app.name).toBe("loaded");
      expect(app.modules).toEqual([]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test("ignores a root-level bootstrap/app.ts", async () => {
    const root = makeRoot();
    try {
      write(
        root,
        "bootstrap/app.ts",
        'export const app = { name: "legacy" };\n'
      );
      expect((await loadAppDefinition(root, "fallback")).name).toBe("fallback");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
