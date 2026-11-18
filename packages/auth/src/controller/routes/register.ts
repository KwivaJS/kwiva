// POST /auth/register — create the user + log in (M5, A2).
//
// Requires `register.createUser` (config or option), else 501. Validates the
// email/password, hashes the password, creates the user, and establishes a
// session via `login`.

import { error, type ControllerBuilder } from "@kwiva/http";

import { login } from "../../login";
import { hashPassword } from "../../session";
import {
  isRecord,
  jsonResponse,
  resolveIdentity,
  type AuthControllerOptions,
} from "../identity";

export function registerRoute(
  api: ControllerBuilder,
  options: AuthControllerOptions
): void {
  api.post("/auth/register", {
    middleware: [],
    handler: async (ctx) => {
      const { identity, section } = resolveIdentity(ctx, options);
      const register = options.register ?? section?.register;
      if (register === undefined) {
        return error(
          "INTERNAL",
          "Registration is not enabled — configure `auth.register.createUser`"
        );
      }
      const minPasswordLength = register.minPasswordLength ?? 8;
      const body = (isRecord(ctx.body) ? ctx.body : {}) as Record<
        string,
        unknown
      >;
      const email = body["email"];
      const password = body["password"];
      const fields: Record<string, unknown> = {};
      if (typeof email !== "string" || email === "" || !email.includes("@")) {
        fields["email"] = ["must be a valid email address"];
      }
      if (typeof password !== "string" || password.length < minPasswordLength) {
        fields["password"] = [
          `must be at least ${String(minPasswordLength)} characters`,
        ];
      }
      if (Object.keys(fields).length > 0) {
        return error("VALIDATION", "Invalid registration", fields);
      }
      const user = await register.createUser({
        email: email as string,
        password: await hashPassword(password as string),
      });
      const loggedIn = await login(user, identity);
      return jsonResponse(
        { user: loggedIn.user, session: loggedIn.session },
        201,
        [loggedIn.setCookie]
      );
    },
  });
}
