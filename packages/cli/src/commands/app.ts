// M8 app commands — create, migrate*, seed, task, route:list, key:generate.
//
// Thin wrappers over package APIs: the engine code lives in the owning
// @kwiva/* package (ADR-0009); these commands only load app modules and call
// the published seam. Config is loaded through `loadAppConfig`.

import {
  assembleApp,
  bunExists,
  bunFileUrl,
  bunJoinPath,
  bunReadText,
  bunRemoveFile,
  bunResolvePath,
  bunWalkFiles,
  bunWriteText,
  discoverKind,
} from "@kwiva/core";
import {
  configureDatabase,
  migrate,
  migrateDown,
  migrateGenerate,
  migrateStatus,
  seed,
  type Migration,
} from "@kwiva/data";
import { bindRouteIds } from "@kwiva/http";
import { runTask, type Task } from "@kwiva/jobs";

import { loadAppConfig } from "../server/config-sections";

/** Load object exports from a flat folder under the app root. */
async function loadFolder<T>(
  root: string,
  folder: string
): Promise<Array<{ name: string; value: T }>> {
  const abs = bunJoinPath(root, folder);
  let files: string[];
  try {
    files = await bunWalkFiles(abs, { pattern: "*" });
  } catch {
    // `Bun.file().exists()` only sees files, so let the glob scan decide.
    return [];
  }
  const entries: Array<{ name: string; value: T }> = [];
  for (const file of files) {
    if (!/\.(ts|tsx|js)$/.test(file) || file.endsWith(".d.ts")) continue;
    const mod = (await import(bunFileUrl(bunJoinPath(abs, file)))) as Record<
      string,
      unknown
    >;
    for (const [name, value] of Object.entries(mod)) {
      if (value !== null && typeof value === "object") {
        entries.push({ name, value: value as T });
      }
    }
  }
  return entries;
}

/** Apply the app's `database` section, if present. */
async function applyDatabase(root: string): Promise<void> {
  const config = await loadAppConfig(root);
  const database = config["database"];
  if (typeof database === "object" && database !== null) {
    configureDatabase(database as Parameters<typeof configureDatabase>[0]);
  }
}

/** `kwiva migrate` — apply all migrations. */
export async function migrateCommand(root: string): Promise<void> {
  await applyDatabase(root);
  const migrations = await loadFolder<Migration>(
    root,
    "src/database/migrations"
  );
  await migrate(migrations.map((entry) => entry.value));
  console.log(
    `kwiva migrate → applied ${String(migrations.length)} migration(s)`
  );
}

/** `kwiva migrate:status` — list applied and pending migrations. */
export async function migrateStatusCommand(root: string): Promise<void> {
  await applyDatabase(root);
  const migrations = await loadFolder<Migration>(
    root,
    "src/database/migrations"
  );
  const status = await migrateStatus(migrations.map((entry) => entry.value));
  console.log(`applied: ${status.applied.join(", ") || "(none)"}`);
  console.log(`pending: ${status.pending.join(", ") || "(none)"}`);
}

/** `kwiva migrate:down` — roll back the last batch. */
export async function migrateDownCommand(root: string): Promise<void> {
  await applyDatabase(root);
  const migrations = await loadFolder<Migration>(
    root,
    "src/database/migrations"
  );
  await migrateDown(migrations.map((entry) => entry.value));
  console.log("kwiva migrate:down → rolled back last batch");
}

/** `kwiva migrate:generate` — diff model IR against the live schema. */
export async function migrateGenerateCommand(root: string): Promise<void> {
  await applyDatabase(root);
  const models = (await discoverKind(root, "models")).map((unit) => ({
    ir: (
      unit.unit as { ir: Parameters<typeof migrateGenerate>[0][number]["ir"] }
    ).ir,
    table: (unit.unit as { table: string }).table,
    name: unit.name,
  }));
  const diff = await migrateGenerate(models);
  console.log(diff.source);
  if (diff.extra.length > 0) {
    console.log(`\nunmanaged tables: ${diff.extra.join(", ")}`);
  }
}

/** Minimal structural seeder shape (the `Seeder` type is not exported). */
interface Seeder {
  handler: (ctx: { db: unknown }) => void | Promise<void>;
}

/** `kwiva seed [name]` — run all seeders or one by name. */
export async function seedCommand(root: string, only?: string): Promise<void> {
  await applyDatabase(root);
  const seeders = await loadFolder<Seeder>(root, "src/database/seeders");
  await seed(
    seeders.map((entry) => ({ name: entry.name, seeder: entry.value })),
    only
  );
  console.log(
    `kwiva seed → ran ${String(only === undefined ? seeders.length : 1)} seeder(s)`
  );
}

/** `kwiva task <name>` — run a task by its exported const name. */
export async function taskCommand(root: string, name: string): Promise<void> {
  await applyDatabase(root);
  const tasks = await discoverKind(root, "tasks");
  const found = tasks.find((unit) => unit.name === name);
  if (found === undefined) {
    throw new Error(
      `unknown task "${name}" (available: ${tasks.map((t) => t.name).join(", ") || "(none)"})`
    );
  }
  const result = await runTask(found.unit as Task);
  if (result !== undefined) console.log(result);
}

/** `kwiva route:list` — print the assembled route manifest. */
export async function routeListCommand(root: string): Promise<void> {
  await loadAppConfig(root);
  const registry = await assembleApp({ name: "cli" }, root);
  const manifest = registry.controllers.flatMap((unit) =>
    bindRouteIds(unit.name, unit.unit as Parameters<typeof bindRouteIds>[1])
  );
  for (const route of manifest) {
    console.log(
      `${route.method.padEnd(6)} ${route.fullPath.padEnd(30)} ${route.routeId ?? ""}`
    );
  }
  console.log(`\n${String(manifest.length)} route(s)`);
}

/** `kwiva key:generate` — append a fresh APP_KEY to the app's .env. */
export async function keyGenerateCommand(root: string): Promise<void> {
  const envPath = bunJoinPath(root, ".env");
  const existing = (await bunExists(envPath)) ? await bunReadText(envPath) : "";
  if (/^APP_KEY=/m.test(existing)) {
    throw new Error("APP_KEY already set in .env — remove it first to rotate");
  }
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const key = btoa(String.fromCharCode(...bytes));
  const prefix = existing.length > 0 && !existing.endsWith("\n") ? "\n" : "";
  await Bun.write(
    bunResolvePath(envPath),
    `${existing}${prefix}APP_KEY=${key}\n`,
    {
      mode: 0o600,
    }
  );
  console.log("kwiva key:generate → wrote APP_KEY to .env");
}

/** Sync existence check for files *and* directories (Bun.file only sees files). */
function pathExistsSync(path: string): boolean {
  const absolute = bunResolvePath(path);
  const slash = absolute.lastIndexOf("/");
  const cwd = slash <= 0 ? "/" : absolute.slice(0, slash);
  const name = absolute.slice(slash + 1);
  try {
    for (const _entry of new Bun.Glob(name).scanSync({
      cwd,
      onlyFiles: false,
      dot: true,
    })) {
      return true;
    }
  } catch {
    // Missing parent directory.
  }
  return false;
}

/** Create an empty folder with Bun APIs (Bun.write creates parents; drop marker). */
async function ensureFolder(folder: string): Promise<void> {
  const marker = bunJoinPath(folder, ".kwiva-dir");
  await bunWriteText(marker, "");
  await bunRemoveFile(marker);
}

/** `kwiva create <name>` — scaffold a minimal app in a new folder. */
export async function createCommand(root: string, name: string): Promise<void> {
  if (!/^[a-z][a-z0-9-]*$/.test(name)) {
    throw new Error(
      `invalid app name "${name}" (lowercase letters, digits, dashes)`
    );
  }
  const target = bunJoinPath(root, name);
  if (pathExistsSync(target)) throw new Error(`"${target}" already exists`);
  const folders = [
    "bootstrap",
    "src/config",
    "src/app/models",
    "src/app/http/controllers",
    "src/database/migrations",
    "src/database/seeders",
  ];
  for (const folder of folders) await ensureFolder(bunJoinPath(target, folder));
  const files: Record<string, string> = {
    "package.json": `${JSON.stringify(
      {
        name,
        version: "0.1.0",
        private: true,
        type: "module",
        scripts: { dev: "kwiva dev", build: "kwiva build", test: "kwiva test" },
      },
      null,
      2
    )}\n`,
    "bootstrap/app.ts": `import { defineApp } from "@kwiva/core";\n\nexport default defineApp({ name: ${JSON.stringify(name)} });\n`,
    "src/config/database.ts": `import { defineConfig } from "@kwiva/core";\n\nexport default defineConfig({ driver: "pglite" });\n`,
    "src/config/app.ts": `import { defineConfig } from "@kwiva/core";\n\nexport default defineConfig({ port: 3000 });\n`,
    "src/config/cache.ts": `import { defineConfig } from "@kwiva/core";\n\nexport default defineConfig({ driver: "memory" });\n`,
    "src/config/kv.ts": `import { defineConfig } from "@kwiva/core";\n\nexport default defineConfig({ driver: "memory" });\n`,
    "src/config/storage.ts": `import { defineConfig } from "@kwiva/core";\n\nexport default defineConfig({ tenant: { scoped: true, prefix: "tenants" } });\n`,
    "src/config/mcp.ts": `import { defineConfig } from "@kwiva/core";\n\nexport default defineConfig({ enabled: false });\n`,
    "src/database/migrations/index.ts": `/** Ordered migrations. */\nexport const migrations = [];\n`,
  };
  for (const [file, contents] of Object.entries(files)) {
    await bunWriteText(bunJoinPath(target, file), contents);
  }
  console.log(`kwiva create → scaffolded ${target}`);
}
