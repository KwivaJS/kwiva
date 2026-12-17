// Kwiva Framework identity and release version for terminal presentation.

import type { CommandIO } from "@kwivajs/core";

import packageJson from "../../package.json";

/** Product name used in terminal and machine-readable output. */
export const FRAMEWORK_NAME = "Kwiva Framework";

/** Executable name; this is distinct from the product name. */
export const CLI_NAME = "kwiva";

/** Package providing the CLI and source of the current release number. */
export const CLI_PACKAGE_NAME = "@kwivajs/cli";

/** CLI release version, kept in sync with @kwivajs/cli/package.json. */
export const CLI_VERSION = packageJson.version;

/** Human-readable, single-line version output. */
export function renderVersion(): string {
  return `${FRAMEWORK_NAME} v${CLI_VERSION}`;
}

/** Stable machine-readable version output. */
export interface VersionInfo {
  readonly name: string;
  readonly version: string;
  readonly package: string;
  readonly cli: string;
  readonly cliVersion: string;
}

/** Return version metadata without presentation details. */
export function versionInfo(): VersionInfo {
  return {
    name: FRAMEWORK_NAME,
    version: CLI_VERSION,
    package: CLI_PACKAGE_NAME,
    cli: CLI_NAME,
    cliVersion: CLI_VERSION,
  };
}

/** Emit version output, bypassing `quiet` for an explicit version request. */
export function printVersion(io: CommandIO, json: boolean): void {
  if (json) {
    io.json(versionInfo());
    return;
  }
  const output = io as CommandIO & { always?: (message: string) => void };
  if (output.always !== undefined) output.always(renderVersion());
  else io.line(renderVersion());
}
