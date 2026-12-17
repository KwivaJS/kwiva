import {
  createTransportFromConfig,
  mailTransportNames,
  resetMailConfig,
  resetTransport,
  setMailConfig,
} from "@kwivajs/mail";
import { describe, expect, test } from "bun:test";

// Importing the adapter registers it; config selects it by name.
import "./index";

function withApiKey(value: string | undefined, run: () => void): void {
  const previous = process.env["RESEND_API_KEY"];
  if (value === undefined) delete process.env["RESEND_API_KEY"];
  else process.env["RESEND_API_KEY"] = value;
  try {
    run();
  } finally {
    if (previous === undefined) delete process.env["RESEND_API_KEY"];
    else process.env["RESEND_API_KEY"] = previous;
    resetMailConfig();
    resetTransport();
  }
}

describe("Resend transport adapter", () => {
  test("is selected by mail.transport and reads its env ref", () => {
    expect(mailTransportNames()).toContain("resend");
    withApiKey("test-key", () => {
      setMailConfig({
        transport: "resend",
        from: "desk@example.com",
        env: { apiKey: "RESEND_API_KEY" },
      });
      expect(createTransportFromConfig()?.name).toBe("resend");
    });
  });

  test("falls back to RESEND_API_KEY when no env ref is named", () => {
    withApiKey("test-key", () => {
      setMailConfig({ transport: "resend" });
      expect(createTransportFromConfig()?.name).toBe("resend");
    });
  });

  test("fails loudly when no API key is available", () => {
    withApiKey(undefined, () => {
      setMailConfig({ transport: "resend", env: { apiKey: "RESEND_API_KEY" } });
      expect(() => createTransportFromConfig()).toThrow(/API key/);
    });
  });
});
