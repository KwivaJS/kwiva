// Head markup and client-script resolution for document responses.
//
// Split out of `route.ts` to keep the SSR pipeline inside the file budget.

import type { PageHead } from "../pages/define-page";
import { assetTags } from "./assets";
import { renderHead } from "./renderer";
import type { RenderRouteOptions } from "./route";

/** Resolve head markup and client script for a document response. */
export function headAndScript(
  options: RenderRouteOptions,
  head: PageHead,
  pattern: string
): { headHtml: string; clientScript: string } {
  const tags =
    options.assets === undefined
      ? { head: "", script: undefined }
      : assetTags(options.assets, options.entry);
  return {
    headHtml: [renderHead(head, pattern), tags.head]
      .filter((part) => part !== "")
      .join("\n    "),
    clientScript: tags.script ?? options.clientScript ?? "/__kwiva/client.js",
  };
}
