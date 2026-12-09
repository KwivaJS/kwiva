// useInfiniteList — paged scrolling (M4, batch 4.4).
//
// `useInfiniteList("PostsController.list", { query: { perPage: 10 } }, {
// getNextPageParam })` appends pages into one `items` array (`loadNext` /
// `hasNext`); `invalidate` resets it. Pages flatten structurally: array
// pages concat directly, `{ items: [...] }` pages concat their items,
// anything else appends whole.

import {
  useInfiniteQuery,
  useQueryClient,
  type InfiniteData,
  type UseInfiniteQueryOptions,
  type UseInfiniteQueryResult,
} from "@tanstack/react-query";

import { callRoute } from "../client";
import {
  callOptionsFor,
  routeKey,
  shouldStartServerPrefetch,
  type RouteArgs,
} from "./use-reads";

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
  const queryClient = useQueryClient();
  const queryKey = routeKey(routeId, args);
  const callOptions = callOptionsFor(queryClient);
  const queryFn = async ({ pageParam }: { pageParam: number }) => {
    const merged = {
      ...args,
      query: {
        ...(args["query"] as Record<string, unknown> | undefined),
        page: pageParam,
      },
    };
    return (await callRoute(routeId, merged, callOptions)) as TData;
  };
  // Non-Suspense queries do not fetch during renderToString; SSR discovery
  // starts the first page explicitly (see `shouldStartServerPrefetch`).
  if (shouldStartServerPrefetch(queryClient, queryKey, rest.enabled)) {
    void queryClient
      .prefetchInfiniteQuery({
        queryKey,
        queryFn,
        initialPageParam,
        getNextPageParam: rest.getNextPageParam ?? (() => undefined),
      })
      .catch(() => undefined);
  }
  const query = useInfiniteQuery<
    TData,
    unknown,
    InfiniteData<TData, number>,
    ReadonlyArray<unknown>,
    number
  >({
    ...rest,
    queryKey,
    initialPageParam,
    queryFn,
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
