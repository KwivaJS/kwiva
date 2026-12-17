import { afterEach, describe, expect, spyOn, test } from "bun:test";
import { join } from "node:path";

import { defineCommand } from "./define-command";
import { createStyle } from "../io/style";
import { formatCommandHelp, parseCommandArgs } from "./parse";
import { formatCommandList } from "./list";
import { parseSignature } from "./signature";
import { commandName, dispatchAppCommand, loadAppCommands } from "./runner";

const fixture = (name: string): string =>
  join(import.meta.dir, "../../fixtures", name);

const greet = defineCommand({
  signature: "greet {user} {--Q|queue=default} {--loud} {--id=*}",
  description: "Greet someone",
  aliases: ["hi"],
  handle: () => {},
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
  test("normalizes aliases and keeps the signature", () => {
    expect(greet.signature).toBe(
      "greet {user} {--Q|queue=default} {--loud} {--id=*}"
    );
    expect(greet.aliases).toEqual(["hi"]);
  });

  test("rejects a missing or malformed signature", () => {
    expect(() => defineCommand({ signature: "", handle: () => {} })).toThrow(
      /non-empty/
    );
    expect(() =>
      defineCommand({ signature: "-x {arg}", handle: () => {} })
    ).toThrow(/command name/);
    expect(() =>
      defineCommand({ signature: "x", handle: 1 as unknown as () => void })
    ).toThrow(/handle/);
    expect(() =>
      defineCommand({ signature: "x", aliases: [""], handle: () => {} })
    ).toThrow(/alias/);
  });
});

describe("parseSignature", () => {
  test("parses arguments, defaults, arrays and descriptions", () => {
    const spec = parseSignature(
      "mail:send {user : The user} {tag?} {id=*} {extra?*}"
    );
    expect(spec.name).toBe("mail:send");
    expect(spec.arguments).toEqual([
      { name: "user", required: true, array: false, description: "The user" },
      { name: "tag", required: false, array: false },
      { name: "id", required: false, array: true },
      { name: "extra", required: false, array: true },
    ]);
  });

  test("parses flags, valued options, shortcuts and array options", () => {
    const spec = parseSignature(
      "mail:send {--queue} {--Q|queue-name=default} {--id=*}"
    );
    expect(spec.options).toEqual([
      { name: "queue", kind: "flag", array: false },
      {
        name: "queue-name",
        shortcut: "Q",
        kind: "option",
        array: false,
        default: "default",
      },
      { name: "id", kind: "option", array: true },
    ]);
  });

  test("treats {--opt=} as a valued option with no default", () => {
    const spec = parseSignature("build {--out=} {--minify}");
    expect(spec.options).toEqual([
      { name: "out", kind: "option", array: false },
      { name: "minify", kind: "flag", array: false },
    ]);
  });
});

describe("parseCommandArgs", () => {
  test("parses positional values, flags, equals form, arrays and defaults", () => {
    const parsed = parseCommandArgs(greet, [
      "taylor",
      "--loud",
      "--id=1",
      "--id=2",
    ]);
    expect(parsed.errors).toEqual([]);
    expect(parsed.args["user"]).toBe("taylor");
    expect(parsed.options).toEqual({
      loud: true,
      id: ["1", "2"],
      queue: "default",
    });
  });

  test("accepts short options with attached values", () => {
    const parsed = parseCommandArgs(greet, ["taylor", "-Qurgent"]);
    expect(parsed.errors).toEqual([]);
    expect(parsed.options["queue"]).toBe("urgent");
  });

  test("stops option parsing after --", () => {
    const parsed = parseCommandArgs(greet, ["--", "--loud"]);
    expect(parsed.errors).toEqual([]);
    expect(parsed.args["user"]).toBe("--loud");
  });

  test("reports unknown, missing-value and missing-required input", () => {
    const parsed = parseCommandArgs(greet, ["--nope", "--queue", "--id"]);
    expect(parsed.errors).toEqual([
      "unknown option --nope",
      "option --queue requires a value",
      "option --id requires a value",
      "missing required argument user",
    ]);
  });

  test("recognizes --help without applying defaults", () => {
    const parsed = parseCommandArgs(greet, ["--help"]);
    expect(parsed.help).toBe(true);
    expect(parsed.errors).toEqual([]);
    expect(parsed.options["queue"]).toBeUndefined();
  });

  test("does not invent an empty-string default for {--opt=}", () => {
    const build = defineCommand({
      signature: "build {--out=}",
      handle: () => {},
    });
    const parsed = parseCommandArgs(build, []);
    expect(parsed.errors).toEqual([]);
    expect(parsed.options["out"]).toBeUndefined();
  });
});

describe("help", () => {
  test("renders usage, description, arguments, options and aliases", () => {
    const help = formatCommandHelp(greet);
    expect(help).toContain("Usage: kwiva greet {user}");
    expect(help).toContain("Greet someone");
    expect(help).toContain("Arguments:");
    expect(help).toContain("-Q, --queue <value>");
    expect(help).toContain("default: default");
    expect(help).toContain("-h, --help");
    expect(help).toContain("Aliases: hi");
  });

  test("renders app command listings", () => {
    const list = formatCommandList([greet]);
    expect(list).toContain("greet  Greet someone");
  });

  test("renders styled namespace groups without changing plain output", () => {
    const grouped = formatCommandList([greet], {
      group: true,
      style: createStyle(true),
    });
    expect(grouped).toContain("Commands");
    expect(grouped).toContain("alias: hi");
    expect(grouped).toContain("greet");
    expect(formatCommandList([greet])).not.toContain("\u001b[");
  });
});

describe("discovery and dispatch", () => {
  afterEach(() => {
    delete process.env["KWIVA_TEST_COMMAND"];
  });

  test("loads only command-shaped exports from src/app/commands", async () => {
    const commands = await loadAppCommands(fixture("app"));
    expect(commands.map(commandName)).toEqual(["hello"]);
  });

  test("rejects duplicate command names", async () => {
    await expect(loadAppCommands(fixture("dupes"))).rejects.toThrow(
      /duplicate/
    );
  });

  test("runs the discovered handler with parsed input", async () => {
    const restore = silentStdio();
    try {
      const code = await dispatchAppCommand(fixture("app"), [
        "hello",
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
