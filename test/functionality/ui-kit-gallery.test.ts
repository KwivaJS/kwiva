// UI-kit gallery registry contract: unique component names, every component
// declares at least one state, sections are stable, and no calendar view is
// registered (the reference calendar is a deliberate exclusion).

import { describe, expect, test } from "bun:test";

import {
  GALLERY,
  gallerySections,
} from "../../packages/ui-kit/src/gallery/registry";

describe("ui-kit gallery registry", () => {
  test("component names are unique and every entry has states", () => {
    const names = GALLERY.map((entry) => entry.name);
    expect(new Set(names).size).toBe(names.length);
    for (const entry of GALLERY) {
      expect(entry.states.length).toBeGreaterThan(0);
      expect(new Set(entry.states).size).toBe(entry.states.length);
    }
  });

  test("sections are sorted and cover every entry", () => {
    const sections = gallerySections();
    expect(sections).toEqual([...sections].sort());
    expect(sections.length).toBe(
      new Set(GALLERY.map((entry) => entry.section)).size
    );
  });

  test("no calendar component is registered", () => {
    expect(
      GALLERY.some((entry) => /calendar|date-picker/i.test(entry.name))
    ).toBe(false);
  });
});
