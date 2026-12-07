import { useForm } from "@kwiva/client";
import { definePage, redirect } from "@kwiva/ui";
import type { SubmitEvent } from "react";

import { pageHead } from "../layouts/root";
import { queryString } from "../lib/query";

type LoginProps = {
  authed: boolean;
  returnTo: string;
};

/** Progressive enhancement: inert during SSR, active after hydration. */
function LoginForm({ returnTo }: { returnTo: string }) {
  const form = useForm({ email: "", password: "" });
  const submit = async (event: SubmitEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    const result = await form.post("AuthController.addLogin");
    if (result !== undefined) window.location.assign(returnTo);
  };
  const message = form.errors.email?.[0] ?? form.errors.password?.[0];
  return (
    <form className="auth-form" onSubmit={submit}>
      <label>
        Email
        <input
          name="email"
          type="email"
          autoComplete="username"
          value={form.data.email}
          onChange={(event) => form.setData("email", event.target.value)}
          required
        />
      </label>
      <label>
        Password
        <input
          name="password"
          type="password"
          autoComplete="current-password"
          value={form.data.password}
          onChange={(event) => form.setData("password", event.target.value)}
          required
        />
      </label>
      <button type="submit" disabled={form.processing}>
        {form.processing ? "Signing in…" : "Sign in"}
      </button>
      <p className="auth-form__error" role="alert">
        {message ?? ""}
      </p>
    </form>
  );
}

// LoginPage — `/login`. Guest-only enforcement stays in `load` so no
// `@kwiva/auth` runtime import ever reaches the browser bundle.
export const LoginPage = definePage<LoginProps>({
  head: pageHead({
    title: "Sign in",
    path: "/login",
    robots: "noindex, nofollow",
  }),
  load: (ctx) => {
    if (ctx.user !== null) redirect("/");
    const raw = queryString(ctx.query["returnTo"]);
    const safe =
      raw !== undefined && raw.startsWith("/") && !raw.startsWith("//");
    return { authed: false, returnTo: safe ? raw : "/" };
  },
  render: ({ returnTo }) => (
    <section className="auth">
      <h2>Sign in</h2>
      <LoginForm returnTo={returnTo} />
    </section>
  ),
});
