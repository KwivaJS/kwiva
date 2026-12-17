import {
  getTransport,
  mailTransportNames,
  resetMailTransports,
  resetTransport,
} from "@kwivajs/mail";
import { describe, expect, test } from "bun:test";

import { installResendTransport } from "./index";

describe("installResendTransport", () => {
  test("registers Resend as a config-selected transport", () => {
    const uninstall = installResendTransport({ apiKey: "test-key" });
    expect(mailTransportNames()).toContain("resend");
    expect(getTransport().name).toBe("resend");

    uninstall();
    expect(mailTransportNames()).not.toContain("resend");
    resetTransport();
    resetMailTransports();
  });
});
