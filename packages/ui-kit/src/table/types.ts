// Kwiva-owned table contracts. Engine types never appear here.

import type { ReactNode } from "react";

export interface PanelColumn<TData> {
  readonly id: string;
  readonly header: ReactNode | (() => ReactNode);
  readonly accessor?: keyof TData | ((row: TData) => unknown);
  readonly cell?: (row: TData, index: number) => ReactNode;
  readonly sortable?: boolean;
  readonly filterable?: boolean;
  readonly align?: "left" | "center" | "right";
  readonly width?: number | string;
}

export interface ColumnMeta {
  readonly align?: "left" | "center" | "right";
  readonly width?: number | string;
}

export interface DataTableHeader extends ColumnMeta {
  readonly id: string;
  readonly isPlaceholder: boolean;
  readonly canSort: boolean;
  readonly sorted: false | "asc" | "desc";
  readonly content: ReactNode;
  toggleSort(): void;
}

export interface DataTableCell extends ColumnMeta {
  readonly id: string;
  readonly content: ReactNode;
}

export interface DataTableRow<TData> {
  readonly id: string;
  readonly original: TData;
  readonly selected: boolean;
  readonly cells: readonly DataTableCell[];
  toggleSelected(value?: boolean): void;
}

export interface DataTableInstance<TData> {
  readonly headers: readonly (readonly DataTableHeader[])[];
  readonly rows: readonly DataTableRow<TData>[];
  readonly selected: readonly DataTableRow<TData>[];
  readonly pageIndex: number;
  readonly pageSize: number;
  readonly pageCount: number;
  readonly canPrevious: boolean;
  readonly canNext: boolean;
  readonly pageOptions: readonly number[];
  setPageIndex(index: number): void;
  setPageSize(size: number): void;
  previousPage(): void;
  nextPage(): void;
  setGlobalFilter(value: string): void;
  setColumnFilter(columnId: string, value: unknown): void;
  toggleAllPageRows(selected: boolean): void;
  columnIds(): readonly string[];
  filterableColumns(): readonly string[];
  hiddenColumns(): readonly string[];
  toggleColumn(columnId: string): void;
}

export interface DataTableOptions<TData> {
  readonly data: readonly TData[];
  readonly columns: readonly PanelColumn<TData>[];
  readonly getRowId?: (row: TData) => string;
  readonly pageSize?: number;
  readonly globalFilter?: (row: TData, term: string) => boolean;
}
