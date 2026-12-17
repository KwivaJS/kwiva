// Reference table card: rounded-xl border, in-card pagination footer.
// Virtualized rows use a role-correct grid rather than divs nested in a <td>.

import { useRef, type CSSProperties, type ReactNode } from "react";

import { Icon } from "../icons";
import { Button } from "../primitives/shadcn/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../primitives/shadcn/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "../primitives/shadcn/table";
import { cn } from "../utils";
import { useVirtualizer } from "./virtual-adapter";
import type { DataTableInstance, DataTableRow } from "./types";

export interface DataTableProps<TData> {
  readonly table: DataTableInstance<TData>;
  readonly totalCount?: number;
  readonly virtualizeAfter?: number;
  readonly emptyMessage?: string;
  readonly pageSizeOptions?: readonly number[];
  readonly onRowClick?: (row: TData) => void;
  readonly rowActions?: (row: TData) => ReactNode;
}

function alignClass(align: string | undefined): string | undefined {
  if (align === "right") return "text-right";
  if (align === "center") return "text-center";
  return undefined;
}

function widthStyle(
  width: number | string | undefined
): CSSProperties | undefined {
  if (width === undefined) return undefined;
  return { width: typeof width === "number" ? `${width}px` : width };
}

function gridColumns<TData>(
  table: DataTableInstance<TData>,
  actions: boolean
): string {
  const headers = table.headers[0] ?? [];
  const cols = headers.map((header) =>
    header.width === undefined
      ? "minmax(0, 1fr)"
      : typeof header.width === "number"
        ? `${header.width}px`
        : header.width
  );
  return [...cols, ...(actions ? ["3rem"] : [])].join(" ");
}

function HeaderCell({
  header,
}: {
  header: DataTableInstance<unknown>["headers"][number][number];
}): ReactNode {
  if (header.isPlaceholder) return null;
  if (!header.canSort) return header.content;
  return (
    <button
      type="button"
      onClick={header.toggleSort}
      className="flex w-full items-center gap-1.5"
      aria-sort={
        header.sorted === "asc"
          ? "ascending"
          : header.sorted === "desc"
            ? "descending"
            : "none"
      }
    >
      {header.content}
      <Icon name="sort" className="size-3.5" />
    </button>
  );
}

function StaticBody<TData>({
  table,
  emptyMessage,
  onRowClick,
  rowActions,
}: Pick<
  DataTableProps<TData>,
  "table" | "emptyMessage" | "onRowClick" | "rowActions"
>): ReactNode {
  return (
    <TableBody>
      {table.rows.length > 0 ? (
        table.rows.map((row) => (
          <TableRow key={row.id} onClick={() => onRowClick?.(row.original)}>
            {row.cells.map((cell) => (
              <TableCell
                key={cell.id}
                className={alignClass(cell.align)}
                style={widthStyle(cell.width)}
              >
                {cell.content}
              </TableCell>
            ))}
            {rowActions !== undefined && (
              <TableCell className="w-10">{rowActions(row.original)}</TableCell>
            )}
          </TableRow>
        ))
      ) : (
        <TableRow>
          <TableCell
            colSpan={table.headers[0]?.length ?? 1}
            className="h-24 text-center text-sm text-muted-foreground"
          >
            {emptyMessage}
          </TableCell>
        </TableRow>
      )}
    </TableBody>
  );
}

function TableFooterBar<TData>({
  table,
  totalCount,
  pageSizeOptions,
}: Pick<
  DataTableProps<TData>,
  "table" | "totalCount" | "pageSizeOptions"
>): ReactNode {
  const count = totalCount ?? table.rows.length;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t px-4 py-3">
      <div className="flex items-center gap-4 text-sm text-muted-foreground">
        <span>
          Page {table.pageIndex + 1} of {table.pageCount}
        </span>
        <span>
          {table.selected.length} of {count} rows selected
        </span>
        <div className="flex items-center gap-2">
          <span>Rows per page</span>
          <Select
            value={String(table.pageSize)}
            onValueChange={(value) => table.setPageSize(Number(value))}
          >
            <SelectTrigger className="h-8 w-auto">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {(pageSizeOptions ?? [10, 25, 50, 100]).map((size) => (
                <SelectItem key={size} value={String(size)}>
                  {size}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
      <div className="flex items-center gap-1">
        <Button
          variant="outline"
          size="sm"
          onClick={() => table.previousPage()}
          disabled={!table.canPrevious}
        >
          Previous
        </Button>
        {table.pageOptions.map((index) => (
          <Button
            key={index}
            variant={index === table.pageIndex ? "default" : "outline"}
            size="sm"
            onClick={() => table.setPageIndex(index)}
          >
            {index + 1}
          </Button>
        ))}
        <Button
          variant="outline"
          size="sm"
          onClick={() => table.nextPage()}
          disabled={!table.canNext}
        >
          Next
        </Button>
      </div>
    </div>
  );
}

function VirtualGrid<TData>({
  table,
  onRowClick,
  rowActions,
}: Pick<
  DataTableProps<TData>,
  "table" | "onRowClick" | "rowActions"
>): ReactNode {
  const parentRef = useRef<HTMLDivElement>(null);
  const virtualizer = useVirtualizer({
    count: table.rows.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => 40,
    overscan: 8,
  });
  const columns = gridColumns(table, rowActions !== undefined);
  const headers = table.headers[0] ?? [];
  return (
    <div
      role="grid"
      aria-rowcount={table.rows.length}
      aria-colcount={headers.length}
    >
      <div
        role="row"
        className="grid border-b bg-muted/30"
        style={{ gridTemplateColumns: columns }}
      >
        {headers.map((header) => (
          <div
            key={header.id}
            role="columnheader"
            className={cn(
              "px-3 py-2 text-sm font-medium",
              alignClass(header.align)
            )}
          >
            <HeaderCell header={header} />
          </div>
        ))}
        {rowActions !== undefined && (
          <div role="columnheader" className="px-3 py-2" aria-label="Actions" />
        )}
      </div>
      <div ref={parentRef} className="max-h-[32rem] overflow-y-auto">
        <div
          style={{
            height: `${virtualizer.getTotalSize()}px`,
            position: "relative",
          }}
        >
          {virtualizer.getVirtualItems().map((virtualRow) => {
            const row = table.rows[virtualRow.index];
            if (row === undefined) return null;
            return (
              <GridRow
                key={row.id}
                row={row}
                columns={columns}
                top={virtualRow.start}
                height={virtualRow.size}
                onRowClick={onRowClick}
                rowActions={rowActions}
              />
            );
          })}
        </div>
      </div>
    </div>
  );
}

function GridRow<TData>({
  row,
  columns,
  top,
  height,
  onRowClick,
  rowActions,
}: {
  readonly row: DataTableRow<TData>;
  readonly columns: string;
  readonly top: number;
  readonly height: number;
  readonly onRowClick?: (row: TData) => void;
  readonly rowActions?: (row: TData) => ReactNode;
}): ReactNode {
  return (
    <div
      role="row"
      className="absolute top-0 left-0 grid w-full items-center border-b px-2 text-sm hover:bg-muted/50"
      style={{
        gridTemplateColumns: columns,
        height: `${height}px`,
        transform: `translateY(${top}px)`,
      }}
      onClick={() => onRowClick?.(row.original)}
    >
      {row.cells.map((cell) => (
        <div
          key={cell.id}
          role="gridcell"
          className={cn("min-w-0 truncate px-2", alignClass(cell.align))}
        >
          {cell.content}
        </div>
      ))}
      {rowActions !== undefined && (
        <div role="gridcell" className="px-2">
          {rowActions(row.original)}
        </div>
      )}
    </div>
  );
}

export function DataTable<TData>({
  table,
  totalCount,
  virtualizeAfter = 100,
  emptyMessage = "No records found.",
  pageSizeOptions = [10, 25, 50, 100],
  onRowClick,
  rowActions,
}: DataTableProps<TData>): ReactNode {
  const virtualized = table.rows.length > virtualizeAfter;
  return (
    <div className="overflow-hidden rounded-xl border">
      {virtualized ? (
        <VirtualGrid
          table={table}
          onRowClick={onRowClick}
          rowActions={rowActions}
        />
      ) : (
        <Table>
          <TableHeader>
            {table.headers.map((group) => (
              <TableRow
                key={group[0]?.id ?? "header"}
                className="hover:bg-transparent"
              >
                {group.map((header) => (
                  <TableHead
                    key={header.id}
                    className={alignClass(header.align)}
                    style={widthStyle(header.width)}
                  >
                    <HeaderCell header={header} />
                  </TableHead>
                ))}
              </TableRow>
            ))}
          </TableHeader>
          <StaticBody
            table={table}
            emptyMessage={emptyMessage}
            onRowClick={onRowClick}
            rowActions={rowActions}
          />
        </Table>
      )}
      <TableFooterBar
        table={table}
        totalCount={totalCount}
        pageSizeOptions={pageSizeOptions}
      />
    </div>
  );
}
