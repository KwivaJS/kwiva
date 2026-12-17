// Head normalization shared by the SSR markup producer and the client DOM
// updater. Keeping the allowlist and scheme check here prevents the two sides
// of a soft visit from drifting apart.

import { isRecord } from "@kwivajs/core/guards";

import type { PageHead } from "../pages/define-page";

const LINK_ATTRIBUTES = [
  "rel",
  "href",
  "media",
  "as",
  "crossorigin",
  "type",
] as const;

/** Normalized, allowlisted head fields consumed by both head renderers. */
export interface HeadFields {
  readonly title?: string;
  readonly meta: ReadonlyArray<{
    readonly name?: string;
    readonly property?: string;
    readonly content: string;
  }>;
  readonly link: ReadonlyArray<Record<string, string>>;
  readonly canonical?: string;
  readonly robots?: string;
  readonly jsonLd: readonly unknown[];
}

/** Scheme check applied to every URL-bearing head field. */
export function isSafeHeadUrl(value: string): boolean {
  // Protocol-relative URLs ("//host") start with "/" but leave the origin.
  if (value.startsWith("//")) return false;
  return /^(https?:|\/|#)/i.test(value);
}

/** Serialize one JSON-LD payload with `<` escaped for inline scripts. */
export function serializeJsonLd(payload: unknown): string {
  return JSON.stringify(payload).replace(/</g, "\\u003c");
}

function normalizeMeta(value: unknown): HeadFields["meta"] {
  if (!Array.isArray(value)) return [];
  const fields: Array<{
    name?: string;
    property?: string;
    content: string;
  }> = [];
  for (const entry of value) {
    if (!isRecord(entry)) continue;
    const name = typeof entry["name"] === "string" ? entry["name"] : undefined;
    const property =
      typeof entry["property"] === "string" ? entry["property"] : undefined;
    const content =
      typeof entry["content"] === "string"
        ? entry["content"]
        : String(entry["content"] ?? "");
    fields.push({
      ...(name !== undefined ? { name } : {}),
      ...(property !== undefined ? { property } : {}),
      content,
    });
  }
  return fields;
}

function normalizeLinks(value: unknown): HeadFields["link"] {
  if (!Array.isArray(value)) return [];
  const fields: Array<Record<string, string>> = [];
  for (const entry of value) {
    if (!isRecord(entry)) continue;
    const attributes: Record<string, string> = {};
    for (const key of LINK_ATTRIBUTES) {
      const raw = entry[key];
      if (raw === undefined || raw === null) continue;
      const text = String(raw);
      if (key === "href" && !isSafeHeadUrl(text)) continue;
      attributes[key] = text;
    }
    if (Object.keys(attributes).length > 0) fields.push(attributes);
  }
  return fields;
}

/** Normalize a wire head; `fallbackTitle` is used by the SSR markup only. */
export function normalizeHead(
  head: PageHead | Record<string, unknown> | undefined,
  fallbackTitle?: string
): HeadFields {
  const source = isRecord(head) ? head : {};
  const title =
    typeof source["title"] === "string" ? source["title"] : fallbackTitle;
  const canonical =
    typeof source["canonical"] === "string" &&
    isSafeHeadUrl(source["canonical"])
      ? source["canonical"]
      : undefined;
  const robots =
    typeof source["robots"] === "string" ? source["robots"] : undefined;
  const rawJsonLd = source["jsonLd"];
  const jsonLd =
    rawJsonLd === undefined
      ? []
      : Array.isArray(rawJsonLd)
        ? rawJsonLd
        : [rawJsonLd];
  return {
    ...(title !== undefined ? { title } : {}),
    meta: normalizeMeta(source["meta"]),
    link: normalizeLinks(source["link"]),
    ...(canonical !== undefined ? { canonical } : {}),
    ...(robots !== undefined ? { robots } : {}),
    jsonLd,
  };
}
