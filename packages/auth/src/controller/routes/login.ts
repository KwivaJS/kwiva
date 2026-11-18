// POST /auth/login — credential sign-in (M5, A2).
//
// Validates the body, runs `attempt` (rate-limit → resolve → verify →
// session), and maps the data result to 200 / 401 / 429 with the session
// (and remember) cookies.

import { error, type ControllerBuilder } from "@kwiva/http";

import { attempt } from "../../login";
import {
  isRecord,
  jsonResponse,
  resolveIdentity,
  type AuthControllerOptions,
} from "../identity";

export function loginRoute(
  api: ControllerBuilder,
  options: AuthControllerOptions
): void {
  api.post("/auth/login", {
    middleware: [],
    handler: async (ctx) => {
      const { identity } = resolveIdentity(ctx, options);
      const body = (isRecord(ctx.body) ? ctx.body : {}) as Record<
        string,
        unknown
      >;
      const email = body["email"];
      const password = body["password"];
      const remember = body["remember"];
      if (
        typeof email !== "string" ||
        typeof password !== "string" ||
        email === "" ||
        password === ""
      ) {
        return error("VALIDATION", "email and password are required", {
          email: ["required"],
          password: ["required"],
        });
      }
      const result = await attempt(
        {
          email,
          password,
          ...(remember === true ? { remember: true } : {}),
        },
        identity
      );
      if (!result.ok) {
        if (result.reason === "rate_limited") {
          return error(
            "RATE_LIMITED",
            "Too many login attempts — try again later"
          );
        }
        return error("UNAUTHORIZED", "Invalid credentials");
      }
      const cookies =
        result.rememberCookie === undefined
          ? [result.setCookie]
          : [result.setCookie, result.rememberCookie];
      return jsonResponse(
        { user: result.user, session: result.session },
        200,
        cookies
      );
    },
  });
}
