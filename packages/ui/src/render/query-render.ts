// Automatic SSR query-cache preparation for buffered document renders.
//
// The query engine stays behind the injected `QueryRendering` seam (owned
// by `@kwivajs/client`): this module only creates one isolated client per
// render, gives supported query hooks a bounded number of discovery render
// passes to start their fetches, flushes them, and dehydrates the cache
// into the hydration seed. Streaming renders skip discovery entirely — the
// early seed cannot carry a cache snapshot that has not settled yet.

import type { ReactElement } from "react";
import { renderToString } from "react-dom/server";

import type { QueryRenderContext, QueryRendering } from "./types";

export interface PreparedQueryTree {
  readonly tree: ReactElement | null;
  readonly queryState: unknown;
}

type BuildTree = (
  queryClient: unknown,
  queryState?: unknown
) => ReactElement | null;

/** Discovery-render + flush + dehydrate (see module header). */
export async function prepareQueryTree(
  build: BuildTree,
  rendering: QueryRendering | undefined,
  skip: boolean,
  context?: QueryRenderContext
): Promise<PreparedQueryTree> {
  if (rendering === undefined || skip) {
    return { tree: build(undefined, undefined), queryState: undefined };
  }
  const queryClient = rendering.createClient(context);
  // Bounded: a data branch rendered after a flush may start dependent
  // queries, so allow a few discovery passes, then stop. The final build
  // below is the tree that actually ships.
  for (let round = 0; round < 3; round += 1) {
    const discovery = build(queryClient, undefined);
    try {
      renderToString(discovery);
    } catch {
      // A pending-state render can throw before its query resolves; the
      // final render after flushing surfaces genuine failures.
    }
    if (!(await rendering.flush(queryClient))) break;
  }
  const queryState = rendering.dehydrate(queryClient);
  return { tree: build(queryClient, queryState), queryState };
}
