import { searchAcross, type Model, type SearchHit } from "@kwivajs/data";

import type { SearchHitView, TicketFilters } from "#/app/contracts";
import { Comment } from "#/modules/desk/models/comment";
import { Ticket } from "#/modules/desk/models/ticket";

type SearchRow = Record<string, unknown>;

const textOf = (value: unknown): string =>
  typeof value === "string" ? value : value == null ? "" : String(value);

function toHit(hit: SearchHit<SearchRow>): SearchHitView {
  const row = hit.row;
  const subject = textOf(row["subject"]) || textOf(row["body"]);
  return {
    id: textOf(row["id"]),
    model: hit.model,
    score: hit.score ?? hit.rank,
    subject,
    ...(hit.headline !== undefined ? { snippet: hit.headline } : {}),
  };
}

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, Math.trunc(value)));

/**
 * Federated ticket/comment search with rank weights and cursor paging.
 *
 * Both models carry a tenant global scope, so the underlying queries are
 * filtered by `currentTenant` inside the caller's `inTenant`; the post-filter
 * is a final fail-closed check, not the primary isolation.
 */
export async function searchTickets(
  workspaceId: string,
  term: string,
  options: TicketFilters & { limit?: number; cursor?: number } = {}
): Promise<SearchHitView[]> {
  const limit = clamp(options.limit ?? 20, 1, 100);
  const cursor = Math.max(0, options.cursor ?? 0);
  if (term.trim() === "") return [];
  const hits = await searchAcross<SearchRow>(
    [Ticket, Comment] as unknown as Model[],
    term.trim(),
    limit,
    {
      cursor,
      models: {
        Ticket: { weight: 2, includeSnippet: true },
        Comment: { weight: 1, includeSnippet: true },
      },
    }
  );
  return hits
    .filter((hit) => textOf(hit.row["workspaceId"]) === workspaceId)
    .map(toHit)
    .slice(0, limit);
}
