import { describe, expect, test } from "bun:test";

import { resetMailConfig, setMailConfig } from "../mail/config";
import {
  createTransportFromConfig,
  registerMailTransport,
  resetMailTransports,
  unregisterMailTransport,
} from "./index";
import { createMailTransportDefinition } from "./types";

describe("mail transport registry", () => {
  test("creates built-ins from config", () => {
    setMailConfig({ transport: "memory" });
    expect(createTransportFromConfig()?.name).toBe("memory");
    setMailConfig({ transport: "console" });
    expect(createTransportFromConfig()?.name).toBe("console");
    resetMailConfig();
  });

  test("creates registered providers from config", () => {
    const provider = createMailTransportDefinition({
      name: "test-provider",
      create: () => ({ name: "test-provider", send: () => undefined }),
    });
    registerMailTransport(provider);
    setMailConfig({ transport: "test-provider" });
    expect(createTransportFromConfig()?.name).toBe("test-provider");
    expect(unregisterMailTransport("test-provider")).toBe(true);
    expect(createTransportFromConfig()).toBeUndefined();
    resetMailConfig();
    resetMailTransports();
  });
});
