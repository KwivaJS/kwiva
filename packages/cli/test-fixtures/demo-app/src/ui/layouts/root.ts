// Fixture app for route-tree codegen tests (NOT shipped — outside src/).
import { createElement, type ReactElement } from "react";

import type { LayoutProps } from "@kwivajs/ui";

export default function RootLayout({
  children,
}: LayoutProps): ReactElement | null {
  return createElement("main", null, children as never);
}
