// Reference toolbar: h-8 search with left icon, segmented tabs, column and
// filter menus, optional actions.

import type { ReactNode } from "react";

import { Icon } from "../icons";
import { Input } from "../primitives/shadcn/input";
import { Tabs, TabsList, TabsTrigger } from "../primitives/shadcn/tabs";
import { ColumnManager } from "./column-manager";
import { FilterBuilder } from "./filter-builder";
import type { DataTableInstance } from "./types";

export interface DataTableToolbarProps<TData> {
  readonly table: DataTableInstance<TData>;
  readonly search: string;
  readonly onSearchChange: (value: string) => void;
  readonly searchPlaceholder?: string;
  readonly tabs?: {
    readonly value: string;
    readonly options: readonly string[];
    readonly onChange: (value: string) => void;
  };
  readonly labels?: Record<string, string>;
  readonly actions?: ReactNode;
}

export function DataTableToolbar<TData>({
  table,
  search,
  onSearchChange,
  searchPlaceholder = "Search...",
  tabs,
  labels,
  actions,
}: DataTableToolbarProps<TData>): ReactNode {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-72">
          <Icon
            name="search"
            className="absolute top-1/2 left-2.5 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            placeholder={searchPlaceholder}
            value={search}
            onChange={(event) => onSearchChange(event.target.value)}
            className="h-8 pl-8"
            aria-label={searchPlaceholder}
          />
        </div>
        {tabs !== undefined && (
          <Tabs
            value={tabs.value}
            onValueChange={(value) => tabs.onChange(String(value))}
          >
            <TabsList>
              <TabsTrigger value="all">All</TabsTrigger>
              {tabs.options.map((option) => (
                <TabsTrigger key={option} value={option}>
                  {option}
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
        )}
      </div>
      <div className="flex items-center gap-2">
        <ColumnManager
          table={table}
          {...(labels !== undefined ? { labels } : {})}
        />
        <FilterBuilder
          table={table}
          {...(labels !== undefined ? { labels } : {})}
        />
        {actions}
      </div>
    </div>
  );
}
