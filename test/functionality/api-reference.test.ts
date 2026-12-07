// The public API reference is generated (ADR-0139 D2). This gate rejects a
// stale document, a factory missing from the curated table, and a row that
// names a symbol the barrel snapshot does not export.

import { describe, expect, test } from "bun:test";
import { readFile } from "node:fs/promises";

import { generateApiReference } from "../../scripts/api-reference";
import { FACTORY_ROWS } from "../../scripts/api-reference.data";
import { PUBLIC_DEFINE_FACTORIES } from "../../scripts/definex-allowlist";

const ROOT = new URL("../..", import.meta.url);
const SNAPSHOT = new URL(
  "test/functionality/barrel-surface.snapshot.json",
  ROOT
);
const DOCUMENT = new URL("docs/framework/api-reference.md", ROOT);

describe("api reference", () => {
  test("the curated table covers exactly the factory allowlist", () => {
    expect(FACTORY_ROWS.map((row) => row.factory).sort()).toEqual(
      [...PUBLIC_DEFINE_FACTORIES].sort()
    );
  });

  test("every curated factory is exported by the barrel snapshot", async () => {
    const surface = JSON.parse(await readFile(SNAPSHOT, "utf8")) as Record<
      string,
      string[]
    >;
    const exported = new Set(Object.values(surface).flat());
    for (const row of FACTORY_ROWS) {
      expect(exported.has(row.factory)).toBe(true);
    }
  });

  test("the checked-in document matches generated output", async () => {
    const generated = await generateApiReference();
    const current = await readFile(DOCUMENT, "utf8").catch(() => "");
    expect(current).toBe(generated);
  });
});
