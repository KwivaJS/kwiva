// Auth page patterns. Logic (sessions, OAuth, redirects) belongs to @kwivajs/auth;
// these components only render the reference forms and report field values.

import { useState, type FormEvent, type ReactNode } from "react";

import { Button } from "../../primitives/shadcn/button";
import { Input } from "../../primitives/shadcn/input";
import { Label } from "../../primitives/shadcn/label";
import { EmailField, FormMessage, PasswordField } from "./auth-fields";

export interface AuthFormState {
  readonly pending?: boolean;
  readonly errors?: Record<string, readonly string[]>;
  readonly message?: string;
}

type Submit = (values: Record<string, string>) => void;

function useValues(initial: Record<string, string>) {
  const [values, setValues] = useState(initial);
  return {
    values,
    bind: (key: string) => ({
      value: values[key] ?? "",
      onChange: (event: { target: { value: string } }) =>
        setValues((current) => ({ ...current, [key]: event.target.value })),
    }),
  };
}

export function LoginForm({
  state = {},
  onSubmit,
  social,
}: {
  readonly state?: AuthFormState;
  readonly onSubmit?: Submit;
  readonly social?: ReactNode;
}): ReactNode {
  const { values, bind } = useValues({ email: "", password: "" });
  return (
    <form
      className="grid gap-5"
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        onSubmit?.(values);
      }}
    >
      {social}
      <EmailField error={state.errors?.["email"]} {...bind("email")} />
      <PasswordField error={state.errors?.["password"]} {...bind("password")} />
      <Button type="submit" className="w-full" disabled={state.pending}>
        Sign in
      </Button>
      <FormMessage message={state.message} />
    </form>
  );
}

export function RegisterForm({
  state = {},
  onSubmit,
}: {
  readonly state?: AuthFormState;
  readonly onSubmit?: Submit;
}): ReactNode {
  const { values, bind } = useValues({ name: "", email: "", password: "" });
  return (
    <form
      className="grid gap-5"
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        onSubmit?.(values);
      }}
    >
      <div className="grid gap-2">
        <Label htmlFor="name">Full name</Label>
        <Input id="name" autoComplete="name" {...bind("name")} />
      </div>
      <EmailField error={state.errors?.["email"]} {...bind("email")} />
      <PasswordField
        hint="8+ characters"
        error={state.errors?.["password"]}
        autoComplete="new-password"
        {...bind("password")}
      />
      <Button type="submit" className="w-full" disabled={state.pending}>
        Create account
      </Button>
      <FormMessage message={state.message} />
    </form>
  );
}

export function ForgotPasswordForm({
  state = {},
  onSubmit,
}: {
  readonly state?: AuthFormState;
  readonly onSubmit?: Submit;
}): ReactNode {
  const { values, bind } = useValues({ email: "" });
  return (
    <form
      className="grid gap-5"
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        onSubmit?.(values);
      }}
    >
      <EmailField error={state.errors?.["email"]} {...bind("email")} />
      <Button type="submit" className="w-full" disabled={state.pending}>
        Send reset link
      </Button>
      <FormMessage message={state.message} tone="success" />
    </form>
  );
}

export function ResetPasswordForm({
  state = {},
  onSubmit,
}: {
  readonly state?: AuthFormState;
  readonly onSubmit?: Submit;
}): ReactNode {
  const { values, bind } = useValues({ password: "", confirm: "" });
  return (
    <form
      className="grid gap-5"
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        onSubmit?.(values);
      }}
    >
      <PasswordField
        id="new-password"
        label="New password"
        autoComplete="new-password"
        error={state.errors?.["password"]}
        {...bind("password")}
      />
      <PasswordField
        id="confirm-password"
        label="Confirm password"
        autoComplete="new-password"
        {...bind("confirm")}
      />
      <Button type="submit" className="w-full" disabled={state.pending}>
        Update password
      </Button>
      <FormMessage message={state.message} />
    </form>
  );
}

export function VerifyEmailForm({
  email,
  state = {},
  onResend,
}: {
  readonly email: string;
  readonly state?: AuthFormState;
  readonly onResend?: () => void;
}): ReactNode {
  return (
    <div className="grid gap-5">
      <p className="text-sm text-muted-foreground">
        We sent a verification link to{" "}
        <span className="font-medium text-foreground">{email}</span>.
      </p>
      <Button
        variant="outline"
        className="w-full"
        onClick={onResend}
        disabled={state.pending}
      >
        Resend email
      </Button>
      <FormMessage message={state.message} tone="success" />
    </div>
  );
}

export function TwoFactorForm({
  state = {},
  onSubmit,
}: {
  readonly state?: AuthFormState;
  readonly onSubmit?: Submit;
}): ReactNode {
  const { values, bind } = useValues({ code: "" });
  return (
    <form
      className="grid gap-5"
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        onSubmit?.(values);
      }}
    >
      <div className="grid gap-2">
        <Label htmlFor="code">Authentication code</Label>
        <Input
          id="code"
          inputMode="numeric"
          autoComplete="one-time-code"
          placeholder="123456"
          maxLength={6}
          {...bind("code")}
        />
      </div>
      <Button type="submit" className="w-full" disabled={state.pending}>
        Verify
      </Button>
      <FormMessage message={state.message} />
    </form>
  );
}

export function AcceptInviteForm({
  organization,
  state = {},
  onSubmit,
}: {
  readonly organization: string;
  readonly state?: AuthFormState;
  readonly onSubmit?: Submit;
}): ReactNode {
  const { values, bind } = useValues({ name: "", password: "" });
  return (
    <form
      className="grid gap-5"
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        onSubmit?.(values);
      }}
    >
      <p className="text-sm text-muted-foreground">
        Join <span className="font-medium text-foreground">{organization}</span>
        .
      </p>
      <div className="grid gap-2">
        <Label htmlFor="name">Full name</Label>
        <Input id="name" autoComplete="name" {...bind("name")} />
      </div>
      <PasswordField
        autoComplete="new-password"
        error={state.errors?.["password"]}
        {...bind("password")}
      />
      <Button type="submit" className="w-full" disabled={state.pending}>
        Accept invite
      </Button>
      <FormMessage message={state.message} />
    </form>
  );
}
