// Five view engines. Calendar is deliberately absent.

export const PANEL_VIEW_KINDS = [
  "table",
  "board",
  "timeline",
  "gallery",
  "split",
] as const;
export type PanelViewKind = (typeof PANEL_VIEW_KINDS)[number];

export interface ViewState {
  readonly kind: PanelViewKind;
  readonly columns?: readonly string[];
  readonly groupBy?: string;
  readonly coverField?: string;
  readonly sort?: string;
}

export function normalizeView(state: ViewState): ViewState {
  if (!PANEL_VIEW_KINDS.includes(state.kind))
    throw new Error(`unsupported view ${state.kind}`);
  return state;
}
