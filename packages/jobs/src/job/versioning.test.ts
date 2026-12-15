// Job durable identity: name and contract version.

import { describe, expect, test } from "bun:test";

import { defineJob } from "./definition";

describe("job versioning", () => {
  test("defaults to version 1 and exposes an optional name", () => {
    const plain = defineJob({ handler: () => undefined });
    expect(plain.version).toBe(1);
    expect(plain.name).toBeUndefined();

    const named = defineJob({ name: "mail.send", version: 3, handler: () => undefined });
    expect(named.name).toBe("mail.send");
    expect(named.version).toBe(3);
  });

  test("rejects a non-positive version or an empty name", () => {
    expect(() => defineJob({ version: 0, handler: () => undefined })).toThrow(
      TypeError
    );
    expect(() => defineJob({ name: "", handler: () => undefined })).toThrow(
      TypeError
    );
  });
});
