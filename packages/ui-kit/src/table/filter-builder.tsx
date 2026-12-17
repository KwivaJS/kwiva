// Typed per-column filter popover. Values go through the table's column filter
// state, never into a raw query string.

import { useState, type ReactNode } from "react";

import { Icon } from "../icons";
import { Button } from "../primitives/shadcn/button";
import { Input } from "../primitives/shadcn/input";
import { Label } from "../primitives/shadcn/label";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "../primitives/shadcn/popover";
import type { DataTableInstance } from "./types";

export function FilterBuilder<TData>({
  table,
  labels = {},
}: {
  readonly table: DataTableInstance<TData>;
  readonly labels?: Record<string, string>;
}): ReactNode {
  const [values, setValues] = useState<Record<string, string>>({});
  const fields = table.filterableColumns();
  const apply = () => {
    for (const field of fields)
      table.setColumnFilter(field, values[field] || undefined);
  };
  const clear = () => {
    setValues({});
    for (const field of fields) table.setColumnFilter(field, undefined);
  };
  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button variant="outline" size="sm" className="gap-1.5">
            <Icon name="list-checks" />
            Filter
          </Button>
        }
      />
      <PopoverContent align="end" className="w-64 p-3">
        <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          Filters
        </p>
        {fields.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No filterable columns.
          </p>
        ) : (
          <div className="flex flex-col gap-3">
            {fields.map((field) => (
              <div key={field} className="grid gap-1.5">
                <Label htmlFor={`filter-${field}`} className="capitalize">
                  {labels[field] ?? field}
                </Label>
                <Input
                  id={`filter-${field}`}
                  className="h-8"
                  value={values[field] ?? ""}
                  onChange={(event) =>
                    setValues((current) => ({
                      ...current,
                      [field]: event.target.value,
                    }))
                  }
                />
              </div>
            ))}
          </div>
        )}
        <div className="mt-3 flex justify-end gap-2">
          <Button variant="ghost" size="sm" onClick={clear}>
            Clear
          </Button>
          <Button size="sm" onClick={apply}>
            Apply
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
