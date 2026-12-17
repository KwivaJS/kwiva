// M8 app commands — create, migrate*, seed, task, route:list, key:generate.
//
// Thin wrappers over package APIs: the engine code lives in the owning
// @kwivajs/* package (ADR-0009); these commands only load app modules and call
// the published seam. Config is loaded through `loadAppConfig`.

import {
  assembleApp,
  discoverAppKind,
  discoverModules,
  loadAppDefinition,
  type CommandIO,
} from "@kwivajs/core";
import {
  bunExists,
  bunFileUrl,
  bunJoinPath,
  bunReadText,
  bunRemoveFile,
  bunResolvePath,
  bunWalkFiles,
  bunWriteText,
} from "@kwivajs/core/bun-native";
import {
  configureDatabase,
  migrate,
  migrateDown,
  migrateGenerate,
  migrateStatus,
  seed,
  type Migration,
} from "@kwivajs/data";
import { bindRouteIds } from "@kwivajs/http";
import { runTask, type Task } from "@kwivajs/jobs";

import { createOutput } from "../io/output";
import { loadAppConfig } from "../server/config-sections";
import { scaffoldFiles } from "./scaffold-files";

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

/** Enabled module scopes, sorted for deterministic database ordering. */
async function sortedModules(root: string): Promise<string[]> {
  const modules = await discoverModules(root);
  return modules.map((scope) => scope.name).sort();
}

/**
 * Migrations in global → module (scope, file) order. Module ledger names are
 * suffixed `@<scope>` so timestamps still sort first and names cannot collide.
 */
async function loadMigrations(root: string): Promise<Migration[]> {
  const global = await loadFolder<Migration>(root, "src/database/migrations");
  const out = global.map((entry) => entry.value);
  for (const scope of await sortedModules(root)) {
    const entries = await loadFolder<Migration>(
      root,
      `src/modules/${scope}/database/migrations`
    );
    for (const entry of entries) {
      out.push({ ...entry.value, name: `${entry.value.name}@${scope}` });
    }
  }
  return out;
}

/** Minimal structural seeder shape (the `Seeder` type is not exported). */
interface Seeder {
  handler: (ctx: { db: unknown }) => void | Promise<void>;
}

/** Seeders in global → module order, with scoped module entry names. */
async function loadSeeders(
  root: string
): Promise<Array<{ name: string; seeder: Seeder }>> {
  const global = await loadFolder<Seeder>(root, "src/database/seeders");
  const out = global.map((entry) => ({
    name: entry.name,
    seeder: entry.value,
  }));
  for (const scope of await sortedModules(root)) {
    const entries = await loadFolder<Seeder>(
      root,
      `src/modules/${scope}/database/seeders`
    );
    for (const entry of entries) {
      out.push({ name: `${scope}:${entry.name}`, seeder: entry.value });
    }
  }
  return out;
}

/** Resolve `only` to a full entry name: exact, or one unique raw suffix. */
function resolveSeederName(
  entries: ReadonlyArray<{ name: string }>,
  only: string
): string {
  if (entries.some((entry) => entry.name === only)) return only;
  const matches = entries.filter(
    (entry) => entry.name.split(":").pop() === only
  );
  if (matches.length > 1) {
    throw new Error(
      `seeder "${only}" is ambiguous: ${matches.map((entry) => entry.name).join(", ")}`
    );
  }
  return matches[0]?.name ?? only;
}

/** `kwiva migrate` — apply all migrations. */
export async function migrateCommand(
  root: string,
  io: CommandIO = createOutput()
): Promise<void> {
  await applyDatabase(root);
  const migrations = await loadMigrations(root);
  await migrate(migrations);
  io.success(
    `kwiva migrate → applied ${String(migrations.length)} migration(s)`
  );
}

/** `kwiva migrate:status` — list applied and pending migrations. */
export async function migrateStatusCommand(
  root: string,
  io: CommandIO = createOutput()
): Promise<void> {
  await applyDatabase(root);
  const migrations = await loadMigrations(root);
  const status = await migrateStatus(migrations);
  io.table(
    ["State", "Migrations"],
    [
      ["applied", status.applied.join(", ") || "(none)"],
      ["pending", status.pending.join(", ") || "(none)"],
    ]
  );
}

/** `kwiva migrate:down` — roll back the last batch. */
export async function migrateDownCommand(
  root: string,
  io: CommandIO = createOutput()
): Promise<void> {
  await applyDatabase(root);
  const migrations = await loadMigrations(root);
  await migrateDown(migrations);
  io.success("kwiva migrate:rollback → rolled back last batch");
}

/** `kwiva migrate:generate` — diff model IR against the live schema. */
export async function migrateGenerateCommand(
  root: string,
  io: CommandIO = createOutput()
): Promise<void> {
  await applyDatabase(root);
  const models = (await discoverAppKind(root, "models")).map((unit) => ({
    ir: (
      unit.unit as { ir: Parameters<typeof migrateGenerate>[0][number]["ir"] }
    ).ir,
    table: (unit.unit as { table: string }).table,
    name: unit.name,
  }));
  const diff = await migrateGenerate(models);
  io.line(diff.source);
  if (diff.extra.length > 0) {
    io.warn(`unmanaged tables: ${diff.extra.join(", ")}`);
  }
}

/** `kwiva seed [name]` — run all seeders or one by name. */
export async function seedCommand(
  root: string,
  only?: string,
  io: CommandIO = createOutput()
): Promise<void> {
  await applyDatabase(root);
  const seeders = await loadSeeders(root);
  const target =
    only === undefined ? undefined : resolveSeederName(seeders, only);
  await seed(seeders, target);
  io.success(
    `kwiva db:seed → ran ${String(target === undefined ? seeders.length : 1)} seeder(s)`
  );
}

/** `kwiva task <name>` — run a task by its exported const name. */
export async function taskCommand(
  root: string,
  name: string,
  io: CommandIO = createOutput()
): Promise<void> {
  await applyDatabase(root);
  const tasks = await discoverAppKind(root, "tasks");
  const matches = tasks.filter((unit) => unit.name === name);
  if (matches.length === 0) {
    throw new Error(
      `unknown task "${name}" (available: ${tasks.map((t) => t.name).join(", ") || "(none)"})`
    );
  }
  if (matches.length > 1) {
    throw new Error(
      `task "${name}" is declared in multiple modules: ${matches.map((unit) => unit.module?.name ?? "global").join(", ")}`
    );
  }
  const result = await runTask(matches[0]!.unit as Task);
  if (result !== undefined) io.line(String(result));
}

export interface RouteRow {
  readonly method: string;
  readonly path: string;
  readonly name: string;
}

export interface RouteListOptions {
  readonly json?: boolean;
  readonly method?: string;
  readonly path?: string;
  readonly name?: string;
}

/** Assemble the route manifest and normalize it for listing. */
export async function collectRoutes(root: string): Promise<RouteRow[]> {
  await loadAppConfig(root);
  const registry = await assembleApp(
    await loadAppDefinition(root, "cli"),
    root
  );
  return registry.controllers
    .flatMap((unit) =>
      bindRouteIds(unit.name, unit.unit as Parameters<typeof bindRouteIds>[1])
    )
    .map((route) => ({
      method: route.method.toUpperCase(),
      path: route.fullPath,
      name: route.routeId ?? "",
    }));
}

/** `kwiva route:list` — print the assembled route manifest. */
export async function routeListCommand(
  root: string,
  io: CommandIO = createOutput(),
  options: RouteListOptions = {}
): Promise<void> {
  let rows = await collectRoutes(root);
  if (options.method !== undefined && options.method.length > 0) {
    const method = options.method.toUpperCase();
    rows = rows.filter((row) => row.method === method);
  }
  if (options.path !== undefined && options.path.length > 0) {
    rows = rows.filter((row) => row.path.includes(options.path!));
  }
  if (options.name !== undefined && options.name.length > 0) {
    rows = rows.filter((row) => row.name.includes(options.name!));
  }
  if (options.json === true) {
    io.json(rows);
    return;
  }
  io.table(
    ["Method", "Path", "Name"],
    rows.map((row) => [row.method, row.path, row.name])
  );
  io.line(`${String(rows.length)} route(s)`);
}

/** `kwiva key:generate` — append (or rotate) APP_KEY in the app's .env. */
export async function keyGenerateCommand(
  root: string,
  force = false,
  io: CommandIO = createOutput()
): Promise<void> {
  const envPath = bunJoinPath(root, ".env");
  const existing = (await bunExists(envPath)) ? await bunReadText(envPath) : "";
  if (/^APP_KEY=/m.test(existing) && !force) {
    throw new Error("APP_KEY already set in .env — pass --force to rotate");
  }
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const key = btoa(String.fromCharCode(...bytes));
  const base = force
    ? existing.replace(/^APP_KEY=.*$/m, "").replace(/\n{2,}/g, "\n")
    : existing;
  const prefix = base.length > 0 && !base.endsWith("\n") ? "\n" : "";
  await Bun.write(bunResolvePath(envPath), `${base}${prefix}APP_KEY=${key}\n`, {
    mode: 0o600,
  });
  io.success("kwiva key:generate → wrote APP_KEY to .env");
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
export async function createCommand(
  root: string,
  name: string,
  io: CommandIO = createOutput()
): Promise<void> {
  if (!/^[a-z][a-z0-9-]*$/.test(name)) {
    throw new Error(
      `invalid app name "${name}" (lowercase letters, digits, dashes)`
    );
  }
  const target = bunJoinPath(root, name);
  if (pathExistsSync(target)) throw new Error(`"${target}" already exists`);
  const folders = [
    "src/bootstrap",
    "src/config",
    "src/app/models",
    "src/app/services",
    "src/app/http/controllers",
    "src/app/http/middleware",
    "src/app/http/contracts",
    "src/app/jobs",
    "src/app/events",
    "src/app/listeners",
    "src/app/policies",
    "src/app/tasks",
    "src/ui/pages",
    "src/ui/layouts",
    "src/database/migrations",
    "src/database/seeders",
    "test",
  ];
  for (const folder of folders) await ensureFolder(bunJoinPath(target, folder));
  for (const [file, contents] of Object.entries(scaffoldFiles(name))) {
    await bunWriteText(bunJoinPath(target, file), contents);
  }
  io.success(`kwiva create → scaffolded ${target}`);
}
