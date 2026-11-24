import { describe, expect, test } from "bun:test";

import { defineResendTransport } from "./index";

describe("defineResendTransport", () => {
  test("returns a mail transport definition", () => {
    const definition = defineResendTransport({ apiKey: "test-key" });
    expect(definition.name).toBe("resend");
    expect(definition.create().name).toBe("resend");
  });
});
