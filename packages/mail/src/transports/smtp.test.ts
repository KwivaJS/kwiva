import { describe, expect, test } from "bun:test";

import {
  getTransport,
  mailTransportNames,
  resetMailTransports,
  resetTransport,
} from "./index";
import { installSmtpTransport } from "./smtp";

describe("installSmtpTransport", () => {
  test("registers SMTP as a config-selected transport", () => {
    const uninstall = installSmtpTransport({ host: "localhost" });
    expect(mailTransportNames()).toContain("smtp");
    expect(getTransport().name).toBe("smtp");

    uninstall();
    expect(mailTransportNames()).not.toContain("smtp");
    expect(() => getTransport()).toThrow(/No mail transport/);
    resetTransport();
    resetMailTransports();
  });
});
