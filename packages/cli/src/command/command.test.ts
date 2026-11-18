import { afterEach, describe, expect, spyOn, test } from "bun:test";
import { join } from "node:path";

import { defineCommand } from "./define-command";
import {
  formatCommandHelp,
  formatCommandList,
  parseCommandArgs,
} from "./parse";
import { dispatchAppCommand, loadAppCommands } from "./runner";

const fixture = (name: string): string =>
  join(import.meta.dir, "../../fixtures", name);

const greet = defineCommand({
  name: "greet",
  description: "Greet someone",
  options: {
    name: { type: "option", description: "Who", default: "world" },
    loud: { type: "flag" },
    token: { type: "option", required: true },
  },
  handler: () => {},
});

const silentStdio = (): (() => void) => {
  const out = spyOn(process.stdout, "write").mockImplementation(() => true);
  const err = spyOn(process.stderr, "write").mockImplementation(() => true);
  return () => {
    out.mockRestore();
    err.mockRestore();
  };
};

describe("defineCommand", () => {
  test("returns the definition with normalized options", () => {
    expect(greet.name).toBe("greet");
    expect(greet.options?.["name"]?.default).toBe("world");
  });

  test("rejects a missing or malformed name", () => {
    expect(() => defineCommand({ name: "", handler: () => {} })).toThrow(
      /non-empty/
    );
    expect(() =>
      defineCommand({ name: "bad name", handler: () => {} })
    ).toThrow(/whitespace/);
    expect(() => defineCommand({ name: "-x", handler: () => {} })).toThrow(
      /start with/
    );
  });

  test("rejects a non-function handler and mistyped defaults", () => {
    expect(() =>
      defineCommand({ name: "x", handler: 1 as unknown as () => void })
    ).toThrow(/handler/);
    expect(() =>
      defineCommand({
        name: "x",
        handler: () => {},
        options: {
          port: { type: "option", default: 3000 as unknown as string },
        },
      })
    ).toThrow(/default must be a string/);
  });
});

describe("parseCommandArgs", () => {
  test("parses values, booleans, equals form, and defaults", () => {
    const parsed = parseCommandArgs(greet, [
      "--token",
      "abc",
      "--name=kwiva",
      "--loud",
    ]);
    expect(parsed.errors).toEqual([]);
    expect(parsed.values).toEqual({ token: "abc", name: "kwiva", loud: true });
  });

  test("falls back to declared defaults", () => {
    const parsed = parseCommandArgs(greet, ["--token", "abc"]);
    expect(parsed.values["name"]).toBe("world");
    expect(parsed.values["loud"]).toBeUndefined();
  });

  test("reports unknown, missing-value, and missing-required options", () => {
    const parsed = parseCommandArgs(greet, ["--nope", "--name"]);
    expect(parsed.errors).toEqual([
      "unknown option --nope",
      "option --name requires a value",
      "missing required option --token",
    ]);
  });

  test("recognizes --help without parsing the rest", () => {
    const parsed = parseCommandArgs(greet, ["--help"]);
    expect(parsed.help).toBe(true);
    expect(parsed.errors).toEqual([]);
  });
});

describe("help", () => {
  test("renders usage, options, defaults, and the help flag", () => {
    const help = formatCommandHelp(greet);
    expect(help).toContain("Usage: kwiva greet [options]");
    expect(help).toContain("--name <value>");
    expect(help).toContain("default: world");
    expect(help).toContain("--loud");
    expect(help).toContain("-h, --help");
  });

  test("renders app command listings", () => {
    const list = formatCommandList([greet]);
    expect(list).toContain("App commands:");
    expect(list).toContain("greet  Greet someone");
  });
});

describe("discovery and dispatch", () => {
  afterEach(() => {
    delete process.env["KWIVA_TEST_COMMAND"];
  });

  test("loads only command-shaped exports from src/app/commands", async () => {
    const commands = await loadAppCommands(fixture("app"));
    expect(commands.map((command) => command.name)).toEqual(["hello"]);
  });

  test("rejects duplicate command names", async () => {
    await expect(loadAppCommands(fixture("dupes"))).rejects.toThrow(
      /duplicate/
    );
  });

  test("runs the discovered handler with parsed options", async () => {
    const restore = silentStdio();
    try {
      const code = await dispatchAppCommand(fixture("app"), [
        "hello",
        "--name",
        "kwiva",
        "--loud",
      ]);
      expect(code).toBe(0);
      expect(JSON.parse(process.env["KWIVA_TEST_COMMAND"] ?? "{}")).toEqual({
        name: "kwiva",
        loud: true,
      });
    } finally {
      restore();
    }
  });

  test("returns undefined when no command matches", async () => {
    expect(
      await dispatchAppCommand(fixture("app"), ["missing"])
    ).toBeUndefined();
  });

  test("returns 1 for an invalid invocation", async () => {
    const restore = silentStdio();
    try {
      expect(
        await dispatchAppCommand(fixture("app"), ["hello", "--nope"])
      ).toBe(1);
    } finally {
      restore();
    }
  });
});
