import { describe, expect, test } from "bun:test";

import { defineSmtpTransport } from "./index";

describe("defineSmtpTransport", () => {
  test("returns a mail transport definition", () => {
    const definition = defineSmtpTransport({ host: "localhost" });
    expect(definition.name).toBe("smtp");
    expect(definition.create().name).toBe("smtp");
  });
});
