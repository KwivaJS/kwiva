// Plugin descriptor validation.
//
// Capabilities only: a plugin kind that is actually a login method is
// rejected and pointed at `providers` instead. Duplicate kinds are rejected.

import { isRecord } from "@kwivajs/core";

import { AUTH_PLUGIN_KINDS } from "../plugins";
import { PLUGIN_KIND_BY_PROVIDER } from "../providers/normalize";
import { fail } from "./helpers";

const KNOWN_KINDS: ReadonlySet<string> = new Set(AUTH_PLUGIN_KINDS);
const PROVIDER_BACKED: ReadonlySet<string> = new Set(
  Object.values(PLUGIN_KIND_BY_PROVIDER)
);

/** Validate `auth.plugins` (capability descriptors). */
export function validatePlugins(value: unknown): void {
  if (value === undefined) return;
  if (!Array.isArray(value)) fail("plugins", "an array", value);
  const seen = new Set<string>();
  value.forEach((entry: unknown, index: number) => {
    const path = `plugins[${index}]`;
    if (!isRecord(entry)) fail(path, "an object", entry);
    const kind = entry["kind"];
    if (typeof kind !== "string" || !KNOWN_KINDS.has(kind)) {
      fail(`${path}.kind`, "a known plugin kind", kind);
    }
    if (PROVIDER_BACKED.has(kind)) {
      fail(
        `${path}.kind`,
        "a capability (login methods belong in providers)",
        kind
      );
    }
    if (seen.has(kind)) fail(`${path}.kind`, "a unique plugin kind", kind);
    seen.add(kind);
    const options = entry["options"];
    if (options !== undefined && !isRecord(options)) {
      fail(`${path}.options`, "an object", options);
    }
  });
}
