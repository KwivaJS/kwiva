// Reference ops screen: capability badge, stat row, and an adapter-fed table.

import type { ReactNode } from "react";

import {
  Badge,
  Card,
  CardContent,
  Icon,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@kwivajs/ui-kit";

import type { OpsRow, OpsSnapshot, OpsStat } from "../ops/source";

function CapabilityBadge({
  snapshot,
}: {
  readonly snapshot?: OpsSnapshot;
}): ReactNode {
  if (snapshot === undefined) {
    return <Badge variant="secondary">No adapter installed</Badge>;
  }
  if (snapshot.available) return <Badge variant="success">Live</Badge>;
  return <Badge variant="outline">{snapshot.reason ?? "Unavailable"}</Badge>;
}

function StatRow({ stats }: { readonly stats: readonly OpsStat[] }): ReactNode {
  if (stats.length === 0) return null;
  return (
    <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
      {stats.map((stat) => (
        <Card key={stat.label}>
          <CardContent className="flex flex-col gap-1 p-4">
            <span className="text-xs text-muted-foreground">{stat.label}</span>
            <span className="text-xl font-semibold tracking-tight tabular-nums">
              {stat.value}
            </span>
            {stat.hint !== undefined && (
              <span className="text-xs text-muted-foreground">{stat.hint}</span>
            )}
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

function RowsTable({ rows }: { readonly rows: readonly OpsRow[] }): ReactNode {
  if (rows.length === 0) return null;
  const columns = [...new Set(rows.flatMap((row) => Object.keys(row.cells)))];
  return (
    <div className="overflow-hidden rounded-xl border">
      <Table>
        <TableHeader>
          <TableRow>
            {columns.map((column) => (
              <TableHead key={column}>{column}</TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => (
            <TableRow key={row.id}>
              {columns.map((column) => (
                <TableCell key={column}>
                  {row.cells[column] === null || row.cells[column] === undefined
                    ? "—"
                    : String(row.cells[column])}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

export interface OpsScreenProps {
  readonly title: string;
  readonly icon?: string;
  readonly snapshot?: OpsSnapshot;
}

export function OpsScreen({
  title,
  icon,
  snapshot,
}: OpsScreenProps): ReactNode {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-3">
        {icon !== undefined && (
          <span className="flex size-9 items-center justify-center rounded-lg border">
            <Icon name={icon} />
          </span>
        )}
        <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
        <CapabilityBadge snapshot={snapshot} />
      </div>
      <StatRow stats={snapshot?.stats ?? []} />
      <RowsTable rows={snapshot?.rows ?? []} />
      {snapshot === undefined && (
        <Card>
          <CardContent className="p-8 text-center text-sm text-muted-foreground">
            Install an ops adapter to show {title.toLowerCase()} data.
          </CardContent>
        </Card>
      )}
    </div>
  );
}
