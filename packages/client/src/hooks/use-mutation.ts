// useMutation + invalidate — writes (M4, batch 4.4).
//
// Mutations call through the typed client, then invalidate dependent paths:
// by default the shared route family (`Posts.*` — every key under the
// controller), or an explicit key list per call:
// `mutate(body, { invalidate: ["PostsController.get"] })`.

import {
  useMutation as useTanStackMutation,
  useQueryClient,
  type UseMutateFunction,
  type UseMutationOptions,
  type UseMutationResult,
} from "@tanstack/react-query";
import { useRef } from "react";

import { callRoute } from "../client";
import { getQueryClient } from "./query-client";
import { splitRouteId } from "./use-reads";

/** Extra per-mutate options (invalidation targeting). */
export interface MutateOptions {
  /**
   * Route ids (or controller families) to invalidate after success.
   * Default: the mutated route's controller family.
   */
  invalidate?: ReadonlyArray<string>;
}

/** Options passthrough (mutationFn owned by Kwiva). */
export type MutationHookOptions<TData, TVariables> = Omit<
  UseMutationOptions<TData, unknown, TVariables, unknown>,
  "mutationFn"
>;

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
  // Per-call `invalidate` override, consumed by the single onSuccess below
  // (one invalidation point for both mutate and mutateAsync).
  const overrideRef = useRef<ReadonlyArray<string> | undefined>(undefined);
  const invalidateTargets = async (
    targets: ReadonlyArray<string>
  ): Promise<void> => {
    await Promise.all(
      targets.map((target) =>
        queryClient.invalidateQueries({ queryKey: invalidationKey(target) })
      )
    );
  };
  const mutation = useTanStackMutation<TData, unknown, TVariables, unknown>({
    ...options,
    mutationFn: async (variables: TVariables) =>
      (await callRoute(routeId, variables as Record<string, unknown>)) as TData,
    onSuccess: async (data, variables, context, mutationCtx) => {
      const targets = overrideRef.current;
      overrideRef.current = undefined;
      await invalidateTargets(targets ?? [routeFamily(routeId)]);
      await options.onSuccess?.(data, variables, context, mutationCtx);
    },
  });
  const mutate = (
    variables: TVariables,
    opts?: MutateOptions & {
      onSuccess?: MutationHookOptions<TData, TVariables>["onSuccess"];
      onError?: MutationHookOptions<TData, TVariables>["onError"];
      onSettled?: MutationHookOptions<TData, TVariables>["onSettled"];
    }
  ): void => {
    if (opts?.invalidate !== undefined) {
      overrideRef.current = opts.invalidate;
    }
    mutation.mutate(variables, opts);
  };
  const mutateAsync = async (
    variables: TVariables,
    opts?: MutateOptions
  ): Promise<TData> => {
    if (opts?.invalidate !== undefined) {
      overrideRef.current = opts.invalidate;
    }
    return mutation.mutateAsync(variables);
  };
  return { ...mutation, mutate: mutate as never, mutateAsync };
}

/**
 * Mark cached paths stale (triggers refetch on next render):
 * `invalidate("PostsController.list")`, a controller family
 * (`invalidate("PostsController")`), or a list of both. Runs against the
 * shared client, so it works anywhere (components, event handlers, tests).
 */
export async function invalidate(
  targets: string | ReadonlyArray<string>
): Promise<void> {
  const queryClient = getQueryClient();
  const list = Array.isArray(targets) ? targets : [targets];
  await Promise.all(
    list.map((target) =>
      queryClient.invalidateQueries({ queryKey: invalidationKey(target) })
    )
  );
}
