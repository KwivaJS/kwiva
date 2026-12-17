import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import { GalleryShell } from "./gallery-shell";
import { GALLERY } from "./registry";
import { galleryRendererNames, renderGalleryEntry } from "./render";

describe("gallery rendering", () => {
  test("every registered entry has a real renderer", () => {
    expect(galleryRendererNames()).toEqual(
      GALLERY.map((entry) => entry.name).sort()
    );
  });

  test("every entry renders every declared state", () => {
    const failures: string[] = [];
    for (const entry of GALLERY) {
      for (const state of entry.states) {
        try {
          const html = renderToStaticMarkup(
            <>{renderGalleryEntry(entry, state)}</>
          );
          if (html.length === 0)
            failures.push(`${entry.name}/${state}: empty output`);
        } catch (error) {
          failures.push(`${entry.name}/${state}: ${String(error)}`);
        }
      }
    }
    expect(failures).toEqual([]);
  });

  test("the shell renders every entry", () => {
    const html = renderToStaticMarkup(
      <GalleryShell render={renderGalleryEntry} />
    );
    for (const entry of GALLERY) expect(html).toContain(entry.name);
  });
});
