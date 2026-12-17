// Compile-time contract for typed Link targets (not a runtime test).
// A generated app augments `RegisteredPages`; static routes accept no params,
// dynamic routes require them, and unknown paths are rejected.

import type { LinkProps } from "./index";
import type { NeedsParams, RoutePath } from "./register";

declare module "@kwivajs/ui" {
  interface RegisteredPages {
    "/": { params: {} };
    "/about": { params: {} };
    "/pending": { params: {} };
    "/fast": { params: {} };
    "/missing": { params: {} };
    "/redirect": { params: {} };
    "/todos/:id": {
      params: { readonly id: string };
      search?: { readonly q?: string };
    };
  }
}

type StaticNeedsParams = NeedsParams<"/">;
type DynamicNeedsParams = NeedsParams<"/todos/:id">;

const staticFalse: StaticNeedsParams = false;
const dynamicTrue: DynamicNeedsParams = true;
const path: RoutePath = "/todos/:id";

const staticLink: LinkProps<"/"> = { to: "/" };
const dynamicLink: LinkProps<"/todos/:id"> = {
  to: "/todos/:id",
  params: { id: "1" },
};

// @ts-expect-error dynamic routes cannot omit params
const missingParams: LinkProps<"/todos/:id"> = { to: "/todos/:id" };
// @ts-expect-error unknown paths are outside the generated register
const unknownPath: LinkProps<"/nope"> = { to: "/nope" };

void staticFalse;
void dynamicTrue;
void path;
void staticLink;
void dynamicLink;
void missingParams;
void unknownPath;
