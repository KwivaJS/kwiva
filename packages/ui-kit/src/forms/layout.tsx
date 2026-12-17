// Form layout primitives matching the reference card/sheet forms.

import type { ReactNode } from "react";

import { cn } from "../utils";

export function FormSection({
  title,
  description,
  children,
  className,
}: {
  readonly title?: string;
  readonly description?: string;
  readonly children: ReactNode;
  readonly className?: string;
}): ReactNode {
  return (
    <section className={cn("rounded-xl border bg-card p-4", className)}>
      {(title !== undefined || description !== undefined) && (
        <header className="mb-4 space-y-1">
          {title !== undefined && (
            <h3 className="text-sm font-semibold">{title}</h3>
          )}
          {description !== undefined && (
            <p className="text-xs text-muted-foreground">{description}</p>
          )}
        </header>
      )}
      {children}
    </section>
  );
}

export function FormGrid({
  columns = 1,
  children,
}: {
  readonly columns?: 1 | 2 | 3;
  readonly children: ReactNode;
}): ReactNode {
  return (
    <div
      className={cn(
        "grid gap-4",
        columns === 2 && "sm:grid-cols-2",
        columns === 3 && "sm:grid-cols-2 lg:grid-cols-3"
      )}
    >
      {children}
    </div>
  );
}

export function FormActions({
  children,
  className,
}: {
  readonly children: ReactNode;
  readonly className?: string;
}): ReactNode {
  return (
    <div
      className={cn(
        "flex items-center justify-end gap-2 border-t pt-4",
        className
      )}
    >
      {children}
    </div>
  );
}

export function UnsavedGuard({
  dirty,
}: {
  readonly dirty: boolean;
}): ReactNode {
  return dirty ? (
    <p role="status" className="text-xs text-warning">
      You have unsaved changes.
    </p>
  ) : null;
}

export function AutosaveIndicator({
  state,
}: {
  readonly state: "idle" | "saving" | "saved" | "error";
}): ReactNode {
  const label =
    state === "saving"
      ? "Saving…"
      : state === "saved"
        ? "Saved"
        : state === "error"
          ? "Save failed"
          : "";
  return <span className="text-xs text-muted-foreground">{label}</span>;
}
