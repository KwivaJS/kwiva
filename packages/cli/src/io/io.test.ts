import { describe, expect, test } from "bun:test";

import { createInput } from "./input";
import { createOutput } from "./output";
import { renderBanner } from "./banner";
import { renderError, suggest } from "./error";
import { createStyle, useColor } from "./style";

function sink(): { chunks: string[]; write: (value: string) => boolean } {
  const chunks: string[] = [];
  return { chunks, write: (value) => (chunks.push(value), true) };
}

describe("color policy", () => {
  test("respects explicit flags and NO_COLOR", () => {
    expect(useColor({ color: true, noAnsi: true })).toBe(true);
    expect(useColor({ color: false, tty: true })).toBe(false);
    expect(useColor({ noAnsi: true, tty: true })).toBe(false);
    expect(useColor({ json: true, tty: true })).toBe(false);
    expect(useColor({ tty: false })).toBe(false);
    expect(useColor({ tty: true })).toBe(true);
  });

  test("NO_COLOR wins and FORCE_COLOR restores color", () => {
    const env = { ...process.env };
    try {
      process.env["NO_COLOR"] = "1";
      process.env["FORCE_COLOR"] = "1";
      expect(useColor({ tty: true })).toBe(false);
      delete process.env["NO_COLOR"];
      expect(useColor({ tty: false })).toBe(true);
      expect(useColor({ noAnsi: true, tty: true })).toBe(false);
    } finally {
      process.env = env;
    }
  });

  test("plain style is the identity", () => {
    const style = createStyle(false);
    expect(style.green("hello")).toBe("hello");
    expect(createStyle(true).green("hello")).not.toBe("hello");
  });

  test("TERM=dumb disables automatic color", () => {
    const env = { ...process.env };
    try {
      process.env["TERM"] = "dumb";
      expect(useColor({ tty: true })).toBe(false);
    } finally {
      process.env = env;
    }
  });
});

describe("Kwiva Framework banner", () => {
  test("renders identity, version, usage, and an ASCII fallback", () => {
    const banner = renderBanner(createStyle(false), { ascii: true });
    expect(banner).toContain("Kwiva Framework");
    expect(banner).toContain("Usage");
    expect(banner).toContain("kwiva list");
    expect(banner).toContain("* Kwiva Framework");
    expect(banner).not.toContain("\u001b[");
  });
});

describe("createOutput", () => {
  test("buffers styled lines", () => {
    const output = createOutput({ buffer: true, color: false });
    output.info("info");
    output.success("done");
    output.task("checked");
    expect(output.text()).toBe("info\ndone\n✔ checked");
  });

  test("quiet suppresses non-error writes", () => {
    const out = sink();
    const err = sink();
    const output = createOutput({
      color: false,
      quiet: true,
      stdout: out,
      stderr: err,
    });
    output.info("hidden");
    output.errorLine("visible");
    expect(out.chunks.join("")).toBe("");
    expect(err.chunks.join("")).toContain("visible");
  });

  test("json mode emits machine-readable values and tables", () => {
    const out = sink();
    const output = createOutput({ color: false, json: true, stdout: out });
    expect(output.jsonMode).toBe(true);
    output.json({ ok: true });
    output.table(["A", "B"], [["1", "2"]]);
    expect(out.chunks).toEqual([
      '{"ok":true}\n',
      '{"head":["A","B"],"rows":[["1","2"]]}\n',
    ]);
  });
});

describe("errors", () => {
  test("suggests a nearby command", () => {
    expect(suggest("migrate:stats", ["migrate", "migrate:status"])).toBe(
      "migrate:status"
    );
    expect(suggest("zzzz", ["migrate"])).toBeUndefined();
  });

  test("renders a framed message", () => {
    const frame = renderError(new Error("boom"), {
      color: false,
      suggestion: "migrate",
    });
    expect(frame).toContain("ERROR");
    expect(frame).toContain("boom");
    expect(frame).toContain("Did you mean migrate?");
  });
});

describe("prompts", () => {
  test("uses defaults without a TTY", async () => {
    const input = createInput({ interactive: false });
    expect(await input.ask("Name?", { default: "Post" })).toBe("Post");
    expect(await input.confirm("Continue?", { default: true })).toBe(true);
    expect(await input.select("Pick", ["a", "b"], "b")).toBe("b");
  });
});
