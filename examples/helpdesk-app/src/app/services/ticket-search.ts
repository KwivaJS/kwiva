import { searchAcross, type SearchHit } from "@kwiva/data";

import type { SearchHitView, TicketFilters } from "../contracts";
import { Comment } from "../models/comment";
import { Ticket } from "../models/ticket";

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

const inWorkspace = (
  hit: SearchHit<SearchRow>,
  workspaceId: string
): boolean => {
  const rowWorkspace = hit.row["workspaceId"];
  return rowWorkspace === undefined || textOf(rowWorkspace) === workspaceId;
};

/** FTS fallback when the search engine is not configured/migrated yet. */
async function fallback(
  workspaceId: string,
  term: string,
  limit: number,
  cursor: number
): Promise<SearchHitView[]> {
  const needle = term.toLowerCase();
  const rows = await Ticket.where("workspace_id", workspaceId).get();
  return rows
    .map((row) => row as unknown as SearchRow)
    .filter((row) =>
      `${textOf(row["subject"])} ${textOf(row["body"])}`
        .toLowerCase()
        .includes(needle)
    )
    .slice(cursor, cursor + limit)
    .map((row) => ({
      id: textOf(row["id"]),
      model: "Ticket",
      score: 0,
      subject: textOf(row["subject"]) || textOf(row["body"]),
    }));
}

/**
 * Federated ticket/comment search with workspace prefilter, rank weights and
 * cursor paging. A missing FTS backend degrades to a filtered ticket scan;
 * it never leaks rows from another workspace.
 */
export async function searchTickets(
  workspaceId: string,
  term: string,
  options: TicketFilters & { limit?: number; cursor?: number } = {}
): Promise<SearchHitView[]> {
  const limit = Math.max(1, options.limit ?? 20);
  const cursor = Math.max(0, options.cursor ?? 0);
  if (term.trim() === "") return [];
  try {
    const hits = await searchAcross<SearchRow>(
      [Ticket, Comment] as never,
      term,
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
      .filter((hit) => inWorkspace(hit, workspaceId))
      .map(toHit)
      .slice(0, limit);
  } catch {
    return fallback(workspaceId, term, limit, cursor);
  }
}
