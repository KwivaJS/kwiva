import { useList } from "@kwiva/client";
import { definePage } from "@kwiva/ui";

import { pageHead } from "../../../layouts/root";
import { queryString } from "../../../lib/query";
import { requireWorkspace, workspacePath } from "../../../lib/workspace";
import type { SearchHitView, WorkspaceView } from "../../../../app/contracts";

type SearchPageProps = {
  workspace: WorkspaceView;
  query: string;
  hits: SearchHitView[];
};

function SearchResults({
  workspaceId,
  hits,
}: {
  workspaceId: string;
  hits: SearchHitView[];
}) {
  const result = useList<SearchHitView[]>(
    "DeskSearchController.getSearch",
    { query: { workspaceId } },
    { initialData: hits, staleTime: 30_000 }
  );
  const rows = result.data ?? hits;
  return (
    <ol className="search-results">
      {rows.map((hit, index) => (
        <li key={`${hit.model}:${hit.id}`} value={index + 1}>
          <strong>{hit.subject}</strong>
          <span className="search-results__score">
            score {hit.score.toFixed(2)}
          </span>
          {hit.snippet === undefined ? null : (
            <span className="search-results__snippet">{hit.snippet}</span>
          )}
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
    const hits = await ticketService.search(workspace.id, query, {
      limit: 20,
    });
    return { workspace, query, hits };
  },
  render: ({ workspace, query, hits }) => (
    <section className="search">
      <h2>Search tickets</h2>
      <form
        className="search__form"
        method="get"
        action={`/w/${workspace.slug}/search`}
      >
        <label>
          Query
          <input name="q" defaultValue={query} />
        </label>
        <button type="submit">Search</button>
      </form>
      <SearchResults workspaceId={workspace.id} hits={hits} />
      {hits.length === 0 ? <p>No matches.</p> : null}
    </section>
  ),
});
