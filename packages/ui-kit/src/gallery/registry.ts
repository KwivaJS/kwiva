// Component gallery registry. `kwiva ui:gallery` renders every entry in every
// state; parity screens are reviewed here.

export interface GalleryEntry {
  readonly section: string;
  readonly name: string;
  readonly states: readonly string[];
}

export const GALLERY: readonly GalleryEntry[] = [
  {
    section: "Primitives",
    name: "Button",
    states: ["default", "hover", "disabled", "loading"],
  },
  {
    section: "Primitives",
    name: "Input",
    states: ["default", "invalid", "disabled"],
  },
  {
    section: "Primitives",
    name: "Select",
    states: ["default", "open", "disabled"],
  },
  { section: "Primitives", name: "Dialog", states: ["closed", "open"] },
  {
    section: "Primitives",
    name: "Sheet",
    states: ["closed", "open-right", "open-left"],
  },
  {
    section: "Data",
    name: "DataTable",
    states: ["empty", "rows", "selected", "virtualized"],
  },
  {
    section: "Views",
    name: "Board",
    states: ["columns", "dragging", "empty-column"],
  },
  { section: "Views", name: "Timeline", states: ["grouped", "empty"] },
  { section: "Views", name: "Gallery", states: ["covers", "no-cover"] },
  {
    section: "Charts",
    name: "ChartContainer",
    states: ["data", "empty", "loading"],
  },
  { section: "Shell", name: "Sidebar", states: ["expanded", "icon", "mobile"] },
  { section: "Shell", name: "Topbar", states: ["default", "mobile"] },
  {
    section: "Auth",
    name: "LoginForm",
    states: ["default", "pending", "error"],
  },
  {
    section: "Feedback",
    name: "Toast",
    states: ["default", "success", "danger"],
  },
];

export function gallerySections(
  entries: readonly GalleryEntry[] = GALLERY
): string[] {
  return [...new Set(entries.map((entry) => entry.section))].sort();
}
