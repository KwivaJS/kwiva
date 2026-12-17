// Browser-side Better Auth calls.
//
// Pages are isomorphic and @kwivajs/auth is server-heavy, so the UI talks to
// the mounted Better Auth handler at `auth.basePath` (default `/api/auth`)
// with plain fetch. No engine import reaches the browser bundle.

/** Identity returned by Better Auth after sign-in/sign-up. */
export interface AuthUser {
  readonly id: string;
  readonly email?: string;
  readonly name?: string;
}

/** Outcome of an auth call: field errors feed the form, message the alert. */
export type AuthResult =
  | { readonly ok: true; readonly user: AuthUser }
  | {
      readonly ok: false;
      readonly message: string;
      readonly fields?: Record<string, string[]>;
    };

function errorOf(payload: Record<string, unknown>, status: number): AuthResult {
  const nested = payload["error"];
  const source =
    typeof nested === "object" && nested !== null
      ? (nested as Record<string, unknown>)
      : payload;
  const message =
    typeof source["message"] === "string"
      ? source["message"]
      : `Request failed (${status})`;
  const rawFields = source["fields"];
  const fields: Record<string, string[]> = {};
  if (typeof rawFields === "object" && rawFields !== null) {
    for (const [key, value] of Object.entries(rawFields)) {
      fields[key] = Array.isArray(value) ? value.map(String) : [String(value)];
    }
  }
  return Object.keys(fields).length === 0
    ? { ok: false, message }
    : { ok: false, message, fields };
}

async function post(
  basePath: string,
  path: string,
  body: unknown
): Promise<AuthResult> {
  try {
    const response = await fetch(`${basePath}${path}`, {
      method: "POST",
      credentials: "include",
      headers: {
        "content-type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify(body),
    });
    const payload = (await response.json().catch(() => ({}))) as Record<
      string,
      unknown
    >;
    if (!response.ok) return errorOf(payload, response.status);
    const raw = payload["user"];
    const user =
      typeof raw === "object" && raw !== null
        ? (raw as AuthUser)
        : ({ id: "" } satisfies AuthUser);
    return { ok: true, user };
  } catch (error) {
    return {
      ok: false,
      message: error instanceof Error ? error.message : String(error),
    };
  }
}

/** `POST {basePath}/sign-in/email`. */
export function signIn(
  basePath: string,
  input: { email: string; password: string }
): Promise<AuthResult> {
  return post(basePath, "/sign-in/email", input);
}

/** `POST {basePath}/sign-up/email`. */
export function signUp(
  basePath: string,
  input: { email: string; password: string; name: string }
): Promise<AuthResult> {
  return post(basePath, "/sign-up/email", input);
}

/** `POST {basePath}/sign-out`. */
export function signOut(basePath: string): Promise<AuthResult> {
  return post(basePath, "/sign-out", {});
}
