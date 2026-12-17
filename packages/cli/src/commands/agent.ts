// Agent-first CLI commands (W7-08, PAR-050): request, snapshot, diff, benchmark.
// Handlers run the app in-process through an injectable `AgentRuntime`, so
// tests never open a port or hit the network; `agentCommands` is registered
// by the CLI afterwards.

import {
  defineCommand,
  KwivaError,
  type CommandArgValue,
  type CommandDefinition,
  type CommandIO,
  type ParsedOptionValue,
} from "@kwiva/core";
import { bunReadText, bunWriteText } from "@kwiva/core/bun-native";

import {
  compareSnapshots,
  hasRouteParams,
  matchesRoutePattern,
  parseSnapshot,
  type SnapshotDiff,
  type SnapshotEntry,
} from "../server/prerender";

export type { SnapshotDiff, SnapshotEntry } from "../server/prerender";

/** A booted app handle; the default adapter wraps `bootAppFromRoot`. */
export interface AgentApp {
  readonly manifest: ReadonlyArray<{ method: string; fullPath: string }>;
  handle(request: Request): Promise<Response>;
  shutdown?(): Promise<void>;
}

/** Injectable boot seam (tests pass a fake). */
export interface AgentRuntime {
  readonly boot: (root: string) => Promise<AgentApp>;
  readonly root?: () => string;
}

/** In-process dispatch timing summary. */
export interface BenchmarkResult {
  readonly path: string;
  readonly runs: number;
  readonly mean: number;
  readonly p50: number;
  readonly p95: number;
  readonly min: number;
  readonly max: number;
}

const LOCAL_ORIGIN = "http://localhost";
const SELECTED_HEADERS = [
  "content-type",
  "content-length",
  "cache-control",
  "etag",
  "location",
  "x-cache",
] as const;
const VOLATILE_HEADERS = new Set(["date", "age", "x-request-id", "set-cookie"]);

const defaultRuntime: AgentRuntime = {
  root: () => process.cwd(),
  boot: async (root) => {
    const { bootAppFromRoot } = await import("@kwiva/testing/boot");
    const booted = await bootAppFromRoot({ root, name: "agent" });
    return {
      manifest: booted.manifest,
      handle: (request) => booted.server.handle(request),
      shutdown: () => booted.shutdown(),
    };
  },
};

const rootOf = (runtime: AgentRuntime): string =>
  runtime.root?.() ?? process.cwd();

function requireString(value: CommandArgValue, name: string): string {
  if (typeof value === "string" && value.length > 0) return value;
  if (Array.isArray(value) && value.length > 0) return value[0]!;
  throw new KwivaError("BAD_REQUEST", `missing required argument ${name}`);
}

/** Any explicitly supplied value except the falsy literals counts as on. */
const flagOf = (value: ParsedOptionValue): boolean =>
  value !== undefined && value !== false && value !== "false" && value !== "0";

const requestUrl = (path: string): string =>
  /^https?:\/\//i.test(path)
    ? path
    : `${LOCAL_ORIGIN}${path.startsWith("/") ? path : `/${path}`}`;

/** Run `work` against one in-process boot, always shutting it down. */
async function withApp<T>(
  runtime: AgentRuntime,
  work: (app: AgentApp) => Promise<T>
): Promise<T> {
  const app = await runtime.boot(rootOf(runtime));
  try {
    return await work(app);
  } finally {
    await app.shutdown?.();
  }
}

function parseHeaders(value: ParsedOptionValue): Headers {
  const headers = new Headers();
  const list =
    value === undefined ? [] : Array.isArray(value) ? value : [value];
  for (const entry of list) {
    if (typeof entry !== "string") continue;
    const colon = entry.indexOf(":");
    if (colon <= 0) {
      throw new KwivaError(
        "BAD_REQUEST",
        `--header expects "Name: value", got ${JSON.stringify(entry)}`
      );
    }
    headers.set(entry.slice(0, colon).trim(), entry.slice(colon + 1).trim());
  }
  return headers;
}

function buildRequest(
  path: string,
  method: string,
  headers: Headers,
  body: string | undefined
): Request {
  const upper = method.toUpperCase();
  const init: RequestInit = { method: upper, headers };
  if (body !== undefined && upper !== "GET" && upper !== "HEAD") {
    init.body = body;
    if (!headers.has("content-type")) {
      try {
        JSON.parse(body);
        headers.set("content-type", "application/json");
      } catch {
        // Not JSON: leave the header to the caller.
      }
    }
  }
  return new Request(requestUrl(path), init);
}

const allHeaders = (headers: Headers): Record<string, string> =>
  Object.fromEntries(headers.entries());

function selectedHeaders(headers: Headers): Record<string, string> {
  const out: Record<string, string> = {};
  for (const name of SELECTED_HEADERS) {
    const value = headers.get(name);
    if (value !== null) out[name] = value;
  }
  return out;
}

function bodyValue(text: string, contentType: string | null): unknown {
  if (contentType === null || !/json/i.test(contentType)) return text;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text;
  }
}

function onlyOf(value: ParsedOptionValue): string[] | undefined {
  const raw = Array.isArray(value)
    ? value.join(",")
    : typeof value === "string"
      ? value
      : undefined;
  if (raw === undefined) return undefined;
  const list = raw
    .split(",")
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);
  return list.length === 0 ? undefined : list;
}

function stableHeaders(headers: Headers): Record<string, string> {
  const out: Record<string, string> = {};
  headers.forEach((value, name) => {
    const key = name.toLowerCase();
    if (!VOLATILE_HEADERS.has(key)) out[key] = value;
  });
  return out;
}

function snapshotRequest(method: string, path: string): Request {
  const init: RequestInit = { method };
  if (method !== "GET" && method !== "HEAD") {
    init.headers = { "content-type": "application/json" };
    init.body = "{}";
  }
  return new Request(`${LOCAL_ORIGIN}${path}`, init);
}

/** Concrete paths for one route (`only` fills params and restricts others). */
function pathsFor(fullPath: string, only?: readonly string[]): string[] {
  if (!hasRouteParams(fullPath)) {
    if (only === undefined || only.length === 0) return [fullPath];
    return only.includes(fullPath) ? [fullPath] : [];
  }
  return (only ?? []).filter((path) => matchesRoutePattern(fullPath, path));
}

/** Walk the manifest and record one response per deterministic request. */
export async function collectSnapshot(
  app: AgentApp,
  only?: readonly string[]
): Promise<SnapshotEntry[]> {
  const routes = [...app.manifest].sort(
    (left, right) =>
      left.fullPath.localeCompare(right.fullPath) ||
      left.method.localeCompare(right.method)
  );
  const entries: SnapshotEntry[] = [];
  const seen = new Set<string>();
  for (const route of routes) {
    const method = route.method.toUpperCase();
    if (method === "WS") continue;
    for (const path of pathsFor(route.fullPath, only)) {
      const key = `${method} ${path}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const response = await app.handle(snapshotRequest(method, path));
      entries.push({
        method,
        path,
        status: response.status,
        headers: stableHeaders(response.headers),
        body: await response.text(),
      });
    }
  }
  return entries;
}
function printDiff(io: CommandIO, diff: SnapshotDiff, json: boolean): void {
  if (json) {
    io.json({
      changed: diff.changed,
      added: diff.added,
      removed: diff.removed,
      changedEntries: diff.changedEntries,
    });
    return;
  }
  if (!diff.changed) {
    io.success("snapshot unchanged");
    return;
  }
  for (const entry of diff.added) io.line(`+ ${entry.method} ${entry.path}`);
  for (const entry of diff.removed) io.line(`- ${entry.method} ${entry.path}`);
  for (const change of diff.changedEntries) {
    io.line(
      `~ ${change.method} ${change.path} (${String(change.before.status)} → ${String(change.after.status)})`
    );
  }
}
function percentile(sorted: ReadonlyArray<number>, percent: number): number {
  if (sorted.length === 0) return 0;
  const rank = Math.ceil((percent / 100) * sorted.length) - 1;
  return sorted[Math.min(sorted.length - 1, Math.max(0, rank))]!;
}

const rounded = (value: number): number => Math.round(value * 1000) / 1000;

/** Time `runs` in-process dispatches of `path` (body fully consumed). */
export async function benchmarkApp(
  app: AgentApp,
  path: string,
  runs: number
): Promise<BenchmarkResult> {
  const samples: number[] = [];
  for (let index = 0; index < runs; index += 1) {
    const started = performance.now();
    const response = await app.handle(new Request(`${LOCAL_ORIGIN}${path}`));
    await response.arrayBuffer();
    samples.push(performance.now() - started);
  }
  const sorted = [...samples].sort((left, right) => left - right);
  const total = samples.reduce((sum, value) => sum + value, 0);
  return {
    path,
    runs,
    mean: rounded(total / Math.max(1, samples.length)),
    p50: rounded(percentile(sorted, 50)),
    p95: rounded(percentile(sorted, 95)),
    min: rounded(sorted[0] ?? 0),
    max: rounded(sorted[sorted.length - 1] ?? 0),
  };
}

function runsOf(value: ParsedOptionValue): number {
  const raw = Array.isArray(value) ? value[0] : value;
  const runs = raw === undefined ? 1000 : Number(raw);
  if (!Number.isInteger(runs) || runs <= 0) {
    throw new KwivaError("BAD_REQUEST", "--runs must be a positive integer");
  }
  return Math.min(runs, 1_000_000);
}

function requestCommand(runtime: AgentRuntime): CommandDefinition {
  return defineCommand({
    signature: "request <path> {--method=GET} {--json=} {--header=*} {--body=}",
    description: "Issue an in-process request and print the response",
    handle: async (ctx) => {
      const body = ctx.options["body"];
      const request = buildRequest(
        requireString(ctx.args["path"], "path"),
        typeof ctx.options["method"] === "string"
          ? ctx.options["method"]
          : "GET",
        parseHeaders(ctx.options["header"]),
        typeof body === "string" ? body : undefined
      );
      await withApp(runtime, async (app) => {
        const response = await app.handle(request);
        const text = await response.text();
        if (flagOf(ctx.options["json"])) {
          ctx.io.json({
            status: response.status,
            headers: allHeaders(response.headers),
            body: bodyValue(text, response.headers.get("content-type")),
          });
          return;
        }
        ctx.io.line(`${String(response.status)} ${response.statusText}`.trim());
        for (const [name, value] of Object.entries(
          selectedHeaders(response.headers)
        )) {
          ctx.io.line(`${name}: ${value}`);
        }
        if (text.length > 0) {
          ctx.io.line("");
          ctx.io.line(text);
        }
      });
    },
  });
}

function snapshotCommand(runtime: AgentRuntime): CommandDefinition {
  return defineCommand({
    signature: "snapshot {--out=} {--only=}",
    description: "Record manifest responses as replayable JSONL",
    handle: async (ctx) => {
      const only = onlyOf(ctx.options["only"]);
      const entries = await withApp(runtime, (app) =>
        collectSnapshot(app, only)
      );
      const out = ctx.options["out"];
      if (typeof out === "string" && out.length > 0) {
        const jsonl = entries.map((entry) => JSON.stringify(entry)).join("\n");
        await bunWriteText(out, jsonl.length === 0 ? "" : `${jsonl}\n`);
        ctx.io.success(`snapshot → ${out} (${String(entries.length)} entries)`);
        return;
      }
      for (const entry of entries) ctx.io.line(JSON.stringify(entry));
    },
  });
}

function diffCommand(runtime: AgentRuntime): CommandDefinition {
  return defineCommand({
    signature: "diff <snapshot> {--json}",
    description: "Replay a snapshot against the current app and report changes",
    handle: async (ctx) => {
      const before = parseSnapshot(
        await bunReadText(requireString(ctx.args["snapshot"], "snapshot"))
      );
      const diff = await withApp(runtime, async (app) =>
        compareSnapshots(before, await collectSnapshot(app))
      );
      printDiff(ctx.io, diff, flagOf(ctx.options["json"]));
      if (diff.changed) {
        throw new KwivaError(
          "CONFLICT",
          `snapshot changed: +${String(diff.added.length)} -${String(
            diff.removed.length
          )} ~${String(diff.changedEntries.length)}`
        );
      }
    },
  });
}

function benchmarkCommand(runtime: AgentRuntime): CommandDefinition {
  return defineCommand({
    signature: "benchmark {--runs=1000} {--path=/}",
    description: "Time in-process dispatches (mean/p50/p95, JSON)",
    handle: async (ctx) => {
      const path = ctx.options["path"];
      const runs = runsOf(ctx.options["runs"]);
      const result = await withApp(runtime, (app) =>
        benchmarkApp(
          app,
          typeof path === "string" && path.length > 0 ? path : "/",
          runs
        )
      );
      ctx.io.json(result);
    },
  });
}

/**
 * Build the agent command set around an injectable runtime. The default
 * `agentCommands` boots the real app; tests pass a fake boot.
 */
export function createAgentCommands(
  runtime: AgentRuntime = defaultRuntime
): CommandDefinition[] {
  return [
    requestCommand(runtime),
    snapshotCommand(runtime),
    diffCommand(runtime),
    benchmarkCommand(runtime),
  ];
}

/** The agent command set wired to the real in-process boot. Not registered. */
export const agentCommands: CommandDefinition[] = createAgentCommands();
