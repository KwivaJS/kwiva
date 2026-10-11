// Route-id derivation (`ControllerName.verb`, 11-server.md#route-ids).
//
// Verbs derive from the builder method + final path segment. Root and param
// paths map to REST verbs; other static segments compose verb-prefix +
// PascalCase (`post` + `/comment` → `addComment`).

const PREFIX: Record<string, string> = {
  get: "get",
  post: "add",
  patch: "update",
  put: "update",
  delete: "remove",
  ws: "ws",
};

const ROOT_VERB: Record<string, string> = {
  get: "list",
  post: "create",
  patch: "update",
  put: "update",
  delete: "remove",
  ws: "ws",
};

const PARAM_VERB: Record<string, string> = {
  get: "get",
  post: "create",
  patch: "update",
  put: "update",
  delete: "remove",
  ws: "ws",
};

function pascal(segment: string): string {
  const clean = segment
    .replace(/^:/, "")
    .replace(/[^A-Za-z0-9]+(.)/g, (_, c: string) => c.toUpperCase());
  return clean.charAt(0).toUpperCase() + clean.slice(1);
}

/** Derive a route-id verb from a builder method + route path. */
export function deriveRouteId(
  controllerName: string,
  method: string,
  path: string
): string {
  const verb = method.toLowerCase();
  const normalized = path === "" ? "/" : path;
  if (normalized === "/") {
    return `${controllerName}.${ROOT_VERB[verb] ?? verb}`;
  }
  const segments = normalized.split("/").filter(Boolean);
  const last = segments[segments.length - 1] as string;
  if (last.startsWith(":") || last === "*") {
    return `${controllerName}.${PARAM_VERB[verb] ?? verb}`;
  }
  return `${controllerName}.${PREFIX[verb] ?? verb}${pascal(last)}`;
}
