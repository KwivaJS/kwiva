// Pure Kwiva Framework banner rendering; stream output belongs to `Output`.

import { CLI_VERSION, FRAMEWORK_NAME } from "../application/version";
import type { Style } from "./style";

export interface BannerOptions {
  /** Use ASCII marker instead of `◆`. */
  readonly ascii?: boolean;
  /** Optional tagline override. */
  readonly tagline?: string;
}

/** Render a compact, color-safe framework header. */
export function renderBanner(
  style: Style,
  options: BannerOptions = {}
): string {
  const marker = options.ascii === true ? "*" : "◆";
  const title = `${style.cyan(marker)} ${style.bold(FRAMEWORK_NAME)}  ${style.dim(`v${CLI_VERSION}`)}`;
  const tagline =
    options.tagline ??
    "Batteries-included TypeScript application framework · Bun";
  return [
    `  ${title}`,
    `  ${style.dim(tagline)}`,
    "",
    `  ${style.bold("Usage")}    kwiva <command> [options]`,
    `  ${style.bold("Help")}     kwiva help <command> · kwiva list`,
  ].join("\n");
}
