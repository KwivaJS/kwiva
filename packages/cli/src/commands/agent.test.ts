// Agent-first CLI commands: request, snapshot, diff, benchmark (fakes only).

import { afterEach, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import type { CommandContext, CommandDefinition } from "@kwivajs/core";

import { createOutput, type Output } from "../io/output";
import { compareSnapshots, parseSnapshot } from "../server/prerender";
import {
  collectSnapshot,
  createAgentCommands,
  type AgentApp,
  type AgentRuntime,
  type BenchmarkResult,
  type SnapshotEntry,
} from "./agent";

const dirs: string[] = [];
function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "kwiva-agent-"));
  dirs.push(dir);
  return dir;
}
afterEach(() => {
  while (dirs.length > 0)
    rmSync(dirs.pop() as string, { recursive: true, force: true });
});

function fakeRuntime(overrides: Partial<AgentApp> = {}): AgentRuntime {
  const app: AgentApp = {
    manifest: [],
    handle: async () => new Response("ok"),
    ...overrides,
  };
  return { boot: async () => app, root: () => "/app" };
}

function command(
  commands: ReadonlyArray<CommandDefinition>,
  name: string
): CommandDefinition {
  const found = commands.find(
    (entry) => entry.signature.split(/\s+/)[0] === name
  );
  if (found === undefined) throw new Error(`missing command ${name}`);
  return found;
}

function context(
  args: Record<string, string | undefined> = {},
  options: Record<string, unknown> = {}
): { ctx: CommandContext; output: Output } {
  const output = createOutput({ buffer: true, color: false });
  return {
    output,
    ctx: {
      name: "test",
      args: args as CommandContext["args"],
      options: options as CommandContext["options"],
      io: output,
      input: {
        ask: async () => "",
        confirm: async () => true,
        select: async () => "",
        secret: async () => "",
      },
      call: async () => 0,
      callSilently: async () => 0,
      trap: () => {},
    },
  };
}

/** A manifest with a static page, a parameterized page, and a WS route. */
function snapshotApp(overrides: Partial<AgentApp> = {}): AgentApp {
  return {
    manifest: [
      { method: "GET", fullPath: "/health" },
      { method: "GET", fullPath: "/users/:id" },
      { method: "GET", fullPath: "/" },
      { method: "WS", fullPath: "/socket" },
    ],
    handle: async (request) => {
      const path = new URL(request.url).pathname;
      return Response.json({ path }, { headers: { "x-route": path } });
    },
    ...overrides,
  };
}

function parseLines(text: string): SnapshotEntry[] {
  return text
    .split("\n")
    .filter((line) => line.trim() !== "")
    .map((line) => JSON.parse(line) as SnapshotEntry);
}

describe("request command", () => {
  test("issues an in-process request and prints a JSON envelope", async () => {
    let captured: Request | undefined;
    let shutdowns = 0;
    const commands = createAgentCommands(
      fakeRuntime({
        handle: async (request) => {
          captured = request;
          return Response.json(
            { ok: true },
            { status: 201, headers: { "x-custom": "yes" } }
          );
        },
        shutdown: async () => {
          shutdowns += 1;
        },
      })
    );
    const { ctx, output } = context(
      { path: "/hello?x=1" },
      {
        method: "post",
        header: ["x-test: 1"],
        body: '{"a":1}',
        json: "true",
      }
    );
    await command(commands, "request").handle(ctx);
    expect(captured?.url).toBe("http://localhost/hello?x=1");
    expect(captured?.method).toBe("POST");
    expect(captured?.headers.get("x-test")).toBe("1");
    expect(captured?.headers.get("content-type")).toBe("application/json");
    expect(await captured?.text()).toBe('{"a":1}');
    expect(shutdowns).toBe(1);
    const envelope = JSON.parse(output.text()) as {
      status: number;
      headers: Record<string, string>;
      body: unknown;
    };
    expect(envelope.status).toBe(201);
    expect(envelope.headers["x-custom"]).toBe("yes");
    expect(envelope.headers["content-type"]).toContain("application/json");
    expect(envelope.body).toEqual({ ok: true });
  });

  test("prints status, selected headers and a text body", async () => {
    const commands = createAgentCommands(
      fakeRuntime({
        handle: async () =>
          new Response("plain", {
            status: 202,
            headers: { "content-type": "text/plain", "x-custom": "hidden" },
          }),
      })
    );
    const { ctx, output } = context({ path: "/x" });
    await command(commands, "request").handle(ctx);
    expect(output.text()).toContain("202");
    expect(output.text()).toContain("content-type: text/plain");
    expect(output.text()).not.toContain("x-custom");
    expect(output.text()).toContain("plain");
  });

  test("rejects a malformed --header", async () => {
    const commands = createAgentCommands(fakeRuntime());
    const { ctx } = context({ path: "/x" }, { header: ["nope"] });
    await expect(command(commands, "request").handle(ctx)).rejects.toThrow(
      "--header expects"
    );
  });
});

describe("snapshot command", () => {
  test("walks the manifest and skips parameterized routes", async () => {
    const commands = createAgentCommands(fakeRuntime(snapshotApp()));
    const { ctx, output } = context();
    await command(commands, "snapshot").handle(ctx);
    const entries = parseLines(output.text());
    expect(entries.map((entry) => entry.path).sort()).toEqual(["/", "/health"]);
    expect(entries.find((entry) => entry.path === "/health")?.body).toBe(
      JSON.stringify({ path: "/health" })
    );
  });

  test("--only supplies parameter values and writes --out", async () => {
    const out = join(tempDir(), "snapshot.jsonl");
    const commands = createAgentCommands(fakeRuntime(snapshotApp()));
    const { ctx } = context({}, { only: "/users/7", out });
    await command(commands, "snapshot").handle(ctx);
    const entries = parseSnapshot(await Bun.file(out).text());
    expect(entries).toHaveLength(1);
    expect(entries[0]?.path).toBe("/users/7");
    expect(entries[0]?.headers["x-route"]).toBe("/users/7");
  });
});

describe("diff command", () => {
  test("reports added, removed and changed entries", async () => {
    const v1 = fakeRuntime(
      snapshotApp({
        manifest: [
          { method: "GET", fullPath: "/a" },
          { method: "GET", fullPath: "/b" },
          { method: "GET", fullPath: "/gone" },
        ],
        handle: async (request) => {
          const path = new URL(request.url).pathname;
          if (path === "/b") return new Response("old");
          if (path === "/gone") return new Response("bye");
          return new Response("one");
        },
      })
    );
    const before = await collectSnapshot(await v1.boot("/app"));
    const file = join(tempDir(), "old.jsonl");
    await Bun.write(
      file,
      `${before.map((entry) => JSON.stringify(entry)).join("\n")}\n`
    );

    const v2 = fakeRuntime({
      manifest: [
        { method: "GET", fullPath: "/a" },
        { method: "GET", fullPath: "/b" },
        { method: "GET", fullPath: "/new" },
      ],
      handle: async (request) => {
        const path = new URL(request.url).pathname;
        if (path === "/b") return new Response("new");
        if (path === "/new") return new Response("hi");
        return new Response("one");
      },
    });
    const commands = createAgentCommands(v2);
    const { ctx, output } = context({ snapshot: file }, { json: true });
    await expect(command(commands, "diff").handle(ctx)).rejects.toThrow(
      "snapshot changed"
    );
    const diff = JSON.parse(output.text()) as {
      changed: boolean;
      added: SnapshotEntry[];
      removed: SnapshotEntry[];
      changedEntries: Array<{ path: string }>;
    };
    expect(diff.changed).toBe(true);
    expect(diff.added.map((entry) => entry.path)).toEqual(["/new"]);
    expect(diff.removed.map((entry) => entry.path)).toEqual(["/gone"]);
    expect(diff.changedEntries.map((entry) => entry.path)).toEqual(["/b"]);
  });

  test("compareSnapshots reports no change for identical entries", () => {
    const entries: SnapshotEntry[] = [
      { method: "GET", path: "/a", status: 200, headers: {}, body: "one" },
    ];
    expect(compareSnapshots(entries, entries).changed).toBe(false);
  });

  test("parseSnapshot rejects malformed lines with their number", () => {
    expect(() => parseSnapshot('{"method":"GET"}\n')).toThrow(
      "invalid snapshot line 1"
    );
  });
});

describe("benchmark command", () => {
  test("times runs and prints a JSON summary", async () => {
    let calls = 0;
    const commands = createAgentCommands(
      fakeRuntime({
        handle: async () => {
          calls += 1;
          return new Response("ok");
        },
      })
    );
    const { ctx, output } = context({}, { runs: "3", path: "/ping" });
    await command(commands, "benchmark").handle(ctx);
    const result = JSON.parse(output.text()) as BenchmarkResult;
    expect(calls).toBe(3);
    expect(result.runs).toBe(3);
    expect(result.path).toBe("/ping");
    expect(result.mean).toBeGreaterThanOrEqual(0);
    expect(result.p95).toBeGreaterThanOrEqual(result.p50);
    expect(result.min).toBeLessThanOrEqual(result.max);
  });

  test("rejects a non-positive --runs", async () => {
    const commands = createAgentCommands(fakeRuntime());
    const { ctx } = context({}, { runs: "0" });
    await expect(command(commands, "benchmark").handle(ctx)).rejects.toThrow(
      "positive integer"
    );
  });
});
