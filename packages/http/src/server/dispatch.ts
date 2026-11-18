// Shared route dispatch — resolve an Elysia route method by HTTP verb and
// invoke it. Single home for controller routes (`server/mount.ts`) and model
// auto-routes (`server/rest.ts`).

export type RouteMethodFn = (
  path: string,
  hook: unknown,
  handler: unknown
) => unknown;

/** Lowercase the HTTP verb → Elysia method; throws on an unsupported verb. */
export function methodFor(app: object, verb: string): RouteMethodFn {
  const fn = (app as unknown as Record<string, unknown>)[verb.toLowerCase()];
  if (typeof fn !== "function") throw new Error(`unsupported method: ${verb}`);
  return fn as RouteMethodFn;
}

/** Register one route on the engine via its verb method. */
export function callRoute(
  app: object,
  verb: string,
  path: string,
  hook: unknown,
  handler: unknown
): void {
  methodFor(app, verb).call(app, path, hook, handler);
}
