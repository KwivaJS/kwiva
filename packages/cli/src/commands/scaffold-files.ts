// Files written by `kwiva new` (R-10). Kept separate from command dispatch so
// the scaffold's contents are reviewable and testable in isolation.

import { SCAFFOLD_VERSIONS } from "./scaffold-versions";

const TSCONFIG = `${JSON.stringify(
  {
    compilerOptions: {
      target: "ESNext",
      module: "ESNext",
      moduleResolution: "bundler",
      moduleDetection: "force",
      lib: ["ESNext", "DOM", "DOM.Iterable"],
      strict: true,
      noUncheckedIndexedAccess: true,
      noEmit: true,
      skipLibCheck: true,
      esModuleInterop: true,
      isolatedModules: true,
      verbatimModuleSyntax: true,
      forceConsistentCasingInFileNames: true,
      resolveJsonModule: true,
      jsx: "react-jsx",
      types: ["bun"],
      paths: {
        "#/*": ["./src/*"],
      },
    },
    include: ["bootstrap/**/*", "src/**/*", "test/**/*"],
  },
  null,
  2
)}\n`;

const WELCOME = `import { defineController } from "@kwivajs/http";

export const WelcomeController = defineController({
  routes: (api) => {
    api.get("/", (ctx) =>
      ctx.html(
        '<!doctype html><html lang="en"><head><meta charset="utf-8">' +
          '<title>Kwiva</title></head><body><h1>Kwiva</h1>' +
          "<p>Your app is running. Start with <code>src/app/</code>.</p>" +
          "</body></html>"
      )
    );
  },
});
`;

const ROOT_LAYOUT = `import { ClientProvider } from "@kwivajs/client";
import type { ClientProviderProps } from "@kwivajs/client";
import type { LayoutProps } from "@kwivajs/ui";

export default function RootLayout({
  children,
  queryClient,
  queryState,
}: LayoutProps) {
  return (
    <ClientProvider
      client={queryClient as ClientProviderProps["client"]}
      dehydratedState={queryState as ClientProviderProps["dehydratedState"]}
    >
      {children}
    </ClientProvider>
  );
}
`;

const TEST = `import { expect, test } from "bun:test";
import { withApp } from "@kwivajs/testing";

test("GET / renders the welcome page", async () => {
  // The app's own database config boots first (auth needs it); the harness
  // does not open a second database on top.
  await withApp(
    async ({ http }) => {
      const response = await http.get("/");
      expect(response.status).toBe(200);
      expect(response.headers.get("content-type")).toContain("text/html");
      expect(await response.text()).toContain("Kwiva");
    },
    { configureDb: true, db: false }
  );
});
`;

function readme(name: string): string {
  return `# ${name}

A Kwiva app. App code imports only \`@kwivajs/*\`.

## Run

\`\`\`bash
bun install
bun run dev          # http://localhost:3000
bun run start        # production entry (no HMR)
bun run test         # in-process HTTP tests
bun run typecheck
\`\`\`

## Layout

- \`src/bootstrap/app.ts\` — the \`defineApp\` record: units, modules, and boot declarations (migrations, auth policies, MCP tools, page middleware). Discovery is folder-based.
- \`src/config/*.ts\` — typed config sections.
- \`src/app/\` — controllers, services, models, and other discovered units.
- \`test/\` — in-process tests using \`withApp\` and its HTTP verb helpers.

\`tsconfig.json\` maps \`#/*\` to \`src/*\`: import app code as \`#/app/...\`,
\`#/modules/...\` or \`#/ui/...\` instead of \`../\` chains. Sibling files stay
relative (\`./contracts\`). The same \`#/*\` entry is declared in
\`package.json#imports\`, which is what Bun resolves at runtime.

See the [API reference](https://github.com/kwivajs/kwivajs/blob/main/docs/framework/api-reference.md)
and [dependency injection](https://github.com/kwivajs/kwivajs/blob/main/docs/framework/dependency-injection.md).
`;
}

/** The generated application tree, keyed by path relative to the app root. */
export function scaffoldFiles(name: string): Record<string, string> {
  const v = SCAFFOLD_VERSIONS;
  return {
    "package.json": `${JSON.stringify(
      {
        name,
        version: "0.1.0",
        private: true,
        type: "module",
        imports: { "#/*": "./src/*" },
        engines: { bun: ">=1.4.0" },
        scripts: {
          dev: "kwiva dev",
          start: "kwiva serve",
          build: "kwiva build",
          test: "kwiva test",
          typecheck: "tsc --noEmit",
        },
        dependencies: {
          "@kwivajs/auth": v["@kwivajs/auth"],
          "@kwivajs/client": v["@kwivajs/client"],
          "@kwivajs/core": v["@kwivajs/core"],
          "@kwivajs/data": v["@kwivajs/data"],
          "@kwivajs/events": v["@kwivajs/events"],
          "@kwivajs/http": v["@kwivajs/http"],
          "@kwivajs/jobs": v["@kwivajs/jobs"],
          "@kwivajs/ui": v["@kwivajs/ui"],
          react: "^19.1.0",
          "react-dom": "^19.1.0",
        },
        devDependencies: {
          "@kwivajs/cli": v["@kwivajs/cli"],
          "@kwivajs/testing": v["@kwivajs/testing"],
          "@types/bun": "^1.4.2",
          "@types/react": "^19.1.0",
          "@types/react-dom": "^19.1.0",
          typescript: "^5.7.0",
        },
      },
      null,
      2
    )}\n`,
    "tsconfig.json": TSCONFIG,
    "src/bootstrap/app.ts": `import { defineApp } from "@kwivajs/core";\n\nexport const app = defineApp({ name: ${JSON.stringify(name)} });\n`,
    "src/config/app.ts": `import { defineConfig } from "@kwivajs/core";\n\nexport default defineConfig({ name: ${JSON.stringify(
      name
    )}, port: 3000, url: "http://localhost:3000" });\n`,
    "src/config/database.ts":
      'import { defineConfig } from "@kwivajs/core";\n\nexport default defineConfig({ driver: "pglite" });\n',
    "src/config/cache.ts":
      'import { defineConfig } from "@kwivajs/core";\n\nexport default defineConfig({ driver: "memory" });\n',
    "src/config/kv.ts":
      'import { defineConfig } from "@kwivajs/core";\n\nexport default defineConfig({ driver: "memory" });\n',
    "src/config/storage.ts":
      'import { defineConfig } from "@kwivajs/core";\n\nexport default defineConfig({ tenant: { scoped: true, prefix: "tenants" } });\n',
    "src/config/mcp.ts":
      'import { defineConfig } from "@kwivajs/core";\n\nexport default defineConfig({ enabled: false });\n',
    "src/config/auth.ts": `import { emailPassword } from "@kwivajs/auth";
import { defineConfig } from "@kwivajs/core";

export default defineConfig({
  appName: ${JSON.stringify(name)},
  env: { secret: "BETTER_AUTH_SECRET" },
  providers: [emailPassword({ minPasswordLength: 8 })],
  trustedOrigins: ["http://localhost:3000"],
});
`,
    "src/app/http/controllers/welcome.ts": WELCOME,
    "src/ui/layouts/root.tsx": ROOT_LAYOUT,
    "src/database/migrations/index.ts":
      "/** Ordered migrations. */\nexport const migrations = [];\n",
    "test/welcome.test.ts": TEST,
    "README.md": readme(name),
    ".gitignore": "node_modules/\ndist/\nsrc/.kwiva/\n.env\n*.log\n",
    ".env.example":
      "PORT=3000\n# Generate with: kwiva key:generate\nAPP_KEY=\n# Public URL of this app (Better Auth callbacks and redirects).\nBETTER_AUTH_URL=http://localhost:3000\n# Better Auth signing secret, 32+ characters (required in production).\n# Generate with: openssl rand -base64 32\nBETTER_AUTH_SECRET=\n",
  };
}
