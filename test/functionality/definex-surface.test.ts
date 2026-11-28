// Public `defineX` allowlist (ADR-0009). Provider adapters are selected by
// `src/config/*.ts` sections and are never app-facing `defineX` factories.

import { describe, expect, test } from "bun:test";
import { readFile } from "node:fs/promises";

const SNAPSHOT = new URL("./barrel-surface.snapshot.json", import.meta.url);

const PUBLIC_DEFINE_FACTORIES = [
  "defineApp",
  "defineCommand",
  "defineConfig",
  "defineContract",
  "defineController",
  "defineEvent",
  "defineFactory",
  "defineGate",
  "defineIsland",
  "defineJob",
  "defineListener",
  "defineMail",
  "defineMcpTool",
  "defineMiddleware",
  "defineMigration",
  "defineModel",
  "definePage",
  "definePolicy",
  "defineRoute",
  "defineSeeder",
  "defineService",
  "defineSubscriber",
  "defineTask",
] as const;

const PROVIDER_ADAPTER_FACTORIES = [
  "defineBetterAuth",
  "defineMailTransport",
  "definePgBossQueue",
  "defineRedisStore",
  "defineResendTransport",
  "defineSmtpTransport",
] as const;

interface Surface {
  readonly [entryPoint: string]: readonly string[];
}

function publicDefines(surface: Surface): string[] {
  const names = new Set<string>();
  for (const exported of Object.values(surface)) {
    for (const name of exported) {
      if (name.startsWith("define")) names.add(name);
    }
  }
  return [...names].sort();
}

describe("defineX surface", () => {
  test("matches the approved public catalog", async () => {
    const surface = JSON.parse(await readFile(SNAPSHOT, "utf8")) as Surface;
    expect(publicDefines(surface)).toEqual([...PUBLIC_DEFINE_FACTORIES].sort());
  });

  test("never exposes provider-adapter factories", async () => {
    const surface = JSON.parse(await readFile(SNAPSHOT, "utf8")) as Surface;
    const defines = new Set(publicDefines(surface));
    for (const name of PROVIDER_ADAPTER_FACTORIES) {
      expect(defines.has(name)).toBe(false);
    }
  });
});
