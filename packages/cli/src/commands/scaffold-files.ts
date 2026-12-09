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
    },
    include: ["bootstrap/**/*", "src/**/*", "test/**/*"],
  },
  null,
  2
)}\n`;

const SERVER = `import { startApp } from "@kwiva/cli";

// App-owned entry point: assemble, listen, and drain on termination.
// Client assets are built by \`kwiva build\` for page-bearing apps.
const root = \`\${import.meta.dir}/..\`;
const port = Number(process.env.PORT ?? 3000);
const server = await startApp({ root, port });

console.log(\`kwiva → \${server.url}\`);
const stop = () => void server.close();
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
`;

const WELCOME = `import { defineController } from "@kwiva/http";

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

const ROOT_LAYOUT = `import { ClientProvider } from "@kwiva/client";
import type { ClientProviderProps } from "@kwiva/client";
import type { LayoutProps } from "@kwiva/ui";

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
import { withApp } from "@kwiva/testing";

test("GET / renders the welcome page", async () => {
  await withApp(async ({ http }) => {
    const response = await http.get("/");
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("text/html");
    expect(await response.text()).toContain("Kwiva");
  });
});
`;

function readme(name: string): string {
  return `# ${name}

A Kwiva app. App code imports only \`@kwiva/*\`.

## Run

\`\`\`bash
bun install
bun run dev          # http://localhost:3000
bun run test         # in-process HTTP tests
bun run typecheck
\`\`\`

Or start the app-owned entry directly: \`bun bootstrap/server.ts\`.

## Layout

- \`bootstrap/app.ts\` — the \`defineApp\` record (discovery is folder-based).
- \`bootstrap/server.ts\` — listen + coordinated shutdown.
- \`src/config/*.ts\` — typed config sections.
- \`src/app/\` — controllers, services, models, and other discovered units.
- \`test/\` — in-process tests using \`withApp\` and its HTTP verb helpers.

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
        engines: { bun: ">=1.4.0" },
        scripts: {
          dev: "kwiva dev",
          build: "kwiva build",
          test: "kwiva test",
          typecheck: "tsc --noEmit",
        },
        dependencies: {
          "@kwiva/auth": v["@kwiva/auth"],
          "@kwiva/client": v["@kwiva/client"],
          "@kwiva/core": v["@kwiva/core"],
          "@kwiva/data": v["@kwiva/data"],
          "@kwiva/events": v["@kwiva/events"],
          "@kwiva/http": v["@kwiva/http"],
          "@kwiva/jobs": v["@kwiva/jobs"],
          "@kwiva/ui": v["@kwiva/ui"],
          react: "^19.1.0",
          "react-dom": "^19.1.0",
        },
        devDependencies: {
          "@kwiva/cli": v["@kwiva/cli"],
          "@kwiva/testing": v["@kwiva/testing"],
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
    "bootstrap/app.ts": `import { defineApp } from "@kwiva/core";\n\nexport const app = defineApp({ name: ${JSON.stringify(name)} });\n`,
    "bootstrap/server.ts": SERVER,
    "src/config/app.ts": `import { defineConfig } from "@kwiva/core";\n\nexport default defineConfig({ name: ${JSON.stringify(
      name
    )}, port: 3000, url: "http://localhost:3000" });\n`,
    "src/config/database.ts":
      'import { defineConfig } from "@kwiva/core";\n\nexport default defineConfig({ driver: "pglite" });\n',
    "src/config/cache.ts":
      'import { defineConfig } from "@kwiva/core";\n\nexport default defineConfig({ driver: "memory" });\n',
    "src/config/kv.ts":
      'import { defineConfig } from "@kwiva/core";\n\nexport default defineConfig({ driver: "memory" });\n',
    "src/config/storage.ts":
      'import { defineConfig } from "@kwiva/core";\n\nexport default defineConfig({ tenant: { scoped: true, prefix: "tenants" } });\n',
    "src/config/mcp.ts":
      'import { defineConfig } from "@kwiva/core";\n\nexport default defineConfig({ enabled: false });\n',
    "src/config/auth.ts": `import { emailPassword } from "@kwiva/auth";
import { defineConfig } from "@kwiva/core";

export default defineConfig({
  appName: ${JSON.stringify(name)},
  driver: "better-auth",
  basePath: "/api/auth",
  env: { secret: "BETTER_AUTH_SECRET" },
  providers: [emailPassword()],
  emailAndPassword: { enabled: true },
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
      "PORT=3000\n# Generate with: kwiva key:generate\nAPP_KEY=\n# Better Auth signing secret (required in production).\nBETTER_AUTH_SECRET=\n",
  };
}
