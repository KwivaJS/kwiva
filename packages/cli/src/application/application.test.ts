import { afterEach, describe, expect, test } from "bun:test";
import { join } from "node:path";
import { defineCommand } from "@kwivajs/core";
import { listen } from "@kwivajs/events";

import { formatCommandList } from "../command";
import { createOutput } from "../io/output";
import { callCommand, run } from "./run";
import { parseGlobalFlags } from "./flags";
import { resolveCommand, visibleCommands } from "./resolve";

const fixture = join(import.meta.dir, "../../fixtures/app");
const trapFixture = join(import.meta.dir, "../../fixtures/trap");

describe("global flags", () => {
  test("consumes flags before the command word", () => {
    const parsed = parseGlobalFlags([
      "--json",
      "--env",
      "staging",
      "migrate",
      "--force",
    ]);
    expect(parsed.command).toBe("migrate");
    expect(parsed.rest).toEqual(["--force"]);
    expect(parsed.flags.json).toBe(true);
    expect(parsed.flags.env).toBe("staging");
  });

  test("consumes global flags after the command word", () => {
    const parsed = parseGlobalFlags([
      "migrate",
      "--json",
      "--quiet",
      "--no-ansi",
      "--env=staging",
      "--force",
    ]);
    expect(parsed.command).toBe("migrate");
    expect(parsed.rest).toEqual(["--force"]);
    expect(parsed.flags.json).toBe(true);
    expect(parsed.flags.quiet).toBe(true);
    expect(parsed.flags.noAnsi).toBe(true);
    expect(parsed.flags.env).toBe("staging");
  });

  test("supports --env= and --version", () => {
    const parsed = parseGlobalFlags(["--env=test", "--version"]);
    expect(parsed.flags.env).toBe("test");
    expect(parsed.flags.version).toBe(true);
  });

  test("supports global -h before the command only", () => {
    const leading = parseGlobalFlags(["-h"]);
    expect(leading.flags.help).toBe(true);
    expect(leading.command).toBeUndefined();
    const after = parseGlobalFlags(["make:model", "-h", "Post"]);
    expect(after.flags.help).toBe(false);
    expect(after.rest).toEqual(["-h", "Post"]);
  });
});

describe("resolution", () => {
  const commands = [
    defineCommand({
      signature: "db:seed {name?}",
      aliases: ["seed"],
      description: "Seed data",
      handle: () => {},
    }),
    defineCommand({
      signature: "db:migrate",
      hidden: true,
      handle: () => {},
    }),
  ];

  test("resolves exact names and aliases", () => {
    expect(resolveCommand(commands, "db:seed").definition).toBe(commands[0]);
    expect(resolveCommand(commands, "seed").definition).toBe(commands[0]);
  });

  test("suggests a near miss", () => {
    expect(resolveCommand(commands, "db:see").suggested).toBe("db:seed");
  });

  test("hides hidden commands from list output", () => {
    expect(visibleCommands(commands)).toHaveLength(1);
    expect(formatCommandList(visibleCommands(commands))).toContain("db:seed");
  });
});

describe("programmatic dispatch", () => {
  afterEach(() => {
    delete process.env["KWIVA_TEST_COMMAND"];
  });

  test("callCommand returns an exit code and captured output", async () => {
    let captured = "";
    const code = await callCommand(
      "hello",
      { "--loud": true },
      {
        root: fixture,
        onOutput: (text) => {
          captured = text;
        },
      }
    );
    expect(code).toBe(0);
    expect(JSON.parse(process.env["KWIVA_TEST_COMMAND"] ?? "{}")).toEqual({
      name: "world",
      loud: true,
    });
    expect(typeof captured).toBe("string");
  });

  test("emits lifecycle events", async () => {
    const seen: string[] = [];
    const off = listen("cli.command.finished", (data) => {
      seen.push(String(data["name"]));
    });
    try {
      await callCommand("hello", {}, { root: fixture });
      expect(seen).toContain("hello");
    } finally {
      off();
    }
  });

  test("starting events carry parsed arguments and options", async () => {
    const seen: Array<Record<string, unknown>> = [];
    const off = listen("cli.command.starting", (data) => {
      seen.push(data as Record<string, unknown>);
    });
    try {
      await callCommand(
        "hello",
        { name: "ada", "--loud": true },
        { root: fixture }
      );
      expect(seen[0]?.["name"]).toBe("hello");
      expect(seen[0]?.["args"]).toEqual({ name: "ada" });
      expect(seen[0]?.["options"]).toEqual({ loud: true });
    } finally {
      off();
    }
  });

  test("buffer:false leaves buffered output empty", async () => {
    const output = createOutput({ buffer: true });
    const code = await callCommand(
      "hello",
      {},
      {
        root: fixture,
        buffer: false,
        output,
      }
    );
    expect(code).toBe(0);
    expect(output.text()).toBe("");
  });

  test("removes signal handlers registered through ctx.trap", async () => {
    const before = process.listenerCount("SIGTERM");
    expect(await run(["trap"], { root: trapFixture })).toBe(0);
    expect(process.listenerCount("SIGTERM")).toBe(before);
  });
});

describe("output modes", () => {
  test("--json suppresses prose and keeps the envelope", () => {
    const stdout: string[] = [];
    const output = createOutput({
      json: true,
      stdout: {
        write: (value) => {
          stdout.push(value);
          return true;
        },
      },
      stderr: { write: () => true },
    });
    output.line("prose");
    output.success("done");
    output.json({ ok: true });
    expect(stdout).toEqual(['{"ok":true}\n']);
  });
});
