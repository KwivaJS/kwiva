// Document head updates after a soft visit — DOM twin of `renderHead`.
// Field normalization, the attribute allowlist and the URL scheme check are
// shared with the server producer in `render/head-fields.ts`.

import {
  normalizeHead,
  serializeJsonLd,
  type HeadFields,
} from "../render/head-fields";

function findByAttribute(
  tag: string,
  attribute: string,
  value: string
): Element | null {
  for (const element of Array.from(document.head.querySelectorAll(tag))) {
    if (element.getAttribute(attribute) === value) return element;
  }
  return null;
}

function findLink(
  rel: string | undefined,
  href: string | undefined
): Element | null {
  for (const candidate of Array.from(document.head.querySelectorAll("link"))) {
    if (rel !== undefined && candidate.getAttribute("rel") !== rel) continue;
    if (
      rel !== "canonical" &&
      href !== undefined &&
      candidate.getAttribute("href") !== href
    ) {
      continue;
    }
    return candidate;
  }
  return null;
}

function applyMeta(entry: HeadFields["meta"][number]): void {
  const key = entry.name !== undefined ? "name" : "property";
  const value = entry.name ?? entry.property;
  if (value === undefined) return;
  let element = findByAttribute("meta", key, value);
  if (element === null) {
    element = document.createElement("meta");
    element.setAttribute(key, value);
    document.head.append(element);
  }
  element.setAttribute("content", entry.content);
}

function applyLink(attributes: Record<string, string>): void {
  const rel = attributes["rel"];
  const href = attributes["href"];
  if (rel === undefined && href === undefined) return;
  let element = findLink(rel, href);
  if (element === null) {
    element = document.createElement("link");
    document.head.append(element);
  }
  for (const [key, value] of Object.entries(attributes)) {
    element.setAttribute(key, value);
  }
}

function applyCanonical(canonical: string): void {
  let element = findByAttribute("link", "rel", "canonical");
  if (element === null) {
    element = document.createElement("link");
    element.setAttribute("rel", "canonical");
    document.head.append(element);
  }
  element.setAttribute("href", canonical);
}

function applyJsonLd(payloads: readonly unknown[]): void {
  for (const element of Array.from(
    document.head.querySelectorAll('script[type="application/ld+json"]')
  )) {
    element.remove();
  }
  for (const payload of payloads) {
    const script = document.createElement("script");
    script.setAttribute("type", "application/ld+json");
    script.textContent = serializeJsonLd(payload);
    document.head.append(script);
  }
}

/** Update document metadata after a soft visit. */
export function applyHead(head: Record<string, unknown> | undefined): void {
  if (head === undefined || typeof document === "undefined") return;
  const fields = normalizeHead(head);
  if (fields.title !== undefined) document.title = fields.title;
  for (const entry of fields.meta) applyMeta(entry);
  for (const attributes of fields.link) applyLink(attributes);
  if (fields.canonical !== undefined) applyCanonical(fields.canonical);
  if (fields.robots !== undefined) {
    applyMeta({ name: "robots", content: fields.robots });
  }
  applyJsonLd(fields.jsonLd);
}
