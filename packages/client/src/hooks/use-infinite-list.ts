// useInfiniteList — paged scrolling (M4, batch 4.4).
//
// `useInfiniteList("PostsController.list", { query: { perPage: 10 } }, {
// getNextPageParam })` appends pages into one `items` array (`loadNext` /
// `hasNext`); `invalidate` resets it. Pages flatten structurally: array
// pages concat directly, `{ items: [...] }` pages concat their items,
// anything else appends whole.

import {
  useInfiniteQuery,
  type InfiniteData,
  type UseInfiniteQueryOptions,
  type UseInfiniteQueryResult,
} from "@tanstack/react-query";

import { callRoute } from "../client";
import { routeKey, type RouteArgs } from "./use-reads";

/** Options passthrough (key/fn owned by Kwiva; pageParam starts at 1). */
export type InfiniteListOptions<TData> = Omit<
  UseInfiniteQueryOptions<
    TData,
    unknown,
    InfiniteData<TData, number>,
    ReadonlyArray<unknown>,
    number
  >,
  "queryKey" | "queryFn" | "initialPageParam" | "getNextPageParam"
> & {
  initialPageParam?: number;
  getNextPageParam?: UseInfiniteQueryOptions<
    TData,
    unknown,
    InfiniteData<TData, number>,
    ReadonlyArray<unknown>,
    number
  >["getNextPageParam"];
};

export interface InfiniteListResult<TData> extends Omit<
  UseInfiniteQueryResult<InfiniteData<TData, number>, unknown>,
  "data" | "fetchNextPage" | "hasNextPage"
> {
  /** Flattened items across fetched pages. */
  items: TData extends Array<infer I> ? I[] : unknown[];
  /** Fetch the next page. */
  loadNext: () => Promise<unknown>;
  /** Whether another page exists. */
  hasNext: boolean | undefined;
  pages: TData[];
}

function flattenPages<TData>(pages: TData[]): unknown[] {
  const out: unknown[] = [];
  for (const page of pages) {
    if (Array.isArray(page)) {
      out.push(...page);
    } else if (
      page !== null &&
      typeof page === "object" &&
      Array.isArray((page as unknown as { items?: unknown }).items)
    ) {
      out.push(...(page as unknown as { items: unknown[] }).items);
    } else {
      out.push(page);
    }
  }
  return out;
}

/**
 * Paged scrolling over a `list`-style route. The page number rides in
 * `query.page` (starting at `initialPageParam ?? 1`); `getNextPageParam`
 * decides continuation (default: stop after the first page).
 */
export function useInfiniteList<TData = unknown>(
  routeId: string,
  args: RouteArgs = {},
  options: InfiniteListOptions<TData> = {}
): InfiniteListResult<TData> {
  const { initialPageParam = 1, ...rest } = options;
  const query = useInfiniteQuery<
    TData,
    unknown,
    InfiniteData<TData, number>,
    ReadonlyArray<unknown>,
    number
  >({
    ...rest,
    queryKey: routeKey(routeId, args),
    initialPageParam,
    queryFn: async ({ pageParam }) => {
      const merged = {
        ...args,
        query: {
          ...(args["query"] as Record<string, unknown> | undefined),
          page: pageParam,
        },
      };
      return (await callRoute(routeId, merged)) as TData;
    },
    getNextPageParam: rest.getNextPageParam ?? (() => undefined),
  });
  const pages = query.data?.pages ?? [];
  return {
    ...query,
    items: flattenPages(pages) as TData extends Array<infer I>
      ? I[]
      : unknown[],
    loadNext: () => query.fetchNextPage(),
    hasNext: query.hasNextPage,
    pages,
  };
}
