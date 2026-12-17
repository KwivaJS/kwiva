// Vertical timeline grouped by date. No calendar grid.

import type { ReactNode } from "react";

import { cn } from "../utils";

export interface TimelineEntry<T> {
  readonly item: T;
  readonly date: Date;
  readonly title: string;
  readonly description?: string;
  readonly icon?: string;
  readonly accent?: string;
}

function dayKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function Timeline<T>({
  entries,
  renderItem,
}: {
  readonly entries: readonly TimelineEntry<T>[];
  readonly renderItem?: (item: T) => ReactNode;
}): ReactNode {
  const groups = new Map<string, TimelineEntry<T>[]>();
  for (const entry of [...entries].sort(
    (a, b) => b.date.getTime() - a.date.getTime()
  )) {
    const key = dayKey(entry.date);
    const list = groups.get(key) ?? [];
    list.push(entry);
    groups.set(key, list);
  }
  return (
    <div className="flex flex-col gap-6">
      {[...groups.entries()].map(([day, list]) => (
        <section key={day} className="flex flex-col gap-3">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            {new Intl.DateTimeFormat("en", {
              weekday: "short",
              month: "short",
              day: "numeric",
            }).format(new Date(day))}
          </h3>
          <ol className="relative flex flex-col gap-3 border-l pl-5">
            {list.map((entry, index) => (
              <li key={`${day}-${index}`} className="relative">
                <span
                  className={cn(
                    "absolute top-1.5 -left-[1.6rem] size-2.5 rounded-full border-2 border-background",
                    entry.accent ?? "bg-muted-foreground"
                  )}
                />
                <p className="text-sm font-medium">{entry.title}</p>
                {entry.description !== undefined && (
                  <p className="text-xs text-muted-foreground">
                    {entry.description}
                  </p>
                )}
                {renderItem !== undefined && (
                  <div className="mt-1">{renderItem(entry.item)}</div>
                )}
              </li>
            ))}
          </ol>
        </section>
      ))}
    </div>
  );
}
