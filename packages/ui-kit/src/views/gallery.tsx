// Cover-driven card grid.

import type { ReactNode } from "react";

export interface GalleryItem<T> {
  readonly item: T;
  readonly title: string;
  readonly subtitle?: string;
  readonly cover?: string;
}

export function Gallery<T>({
  items,
  renderItem,
}: {
  readonly items: readonly GalleryItem<T>[];
  readonly renderItem?: (item: T) => ReactNode;
}): ReactNode {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      {items.map((entry, index) => (
        <article
          key={index}
          className="overflow-hidden rounded-xl border bg-card"
        >
          <div className="aspect-video w-full bg-muted">
            {entry.cover !== undefined ? (
              <img
                src={entry.cover}
                alt={entry.title}
                className="size-full object-cover"
              />
            ) : (
              <div className="flex size-full items-center justify-center text-xs text-muted-foreground">
                No cover
              </div>
            )}
          </div>
          <div className="p-3">
            <h3 className="truncate text-sm font-medium">{entry.title}</h3>
            {entry.subtitle !== undefined && (
              <p className="truncate text-xs text-muted-foreground">
                {entry.subtitle}
              </p>
            )}
            {renderItem !== undefined && (
              <div className="mt-2">{renderItem(entry.item)}</div>
            )}
          </div>
        </article>
      ))}
    </div>
  );
}
