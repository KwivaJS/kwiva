import { useForm } from "@kwivajs/client";
import { translator } from "@kwivajs/i18n";
import { definePage, Link, redirect } from "@kwivajs/ui";
import { LogIn } from "lucide-react";
import { useState, type SubmitEvent } from "react";

import { AuthShell } from "#/ui/components/auth-shell";
import { Button, Input, Label } from "#/ui/components/ui";
import { signIn } from "#/ui/lib/auth-api";
import { pageHead } from "#/ui/lib/head";
import { queryString } from "#/ui/lib/query";

type LoginProps = {
  authed: boolean;
  returnTo: string;
  authBasePath: string;
  title: string;
  description: string;
};

/** Progressive enhancement: inert during SSR, active after hydration. */
function LoginForm({
  returnTo,
  authBasePath,
}: {
  returnTo: string;
  authBasePath: string;
}) {
  const form = useForm({ email: "", password: "" });
  const [message, setMessage] = useState("");
  const submit = async (event: SubmitEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    setMessage("");
    const result = await signIn(authBasePath, form.data);
    if (result.ok) {
      window.location.assign(returnTo);
      return;
    }
    for (const [field, messages] of Object.entries(result.fields ?? {})) {
      form.setError(field, messages);
    }
    if (result.fields === undefined) setMessage(result.message);
  };
  const error = form.errors.email?.[0] ?? form.errors.password?.[0];
  return (
    <form className="grid gap-4" method="post" onSubmit={submit}>
      <div className="grid gap-2">
        <Label htmlFor="login-email">Email</Label>
        <Input
          id="login-email"
          name="email"
          type="email"
          autoComplete="username"
          placeholder="you@company.com"
          value={form.data.email}
          onChange={(event) => form.setData("email", event.target.value)}
          required
        />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="login-password">Password</Label>
        <Input
          id="login-password"
          name="password"
          type="password"
          autoComplete="current-password"
          value={form.data.password}
          onChange={(event) => form.setData("password", event.target.value)}
          required
        />
      </div>
      <Button type="submit" className="w-full" disabled={form.processing}>
        <LogIn />
        {form.processing ? "Signing in…" : "Sign in"}
      </Button>
      <p className="min-h-4 text-sm text-destructive" role="alert">
        {error ?? message}
      </p>
    </form>
  );
}

// LoginPage — `/login`. Guest-only enforcement stays in `load`; the form
// talks to the mounted Better Auth handler after hydration.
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
    const auth = ctx.context.config["auth"] as
      { basePath?: string } | undefined;
    // Middleware sets the request locale; translate here because the render
    // pass runs after the locale scope closes.
    const t = translator((ctx as { locale?: string }).locale);
    return {
      authed: false,
      returnTo: safe ? raw : "/",
      authBasePath: auth?.basePath ?? "/api/auth",
      title: t("login.title"),
      description: t("login.description"),
    };
  },
  render: ({ returnTo, authBasePath, title, description }) => (
    <AuthShell
      title={title}
      description={description}
      footer={
        <span>
          New here?{" "}
          <Link
            to="/register"
            className="font-medium text-foreground hover:underline"
          >
            Create an account
          </Link>
        </span>
      }
    >
      <LoginForm returnTo={returnTo} authBasePath={authBasePath} />
    </AuthShell>
  ),
});
