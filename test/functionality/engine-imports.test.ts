// Engine-seal boundary test (ADR-0009, ADR-0010, ADR-0011, ADR-0012, ADR-0013).
// Hard rule (AGENTS.md): app code imports only @kwivajs/*; every engine is
// imported only inside the single @kwivajs/* package that wraps it. This test
// enforces that by scanning packages/*/src/**/*.{ts,tsx}.

import { describe, expect, test } from "bun:test";
import { readFile } from "node:fs/promises";

/**
 * Engine module → the package directories allowed to import it.
 * New engines are added declaratively here as they are introduced.
 */
const ENGINE_OWNERS: Record<string, string[]> = {
  evlog: ["packages/core"],
  "@standard-schema/utils": ["packages/core"],
  // `valibot` is an http-engine dependency only; core/client dropped theirs in R1.
  valibot: ["packages/http"],
  "@valibot/to-json-schema": ["packages/http"],
  // Outbound HTTP client and header utilities are sealed to @kwivajs/http.
  ofetch: ["packages/http"],
  negotiator: ["packages/http"],
  "proxy-addr": ["packages/http"],
  etag: ["packages/http"],
  fresh: ["packages/http"],
  "mime-types": ["packages/http"],
  "range-parser": ["packages/http"],
  "ipaddr.js": ["packages/http"],
  rou3: ["packages/http"],
  "@tanstack/react-query": ["packages/client"],
  "@tanstack/query-core": ["packages/client"],
  "@tanstack/query-persist-client-core": ["packages/client"],
  devalue: ["packages/ui"],
  kysely: [
    "packages/data/src/dialect",
    "packages/data/src/query",
    "packages/data/src/runtime",
  ],
  "@electric-sql/pglite": ["packages/data"],
  "bun:sql": ["packages/data"],
  bun: ["packages/data"],
  react: [
    "packages/ui",
    "packages/client",
    "packages/auth",
    "packages/ui-kit",
    "packages/panel",
  ], // useSession is auth-domain surface; react stays peer-only
  "react-dom": ["packages/ui", "packages/client", "packages/ui-kit"],
  // M12 visual layer: every UI engine is sealed in @kwivajs/ui-kit.
  "@base-ui/react": ["packages/ui-kit"],
  "@phosphor-icons/react": ["packages/ui-kit"],
  "@tanstack/react-table": ["packages/ui-kit"],
  "@tanstack/react-virtual": ["packages/ui-kit"],
  "@dnd-kit/core": ["packages/ui-kit"],
  "@dnd-kit/utilities": ["packages/ui-kit"],
  recharts: ["packages/ui-kit"],
  cmdk: ["packages/ui-kit"],
  motion: ["packages/ui-kit"],
  "@clack/core": ["packages/cli"],
  "@clack/prompts": ["packages/cli"],
  leven: ["packages/cli"],
  "change-case": ["packages/cli"],
  // R4 terminal rendering engines (ADR-0134) — sealed to the CLI package.
  yoctocolors: ["packages/cli"],
  "cli-table3": ["packages/cli"],
  croner: ["packages/jobs"],
  "pg-boss": ["packages/jobs-pg-boss"],
  marked: ["packages/mail"],
  resend: ["packages/mail-resend"],
  nodemailer: ["packages/mail"],
  pluralize: ["packages/data", "packages/cli"],
  // M11 sealed engines. `files-sdk` covers its `files-sdk/*` subpath adapters;
  // `@keyv/*` covers the sqlite/redis/postgres adapters loaded by core.
  "files-sdk": ["packages/storage"],
  // Image processing is sealed in @kwivajs/image (ADR-0143).
  sharp: ["packages/image"],
  "@modelcontextprotocol/server": ["packages/mcp"],
  "better-auth": ["packages/auth"],
  "@better-auth/kysely-adapter": ["packages/auth"],
  // M12 durable workflows — OpenWorkflow and its Postgres driver are sealed
  // in the single wrapper package (ADR-0009).
  openworkflow: ["packages/workflows"],
  postgres: ["packages/workflows"],
  keyv: ["packages/core"],
  "@keyv/sqlite": ["packages/core"],
  "@keyv/redis": ["packages/core"],
  "@keyv/postgres": ["packages/core"],
};

// Test files embed engine specifiers as fixtures; they are not part of the
// import surface. Generated output is excluded by the `.kwiva` and `dist`
// markers.
const IGNORED = [
  "node_modules",
  "\\dist\\",
  "/dist/",
  ".kwiva",
  ".moon",
  ".test.ts",
  ".test-d.ts",
  // Fixture apps (codegen/dev-server test data): app code, not framework
  // source — apps import react and the sealed engines through wrappers.
  "test-fixtures",
];

function owningEngine(specifier: string): string | undefined {
  for (const engine of Object.keys(ENGINE_OWNERS)) {
    if (specifier === engine || specifier.startsWith(`${engine}/`))
      return engine;
  }
  return undefined;
}

/** Every bare-module specifier imported by a TS source file. */
function importsOf(source: string): string[] {
  const specifiers: string[] = [];
  const patterns = [
    /from\s+["']([^"']+)["']/g,
    /import\s*\(\s*["']([^"']+)["']\s*\)/g,
    /^\s*import\s+["']([^"']+)["']/gm,
  ];
  for (const pattern of patterns) {
    for (const match of source.matchAll(pattern)) {
      if (match[1] !== undefined) specifiers.push(match[1]);
    }
  }
  return specifiers;
}

async function sourceFiles(): Promise<string[]> {
  const files: string[] = [];
  for (const root of ["packages"]) {
    const glob = new Bun.Glob("**/*.{ts,tsx}");
    for await (const entry of glob.scan({ cwd: root, absolute: false })) {
      const normalized = `${root}/${entry}`.replace(/\\/g, "/");
      if (IGNORED.some((part) => normalized.includes(part))) continue;
      files.push(normalized);
    }
  }
  return files;
}

describe("engine-imports", () => {
  test("engines are only imported by their owning @kwiva package", async () => {
    const violations: string[] = [];
    for (const file of await sourceFiles()) {
      const source = await readFile(file, "utf8");
      for (const specifier of importsOf(source)) {
        const engine = owningEngine(specifier);
        if (engine === undefined) continue;
        const owners = ENGINE_OWNERS[engine]!;
        if (!owners.some((owner) => file.startsWith(`${owner}/`))) {
          violations.push(
            `${file} imports "${specifier}" (owner: ${owners.join(", ")})`
          );
        }
      }
    }
    expect(violations).toEqual([]);
  });
});
