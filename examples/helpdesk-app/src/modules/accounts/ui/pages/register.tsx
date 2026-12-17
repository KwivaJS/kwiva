import { useForm } from "@kwivajs/client";
import { translator } from "@kwivajs/i18n";
import { definePage, Link, redirect } from "@kwivajs/ui";
import { UserPlus } from "lucide-react";
import { useState, type SubmitEvent } from "react";

import { AuthShell } from "#/ui/components/auth-shell";
import { Button, Input, Label } from "#/ui/components/ui";
import { signUp } from "#/ui/lib/auth-api";
import { pageHead } from "#/ui/lib/head";

type RegisterProps = {
  authed: boolean;
  authBasePath: string;
  title: string;
  description: string;
};

function RegisterForm({ authBasePath }: { authBasePath: string }) {
  const form = useForm({ name: "", email: "", password: "" });
  const [message, setMessage] = useState("");
  const submit = async (event: SubmitEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    setMessage("");
    const result = await signUp(authBasePath, form.data);
    if (result.ok) {
      // Better Auth signs the new account in by default; the home page then
      // offers workspace creation.
      window.location.assign("/");
      return;
    }
    for (const [field, messages] of Object.entries(result.fields ?? {})) {
      form.setError(field, messages);
    }
    if (result.fields === undefined) setMessage(result.message);
  };
  const error = Object.values(form.errors)[0]?.[0] ?? "";
  return (
    <form className="grid gap-4" method="post" onSubmit={submit}>
      <div className="grid gap-2">
        <Label htmlFor="register-name">Your name</Label>
        <Input
          id="register-name"
          name="name"
          autoComplete="name"
          placeholder="Ada Lovelace"
          value={form.data.name}
          onChange={(event) => form.setData("name", event.target.value)}
          required
        />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="register-email">Email</Label>
        <Input
          id="register-email"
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
        <Label htmlFor="register-password">Password</Label>
        <Input
          id="register-password"
          name="password"
          type="password"
          autoComplete="new-password"
          value={form.data.password}
          onChange={(event) => form.setData("password", event.target.value)}
          required
        />
      </div>
      <Button type="submit" className="w-full" disabled={form.processing}>
        <UserPlus />
        {form.processing ? "Creating…" : "Create account"}
      </Button>
      <p className="min-h-4 text-sm text-destructive" role="alert">
        {error || message}
      </p>
    </form>
  );
}

// RegisterPage — `/register`. Creates a Better Auth account only; the first
// workspace is created from the signed-in home page.
export const RegisterPage = definePage<RegisterProps>({
  head: pageHead({
    title: "Create an account",
    path: "/register",
    robots: "noindex, nofollow",
  }),
  load: (ctx) => {
    if (ctx.user !== null) redirect("/");
    const auth = ctx.context.config["auth"] as
      { basePath?: string } | undefined;
    const t = translator((ctx as { locale?: string }).locale);
    return {
      authed: false,
      authBasePath: auth?.basePath ?? "/api/auth",
      title: t("register.title"),
      description: t("register.description"),
    };
  },
  render: ({ authBasePath, title, description }) => (
    <AuthShell
      title={title}
      description={description}
      footer={
        <span>
          Already have an account?{" "}
          <Link
            to="/login"
            className="font-medium text-foreground hover:underline"
          >
            Sign in
          </Link>
        </span>
      }
    >
      <RegisterForm authBasePath={authBasePath} />
    </AuthShell>
  ),
});
