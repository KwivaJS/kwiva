// Conformance gallery shell. Every entry renders every declared state.

import type { ReactNode } from "react";

import { Badge } from "../primitives/shadcn/badge";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "../primitives/shadcn/card";
import { GALLERY, gallerySections, type GalleryEntry } from "./registry";

export function GalleryShell({
  entries = GALLERY,
  render,
}: {
  readonly entries?: readonly GalleryEntry[];
  readonly render?: (entry: GalleryEntry, state: string) => ReactNode;
}): ReactNode {
  return (
    <div className="flex flex-col gap-8">
      {gallerySections(entries).map((section) => (
        <section key={section} className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold tracking-tight">{section}</h2>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {entries
              .filter((entry) => entry.section === section)
              .map((entry) => (
                <Card key={`${entry.section}-${entry.name}`}>
                  <CardHeader className="flex flex-row items-center justify-between">
                    <CardTitle className="text-sm">{entry.name}</CardTitle>
                    <div className="flex flex-wrap gap-1">
                      {entry.states.map((state) => (
                        <Badge key={state} variant="outline">
                          {state}
                        </Badge>
                      ))}
                    </div>
                  </CardHeader>
                  <CardContent className="flex min-h-24 flex-wrap items-center gap-2">
                    {entry.states.map((state) => (
                      <div key={state} className="rounded-lg border p-2">
                        {render === undefined ? (
                          <span className="text-xs text-muted-foreground">
                            {state}
                          </span>
                        ) : (
                          render(entry, state)
                        )}
                      </div>
                    ))}
                  </CardContent>
                </Card>
              ))}
          </div>
        </section>
      ))}
    </div>
  );
}
