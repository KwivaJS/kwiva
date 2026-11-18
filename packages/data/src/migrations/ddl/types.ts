// DDL types — column specs and the table builder surface.

export interface ColumnSpec {
  name: string;
  type: string;
  primary?: boolean;
  nullable?: boolean;
  unique?: boolean;
  default?: unknown;
  references?: { table: string; column?: string };
  check?: string;
  comment?: string;
  enumValues?: string[];
}

export interface TableColumnBuilder {
  primary(): TableColumnBuilder;
  nullable(): TableColumnBuilder;
  unique(): TableColumnBuilder;
  default(value: unknown): TableColumnBuilder;
  references(table: string, column?: string): TableColumnBuilder;
  comment(text: string): TableColumnBuilder;
}

export interface TableSpec {
  columns: ColumnSpec[];
}
