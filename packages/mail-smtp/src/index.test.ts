import {
  getTransport,
  mailTransportNames,
  resetMailTransports,
  resetTransport,
} from "@kwiva/mail";
import { describe, expect, test } from "bun:test";

import { installSmtpTransport } from "./index";

describe("installSmtpTransport", () => {
  test("registers SMTP as a config-selected transport", () => {
    const uninstall = installSmtpTransport({ host: "localhost" });
    expect(mailTransportNames()).toContain("smtp");
    expect(getTransport().name).toBe("smtp");

    uninstall();
    expect(mailTransportNames()).not.toContain("smtp");
    resetTransport();
    resetMailTransports();
  });
});
