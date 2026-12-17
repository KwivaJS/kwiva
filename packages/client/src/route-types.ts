// Route-tree types — the static contract behind the client proxy
// (M4, batch 4.3).
//
// `src/.kwiva/types/route-tree.gen.ts` (emitted by `kwiva dev`/`kwiva
// build`) augments `ClientRegister` with the app's routes:
//
// ```ts
// declare module "@kwivajs/client" {
//   interface ClientRegister {
//     routes: typeof import("./route-tree.gen").RouteTree;
//   }
// }
// ```
//
// Until augmented, routes are untyped (`Record<string, RouteRecord>` with
// `unknown` input/output) and calls still run — types arrive with codegen.

/** One route's static record (emitted per route id by codegen). */
export interface RouteRecord {
  readonly method: string;
  readonly path: string;
  /** Call args (`{ params?; query?; body? }`) — `unknown` until codegen. */
  readonly input: unknown;
  /** Decoded success value — `unknown` until codegen. */
  readonly output: unknown;
}

/** Augment `routes` in the app's generated types to type the singleton. */
export interface ClientRegister {
  routes: Record<string, RouteRecord>;
}

type ControllersOf<R extends Record<string, RouteRecord>> = {
  [K in keyof R]: K extends `${infer C}.${string}` ? C : never;
}[keyof R];

type MethodsOf<R extends Record<string, RouteRecord>, C extends string> = {
  [K in keyof R]: K extends `${C}.${infer M}` ? M : never;
}[keyof R];

type RecordOf<
  R extends Record<string, RouteRecord>,
  C extends string,
  M extends string,
> = {
  [K in keyof R]: K extends `${C}.${M}` ? R[K] : never;
}[keyof R];

/** Per-call overrides (headers merge over config; query merges). */
export interface CallOptions {
  headers?: Record<string, string>;
  query?: Record<string, string | number | boolean | undefined>;
  /** Extra fetch init (e.g. `signal` for abort). */
  fetch?: Omit<RequestInit, "method" | "body" | "headers">;
}

/** One route method: `(args?, opts?) => Promise<output>`. */
export type RouteMethod<R extends RouteRecord> =
  {} extends RouteArgs<R>
    ? (args?: RouteArgs<R>, opts?: CallOptions) => Promise<R["output"]>
    : (args: RouteArgs<R>, opts?: CallOptions) => Promise<R["output"]>;

/** Call args for a route (`{ params?; query?; body? }`). */
export type RouteArgs<R extends RouteRecord> = unknown extends R["input"]
  ? // Unaugmented (no codegen yet): permissive structural args.
    {
      params?: Record<string, string>;
      query?: Record<string, unknown>;
      body?: unknown;
    }
  : R["input"] extends Record<string, unknown>
    ? R["input"]
    : Record<string, never>;

/** The typed singleton: `client.PostsController.get({ params })`. */
export type TypedClient<
  R extends Record<string, RouteRecord> = ClientRegister["routes"],
> = {
  [C in ControllersOf<R> & string]: {
    [M in MethodsOf<R, C> & string]: RouteMethod<
      Extract<RecordOf<R, C, M>, RouteRecord>
    >;
  };
};
