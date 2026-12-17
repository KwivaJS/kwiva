// Reference auth fields with inline validation display.

import { useState, type InputHTMLAttributes, type ReactNode } from "react";

import { Icon } from "../../icons";
import { Input } from "../../primitives/shadcn/input";
import { Label } from "../../primitives/shadcn/label";
import { cn } from "../../utils";

export function FieldError({
  messages,
}: {
  readonly messages?: readonly string[];
}): ReactNode {
  if (messages === undefined || messages.length === 0) return null;
  return (
    <p role="alert" className="text-xs text-destructive">
      {messages[0]}
    </p>
  );
}

export function EmailField({
  id = "email",
  error,
  ...props
}: {
  readonly id?: string;
  readonly error?: readonly string[];
} & InputHTMLAttributes<HTMLInputElement>): ReactNode {
  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>Work email</Label>
      <Input
        id={id}
        type="email"
        placeholder="you@company.com"
        autoComplete="email"
        aria-invalid={error !== undefined}
        {...props}
      />
      <FieldError messages={error} />
    </div>
  );
}

export function PasswordField({
  id = "password",
  label = "Password",
  hint,
  error,
  ...props
}: {
  readonly id?: string;
  readonly label?: string;
  readonly hint?: string;
  readonly error?: readonly string[];
} & InputHTMLAttributes<HTMLInputElement>): ReactNode {
  const [show, setShow] = useState(false);
  return (
    <div className="grid gap-2">
      <div className="flex items-center justify-between gap-2">
        <Label htmlFor={id}>{label}</Label>
        {hint !== undefined && (
          <span className="text-xs text-muted-foreground">{hint}</span>
        )}
      </div>
      <div className="relative">
        <Input
          id={id}
          type={show ? "text" : "password"}
          placeholder="Enter your password"
          autoComplete="current-password"
          className="pr-10"
          aria-invalid={error !== undefined}
          {...props}
        />
        <button
          type="button"
          onClick={() => setShow((value) => !value)}
          className="absolute top-1/2 right-3 -translate-y-1/2 text-muted-foreground transition-colors hover:text-foreground"
          aria-label={show ? "Hide password" : "Show password"}
          aria-pressed={show}
        >
          <Icon name={show ? "eye" : "shield"} />
        </button>
      </div>
      <FieldError messages={error} />
    </div>
  );
}

export function FormMessage({
  message,
  tone = "muted",
}: {
  readonly message?: string;
  readonly tone?: "muted" | "danger" | "success";
}): ReactNode {
  if (message === undefined) return null;
  return (
    <p
      role="status"
      aria-live="polite"
      className={cn(
        "text-center text-sm",
        tone === "danger" && "text-destructive",
        tone === "success" && "text-success",
        tone === "muted" && "text-muted-foreground"
      )}
    >
      {message}
    </p>
  );
}
