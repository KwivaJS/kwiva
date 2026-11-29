import { useForm } from "@kwiva/client";
import { definePage, redirect } from "@kwiva/ui";
import type { FormEvent } from "react";

import { pageHead } from "../layouts/root";

type RegisterProps = { authed: boolean };

function RegisterForm() {
  const form = useForm({
    name: "",
    email: "",
    password: "",
    workspaceSlug: "",
    workspaceName: "",
  });
  const submit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    const result = await form.post("AuthController.addRegister");
    if (result !== undefined) window.location.assign("/");
  };
  const message = Object.values(form.errors)[0]?.[0] ?? "";
  return (
    <form className="auth-form" onSubmit={submit}>
      <label>
        Your name
        <input
          name="name"
          value={form.data.name}
          onChange={(event) => form.setData("name", event.target.value)}
          required
        />
      </label>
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
          autoComplete="new-password"
          value={form.data.password}
          onChange={(event) => form.setData("password", event.target.value)}
          required
        />
      </label>
      <label>
        Workspace name
        <input
          name="workspaceName"
          value={form.data.workspaceName}
          onChange={(event) =>
            form.setData("workspaceName", event.target.value)
          }
          required
        />
      </label>
      <label>
        Workspace slug
        <input
          name="workspaceSlug"
          pattern="[a-z0-9-]+"
          value={form.data.workspaceSlug}
          onChange={(event) =>
            form.setData("workspaceSlug", event.target.value)
          }
          required
        />
      </label>
      <button type="submit" disabled={form.processing}>
        {form.processing ? "Creating…" : "Create workspace"}
      </button>
      <p className="auth-form__error" role="alert">
        {message}
      </p>
    </form>
  );
}

// RegisterPage — `/register`. Same guest-only rule as `/login`.
export const RegisterPage = definePage<RegisterProps>({
  head: pageHead({
    title: "Create a workspace",
    path: "/register",
    robots: "noindex, nofollow",
  }),
  load: (ctx) => {
    if (ctx.user !== null) redirect("/");
    return { authed: false };
  },
  render: () => (
    <section className="auth">
      <h2>Create a workspace</h2>
      <RegisterForm />
    </section>
  ),
});
