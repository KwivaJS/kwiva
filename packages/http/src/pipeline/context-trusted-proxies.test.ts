// Trusted-proxy derivation: `trustedProxies` walks X-Forwarded-For with
// proxy-addr, while the legacy `trustProxy` boolean keeps its leftmost-entry
// behavior when no list is configured.

import { afterEach, describe, expect, test } from "bun:test";

import { DEFAULT_SERVER_CONFIG, setServerConfig } from "../server/options";
import { clientIpOf } from "./context";

afterEach(() => setServerConfig(DEFAULT_SERVER_CONFIG));

function requestFor(forwarded: string): Request {
  return new Request("http://localhost/", {
    headers: { "x-forwarded-for": forwarded },
  });
}

function serverAt(address: string): { requestIP: () => { address: string } } {
  return { requestIP: () => ({ address }) };
}

describe("clientIpOf with trustedProxies", () => {
  test("trusts forwarded-for when the peer is a listed proxy", () => {
    setServerConfig({ trustedProxies: ["127.0.0.1"] });
    expect(
      clientIpOf(requestFor("203.0.113.9, 127.0.0.1"), serverAt("127.0.0.1"))
    ).toBe("203.0.113.9");
  });

  test("ignores forwarded-for when the peer is not trusted", () => {
    setServerConfig({ trustedProxies: ["10.0.0.0/8"] });
    expect(clientIpOf(requestFor("203.0.113.9"), serverAt("192.0.2.10"))).toBe(
      "192.0.2.10"
    );
  });

  test("stops at the first untrusted hop", () => {
    setServerConfig({ trustedProxies: ["127.0.0.1", "10.0.0.0/8"] });
    expect(
      clientIpOf(
        requestFor("198.51.100.7, 203.0.113.9, 10.0.0.4"),
        serverAt("127.0.0.1")
      )
    ).toBe("203.0.113.9");
  });

  test("walks the whole chain when every hop is trusted", () => {
    setServerConfig({
      trustedProxies: ["127.0.0.1", "10.0.0.0/8", "203.0.113.9"],
    });
    expect(
      clientIpOf(
        requestFor("198.51.100.7, 203.0.113.9, 10.0.0.4"),
        serverAt("127.0.0.1")
      )
    ).toBe("198.51.100.7");
  });

  test("keeps the trustProxy boolean behavior without a list", () => {
    setServerConfig({ trustProxy: true });
    expect(
      clientIpOf(requestFor("203.0.113.9, 10.0.0.1"), serverAt("192.0.2.10"))
    ).toBe("203.0.113.9");
    setServerConfig({ trustProxy: false });
    expect(
      clientIpOf(requestFor("203.0.113.9, 10.0.0.1"), serverAt("192.0.2.10"))
    ).toBe("192.0.2.10");
  });
});
