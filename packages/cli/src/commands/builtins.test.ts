import { describe, expect, test } from "bun:test";

import { builtinCommands } from "./builtins";

function signatureOf(command: string): string | undefined {
  return builtinCommands.find((definition) =>
    definition.signature.startsWith(`${command} `)
  )?.signature;
}

describe("builtin commands", () => {
  test("exposes the dev, serve and workflow worker entries", () => {
    expect(signatureOf("dev")).toBeDefined();
    expect(signatureOf("serve")).toContain("--port");
    expect(signatureOf("serve")).toContain("--client-dir");
    expect(signatureOf("workflows:work")).toBeDefined();
    expect(signatureOf("workflows:inspect")).toContain("--status");
  });
});
