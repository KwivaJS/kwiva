// Adapter from PanelColumn to TanStack Table v9. Returns a Kwiva-owned shape.

import { useMemo, type ReactNode } from "react";

import {
  columnFilteringFeature,
  columnVisibilityFeature,
  createFilteredRowModel,
  createPaginatedRowModel,
  createSortedRowModel,
  globalFilteringFeature,
  rowPaginationFeature,
  rowSelectionFeature,
  rowSortingFeature,
  tableFeatures,
  useTable,
} from "./table-adapter";
import type { DataTableInstance, DataTableOptions, PanelColumn } from "./types";

const features = tableFeatures({
  rowSelectionFeature,
  rowSortingFeature,
  rowPaginationFeature,
  columnFilteringFeature,
  globalFilteringFeature,
  columnVisibilityFeature,
  sortedRowModel: createSortedRowModel(),
  paginatedRowModel: createPaginatedRowModel(),
  filteredRowModel: createFilteredRowModel(),
});

type LooseRow = Record<string, unknown>;

interface EngineHeader {
  readonly id: string;
  readonly isPlaceholder: boolean;
  readonly column: {
    getCanSort(): boolean;
    getIsSorted(): false | "asc" | "desc";
    getToggleSortingHandler(): () => void;
    columnDef: {
      header: unknown;
      meta?: { align?: "left" | "center" | "right"; width?: number | string };
    };
  };
  getContext(): unknown;
}

interface EngineRow<TData> {
  readonly id: string;
  readonly original: TData;
  getIsSelected(): boolean;
  getAllCells(): Array<{
    readonly id: string;
    readonly column: {
      columnDef: {
        cell: unknown;
        meta?: { align?: "left" | "center" | "right"; width?: number | string };
      };
    };
    getContext(): unknown;
  }>;
  toggleSelected(value?: boolean): void;
}

interface EngineTable<TData> {
  getHeaderGroups(): Array<{ id: string; headers: EngineHeader[] }>;
  getRowModel(): { rows: EngineRow<TData>[] };
  getSelectedRowModel(): { rows: EngineRow<TData>[] };
  getPageCount(): number;
  getCanPreviousPage(): boolean;
  getCanNextPage(): boolean;
  getPageOptions(): number[];
  previousPage(): void;
  nextPage(): void;
  setPageIndex(index: number): void;
  setPageSize(size: number): void;
  setGlobalFilter(value: string): void;
  getColumn(id: string): { setFilterValue(value: unknown): void } | undefined;
  toggleAllPageRowsSelected(value: boolean): void;
  getAllLeafColumns(): Array<{
    id: string;
    getIsVisible(): boolean;
    getCanFilter(): boolean;
    toggleVisibility(value: boolean): void;
  }>;
  atoms: { pagination: { get(): { pageIndex: number; pageSize: number } } };
}

function accessorOf<TData>(column: PanelColumn<TData>) {
  if (typeof column.accessor === "function")
    return column.accessor as (row: TData) => unknown;
  if (column.accessor !== undefined)
    return (row: TData) => row[column.accessor as keyof TData];
  return (row: TData) => (row as LooseRow)[column.id];
}

function engineColumns<TData>(columns: readonly PanelColumn<TData>[]) {
  return columns.map((column) => ({
    id: column.id,
    accessorFn: accessorOf(column),
    header: () =>
      typeof column.header === "function" ? column.header() : column.header,
    cell: ({ row }: { row: { original: TData; index: number } }) =>
      column.cell?.(row.original, row.index) ??
      String(row.original[column.id as keyof TData] ?? ""),
    enableSorting: column.sortable ?? false,
    enableColumnFilter: column.filterable ?? false,
    meta: { align: column.align, width: column.width },
  }));
}

function mapHeader(header: EngineHeader) {
  return {
    id: header.id,
    isPlaceholder: header.isPlaceholder,
    canSort: header.column.getCanSort(),
    sorted: header.column.getIsSorted(),
    content: header.isPlaceholder
      ? null
      : (header.column.columnDef.header as () => ReactNode)(),
    align: header.column.columnDef.meta?.align,
    width: header.column.columnDef.meta?.width,
    toggleSort: () => header.column.getToggleSortingHandler()(),
  };
}

function mapRow<TData>(row: EngineRow<TData>) {
  return {
    id: row.id,
    original: row.original,
    selected: row.getIsSelected(),
    cells: row.getAllCells().map((cell) => ({
      id: cell.id,
      content: (cell.column.columnDef.cell as (ctx: unknown) => ReactNode)(
        cell.getContext()
      ),
      align: cell.column.columnDef.meta?.align,
      width: cell.column.columnDef.meta?.width,
    })),
    toggleSelected: (value?: boolean) => row.toggleSelected(value),
  };
}

/** Wrap the engine table in the Kwiva-owned instance shape. */
function instanceOf<TData>(raw: EngineTable<TData>): DataTableInstance<TData> {
  return {
    get headers() {
      return raw.getHeaderGroups().map((group) => group.headers.map(mapHeader));
    },
    get rows() {
      return raw.getRowModel().rows.map(mapRow);
    },
    get selected() {
      return raw.getSelectedRowModel().rows.map(mapRow);
    },
    get pageIndex() {
      return raw.atoms.pagination.get().pageIndex;
    },
    get pageSize() {
      return raw.atoms.pagination.get().pageSize;
    },
    get pageCount() {
      return Math.max(raw.getPageCount(), 1);
    },
    get canPrevious() {
      return raw.getCanPreviousPage();
    },
    get canNext() {
      return raw.getCanNextPage();
    },
    get pageOptions() {
      return raw.getPageOptions();
    },
    setPageIndex: (index) => raw.setPageIndex(index),
    setPageSize: (size) => raw.setPageSize(size),
    previousPage: () => raw.previousPage(),
    nextPage: () => raw.nextPage(),
    setGlobalFilter: (value) => raw.setGlobalFilter(value),
    setColumnFilter: (columnId, value) =>
      raw.getColumn(columnId)?.setFilterValue(value),
    toggleAllPageRows: (selected) => raw.toggleAllPageRowsSelected(selected),
    columnIds: () => raw.getAllLeafColumns().map((column) => column.id),
    filterableColumns: () =>
      raw
        .getAllLeafColumns()
        .filter((column) => column.getCanFilter())
        .map((column) => column.id),
    hiddenColumns: () =>
      raw
        .getAllLeafColumns()
        .filter((column) => !column.getIsVisible())
        .map((column) => column.id),
    toggleColumn: (columnId) => {
      const column = raw
        .getAllLeafColumns()
        .find((item) => item.id === columnId);
      if (column !== undefined) column.toggleVisibility(!column.getIsVisible());
    },
  };
}

/** Build a table instance with the reference feature set. */
export function useDataTable<TData>(
  options: DataTableOptions<TData>
): DataTableInstance<TData> {
  const columns = useMemo(
    () => engineColumns(options.columns),
    [options.columns]
  );
  const globalFilterFn =
    options.globalFilter === undefined
      ? undefined
      : (row: { original: TData }, _columnId: string, value: unknown) =>
          options.globalFilter?.(row.original, String(value)) ?? true;

  const table = useTable({
    key: "kwiva-data-table",
    features,
    columns: columns as never,
    data: options.data as never,
    ...(options.getRowId !== undefined
      ? { getRowId: options.getRowId as never }
      : {}),
    ...(globalFilterFn !== undefined
      ? { globalFilterFn: globalFilterFn as never }
      : {}),
    autoResetPageIndex: false,
    initialState: {
      pagination: { pageIndex: 0, pageSize: options.pageSize ?? 10 },
    },
  });
  const raw = table as unknown as EngineTable<TData>;

  return instanceOf(raw);
}
