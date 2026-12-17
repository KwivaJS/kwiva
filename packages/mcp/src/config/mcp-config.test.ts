import { describe, expect, test } from "bun:test";

import { validateMcpConfig, DEFAULT_MCP_CONFIG } from "./mcp-config";

describe("validateMcpConfig", () => {
  test("applies documented defaults", () => {
    expect(validateMcpConfig()).toEqual(DEFAULT_MCP_CONFIG);
  });

  test("auth none is forbidden for streamable HTTP", () => {
    expect(() =>
      validateMcpConfig({ transport: "streamable", auth: "none" })
    ).toThrow(/auth "none"/);
  });

  test("auth none is the stdio default and is accepted there", () => {
    const config = validateMcpConfig({ transport: "stdio" });
    expect(config.auth).toBe("none");
    expect(config.transport).toBe("stdio");
  });

  test("carries responseMode and resolveScope through", () => {
    const resolveScope = () => ({ user: { id: "u-1" } });
    const config = validateMcpConfig({
      responseMode: "json",
      resolveScope,
    });
    expect(config.responseMode).toBe("json");
    expect(config.resolveScope).toBe(resolveScope);
    expect(validateMcpConfig().responseMode).toBe("auto");
    expect(() =>
      validateMcpConfig({ responseMode: "bogus" as never })
    ).toThrow(/responseMode/);
  });

  test("copies opt-in lists and rejects a relative route", () => {
    const config = validateMcpConfig({
      route: "/agent",
      models: ["Invoice"],
      controllers: ["Reports"],
      readOnly: true,
      scopes: ["mcp:read"],
    });
    expect(config.route).toBe("/agent");
    expect(config.models).toEqual(["Invoice"]);
    expect(config.controllers).toEqual(["Reports"]);
    expect(config.readOnly).toBe(true);
    expect(config.scopes).toEqual(["mcp:read"]);
    expect(() => validateMcpConfig({ route: "mcp" })).toThrow(/start with/);
  });
});
