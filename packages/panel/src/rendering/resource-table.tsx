// Reference resource table: toolbar + table card + in-card pagination.

import { useMemo, useState, type ReactNode } from "react";

import {
  Badge,
  Button,
  DataTable,
  DataTableToolbar,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Icon,
  useDataTable,
  type PanelColumn,
} from "@kwivajs/ui-kit";

export interface ResourceTableProps {
  readonly resource: string;
  readonly columns: readonly string[];
  readonly rows?: readonly Record<string, unknown>[];
  readonly tabs?: readonly string[];
  readonly onView?: (row: Record<string, unknown>) => void;
  readonly onEdit?: (row: Record<string, unknown>) => void;
  readonly onDelete?: (row: Record<string, unknown>) => void;
  readonly actions?: ReactNode;
}

type Row = Record<string, unknown>;

function humanize(value: string): string {
  return value
    .replace(/[_-]+/g, " ")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/^\w/, (char) => char.toUpperCase());
}

function cellFor(value: unknown): ReactNode {
  if (value === null || value === undefined) {
    return <span className="text-muted-foreground">—</span>;
  }
  if (typeof value === "boolean") {
    return (
      <Badge variant={value ? "success" : "secondary"}>
        {value ? "Yes" : "No"}
      </Badge>
    );
  }
  if (typeof value === "number") {
    return <span className="tabular-nums">{value.toLocaleString()}</span>;
  }
  const text = String(value);
  if (text.length <= 20) return <Badge variant="outline">{text}</Badge>;
  return <span className="block max-w-[28rem] truncate">{text}</span>;
}

function RowActions({
  row,
  onView,
  onEdit,
  onDelete,
}: Pick<ResourceTableProps, "onView" | "onEdit" | "onDelete"> & {
  row: Row;
}): ReactNode {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            size="icon-sm"
            className="text-muted-foreground"
          />
        }
      >
        <Icon name="dots" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-40 rounded-xl p-2">
        <DropdownMenuItem className="gap-2" onClick={() => onView?.(row)}>
          <Icon name="eye" />
          <span>View</span>
        </DropdownMenuItem>
        <DropdownMenuItem className="gap-2" onClick={() => onEdit?.(row)}>
          <Icon name="pencil" />
          <span>Edit</span>
        </DropdownMenuItem>
        <DropdownMenuItem
          className="gap-2 text-destructive"
          onClick={() => onDelete?.(row)}
        >
          <Icon name="trash" />
          <span>Delete</span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function buildColumns({
  columns,
  onView,
  onEdit,
  onDelete,
}: Pick<
  ResourceTableProps,
  "columns" | "onView" | "onEdit" | "onDelete"
>): PanelColumn<Row>[] {
  const data: PanelColumn<Row>[] = columns.map((column) => ({
    id: column,
    header: humanize(column),
    accessor: column,
    sortable: true,
    filterable: true,
    cell: (row: Row) => cellFor(row[column]),
  }));
  if (onView === undefined && onEdit === undefined && onDelete === undefined)
    return data;
  return [
    ...data,
    {
      id: "actions",
      header: "",
      cell: (row: Row) => (
        <RowActions
          row={row}
          onView={onView}
          onEdit={onEdit}
          onDelete={onDelete}
        />
      ),
    },
  ];
}

export function ResourceTable({
  resource,
  columns,
  rows = [],
  tabs,
  onView,
  onEdit,
  onDelete,
  actions,
}: ResourceTableProps): ReactNode {
  const [search, setSearch] = useState("");
  const [tab, setTab] = useState("all");

  const panelColumns = useMemo<PanelColumn<Row>[]>(
    () => buildColumns({ columns, onView, onEdit, onDelete }),
    [columns, onView, onEdit, onDelete]
  );

  const table = useDataTable({
    data: [...rows],
    columns: panelColumns,
    getRowId: (row) => String(row["id"] ?? JSON.stringify(row)),
    globalFilter: (row, term) =>
      Object.values(row).some((value) =>
        String(value ?? "")
          .toLowerCase()
          .includes(term.toLowerCase().trim())
      ),
    pageSize: 10,
  });

  return (
    <div className="flex flex-col gap-4">
      <DataTableToolbar
        table={table}
        search={search}
        onSearchChange={(value) => {
          setSearch(value);
          table.setGlobalFilter(value);
        }}
        searchPlaceholder={`Search ${resource.toLowerCase()}...`}
        {...(tabs !== undefined
          ? {
              tabs: {
                value: tab,
                options: tabs,
                onChange: (value: string) => {
                  setTab(value);
                  table.setColumnFilter(
                    "status",
                    value === "all" ? undefined : value
                  );
                },
              },
            }
          : {})}
        {...(actions !== undefined ? { actions } : {})}
      />
      <DataTable table={table} totalCount={rows.length} />
    </div>
  );
}
