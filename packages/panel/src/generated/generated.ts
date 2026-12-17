// Generated page builders. Pages are ordinary discovered `@kwivajs/ui` pages
// that read through `@kwivajs/client` hooks (TanStack Query stays sealed there).

import { createElement, type ReactNode } from "react";

import { useList, useResource } from "@kwivajs/client";
import { definePage, usePage, type Page } from "@kwivajs/ui";
import { Skeleton } from "@kwivajs/ui-kit";

import {
  DashboardGrid,
  DetailHeader,
  OpsScreen,
  PanelPageHeader,
  ResourceTable,
  SettingsLayout,
} from "../rendering";
import type { OpsSnapshot } from "../ops";
import { ResourceCreatePage, ResourceEditPage } from "./resource-form";

export type GeneratedKind =
  | "dashboard"
  | "list"
  | "detail"
  | "create"
  | "edit"
  | "settings"
  | "search"
  | "notifications"
  | "audit"
  | "health"
  | "ops";

const LABELS: Record<GeneratedKind, string> = {
  dashboard: "Dashboard",
  list: "Records",
  detail: "Record detail",
  create: "Create record",
  edit: "Edit record",
  settings: "Settings",
  search: "Search",
  notifications: "Notifications",
  audit: "Audit",
  health: "Health",
  ops: "Operations",
};

/** Build one generated page from a manifest descriptor. */
export function createGeneratedPage(
  kind: GeneratedKind,
  descriptor: Record<string, unknown> = {}
): Page<Record<string, unknown>> {
  const label = String(descriptor["label"] ?? LABELS[kind]);
  return definePage({
    meta: { panel: true, kind },
    render: () => render(kind, label, descriptor),
  });
}

function stringList(value: unknown): string[] {
  return Array.isArray(value) ? value.map(String) : [];
}

function rowsOf(payload: unknown): Record<string, unknown>[] {
  if (Array.isArray(payload)) return payload as Record<string, unknown>[];
  const data = (payload as { data?: unknown } | undefined)?.data;
  return Array.isArray(data) ? (data as Record<string, unknown>[]) : [];
}

function Loading(): ReactNode {
  return createElement(Skeleton, { className: "h-64 w-full" });
}

function LoadError(): ReactNode {
  return createElement(
    "p",
    { role: "alert", className: "text-sm text-destructive" },
    "Could not load records."
  );
}

function ListPage({
  label,
  descriptor,
}: {
  readonly label: string;
  readonly descriptor: Record<string, unknown>;
}): ReactNode {
  const model = String(descriptor["model"] ?? "");
  const result = useList(
    model === "" ? "" : `${model}.list`,
    { query: { meta: "1" } },
    { enabled: model !== "" }
  );
  return createElement("div", { className: "flex flex-col gap-4" }, [
    createElement(PanelPageHeader, {
      key: "header",
      title: label,
      ...(typeof descriptor["description"] === "string"
        ? { description: descriptor["description"] }
        : {}),
    }),
    result.isPending
      ? createElement(Loading, { key: "loading" })
      : result.error
        ? createElement(LoadError, { key: "error" })
        : createElement(ResourceTable, {
            key: "table",
            resource: String(descriptor["slug"] ?? descriptor["name"] ?? label),
            columns: stringList(descriptor["columns"]),
            rows: rowsOf(result.data),
          }),
  ]);
}

function fieldValue(value: unknown): string {
  if (value === null || value === undefined) return "—";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

function DetailFields({
  row,
}: {
  readonly row: Record<string, unknown>;
}): ReactNode {
  return createElement(
    "dl",
    { className: "grid gap-3 rounded-xl border p-4 sm:grid-cols-2" },
    Object.entries(row).map(([key, value]) =>
      createElement("div", { key, className: "flex min-w-0 flex-col gap-1" }, [
        createElement(
          "dt",
          { key: "key", className: "text-xs text-muted-foreground" },
          key
        ),
        createElement(
          "dd",
          { key: "value", className: "text-sm break-words" },
          fieldValue(value)
        ),
      ])
    )
  );
}

function DetailPage({
  label,
  descriptor,
}: {
  readonly label: string;
  readonly descriptor: Record<string, unknown>;
}): ReactNode {
  const page = usePage();
  const id = page.params?.["id"] ?? "";
  const model = String(descriptor["model"] ?? "");
  const result = useResource(
    model === "" ? "" : `${model}.get`,
    { params: { id } },
    { enabled: model !== "" && id !== "" }
  );
  const row = (result.data ?? {}) as Record<string, unknown>;
  const title =
    typeof row["title"] === "string"
      ? row["title"]
      : typeof row["name"] === "string"
        ? row["name"]
        : label;
  const status = typeof row["status"] === "string" ? row["status"] : undefined;
  return createElement("div", { className: "flex flex-col gap-4" }, [
    createElement(DetailHeader, {
      key: "header",
      title,
      ...(status !== undefined ? { status } : {}),
    }),
    result.isPending
      ? createElement(Loading, { key: "loading" })
      : result.error
        ? createElement(LoadError, { key: "error" })
        : createElement(DetailFields, { key: "fields", row }),
  ]);
}

function OpsPage({
  label,
  descriptor,
}: {
  readonly label: string;
  readonly descriptor: Record<string, unknown>;
}): ReactNode {
  const screen =
    typeof descriptor["screen"] === "string" ? descriptor["screen"] : "";
  const result = useResource<{ snapshot: OpsSnapshot }>(
    screen === "" ? "" : "PanelController.panelOps",
    { query: { screen } },
    { enabled: screen !== "" }
  );
  return createElement(OpsScreen, {
    title: label,
    ...(typeof descriptor["icon"] === "string"
      ? { icon: descriptor["icon"] }
      : {}),
    ...(result.data?.snapshot !== undefined
      ? { snapshot: result.data.snapshot }
      : {}),
  });
}

function render(
  kind: GeneratedKind,
  label: string,
  descriptor: Record<string, unknown>
) {
  if (kind === "dashboard") {
    const dashboard = (descriptor["dashboard"] ?? {}) as Record<
      string,
      unknown
    >;
    return createElement(DashboardGrid, {
      title: label,
      widgets: Array.isArray(descriptor["widgets"])
        ? descriptor["widgets"]
        : [],
      ...(typeof dashboard["dateRange"] === "string"
        ? { dateRange: dashboard["dateRange"] }
        : {}),
      ...(typeof dashboard["compare"] === "boolean"
        ? { compare: dashboard["compare"] }
        : {}),
      ...(typeof dashboard["refreshSeconds"] === "number"
        ? { refreshSeconds: dashboard["refreshSeconds"] }
        : {}),
    });
  }
  if (kind === "list") return createElement(ListPage, { label, descriptor });
  if (kind === "detail")
    return createElement(DetailPage, { label, descriptor });
  if (kind === "create")
    return createElement(ResourceCreatePage, { label, descriptor });
  if (kind === "edit")
    return createElement(ResourceEditPage, { label, descriptor });
  if (kind === "settings")
    return createElement(SettingsLayout, { title: label });
  if (kind === "audit" || kind === "health" || kind === "ops") {
    return createElement(OpsPage, { label, descriptor });
  }
  return createElement("div", { className: "flex flex-col gap-4" }, [
    createElement(PanelPageHeader, {
      key: "header",
      title: label,
      description:
        typeof descriptor["description"] === "string"
          ? descriptor["description"]
          : undefined,
    }),
    createElement(ResourceTable, {
      key: "table",
      resource: String(descriptor["slug"] ?? descriptor["name"] ?? kind),
      columns: stringList(descriptor["columns"]),
      rows: [],
    }),
  ]);
}
