// Document head updates after a soft visit (title + meta + canonical).

import { isRecord } from "@kwiva/core/guards";

/** Update document metadata after a soft visit. */
export function applyHead(head: Record<string, unknown> | undefined): void {
  if (head === undefined || typeof document === "undefined") return;
  if (typeof head["title"] === "string") document.title = head["title"];
  const meta = Array.isArray(head["meta"]) ? head["meta"] : [];
  for (const entry of meta) {
    if (!isRecord(entry)) continue;
    const selector =
      typeof entry["name"] === "string"
        ? `meta[name="${String(entry["name"])}"]`
        : typeof entry["property"] === "string"
          ? `meta[property="${String(entry["property"])}"]`
          : undefined;
    if (selector === undefined) continue;
    let element = document.head.querySelector(selector);
    if (element === null) {
      element = document.createElement("meta");
      if (typeof entry["name"] === "string") {
        element.setAttribute("name", String(entry["name"]));
      } else {
        element.setAttribute("property", String(entry["property"]));
      }
      document.head.append(element);
    }
    element.setAttribute("content", String(entry["content"] ?? ""));
  }
  if (typeof head["canonical"] === "string") {
    let link = document.head.querySelector<HTMLLinkElement>(
      'link[rel="canonical"]'
    );
    if (link === null) {
      link = document.createElement("link");
      link.rel = "canonical";
      document.head.append(link);
    }
    link.href = head["canonical"];
  }
}
