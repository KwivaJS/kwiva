// Record and detail display primitives.

import type { ReactNode } from "react";

import { Icon } from "../icons";
import { Badge } from "../primitives/shadcn/badge";
import { Button } from "../primitives/shadcn/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "../primitives/shadcn/card";
import { cn } from "../utils";

export interface DescriptionItem {
  readonly term: string;
  readonly description: ReactNode;
}

export function DescriptionList({
  items,
  columns = 1,
  className,
}: {
  readonly items: readonly DescriptionItem[];
  readonly columns?: 1 | 2 | 3;
  readonly className?: string;
}): ReactNode {
  return (
    <dl
      className={cn(
        "grid gap-4",
        columns === 2 && "sm:grid-cols-2",
        columns === 3 && "sm:grid-cols-2 lg:grid-cols-3",
        className
      )}
    >
      {items.map((item) => (
        <div key={item.term} className="min-w-0">
          <dt className="text-xs text-muted-foreground">{item.term}</dt>
          <dd className="mt-0.5 text-sm font-medium break-words">
            {item.description}
          </dd>
        </div>
      ))}
    </dl>
  );
}

export interface InfoRow {
  readonly icon?: string;
  readonly label: string;
  readonly value: ReactNode;
}

export function InfoCard({
  title,
  items,
  action,
}: {
  readonly title: string;
  readonly items: readonly InfoRow[];
  readonly action?: ReactNode;
}): ReactNode {
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle className="flex items-center gap-2 text-sm font-semibold">
          <Icon name="note" className="text-muted-foreground" />
          {title}
        </CardTitle>
        {action}
      </CardHeader>
      <CardContent className="divide-y">
        {items.map((item) => (
          <div
            key={item.label}
            className="flex items-start gap-3 py-3 first:pt-0 last:pb-0"
          >
            <div className="flex size-7 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground">
              <Icon name={item.icon ?? "note"} className="size-3.5" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs text-muted-foreground">{item.label}</p>
              <div className="mt-0.5 text-sm font-medium break-words">
                {item.value}
              </div>
            </div>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

export interface ActivityEntry {
  readonly id: string;
  readonly actor: string;
  readonly action: string;
  readonly time: string;
  readonly icon?: string;
}

export function ActivityFeed({
  entries,
}: {
  readonly entries: readonly ActivityEntry[];
}): ReactNode {
  return (
    <ol className="relative flex flex-col gap-4 border-l pl-5">
      {entries.map((entry) => (
        <li key={entry.id} className="relative">
          <span className="absolute top-1 -left-[1.6rem] flex size-5 items-center justify-center rounded-full border bg-background text-muted-foreground">
            <Icon name={entry.icon ?? "activity"} size={10} />
          </span>
          <p className="text-sm">
            <span className="font-medium">{entry.actor}</span> {entry.action}
          </p>
          <p className="text-xs text-muted-foreground">{entry.time}</p>
        </li>
      ))}
    </ol>
  );
}

function diffLines(before: string, after: string) {
  const beforeLines = new Set(before.split("\n"));
  const afterLines = new Set(after.split("\n"));
  return [
    ...before
      .split("\n")
      .filter((line) => !afterLines.has(line))
      .map((line) => ({ type: "removed" as const, line })),
    ...after
      .split("\n")
      .filter((line) => !beforeLines.has(line))
      .map((line) => ({ type: "added" as const, line })),
  ];
}

export function DiffViewer({
  before,
  after,
}: {
  readonly before: string;
  readonly after: string;
}): ReactNode {
  return (
    <pre className="max-h-80 overflow-auto rounded-lg border bg-muted/30 p-3 text-xs">
      {diffLines(before, after).map((entry, index) => (
        <div
          key={index}
          className={cn(
            "whitespace-pre-wrap",
            entry.type === "added" && "bg-success/10 text-success",
            entry.type === "removed" && "bg-destructive/10 text-destructive"
          )}
        >
          {entry.type === "added" ? "+ " : "- "}
          {entry.line}
        </div>
      ))}
    </pre>
  );
}

export function PermissionMatrix({
  roles,
  rows,
}: {
  readonly roles: readonly string[];
  readonly rows: ReadonlyArray<{
    readonly ability: string;
    readonly grants: readonly boolean[];
  }>;
}): ReactNode {
  return (
    <div className="overflow-x-auto rounded-xl border">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b bg-muted/40">
            <th className="h-10 px-3 text-left font-medium">Ability</th>
            {roles.map((role) => (
              <th key={role} className="h-10 px-3 text-center font-medium">
                {role}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.ability} className="border-b last:border-0">
              <td className="px-3 py-2 font-mono text-xs">{row.ability}</td>
              {row.grants.map((granted, index) => (
                <td key={index} className="px-3 py-2 text-center">
                  {granted ? (
                    <Icon
                      name="check-circle"
                      className="mx-auto text-success"
                    />
                  ) : (
                    <span className="text-muted-foreground">—</span>
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function CapabilityBadge({
  available,
  label,
}: {
  readonly available: boolean;
  readonly label: string;
}): ReactNode {
  return (
    <Badge variant={available ? "success" : "secondary"} className="gap-1">
      {available ? "Available" : "Unavailable"}: {label}
    </Badge>
  );
}

export function TagList({
  tags,
}: {
  readonly tags: readonly string[];
}): ReactNode {
  return (
    <div className="flex flex-wrap gap-1.5">
      {tags.map((tag) => (
        <Badge key={tag} variant="secondary">
          {tag}
        </Badge>
      ))}
    </div>
  );
}

export function CopyButton({
  value,
  label = "Copy",
}: {
  readonly value: string;
  readonly label?: string;
}): ReactNode {
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-xs"
      aria-label={label}
      onClick={() => void navigator.clipboard?.writeText(value)}
    >
      <Icon name="note" />
    </Button>
  );
}
