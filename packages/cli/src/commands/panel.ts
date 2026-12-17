// Panel and UI-kit platform commands (ADR-0133, Panel plan §6).

import { defineCommand, loadConfig, type CommandIO } from "@kwivajs/core";

import {
  DEFAULT_AUTH_PAGES,
  validateAuthConfig,
  type AuthConfig,
} from "@kwivajs/auth";
import { emitAuthPages, publishAuthLogin } from "@kwivajs/auth/pages";
import {
  addUiComponent,
  diffUiComponents,
  doctorPanel,
  emitPanelPages,
  installPanel,
  loadPanelBuild,
  panelRoutesOf,
  publishPanelLayout,
  renderUiGallery,
} from "@kwivajs/panel/build";
import { validatePanelConfig } from "@kwivajs/panel/server";

const root = (): string => process.cwd();

export async function panelInstallCommand(io: CommandIO): Promise<void> {
  const build = await loadPanelBuild(root());
  const routes =
    build === undefined
      ? ["/panel"]
      : panelRoutesOf(build.manifest, build.config);
  const files = await installPanel(root(), { routes });
  io.line(`panel:install wrote ${String(files.length)} file(s)`);
}

export async function panelBuildCommand(io: CommandIO): Promise<void> {
  const build = await loadPanelBuild(root());
  if (build === undefined) {
    io.line("panel: no src/config/panel.ts");
    return;
  }
  if (!build.config.enabled) {
    io.line("panel: disabled");
    return;
  }
  const files = await emitPanelPages(root(), build.manifest, build.config);
  io.line(`panel:build wrote ${String(files.length)} page(s)`);
}

export async function panelDoctorCommand(io: CommandIO): Promise<void> {
  const build = await loadPanelBuild(root());
  const report = await doctorPanel(
    root(),
    build?.manifest,
    build?.config ?? validatePanelConfig(undefined)
  );
  for (const warning of report.warnings) io.line(`warn: ${warning}`);
  for (const error of report.errors) io.error(error);
  io.line(report.ok ? "panel:doctor ok" : "panel:doctor failed");
}

/** Write the configured auth pages (login today; plan-driven templates next). */
export async function authInstallCommand(io: CommandIO): Promise<void> {
  const config = await loadConfig("src/config", root());
  const section = config["auth"];
  if (section !== undefined) validateAuthConfig(section);
  const pages =
    (section as AuthConfig | undefined)?.pages ?? DEFAULT_AUTH_PAGES;
  const files = await emitAuthPages(root(), pages);
  io.line(
    files.length === 0
      ? "auth:install: no auth pages enabled"
      : `auth:install wrote ${String(files.length)} page(s)`
  );
}

/** Eject one framework template so the app owns it. */
export async function publishCommand(
  io: CommandIO,
  template: string
): Promise<void> {
  const at = root();
  if (template === "panel-layout") {
    io.line(`published ${await publishPanelLayout(at)}`);
    return;
  }
  if (template === "auth-login") {
    const config = await loadConfig("src/config", at);
    const section = config["auth"];
    if (section !== undefined) validateAuthConfig(section);
    const pages =
      (section as AuthConfig | undefined)?.pages ?? DEFAULT_AUTH_PAGES;
    io.line(`published ${await publishAuthLogin(at, pages)}`);
    return;
  }
  throw new TypeError(
    `unknown template "${template}" (available: panel-layout, auth-login)`
  );
}

export const platformPanelCommands = [
  defineCommand({
    signature: "panel:install",
    description: "Scaffold the Panel layout and config",
    handle: async (ctx) => panelInstallCommand(ctx.io),
  }),
  defineCommand({
    signature: "panel:build",
    description: "Generate Panel pages from the manifest",
    handle: async (ctx) => panelBuildCommand(ctx.io),
  }),
  defineCommand({
    signature: "panel:doctor",
    description: "Report Panel conflicts and capability gaps",
    handle: async (ctx) => panelDoctorCommand(ctx.io),
  }),
  defineCommand({
    signature: "auth:install",
    description: "Generate the configured auth pages",
    handle: async (ctx) => authInstallCommand(ctx.io),
  }),
  defineCommand({
    signature: "publish {template}",
    description: "Eject a framework template into the app",
    handle: async (ctx) => {
      const template = ctx.args["template"];
      if (typeof template !== "string" || template.length === 0)
        throw new TypeError("publish requires a template name");
      await publishCommand(ctx.io, template);
    },
  }),
  defineCommand({
    signature: "ui:add {name}",
    description: "Copy a ui-kit component into the app",
    handle: async (ctx) => {
      const name = ctx.args["name"];
      if (typeof name !== "string" || name.length === 0)
        throw new TypeError("ui:add requires a component name");
      await addUiComponent(root(), name);
      ctx.io.line(`ui:add ${name}`);
    },
  }),
  defineCommand({
    signature: "ui:diff",
    description: "List app-local ui-kit overrides",
    handle: async (ctx) => {
      const names = await diffUiComponents(root());
      ctx.io.json(names);
    },
  }),
  defineCommand({
    signature: "ui:gallery",
    description: "Render the ui-kit parity gallery",
    handle: async (ctx) => {
      const names = await renderUiGallery(root());
      ctx.io.json(names);
    },
  }),
] as const;
