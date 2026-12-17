import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { emitAuthPages } from "@kwivajs/auth/pages";
import { ensurePanelPages, installPanel } from "@kwivajs/panel/build";
import { bootAppFromRoot, type BootedRoot } from "@kwivajs/testing/boot";

// The example root: this file lives in `<root>/test/`.
const root = fileURLToPath(new URL("../", import.meta.url));

const GENERATED_PAGES = [
  "src/.kwiva/pages/panel/index.tsx",
  "src/.kwiva/pages/panel/tickets/index.tsx",
];

describe("panel-app", () => {
  let app: BootedRoot | undefined;

  beforeAll(async () => {
    // The layout, pages and auth screen are framework-managed; regenerate
    // them before booting (all three are gitignored).
    await ensurePanelPages(root);
    await installPanel(root);
    await emitAuthPages(root);
    app = await bootAppFromRoot({
      root,
      configureDb: false,
      mountModelRoutes: false,
    });
  });

  afterAll(async () => {
    if (app !== undefined) await app.shutdown();
  });

  function routeIds(): string[] {
    return (app?.manifest ?? []).flatMap((entry) =>
      entry.routeId === undefined ? [] : [entry.routeId]
    );
  }

  test("mounts the Panel RPC routes", () => {
    // Panel names its routes explicitly, so the manifest id is the bare
    // route name (no `PanelController.` prefix).
    expect(routeIds()).toContain("panelOps");
    expect(routeIds()).toContain("panelHealth");
  });

  test("mounts the Ticket auto-REST routes", () => {
    // Panel enables auto-REST for discovered models, even when the boot
    // option `mountModelRoutes` is false.
    for (const action of ["list", "get", "create", "update", "remove"]) {
      expect(routeIds()).toContain(`Ticket.${action}`);
    }
  });

  test("generates the Panel page tree", async () => {
    for (const file of GENERATED_PAGES) {
      expect(await Bun.file(join(root, file)).exists()).toBe(true);
    }
  });

  test("serves the Panel shell and the login page", async () => {
    if (app === undefined) throw new Error("app did not boot");
    const server = app.server;
    const html = async (path: string): Promise<string> => {
      const response = await server.handle(
        new Request(`http://localhost${path}`)
      );
      expect(response.status).toBe(200);
      return response.text();
    };
    const panel = await html("/panel");
    // The shell layout renders around the generated dashboard.
    expect(panel.toLowerCase()).toContain("<!doctype html>");
    expect(panel).toContain("Tickets");
    const login = await html("/login");
    expect(login).toContain("Sign in");
  });
});
