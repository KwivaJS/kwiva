// Typed navigation registry (V3).
//
// `RouterRegister["pages"]` defaults to an open string-keyed map, so apps
// without codegen keep permissive `Link` targets. Generated apps augment
// `RegisteredPages` (see the CLI's route-tree generator) and get exact paths,
// with `params` required only for routes that declare template params.

/** One registered page target. */
export interface RouteEntry {
  readonly params: Record<string, string>;
  readonly search?: unknown;
}

/**
 * Augmentation seam for generated page types. Codegen emits:
 *
 * ```ts
 * declare module "@kwivajs/ui" {
 *   interface RegisteredPages {
 *     "/": { params: {} };
 *     "/todos/:id": { params: { readonly id: string } };
 *   }
 * }
 * ```
 */
// eslint-disable-next-line @typescript-eslint/no-empty-interface
export interface RegisteredPages {}

/** Public navigation register — `pages` is the default map until augmented. */
export interface RouterRegister {
  pages: [keyof RegisteredPages] extends [never]
    ? Record<string, RouteEntry>
    : RegisteredPages;
}

/** Every path accepted by `Link` / `useNavigate` under the current register. */
export type RoutePath = keyof RouterRegister["pages"] & string;

/** Path params registered for a target (open map when unaugmented). */
export type ParamsOf<P extends RoutePath> = RouterRegister["pages"][P] extends {
  params: infer TParams;
}
  ? TParams
  : Record<string, string>;

/** Search shape registered for a target. */
export type SearchOf<P extends RoutePath> = RouterRegister["pages"][P] extends {
  search: infer TSearch;
}
  ? TSearch
  : Record<string, unknown>;

type HasRequiredKeys<TParams> = [keyof TParams] extends [never]
  ? false
  : string extends keyof TParams
    ? false
    : true;

/** True when a target's params must be supplied at the call site. */
export type NeedsParams<P extends RoutePath> = HasRequiredKeys<ParamsOf<P>>;
