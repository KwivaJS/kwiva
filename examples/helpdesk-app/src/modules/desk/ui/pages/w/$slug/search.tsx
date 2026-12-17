import { useList } from "@kwivajs/client";
import { definePage } from "@kwivajs/ui";
import { FileSearch, Search } from "lucide-react";

import type { SearchHitView, WorkspaceView } from "#/app/contracts";
import { EmptyState } from "#/ui/components/empty-state";
import { PageHeader } from "#/ui/components/page-header";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
} from "#/ui/components/ui";
import { pageHead } from "#/ui/lib/head";
import { queryString } from "#/ui/lib/query";
import { requireWorkspace, workspacePath } from "#/ui/lib/workspace";

type SearchPageProps = {
  workspace: WorkspaceView;
  query: string;
  hits: SearchHitView[];
};

function Snippet({ text }: { text: string }) {
  // Postgres FTS marks matches with <b>…</b>. Split on those markers and render
  // React elements instead of injecting the raw string as HTML.
  const parts = text.split(/(<b>[\s\S]*?<\/b>)/g);
  return (
    <p className="line-clamp-2 text-sm text-muted-foreground">
      {parts.map((part, index) =>
        part.startsWith("<b>") && part.endsWith("</b>") ? (
          <mark
            key={index}
            className="bg-transparent font-medium text-foreground"
          >
            {part.slice(3, -4)}
          </mark>
        ) : (
          <span key={index}>{part}</span>
        )
      )}
    </p>
  );
}

function SearchResults({
  workspaceSlug,
  query,
  hits,
}: {
  workspaceSlug: string;
  query: string;
  hits: SearchHitView[];
}) {
  const result = useList<SearchHitView[]>(
    "desk.DeskSearchController.getSearch",
    {
      query: { workspace: workspaceSlug, q: query, limit: "20" },
    },
    {
      initialData: hits,
      staleTime: 30_000,
      enabled: query !== "",
    }
  );
  const rows = query === "" ? [] : (result.data ?? hits);

  if (query === "") {
    return (
      <EmptyState
        icon={Search}
        title="Search across tickets"
        description="Full-text search covers subjects, bodies and comments in this workspace."
      />
    );
  }
  if (rows.length === 0) {
    return (
      <EmptyState
        icon={FileSearch}
        title="No matches"
        description={`Nothing matched “${query}”. Try a shorter or different term.`}
      />
    );
  }
  return (
    <ol className="divide-y">
      {rows.map((hit, index) => (
        <li
          key={`${hit.model}:${hit.id}`}
          className="flex gap-3 py-4 first:pt-0 last:pb-0"
        >
          <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-medium tabular-nums text-muted-foreground">
            {index + 1}
          </span>
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <p className="min-w-0 truncate font-medium">{hit.subject}</p>
              <Badge variant="secondary" className="capitalize">
                {hit.model}
              </Badge>
              <Badge variant="outline" className="ml-auto tabular-nums">
                score {hit.score.toFixed(2)}
              </Badge>
            </div>
            {hit.snippet === undefined ? null : <Snippet text={hit.snippet} />}
          </div>
        </li>
      ))}
    </ol>
  );
}

// SearchPage — `/w/:slug/search`. The ranked hits are plain wire objects from
// the search service; the typed client refreshes them after hydration.
export const SearchPage = definePage<SearchPageProps>({
  head: ({ workspace, query }) =>
    pageHead({
      title: query === "" ? "Search" : `Search: ${query}`,
      path: workspacePath(workspace.slug, "search"),
      robots: "noindex",
    }),
  load: async (ctx) => {
    const { ticketService, workspace } = await requireWorkspace(ctx);
    const query = queryString(ctx.query["q"]) ?? "";
    const hits =
      query === ""
        ? []
        : await ticketService.search(workspace.id, query, { limit: 20 });
    return { workspace, query, hits };
  },
  render: ({ workspace, query, hits }) => (
    <div className="space-y-6">
      <PageHeader
        title="Search"
        description="Ranked full-text results across every ticket in this workspace."
      />

      <Card>
        <CardContent>
          <form
            className="flex flex-col gap-2 sm:flex-row"
            method="get"
            action={`/w/${workspace.slug}/search`}
          >
            <div className="relative min-w-0 flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                name="q"
                aria-label="Search query"
                placeholder="Search tickets, bodies and comments…"
                defaultValue={query}
                className="h-10 pl-8"
              />
            </div>
            <Button type="submit" className="h-10">
              Search
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Results</CardTitle>
          <CardDescription>
            {query === ""
              ? "Enter a query to see ranked matches."
              : `${hits.length} ranked matches for “${query}”.`}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <SearchResults
            workspaceSlug={workspace.slug}
            query={query}
            hits={hits}
          />
        </CardContent>
      </Card>
    </div>
  ),
});
