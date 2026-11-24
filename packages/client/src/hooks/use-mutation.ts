// useMutation + invalidate — writes (M4, batch 4.4).
//
// Mutations call through the typed client, then invalidate dependent paths:
// by default the shared route family (`Posts.*` — every key under the
// controller), or an explicit key list per call:
// `mutate(body, { invalidate: ["PostsController.get"] })`.

import {
  useMutation as useTanStackMutation,
  useQueryClient,
  type QueryClient,
  type UseMutateFunction,
  type UseMutationOptions,
  type UseMutationResult,
} from "@tanstack/react-query";
import { callRoute } from "../client";
import { getQueryClient } from "./query-client";
import { routeKey, splitRouteId, type RouteArgs } from "./use-reads";

async function invalidateTargets(
  client: QueryClient,
  targets: ReadonlyArray<string>
): Promise<void> {
  await Promise.all(
    targets.map((target) =>
      client.invalidateQueries({ queryKey: invalidationKey(target) })
    )
  );
}

/** Extra per-mutate options (invalidation targeting). */
export interface MutateOptions {
  /**
   * Route ids (or controller families) to invalidate after success.
   * Default: the mutated route's controller family.
   */
  invalidate?: ReadonlyArray<string>;
}

/** Optimistic cache patch applied before the request runs. */
export interface OptimisticUpdate<TVariables> {
  /** Route id (specific) or controller family to patch. */
  readonly target: string;
  /** Query args when `target` is a single route call. */
  readonly args?: RouteArgs;
  /** Produce the patched value from the current cache entry. */
  readonly update: (previous: unknown, variables: TVariables) => unknown;
}

/** Options passthrough (mutationFn owned by Kwiva). */
export type MutationHookOptions<TData, TVariables> = Omit<
  UseMutationOptions<TData, unknown, TVariables, unknown>,
  "mutationFn"
> & {
  /** Map hook variables onto `callRoute` args (uploads, envelopes). */
  readonly mapVariables?: (variables: TVariables) => Record<string, unknown>;
  /** Patch the cache immediately; rollback + invalidate on settle. */
  readonly optimistic?: OptimisticUpdate<TVariables>;
};

export interface KwivaMutationResult<TData, TVariables> extends Omit<
  UseMutationResult<TData, unknown, TVariables, unknown>,
  "mutate" | "mutateAsync"
> {
  mutate: UseMutateFunction<TData, unknown, TVariables, unknown> & {
    (variables: TVariables, options?: MutateOptions): void;
  };
  mutateAsync: (
    variables: TVariables,
    options?: MutateOptions
  ) => Promise<TData>;
}

/** Controller family from a route id (`PostsController.get` → `PostsController`). */
export function routeFamily(routeId: string): string {
  return splitRouteId(routeId)[0];
}

/** Invalidation key for a target (`PostsController.list` → segments). */
function invalidationKey(target: string): ReadonlyArray<unknown> {
  const [controller, method] = splitRouteId(target);
  return method === "" ? ["kwiva", controller] : ["kwiva", controller, method];
}

function optimisticQueryKey(
  target: string,
  args?: RouteArgs
): ReadonlyArray<unknown> {
  const [, method] = splitRouteId(target);
  return method === "" ? invalidationKey(target) : routeKey(target, args);
}

function invalidationFromMeta(
  mutationCtx: unknown,
  fallback: string
): ReadonlyArray<string> {
  const meta = (
    mutationCtx as { meta?: { invalidate?: ReadonlyArray<string> } } | undefined
  )?.meta;
  return meta?.invalidate ?? [fallback];
}

function perCallOptions(
  opts: MutateOptions | undefined,
  fallback: Record<string, unknown>
): Record<string, unknown> {
  return {
    ...fallback,
    ...opts,
    ...(opts?.invalidate !== undefined
      ? { meta: { invalidate: opts.invalidate } }
      : {}),
  };
}

/**
 * Create/update/remove: `const createPost = useMutation("PostsController.create")`
 * then `await createPost.mutateAsync({ body })`.
 */
export function useMutation<
  TData = unknown,
  TVariables = Record<string, unknown>,
>(
  routeId: string,
  options: MutationHookOptions<TData, TVariables> = {}
): KwivaMutationResult<TData, TVariables> {
  const queryClient = useQueryClient();
  const mutation = useTanStackMutation<TData, unknown, TVariables, unknown>({
    ...options,
    mutationFn: async (variables: TVariables) =>
      (await callRoute(
        routeId,
        options.mapVariables?.(variables) ??
          (variables as Record<string, unknown>)
      )) as TData,
    onMutate: async (variables) => {
      const userContext = await options.onMutate?.(variables, {
        client: queryClient,
        meta: undefined,
      });
      const optimistic = options.optimistic;
      if (optimistic === undefined) return { userContext };
      const queryKey = optimisticQueryKey(optimistic.target, optimistic.args);
      await queryClient.cancelQueries({ queryKey });
      const previous = queryClient.getQueryData(queryKey);
      queryClient.setQueryData(queryKey, (current: unknown) =>
        optimistic.update(current, variables)
      );
      return { userContext, queryKey, previous };
    },
    onError: async (error, variables, context, mutationCtx) => {
      const optimistic = options.optimistic;
      const patch = context as
        { queryKey?: ReadonlyArray<unknown>; previous?: unknown } | undefined;
      if (optimistic !== undefined && patch?.queryKey !== undefined) {
        queryClient.setQueryData(patch.queryKey, patch.previous);
      }
      await options.onError?.(error, variables, context, mutationCtx);
    },
    onSuccess: async (data, variables, context, mutationCtx) => {
      // Per-call invalidation rides TanStack's `meta`, so concurrent calls
      // cannot overwrite each other's override.
      await invalidateTargets(
        queryClient,
        invalidationFromMeta(mutationCtx, routeFamily(routeId))
      );
      await options.onSuccess?.(data, variables, context, mutationCtx);
    },
  });

  const callOptions = (opts?: MutateOptions) =>
    perCallOptions(opts, {}) as Parameters<typeof mutation.mutate>[1];

  const mutate = (
    variables: TVariables,
    opts?: MutateOptions & {
      onSuccess?: MutationHookOptions<TData, TVariables>["onSuccess"];
      onError?: MutationHookOptions<TData, TVariables>["onError"];
      onSettled?: MutationHookOptions<TData, TVariables>["onSettled"];
    }
  ): void => {
    mutation.mutate(variables, callOptions(opts));
  };
  const mutateAsync = async (
    variables: TVariables,
    opts?: MutateOptions
  ): Promise<TData> => mutation.mutateAsync(variables, callOptions(opts));

  return {
    ...mutation,
    mutate: mutate as KwivaMutationResult<TData, TVariables>["mutate"],
    mutateAsync,
  };
}

/**
 * Mark cached paths stale (triggers refetch on next render):
 * `invalidate("PostsController.list")`, a controller family
 * (`invalidate("PostsController")`), or a list of both. Runs against the
 * shared client, so it works anywhere (components, event handlers, tests).
 */
export async function invalidate(
  targets: string | ReadonlyArray<string>,
  options: { client?: QueryClient } = {}
): Promise<void> {
  const queryClient = options.client ?? getQueryClient();
  const list = Array.isArray(targets) ? targets : [targets];
  await Promise.all(
    list.map((target) =>
      queryClient.invalidateQueries({ queryKey: invalidationKey(target) })
    )
  );
}
