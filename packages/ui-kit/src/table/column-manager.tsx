// Column visibility popover.

import type { ReactNode } from "react";

import { Icon } from "../icons";
import { Button } from "../primitives/shadcn/button";
import { Checkbox } from "../primitives/shadcn/checkbox";
import { Label } from "../primitives/shadcn/label";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "../primitives/shadcn/popover";
import type { DataTableInstance } from "./types";

export function ColumnManager<TData>({
  table,
  labels = {},
}: {
  readonly table: DataTableInstance<TData>;
  readonly labels?: Record<string, string>;
}): ReactNode {
  const hidden = new Set(table.hiddenColumns());
  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button variant="outline" size="sm" className="gap-1.5">
            <Icon name="database" />
            Columns
          </Button>
        }
      />
      <PopoverContent align="end" className="w-56 p-3">
        <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          Columns
        </p>
        <div className="flex flex-col gap-2">
          {table.columnIds().map((id) => (
            <div key={id} className="flex items-center gap-2">
              <Checkbox
                id={`column-${id}`}
                checked={!hidden.has(id)}
                onCheckedChange={() => table.toggleColumn(id)}
              />
              <Label
                htmlFor={`column-${id}`}
                className="font-normal capitalize"
              >
                {labels[id] ?? id}
              </Label>
            </div>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}
